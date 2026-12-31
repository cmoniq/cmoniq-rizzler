/**
 * The questions the doctor of the rizzler asks the Cmoniq tools of the machine.
 *
 * The doctor of the command line answers synchronously, and a service and an IDE hook only answer
 * over the network and through a module load: every question goes to a process of its own, so
 * that the doctor waits no longer than the limit of the tools.
 */
import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import {
  DEFAULT_LOOPBACK_PROBE_TIMEOUT_MS,
  DEFAULT_REMOTE_PROBE_TIMEOUT_MS,
  isLoopbackUiUrl,
  type CmoniqIdeHook,
  type CmoniqToolEntry,
} from "@cmoniq/cmoniq-config"
import { deckOf } from "../tool-record.js"

/** The answer of a question the doctor asked the machine. */
export interface Answer {
  /** Whether the machine answered. */
  readonly ok: boolean
  /** What the machine answered, when it answered with a value. */
  readonly value?: string
  /** Why the machine gave no answer. */
  readonly reason?: string
}

/** What the running service of a tool answered. */
export interface ServiceAnswer {
  /** The version the service reports, when it answered with one. */
  readonly version?: string
  /** Why the service gave no version, when it gave none. */
  readonly reason?: string
}

/**
 * The time the doctor waits for an answer of the machine, in milliseconds.
 *
 * The limit of the Cmoniq tools for a probe of a service is the limit of the doctor: a doctor
 * that waits longer than the tools do would call a machine broken that the tools find whole.
 */
function answerTimeoutMs(url: string): number {
  return isLoopbackUiUrl(url) ? DEFAULT_LOOPBACK_PROBE_TIMEOUT_MS : DEFAULT_REMOTE_PROBE_TIMEOUT_MS
}

/**
 * The time the doctor waits for a whole question, in milliseconds.
 *
 * The question of the doctor runs in a process of its own, so the wait covers the start of that
 * process and the answer of the machine: the wait of the tools for the answer itself is the
 * limit of the probe of the service.
 */
const QUESTION_TIMEOUT_MS = DEFAULT_REMOTE_PROBE_TIMEOUT_MS

/**
 * Asks the machine a question in a process of its own.
 *
 * The question goes to a process of its own, so that the doctor waits no longer than the limit of
 * the tools and a module that fails to load cannot take the doctor down with it.
 */
function askInProcess(script: string, timeoutMs: number): Answer {
  // connection: outside — the program of node itself, which answers the question of the doctor
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    encoding: "utf8",
    timeout: timeoutMs,
  })
  if (result.error !== undefined) {
    return { ok: false, reason: `the question could not be asked: ${result.error.message}` }
  }
  if (result.status !== 0) {
    const reason = (result.stderr ?? "").trim()
    return { ok: false, reason: reason.length > 0 ? reason : `the question ended with the code ${result.status}` }
  }
  return { ok: true, value: (result.stdout ?? "").trim() }
}

/** The version of the package that is installed on the machine for a tool. */
export function installedVersionOf(entry: CmoniqToolEntry): string | undefined {
  const deckFolder = deckOf(entry)
  if (deckFolder === undefined) return undefined
  try {
    const manifest = JSON.parse(readFileSync(join(deckFolder, "..", "package.json"), "utf8")) as {
      version?: unknown
    }
    return typeof manifest.version === "string" && manifest.version.trim().length > 0
      ? manifest.version.trim()
      : undefined
  } catch {
    return undefined
  }
}

/**
 * Asks the running service of a tool for its version.
 *
 * The service answers in every case, so that the doctor knows whether the service is silent or
 * whether it runs a build of its own: an answer without a version is not the same as no answer.
 */
export function askServiceVersion(url: string): ServiceAnswer {
  const timeoutMs = answerTimeoutMs(url)
  const answer = askInProcess(
    [
      "const reply = (payload) => process.stdout.write(JSON.stringify(payload))",
      "try {",
      `  const response = await fetch(${JSON.stringify(url)}, {`,
      '    headers: { accept: "application/json" },',
      `    signal: AbortSignal.timeout(${timeoutMs}),`,
      "  })",
      "  if (!response.ok) {",
      "    reply({ reason: `the service answered with the code ${response.status}` })",
      "  } else {",
      "    const payload = await response.json()",
      '    if (typeof payload?.version !== "string" || payload.version.trim().length === 0) {',
      '      reply({ reason: "the service tells no version" })',
      "    } else {",
      "      reply({ version: payload.version.trim() })",
      "    }",
      "  }",
      "} catch (cause) {",
      "  reply({ reason: `the service gives no answer: ${cause.message}` })",
      "}",
    ].join("\n"),
    QUESTION_TIMEOUT_MS,
  )
  if (!answer.ok) return { reason: answer.reason ?? "the service gives no answer" }
  try {
    const payload = JSON.parse(answer.value ?? "{}") as { version?: unknown; reason?: unknown }
    if (typeof payload.version === "string" && payload.version.length > 0) return { version: payload.version }
    return { reason: typeof payload.reason === "string" ? payload.reason : "the service tells no version" }
  } catch {
    return { reason: "the service answered with something the doctor cannot read" }
  }
}

/** Asks an IDE hook for its tool, when the hook answers. */
export function askIdeHook(hook: CmoniqIdeHook): Answer {
  const answer = askInProcess(
    [
      `const module = await import(${JSON.stringify(hook.entry)})`,
      `const factory = module[${JSON.stringify(hook.create)}]`,
      'if (typeof factory !== "function") {',
      `  console.error("the module names no factory ${hook.create}")`,
      "  process.exit(1)",
      "}",
      "const tool = factory()",
      'if (typeof tool?.handle !== "function") {',
      '  console.error("the factory returns no tool that answers")',
      "  process.exit(1)",
      "}",
    ].join("\n"),
    QUESTION_TIMEOUT_MS,
  )
  return answer.ok ? answer : { ok: false, reason: answer.reason ?? "unknown reason" }
}
