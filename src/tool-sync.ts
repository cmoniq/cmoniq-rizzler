/**
 * The self-fill of a tool: the call every tool makes at the start of each command.
 *
 * A tool that owns a rizzdeck calls this at the start of each of its commands, and the machine
 * comes back in step:
 *
 * - An agentic IDE that lacks the skill files of the tool and that rizzstructions does not serve
 *   gets them.
 * - An agentic IDE that rizzstructions now serves loses the skill files that rizzler wrote there,
 *   so that the agents of the IDE do not get the skills twice.
 * - The rizzplay of the tool goes into the store again when the deck of the tool or one of its
 *   config files changed: the hash of the inputs decides, and a rizzplay that is in step is not
 *   compiled again.
 *
 * The cost of a command that changes nothing is no compile: the deck is not compiled when the
 * hash of the inputs still holds and every file of the record is there.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import {
  cmoniqToolsPath,
  readCmoniqToolsRegistry,
  upsertCmoniqToolEntry,
  type CmoniqPushFunction,
} from "@cmoniq/cmoniq-config"
import { detectEnabledIdes, skillAreaDir, type AgenticIde } from "@cmoniq/cmoniq-ide-adapter"
import { compileStandaloneSkills } from "./compile-standalone-skills.js"
import { resolveRizzdeckConfig, type RizzdeckContext } from "./context.js"
import { loadRizzdeck } from "./load-rizzdeck.js"
import { partitionDeliveredLeftOver } from "./leftover-skills.js"
import { canonicalizePath, isInside, readText, removeSkillFiles } from "./skill-files.js"
import { pushRizzplaysOfTool, rizzplayInputHashOf } from "./rizzplay-store.js"
import { sessionSurface } from "./session-surface.js"
import {
  configFilesOf,
  deckOf,
  inputsHashOf,
  nativeSkillsOf,
  pushFunctionOf,
  recordIsInStep,
  recordOf,
  rizzplaysOf,
  rizzstructionsDelivers,
} from "./tool-record.js"
import type { IdeSkillReport } from "./tool-install.js"
import type { Rizzdeck } from "./types.js"

/** Everything a self-fill of a tool reads. */
export interface ToolSyncInput {
  /** The name of the tool whose skills are filled. */
  readonly tool: string
  /** The deck of the tool; without one the deck of the entry of the tool is loaded. */
  readonly deck?: Rizzdeck
  /** The folder of the rizzdeck of the tool; the entry of the tool names it when it is not given. */
  readonly deckFolder?: string
  /** The config files of the tool; the entry of the tool names them when they are not given. */
  readonly configFiles?: readonly string[]
  /** The push function of the tool; without one the entry keeps what it already names. */
  readonly pushFunction?: CmoniqPushFunction
  /** The IDEs the skills are filled for; without them the IDEs installed on the machine. */
  readonly ides?: readonly AgenticIde[]
  /** The environment of the machine. */
  readonly env?: NodeJS.ProcessEnv
  /** The build of the interface, for the plugin slot of an IDE. */
  readonly interfaceModule?: string
  /** The tools of the machine, as the context reads them; the registry of the machine is read without them. */
  readonly tools?: Record<string, unknown>
  /**
   * The config the deck of the tool is compiled against.
   *
   * A tool that knows its own configuration better than a file of it brings it here; without it
   * the config files of the tool are read over the defaults of the deck.
   */
  readonly config?: Record<string, unknown>
  /** Write nothing; the report still says what would happen. */
  readonly dryRun?: boolean
}

/** What a self-fill of a tool did. */
export interface ToolSyncReport {
  /** The name of the tool the report belongs to. */
  readonly tool: string
  /** The IDEs the skills were filled for. */
  readonly ides: readonly IdeSkillReport[]
  /** The skill files that were written. */
  readonly written: readonly string[]
  /** The skill files that were already there. */
  readonly unchanged: readonly string[]
  /** The files that were there and that rizzler did not touch: they are not the files of rizzler. */
  readonly kept: readonly string[]
  /** The skill files of the tool that were removed. */
  readonly removed: readonly string[]
  /** The files of the rizzplay store that hold the rizzplay of the tool. */
  readonly rizzplays: readonly string[]
  /** The files of the rizzplay store that were written. */
  readonly rizzplaysWritten: readonly string[]
  /** The files of the rizzplay store that were in step and were left as they were. */
  readonly rizzplaysUnchanged: readonly string[]
  /** The hash of the inputs of the tool. */
  readonly inputHash: string
  /** Whether the deck was compiled again. */
  readonly compiled: boolean
  /** Whether the self-fill wrote nothing. */
  readonly dryRun: boolean
}

