/**
 * The record of a tool in the registry of the tools of the machine.
 *
 * The record is what rizzler writes when it installs the skills of a tool: the folder of the
 * rizzdeck, the config files, the push function, every skill file and every rizzplay that
 * rizzler wrote. The registry of the tools of the machine holds it under the name of the tool.
 */
import { expandTilde, type CmoniqPushFunction, type CmoniqToolEntry, type CmoniqToolService, type CmoniqToolsRegistry } from "@cmoniq/cmoniq-config"
import { idePluginSlotStatus, resolveInterfaceModulePath, type AgenticIde } from "@cmoniq/cmoniq-ide-adapter"

/** The name of rizzstructions in the registry of the tools of the machine. */
export const RIZZSTRUCTIONS_TOOL = "rizzstructions"

/** Who writes the native skills of a tool. */
export type SkillGovernor = "self" | "rizzstructions"

/**
 * The governor the registry names for a tool.
 *
 * An entry that names no governor names none: the machine derives the governor of such a tool
 * from the tools that are registered.
 */
export function namedGovernor(entry: CmoniqToolEntry | undefined): SkillGovernor | undefined {
  const named = entry?.governedBy
  return named === "self" || named === "rizzstructions" ? named : undefined
}

/**
 * The governor of the skills of a tool on this machine.
 *
 * The governor the registry names wins; an entry that names none belongs to rizzstructions as
 * soon as rizzstructions is registered, and to the tool itself otherwise.
 */
export function governorOf(entry: CmoniqToolEntry, registry: CmoniqToolsRegistry): SkillGovernor {
  const named = namedGovernor(entry)
  if (named !== undefined) return named
  return registry.tools[RIZZSTRUCTIONS_TOOL] !== undefined ? "rizzstructions" : "self"
}

/** The folder of the rizzdeck of a tool, as the registry names it. */
export function deckOf(entry: CmoniqToolEntry | undefined): string | undefined {
  const raw = typeof entry?.rizzdeck === "string" ? entry.rizzdeck.trim() : ""
  return raw.length > 0 ? expandTilde(raw) : undefined
}

/** The config files of a tool, as the registry names them. */
export function configFilesOf(entry: CmoniqToolEntry | undefined): string[] {
  const files = entry?.configFiles
  if (!Array.isArray(files)) return []
  return files.filter((file): file is string => typeof file === "string").map(expandTilde)
}

/** The native skills a tool recorded: the files it wrote into the skill folders of the IDEs. */
export function nativeSkillsOf(entry: CmoniqToolEntry | undefined): string[] {
  const skills = entry?.nativeSkills
  if (!Array.isArray(skills)) return []
  return skills.filter((file): file is string => typeof file === "string" && file.trim().length > 0)
}

/** The push function of a tool, as the registry names it. */
export function pushFunctionOf(entry: CmoniqToolEntry | undefined): CmoniqPushFunction | undefined {
  const push = entry?.pushFunction
  if (typeof push !== "object" || push === null) return undefined
  const candidate = push as Partial<CmoniqPushFunction>
  if (typeof candidate.entry !== "string" || candidate.entry.trim().length === 0) return undefined
  if (typeof candidate.push !== "string" || candidate.push.trim().length === 0) return undefined
  return { entry: candidate.entry, push: candidate.push }
}

/** The rizzplays a tool recorded: the files of the store that rizzler wrote for it. */
export function rizzplaysOf(entry: CmoniqToolEntry | undefined): string[] {
  const files = entry?.rizzplays
  const named = Array.isArray(files) ? files.filter((file): file is string => typeof file === "string") : []
  const one = typeof entry?.rizzplay === "string" ? [entry.rizzplay] : []
  return [...new Set([...one, ...named])]
}

/**
 * The hash of the inputs of the last write of a tool, as the registry names it.
 *
 * The hash tells whether the deck of the tool or one of its config files changed since rizzler
 * wrote the skill files of the tool. A tool that rizzler never wrote for has no hash.
 */
export function inputsHashOf(entry: CmoniqToolEntry | undefined): string | undefined {
  const hash = entry?.inputsHash
  return typeof hash === "string" && hash.trim().length > 0 ? hash : undefined
}

