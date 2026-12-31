/**
 * The push function rizzler offers to every tool: it writes the rizzplay of that tool into the
 * store of the machine, and of no other tool.
 *
 * The entry of the tool in the registry of the tools of the machine names the module of the
 * function and the export; `rizzstructions` calls it when the rizzplay of the tool is missing
 * from the store or when a file it was compiled from changed.
 */
import { existsSync } from "node:fs"
import { isAbsolute, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import {
  cmoniqToolsPath,
  expandTilde,
  readCmoniqToolsRegistry,
  type CmoniqPushFunction,
  type CmoniqToolEntry,
} from "@cmoniq/cmoniq-config"
import { loadRizzdeck } from "./load-rizzdeck.js"
import { validateRizzdeck } from "./validate-rizzdeck.js"
import { getLogger } from "./logger.js"
import { checkPushReport, valueOf, PUSH_REPORT_SCHEMA, type PushRizzplayReport } from "./push-report.js"
import { pushRizzplaysOfTool } from "./rizzplay-store.js"
import { configFilesOf, deckOf } from "./tool-record.js"
import type { Rizzdeck } from "./types.js"
import { VERDICT_ERROR, VERDICT_REFUSED, VERDICTS } from "./usage.js"

/** What a call of a push function may say. */
export interface PushRizzplayOptions {
  /** The environment of the machine. */
  readonly env?: NodeJS.ProcessEnv
  /** Write nothing; the report still says what would happen. */
  readonly dryRun?: boolean
  /** The folder a relative path of the tool is relative to: the path of the module of its push function, the folder of its rizzdeck and its config files. Without one, the working folder of the process. */
  readonly base?: string
}

/** Everything a push of the rizzplay of a tool reads. */
export interface PushRizzplayInput extends PushRizzplayOptions {
  /** The name of the tool whose rizzplay is pushed. */
  readonly tool: string
  /** The deck of the tool; without one the deck of the entry of the tool is loaded. */
  readonly deck?: Rizzdeck
  /** The folder of the rizzdeck of the tool; the entry of the tool names it when it is not given. */
  readonly deckFolder?: string
  /** The config files of the tool; the entry of the tool names them when they are not given. */
  readonly configFiles?: readonly string[]
}

/** The function a module of a tool exports to write the rizzplay of the tool. */
export type PushRizzplayFunction = (
  options?: PushRizzplayOptions,
) => PushRizzplayReport | Promise<PushRizzplayReport>

/** The fields of the line of a call of the push function of a tool. */
const PUSH_CALL_FIELDS = ["entry", "push", "tool", "dry_run", "file_count", "written_count"] as const

/** The command that installs the deck of a tool and registers the tool in the registry of the tools. */
const INIT_COMMAND = "rizzler init <deck> --yes"

/** The command that shows the rizzplays of the tools of the machine. */
const RIZZPLAYS_LIST_COMMAND = "rizzstructions rizzplays list"

/**
 * Push the rizzplay of a tool into the store of the machine.
 *
 * The deck of the tool is compiled with the configuration of the tool, and a rizzplay that is
 * in step is left as it is.
 */
export function pushRizzplay(input: PushRizzplayInput): PushRizzplayReport {
  const env = input.env ?? process.env
  const base = input.base ?? process.cwd()
  const dryRun = dryRunOf(input.dryRun)
  const registryPath = cmoniqToolsPath(env)
  const registry = readCmoniqToolsRegistry(registryPath)
  const entry: CmoniqToolEntry | undefined = registry.tools[input.tool]
  if (entry === undefined) {
    const names = Object.keys(registry.tools)
    throw new Error(
      buildStopMessage(
        VERDICT_REFUSED,
        `the rizzplay of the tool "${input.tool}" was not pushed.`,
        `the registry ${registryPath} holds no tool "${input.tool}".`,
        names.length > 0 ? `the registry holds these tools: ${names.join(", ")}.` : "the registry holds no tool.",
        `install the deck of the tool, so that the tool is registered in the registry of the tools:\n${INIT_COMMAND}`,
      ),
    )
  }
  const namedFolder = input.deckFolder ?? deckOf(entry)
  if (namedFolder === undefined) {
    throw new Error(
      buildStopMessage(
        VERDICT_REFUSED,
        `the rizzplay of the tool "${input.tool}" was not pushed.`,
        `the entry of the tool "${input.tool}" in ${registryPath} names no rizzdeck.`,
        undefined,
        `install the deck of the tool, so that the entry of the tool names its rizzdeck:\n${INIT_COMMAND}`,
      ),
    )
  }
  const deckFolder = resolve(base, namedFolder)
  const deck = input.deck ?? loadRizzdeck(deckFolder)
  validateRizzdeck(deck)
  const configFiles = [...(input.configFiles ?? configFilesOf(entry))].map((file) => resolve(base, file))
  const missing = configFiles.filter((file) => !existsSync(file))
  if (missing.length > 0) {
    throw new Error(
      buildStopMessage(
        VERDICT_REFUSED,
        `the rizzplay of the tool "${input.tool}" was not pushed.`,
        `the config files of the tool that are not there: ${missing.join(", ")}.`,
        undefined,
        `create the config files of the tool, or take them out of the entry of the tool in ${registryPath}:\n${checkToolCommand(input.tool)}`,
      ),
    )
  }

  const report = pushRizzplaysOfTool(input.tool, deck, deckFolder, configFiles, registry, env, dryRun)
  return {
    tool: input.tool,
    files: report.files,
    written: report.written,
    unchanged: report.unchanged,
    inputHash: report.inputHash,
    compiled: report.compiled,
    dryRun,
  }
}

/**
 * The push function of a tool: the function a module of the tool exports.
 *
 * The function writes the rizzplay of that tool and of no other.
 */
export function createPushFunction(
  tool: string,
  options: { readonly env?: NodeJS.ProcessEnv } = {},
): PushRizzplayFunction {
  return (callOptions?: PushRizzplayOptions) =>
    pushRizzplay({
      tool,
      env: callOptions?.env ?? options.env,
      dryRun: callOptions?.dryRun,
      base: callOptions?.base,
    })
}

/**
 * Call the push function that the entry of a tool names.
 *
 * The entry names the module and the export, as `{ "entry": "/opt/rattorney/dist/src/push.js", "push": "pushRizzplay" }` does.
 */
export async function callPushFunction(
  push: CmoniqPushFunction,
  options: PushRizzplayOptions = {},
): Promise<PushRizzplayReport> {
  const entry = expandTilde(push.entry)
  const base = options.base ?? process.cwd()
  const dryRun = dryRunOf(options.dryRun)
  const modulePath = isAbsolute(entry) ? entry : resolve(base, entry)
  using call = getLogger().outcomeLine("push_function", PUSH_CALL_FIELDS)
  call.set({
    entry: modulePath,
    push: push.push,
    tool: null,
    dry_run: dryRun,
    file_count: null,
    written_count: null,
  })
  try {
    const module = await importModule(modulePath)
    const exported = module[push.push]
    if (typeof exported !== "function") {
      const names = Object.keys(module)
      throw new Error(
        buildStopMessage(
          VERDICT_REFUSED,
          `the push function ${modulePath} was not called.`,
          `the module ${modulePath} exports no function "${push.push}".`,
          names.length > 0 ? `the module exports these names: ${names.join(", ")}.` : "the module exports nothing.",
          `the module has to export the function "${push.push}"; the entry of the tool in the registry of the tools names it:\n${RIZZPLAYS_LIST_COMMAND}`,
        ),
      )
    }
    const report = await (exported as PushRizzplayFunction)({ env: options.env, dryRun, base })
    const problem = checkPushReport(report)
    if (problem !== undefined) {
      throw new Error(
        buildStopMessage(
          VERDICT_REFUSED,
          `the rizzplay of the tool was not pushed.`,
          `the push function ${modulePath} returned a report that is not one: ${problem}`,
          undefined,
          `the report of a push has to hold the fields: ${Object.keys(PUSH_REPORT_SCHEMA).join(", ")}:\n${RIZZPLAYS_LIST_COMMAND}`,
        ),
      )
    }
    const valid = report as PushRizzplayReport
    call.set({
      tool: valid.tool,
      dry_run: valid.dryRun,
      file_count: valid.files.length,
      written_count: valid.written.length,
    })
    call.end("answered")
    return valid
  } catch (cause) {
    const error = cause instanceof Error ? cause : new Error(String(cause))
    const refused = error.message.startsWith(VERDICT_REFUSED)
    call.end(refused ? "refused" : "failed", { level: "ERROR", err: error })
    if (VERDICTS.some((verdict) => error.message.startsWith(verdict))) {
      // The refusal of the library carries its own verdict, its cause and its way out.
      throw new Error(error.message, { cause })
    }
    throw new Error(
      buildStopMessage(
        VERDICT_ERROR,
        `the push function ${modulePath} did not write the rizzplay of the tool.`,
        error.message,
        undefined,
        `the push function of the tool has to write the rizzplay of the tool; the rizzplays of the machine show the tool that has none:\n${RIZZPLAYS_LIST_COMMAND}`,
      ),
      { cause },
    )
  }
}

/**
 * The message of a refusal or of a failure.
 *
 * The verdict comes first, then the cause with the values that were looked up, then the nearest
 * match and the way out.
 */
function buildStopMessage(
  verdict: string,
  what: string,
  cause: string,
  nearest: string | undefined,
  wayOut: string,
): string {
  const lines = [`${verdict} ${what}`, `  ${cause}`]
  if (nearest !== undefined) {
    lines.push(`  Nearest: ${nearest}`)
  }
  const [first, ...rest] = wayOut.split("\n")
  lines.push(`  Fix: ${first}`)
  for (const line of rest) {
    lines.push(`    ${line}`)
  }
  return lines.join("\n")
}

/**
 * The module of a push function, loaded from its path.
 *
 * A module that cannot be loaded is a refusal that names the path and the reason.
 */
async function importModule(path: string): Promise<Record<string, unknown>> {
  try {
    // connection: outside — the push function that a tool registered
    return (await import(pathToFileURL(path).href)) as Record<string, unknown>
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause)
    throw new Error(
      buildStopMessage(
        VERDICT_REFUSED,
        `the push function ${path} was not called.`,
        `the module ${path} cannot be loaded: ${reason}`,
        undefined,
        `the path of the module has to name a module that the machine can load:\n${RIZZPLAYS_LIST_COMMAND}`,
      ),
      { cause },
    )
  }
}

/**
 * The flag of a dry run; a value that is not a flag is a refusal.
 *
 * The flag comes from the caller, and a caller that passes something else has to be told what
 * it passed.
 */
function dryRunOf(value: unknown): boolean {
  if (value === undefined) {
    return false
  }
  if (typeof value !== "boolean") {
    throw new Error(
      buildStopMessage(
        VERDICT_REFUSED,
        "the push did not happen.",
        `the dry run holds ${valueOf(value)}, not true or false.`,
        undefined,
        `the dry run of a push is a flag: the caller has to pass true or false:\n${RIZZPLAYS_LIST_COMMAND}`,
      ),
    )
  }
  return value
}

/** The command that checks the tool in the machine. */
function checkToolCommand(tool: string): string {
  return `rizzler check-tool ${shellArgument(tool)}`
}

/** A value as an argument of a command: the spaces and the quotes of the value cannot break it. */
function shellArgument(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`
}