/**
 * Fill the skills of a tool into the IDEs of the machine and keep the record in step.
 *
 * The self-fill is the call every tool makes at the start of each of its commands. It writes
 * the skill files that the IDEs lack, takes away the skill files of the IDEs that rizzstructions
 * now serves, and writes the rizzplay of the tool into the store again when the deck of the tool
 * or one of its config files changed.
 *
 * A tool that has no rizzdeck has nothing to fill: the report is empty and nothing is written.
 */
export function syncToolSkills(input: ToolSyncInput): ToolSyncReport {
  const env = input.env ?? process.env
  const registryPath = cmoniqToolsPath(env)
  const registry = readCmoniqToolsRegistry(registryPath)
  const entry = registry.tools[input.tool] ?? {}
  const dryRun = input.dryRun === true
  const deckFolder = input.deckFolder ?? deckOf(entry)
  if (deckFolder === undefined) {
    return {
      tool: input.tool,
      ides: [],
      written: [],
      unchanged: [],
      kept: [],
      removed: [],
      rizzplays: [],
      rizzplaysWritten: [],
      rizzplaysUnchanged: [],
      inputHash: "",
      compiled: false,
      dryRun,
    }
  }
  const deck = input.deck ?? loadRizzdeck(deckFolder)
  const configFiles = [...(input.configFiles ?? configFilesOf(entry))]
  const presentConfigFiles = configFiles.filter((file) => existsSync(file))
  const ides = input.ides ?? detectEnabledIdes(env, input.tool)
  const tools = input.tools ?? registry.tools
  const config = input.config ?? resolveRizzdeckConfig(deck, presentConfigFiles)
  const recorded = nativeSkillsOf(entry)
  const hash = rizzplayInputHashOf(deckFolder, presentConfigFiles, registry)
  // The hash of the inputs of the last write tells whether the deck of the tool or one of its
  // config files changed: a tool that rizzler never wrote for has no hash and is filled.
  const changed = inputsHashOf(entry) !== hash
  const owned = new Set(recorded)

  const reports: IdeSkillReport[] = []
  const written: string[] = []
  const unchanged: string[] = []
  const kept: string[] = []
  const removed: string[] = []
  let compiled = false
  let delivered = false

  for (const ide of ides) {
    const skillsDir = skillAreaDir(ide, env)
    const isDelivered = rizzstructionsDelivers(entry, registry, ide, env, input.interfaceModule)
    if (isDelivered) delivered = true
    const recordedHere = recorded.filter((path) => isInside(path, skillsDir))

    if (isDelivered) {
      // Rizzstructions delivers the skills of the tool to this IDE: remove recorded skill files
      // and untracked rizzdeck-generated leftovers while preserving developer-authored skills.
      const partition = partitionDeliveredLeftOver(deck, skillsDir, recordedHere)
      const toRemove = [...recordedHere, ...partition.untrackedRemovable]
      const removedHere = removeSkillFiles(toRemove, dryRun)
      for (const path of removedHere) owned.delete(path)
      removed.push(...removedHere)
      kept.push(...partition.manual)
      reports.push({
        ide,
        delivered: true,
        skillsDir,
        written: [],
        unchanged: [],
        kept: [...partition.manual],
        removed: removedHere,
      })
      continue
    }

    // The tool delivers its own skills to this IDE: the skill files are the fallback.
    const missingHere = recordedHere.filter((path) => !existsSync(path))
    if (!changed && recordedHere.length > 0 && missingHere.length === 0) {
      // Nothing changed and every file of the record is there: the deck is not compiled again.
      for (const path of recordedHere) owned.add(path)
      unchanged.push(...recordedHere)
      reports.push({
        ide,
        delivered: false,
        skillsDir,
        written: [],
        unchanged: recordedHere,
        kept: [],
        removed: [],
      })
      continue
    }

    const target = { ide, surface: sessionSurface(ide, input.tool, env) }
    const context: RizzdeckContext = {
      config,
      tools,
      target,
    }
    const planned = compileStandaloneSkills(deck, context).map((file) => ({
      path: join(skillsDir, file.path),
      content: file.content,
    }))
    compiled = true

    const recordedByCanonical = new Map<string, string[]>()
    for (const path of recordedHere) {
      const canon = canonicalizePath(path)
      const aliases = recordedByCanonical.get(canon)
      if (aliases) aliases.push(path)
      else recordedByCanonical.set(canon, [path])
    }

    const writtenHere: string[] = []
    const unchangedHere: string[] = []
    const keptHere: string[] = []
    for (const file of planned) {
      const current = readText(file.path)
      const matchedAliases = recordedByCanonical.get(canonicalizePath(file.path)) ?? []
      const isRecorded = matchedAliases.length > 0
      if (current === file.content) {
        if (isRecorded) {
          for (const alias of matchedAliases) if (alias !== file.path) owned.delete(alias)
          unchangedHere.push(file.path)
        } else {
          keptHere.push(file.path)
        }
        continue
      }
      if (current !== undefined && !isRecorded) {
        // The file is there and rizzler did not write it: it belongs to the developer.
        keptHere.push(file.path)
        continue
      }
      if (!dryRun) {
        mkdirSync(dirname(file.path), { recursive: true })
        writeFileSync(file.path, file.content, "utf8")
      }
      for (const alias of matchedAliases) if (alias !== file.path) owned.delete(alias)
      writtenHere.push(file.path)
    }

    const plannedCanonical = new Set(planned.map((file) => canonicalizePath(file.path)))
    const stale = recordedHere.filter((path) => !plannedCanonical.has(canonicalizePath(path)))
    const removedHere = removeSkillFiles(stale, dryRun)
    for (const path of removedHere) owned.delete(path)

    for (const path of keptHere) owned.delete(path)
    for (const path of writtenHere) owned.add(path)
    for (const path of unchangedHere) owned.add(path)
    written.push(...writtenHere)
    unchanged.push(...unchangedHere)
    kept.push(...keptHere)
    removed.push(...removedHere)
    reports.push({
      ide,
      delivered: false,
      skillsDir,
      written: writtenHere,
      unchanged: unchangedHere,
      kept: keptHere,
      removed: removedHere,
    })
  }

  // The rizzplay of the tool belongs to the store where rizzstructions delivers the skills of
  // the tool. It is written again when the deck of the tool or one of its config files changed:
  // the hash of the inputs decides, and a rizzplay that is in step is not compiled again.
  const rizzplayReport = delivered
    ? pushRizzplaysOfTool(input.tool, deck, deckFolder, presentConfigFiles, registry, env, dryRun, config)
    : { files: [], written: [], unchanged: [], inputHash: hash, compiled: false }
  const rizzplays = [
    ...new Set([...rizzplaysOf(entry).filter((path) => existsSync(path)), ...rizzplayReport.files]),
  ]

  if (!dryRun) {
    // Drop stale recorded nativeSkills whose files no longer exist on disk so doctor never loops on recordedMissing.
    for (const path of [...owned]) {
      if (!existsSync(path)) owned.delete(path)
    }
    const next = recordOf(entry, {
      deckFolder,
      configFiles,
      pushFunction: input.pushFunction ?? pushFunctionOf(entry),
      nativeSkills: [...owned],
      rizzplays,
      inputsHash: hash,
      service: deck.service,
    })
    // The entry of the tool is written only when it is not in step: a command that changes
    // nothing writes nothing.
    if (!recordIsInStep(entry, next)) upsertCmoniqToolEntry(registryPath, input.tool, next)
  }

  return {
    tool: input.tool,
    ides: reports,
    written,
    unchanged,
    kept,
    removed,
    rizzplays,
    rizzplaysWritten: rizzplayReport.written,
    rizzplaysUnchanged: rizzplayReport.unchanged,
    inputHash: hash,
    compiled: compiled || rizzplayReport.compiled,
    dryRun,
  }
}
