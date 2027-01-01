/**
 * The installation of the skills of a tool into the IDEs of the machine, by the record.
 *
 * A tool asks rizzler to install its skills, and rizzler decides for every IDE of the machine
 * how the skills of the tool reach it:
 *
 * - Where rizzstructions delivers the skills of the tool to the IDE - the governor of the tool
 *   names rizzstructions and the plugin of rizzstructions is in the IDE - rizzler writes the
 *   rizzplay of the tool into the store and no skill file into the skill folder of the IDE.
 * - Where rizzstructions does not deliver them, rizzler writes the skill files of the tool into
 *   the skill folder of the IDE as the fallback.
 *
 * Rizzler changes and deletes only the files it recorded: the entry of the tool in the registry
 * of the tools of the machine names the folder of the rizzdeck, the config files, the push
 * function, every skill file and every rizzplay that rizzler wrote. A skill of the developer
 * that has the same folder name as a skill of the tool is never touched.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import {
  cmoniqToolsPath,
  readCmoniqToolsRegistry,
  upsertCmoniqToolEntry,
  type CmoniqPushFunction,
  type CmoniqToolEntry,
  type CmoniqToolsRegistry,
} from "@cmoniq/cmoniq-config"
import { detectEnabledIdes, skillAreaDir, type AgenticIde } from "@cmoniq/cmoniq-ide-adapter"
import { compileStandaloneSkills } from "./compile-standalone-skills.js"
import { resolveRizzdeckConfig, type RizzdeckContext } from "./context.js"
import { loadRizzdeck } from "./load-rizzdeck.js"
import { partitionDeliveredLeftOver } from "./leftover-skills.js"
import { validateRizzdeck } from "./validate-rizzdeck.js"
import { canonicalizePath, isInside, readText, removeSkillFiles } from "./skill-files.js"
import { sessionSurface } from "./session-surface.js"
import type { Rizzdeck } from "./types.js"
import {
  configFilesOf,
  deckOf,
  nativeSkillsOf,
  pushFunctionOf,
  recordOf,
  rizzplaysOf,
  rizzstructionsDelivers,
} from "./tool-record.js"
import { writeRizzplaysOfTool, rizzplayInputHashOf } from "./rizzplay-store.js"
import { stopToolService } from "./stop-tool-service.js"

/** Everything an installation of the skills of a tool reads. */
export interface ToolInstallInput {
  /** The name of the tool whose skills are installed. */
  readonly tool: string
  /** The deck of the tool; without one the deck of the entry of the tool is loaded. */
  readonly deck?: Rizzdeck
  /** The folder of the rizzdeck of the tool; the entry of the tool names it when it is not given. */
  readonly deckFolder?: string
  /** The config files of the tool; the entry of the tool names them when they are not given. */
  readonly configFiles?: readonly string[]
  /** The push function of the tool; the entry of the tool names it when it is not given. */
  readonly pushFunction?: CmoniqPushFunction
  /** The IDEs the skills are installed for; without them the IDEs installed on the machine. */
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

/** What the installation did in one IDE. */
export interface IdeSkillReport {
  /** The IDE the report belongs to. */
  readonly ide: AgenticIde
  /** Whether rizzstructions delivers the skills of the tool to this IDE. */
  readonly delivered: boolean
  /** The skill folder of the IDE. */
  readonly skillsDir: string
  /** The skill files that were written. */
  readonly written: readonly string[]
  /** The skill files that were already there with the same text. */
  readonly unchanged: readonly string[]
  /** The files that were there and that rizzler did not touch: they are not the files of rizzler. */
  readonly kept: readonly string[]
  /** The skill files of the tool that were removed. */
  readonly removed: readonly string[]
}

/** What an installation of the skills of a tool did. */
export interface ToolInstallReport {
  /** The name of the tool the report belongs to. */
  readonly tool: string
  /** The IDEs the skills were installed for. */
  readonly ides: readonly IdeSkillReport[]
  /** The files of the rizzplay store that rizzler wrote. */
  readonly rizzplays: readonly string[]
  /** The skill files that were written. */
  readonly written: readonly string[]
  /** The skill files that were already there with the same text. */
  readonly unchanged: readonly string[]
  /** The files that were there and that rizzler did not touch. */
  readonly kept: readonly string[]
  /** The skill files of the tool that were removed. */
  readonly removed: readonly string[]
  /** Whether the installation wrote nothing. */
  readonly dryRun: boolean
}

/** Everything a removal of the skills of a tool reads. */
export interface ToolRemoveInput {
  /** The name of the tool whose skills are removed. */
  readonly tool: string
  /** The environment of the machine. */
  readonly env?: NodeJS.ProcessEnv
  /** Write nothing; the report still says what would happen. */
  readonly dryRun?: boolean
}

/** What a removal of the skills of a tool did. */
export interface ToolRemoveReport {
  /** The name of the tool the report belongs to. */
  readonly tool: string
  /** The files that were removed: the skill files and the rizzplays of the tool. */
  readonly removed: readonly string[]
  /** The files that were not there. */
  readonly absent: readonly string[]
  /** Whether a running background service of the tool was stopped. */
  readonly serviceStopped: boolean
}

/**
 * Install the skills of a tool into the IDEs of the machine.
 *
 * The installation writes the rizzplay of the tool into the store where rizzstructions
 * delivers the skills of the tool, and the skill files of the tool into the skill folders of
 * the IDEs where rizzstructions does not. It writes the record of the tool into the registry of
 * the tools of the machine, so that the next installation and the removal know what rizzler
 * wrote.
 */
export function installToolSkills(input: ToolInstallInput): ToolInstallReport {
  const env = input.env ?? process.env
  const registryPath = cmoniqToolsPath(env)
  const registry = readCmoniqToolsRegistry(registryPath)
  const entry = registry.tools[input.tool] ?? {}
  const deckFolder = input.deckFolder ?? deckOf(entry)
  if (deckFolder === undefined) {
    throw new Error(`the tool "${input.tool}" has no rizzdeck: there are no skills to install.`)
  }
  const deck = input.deck ?? loadRizzdeck(deckFolder)
  validateRizzdeck(deck)
  const configFiles = [...(input.configFiles ?? configFilesOf(entry))]
  const presentConfigFiles = configFiles.filter((file) => existsSync(file))
  const pushFunction = input.pushFunction ?? pushFunctionOf(entry)
  const ides = input.ides ?? detectEnabledIdes(env, input.tool)
  const tools = input.tools ?? registry.tools
  const config = input.config ?? resolveRizzdeckConfig(deck, presentConfigFiles)
  const recorded = nativeSkillsOf(entry)
  const dryRun = input.dryRun === true

  const reports: IdeSkillReport[] = []
  const written: string[] = []
  const unchanged: string[] = []
  const kept: string[] = []
  const removed: string[] = []
  const owned = new Set(recorded)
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

  // The record names the rizzplays rizzler wrote and the ones of an earlier installation that
  // are still in the store: a rizzplay that was taken out of the store is not rizzler's any more.
  const writtenRizzplays = delivered
    ? writeRizzplaysOfTool(input.tool, deck, deckFolder, presentConfigFiles, registry, env, dryRun, config)
    : []
  const rizzplays = [
    ...new Set([...rizzplaysOf(entry).filter((path) => existsSync(path)), ...writtenRizzplays]),
  ]

  if (!dryRun) {
    // Drop stale recorded nativeSkills whose files no longer exist on disk so doctor never loops on recordedMissing.
    for (const path of [...owned]) {
      if (!existsSync(path)) owned.delete(path)
    }
    upsertCmoniqToolEntry(registryPath, input.tool, recordOf(entry, {
      deckFolder,
      configFiles,
      pushFunction,
      nativeSkills: [...owned],
      rizzplays,
      inputsHash: rizzplayInputHashOf(deckFolder, presentConfigFiles, registry),
      service: deck.service,
    }))
  }

  return { tool: input.tool, ides: reports, rizzplays, written, unchanged, kept, removed, dryRun }
}

/**
 * Remove the skills of a tool from the IDEs of the machine.
 *
 * Every skill file and every rizzplay that rizzler recorded for the tool is taken away, and the
 * entry of the tool loses the rizzdeck, the record of the skill files, the record of the rizzplay
 * and the service of the tool, because all of them come from the deck of the tool.
 * A skill of the developer that rizzler never wrote stays as it is.
 */
export function removeToolSkills(input: ToolRemoveInput): ToolRemoveReport {
  const env = input.env ?? process.env
  const registryPath = cmoniqToolsPath(env)
  const registry = readCmoniqToolsRegistry(registryPath)
  const entry = registry.tools[input.tool]
  const dryRun = input.dryRun === true
  if (entry === undefined) return { tool: input.tool, removed: [], absent: [], serviceStopped: false }

  const serviceStop = stopToolService({ tool: input.tool, entry, env, dryRun })
  const recorded = [...nativeSkillsOf(entry), ...rizzplaysOf(entry)]
  const removed: string[] = []
  const absent: string[] = []
  for (const path of recorded) {
    if (!existsSync(path)) {
      absent.push(path)
      continue
    }
    removed.push(...removeSkillFiles([path], dryRun))
  }

  if (!dryRun) {
    const next: Record<string, unknown> = { ...entry }
    delete next["rizzdeck"]
    delete next["nativeSkills"]
    delete next["rizzplay"]
    delete next["rizzplays"]
    delete next["inputsHash"]
    // The service of the tool comes from its rizzdeck, and the deck of the tool is gone.
    delete next["service"]
    upsertCmoniqToolEntry(registryPath, input.tool, next as CmoniqToolEntry)
  }

  return { tool: input.tool, removed, absent, serviceStopped: serviceStop.stopped }
}