/**
 * Whether rizzstructions is registered on the machine and takes part in the sessions.
 *
 * The entry of rizzstructions in the registry of the tools is what the plugin slot of the Cmoniq
 * IDE adapter loads into the IDEs: the slot loads the IDE hooks the registry names, and the entry
 * of rizzstructions names them. A machine without that entry has no engine that could deliver a
 * rizzplay, whatever the entry of another tool says.
 */
function rizzstructionsRegistered(registry: CmoniqToolsRegistry): boolean {
  const entry = registry.tools[RIZZSTRUCTIONS_TOOL]
  if (entry === undefined) return false
  return entry.enabled !== false
}

/**
 * Whether rizzstructions delivers the skills of the tool to the IDE.
 *
 * All three hold: rizzstructions is registered on the machine and takes part in the sessions, the
 * entry of the tool names rizzstructions as the governor of its skills (or names none), and the
 * plugin slot of the Cmoniq IDE adapter is installed in the IDE, so that the engine of
 * rizzstructions answers the events of the sessions of the IDE.
 *
 * The wiring of the IDE to the MCP server of the tool decides no part of this. It decides which
 * rizzplay of the tool the session of the IDE gets - the rizzplay of the tools where the session
 * reaches the tools of the tool, the rizzplay of the command line otherwise - and the rizzplay of
 * the command line reaches the session as well.
 */
export function rizzstructionsDelivers(
  entry: CmoniqToolEntry | undefined,
  registry: CmoniqToolsRegistry,
  ide: AgenticIde,
  env: NodeJS.ProcessEnv = process.env,
  interfaceModule?: string,
): boolean {
  if (entry === undefined) return false
  if (!rizzstructionsRegistered(registry)) return false
  if (governorOf(entry, registry) !== "rizzstructions") return false
  return idePluginSlotStatus(ide, resolveInterfaceModulePath(interfaceModule), env).installed
}

/**
 * The entry of the tool after the installation: the record of what rizzler wrote.
 *
 * The fields the record holds are the ones of the installation; every other field of the entry
 * stays as it was.
 */
export function recordOf(
  entry: CmoniqToolEntry,
  record: {
    readonly deckFolder: string
    readonly configFiles: readonly string[]
    readonly pushFunction: CmoniqPushFunction | undefined
    readonly nativeSkills: readonly string[]
    readonly rizzplays: readonly string[]
    readonly inputsHash: string
    /** The service of the tool as the deck of the tool names it; absent when the deck names none. */
    readonly service: CmoniqToolService | undefined
  },
): CmoniqToolEntry {
  const next: Record<string, unknown> = { ...entry }
  next["rizzdeck"] = record.deckFolder
  next["configFiles"] = [...record.configFiles]
  if (record.pushFunction !== undefined) next["pushFunction"] = record.pushFunction
  next["nativeSkills"] = [...record.nativeSkills].sort()
  next["inputsHash"] = record.inputsHash
  if (record.service !== undefined) {
    next["service"] = {
      command: [...record.service.command],
      healthUrl: record.service.healthUrl,
      needsConfig: record.service.needsConfig,
    }
  } else {
    // The deck of the tool names no service, so the entry holds no service.
    delete next["service"]
  }
  if (record.rizzplays.length > 0) {
    next["rizzplay"] = record.rizzplays[0]
    next["rizzplays"] = [...record.rizzplays]
  } else {
    delete next["rizzplay"]
    delete next["rizzplays"]
  }
  return next as CmoniqToolEntry
}

/**
 * Whether two entries of the registry hold the same fields.
 *
 * The fields of an entry are compared by their value and not by their order: an entry that is in
 * step with another one is not written again.
 */
export function recordIsInStep(entry: CmoniqToolEntry, next: CmoniqToolEntry): boolean {
  return stableJson(entry) === stableJson(next)
}

/** The JSON of a value with its keys in a fixed order, so that two values can be compared. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => stableJson(item)).join(",")}]`
  if (typeof value === "object" && value !== null) {
    const fields = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    )
    return `{${fields.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`
  }
  return JSON.stringify(value) ?? "null"
}
