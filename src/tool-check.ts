/**
 * The check of the installed skills of a tool: the IDEs of the machine against the deck.
 *
 * A tool delivers its skills in one of two ways, and the check knows for every IDE of the
 * machine which way the skills of the tool reach it:
 *
 * - Where rizzstructions does not deliver the skills of the tool to the IDE, the skill files of
 *   the tool belong in the skill folder of the IDE. The check names the files the deck gives and
 *   the folder lacks, the files that hold another text and the files of the skills the deck no
 *   longer compiles.
 * - Where rizzstructions delivers them, the skill folder of the IDE holds no skill file of the
 *   tool and the rizzplay of the tool belongs in the store. The check names the skill files that
 *   still lie in the folder and the rizzplay that the store lacks or that holds another text.
 *
 * The check writes nothing: it is the question an agent asks before a commit.
 */
import { existsSync } from "node:fs"
import { join } from "node:path"
import { cmoniqToolsPath, readCmoniqToolsRegistry } from "@cmoniq/cmoniq-config"
import { detectEnabledIdes, skillAreaDir, type AgenticIde } from "@cmoniq/cmoniq-ide-adapter"
import { canonicalJson } from "./canonical-json.js"
import { compileRizzplay } from "./compile-rizzplay.js"
import { compileStandaloneSkills } from "./compile-standalone-skills.js"
import { resolveRizzdeckConfig, type RizzdeckContext } from "./context.js"
import { loadRizzdeck } from "./load-rizzdeck.js"
import { partitionDeliveredLeftOver } from "./leftover-skills.js"
import { readStoredRizzplay, reducedTools, rizzplayInputHashOf, rizzplayPath, type RizzplaySurface } from "./rizzplay-store.js"
import { canonicalizePath, isInside, readText } from "./skill-files.js"
import { sessionSurface } from "./session-surface.js"
import { rizzdeckUsesTargetSurface } from "./target-surface.js"
import { configFilesOf, deckOf, nativeSkillsOf, rizzstructionsDelivers } from "./tool-record.js"
import type { Rizzdeck } from "./types.js"

/** One rizzplay of the store that is not what rizzler would write. */
export interface RizzplayDrift {
  /** The path of the file of the store. */
  readonly path: string
  /** Whether the store lacks the file or holds another text. */
  readonly state: "missing" | "outdated"
}

/** What the check found in one IDE of the machine. */
export interface ToolCheckIdeReport {
  /** The IDE the report belongs to. */
  readonly ide: AgenticIde
  /** Whether rizzstructions delivers the skills of the tool to this IDE. */
  readonly delivered: boolean
  /** The skill folder of the IDE. */
  readonly skillsDir: string
  /** The files the deck gives and the skill folder of the IDE lacks. */
  readonly missing: readonly string[]
  /** The files that hold another text than rizzler would write. */
  readonly outdated: readonly string[]
  /** The files of the skills the deck no longer gives that rizzler recorded. */
  readonly stale: readonly string[]
  /** The skill files of the tool that still lie in the skill folder of the IDE. */
  readonly leftOver: readonly string[]
  /** Untracked non-generated leftover skill files preserved from automatic deletion. */
  readonly manualLeftOver: readonly string[]
  /** The rizzplays of the tool that the store lacks or that hold another text. */
  readonly rizzplays: readonly RizzplayDrift[]
}

/** What the check of the installed skills of a tool found. */
export interface ToolCheckReport {
  /** The name of the tool the report belongs to. */
  readonly tool: string
  /** Whether every IDE of the machine holds the skills of the tool in step with the deck. */
  readonly upToDate: boolean
  /** The IDEs of the machine the check looked at. */
  readonly ides: readonly ToolCheckIdeReport[]
  /** The files the deck gives and the machine lacks. */
  readonly missing: readonly string[]
  /** The files that hold another text than rizzler would write. */
  readonly outdated: readonly string[]
  /** The files of the skills the deck no longer gives. */
  readonly stale: readonly string[]
  /** The skill files of the tool that still lie in a skill folder of the machine. */
  readonly leftOver: readonly string[]
  /** Untracked non-generated leftover skill files that init/update will not delete automatically. */
  readonly manualLeftOver: readonly string[]
  /** The rizzplays of the tool that the store lacks or that hold another text. */
  readonly rizzplays: readonly RizzplayDrift[]
  /**
   * The files the entry of the tool records as written (`nativeSkills`) that are not on the
   * machine: the record of the registry no longer tells the truth about the skill folders. The
   * finding belongs to the tool and not to one IDE, because a recorded file may lie outside the
   * skill folder of every IDE the check sees (a folder reached through a symlink, an IDE removed).
   */
  readonly recordedMissing: readonly string[]
}

/** Everything a check of the installed skills of a tool reads. */
export interface ToolCheckInput {
  /** The name of the tool whose installed skills are checked. */
  readonly tool: string
  /** The deck of the tool; without one the deck of the entry of the tool is loaded. */
  readonly deck?: Rizzdeck
  /** The folder of the rizzdeck of the tool; the entry of the tool names it when it is not given. */
  readonly deckFolder?: string
  /** The config files of the tool; the entry of the tool names them when they are not given. */
  readonly configFiles?: readonly string[]
  /** The IDEs that are checked; without them the IDEs installed on the machine. */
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
}

/**
 * The drift of one rizzplay of the store.
 *
 * A file that is not there is missing. A file that is there is what rizzler would write when its
 * text and the hash of its inputs are the ones of this compilation: the file of another text or
 * of another hash is outdated.
 */
function rizzplayDrift(
  env: NodeJS.ProcessEnv,
  tool: string,
  surface: RizzplaySurface,
  deck: Rizzdeck,
  config: Record<string, unknown>,
  tools: Record<string, unknown>,
  hash: string,
): RizzplayDrift | undefined {
  const path = rizzplayPath(env, tool, surface)
  const stored = readStoredRizzplay(path)
  if (stored === undefined) return { path, state: "missing" }
  const payload = compileRizzplay(deck, {
    config,
    tools,
    target: surface === "any" ? {} : { surface },
  })
  if (stored.inputHash !== hash || canonicalJson(stored.rizzplay) !== canonicalJson(payload)) {
    return { path, state: "outdated" }
  }
  return undefined
}
/** The rizzplays of the tool, without the same file twice. */
function uniqueRizzplays(drifts: readonly RizzplayDrift[]): RizzplayDrift[] {
  const seen = new Set<string>()
  const unique: RizzplayDrift[] = []
  for (const drift of drifts) {
    if (seen.has(drift.path)) continue
    seen.add(drift.path)
    unique.push(drift)
  }
  return unique
}

/**
 * Check the installed skills of a tool against its deck, for every IDE of the machine.
 *
 * An IDE that came to the machine after the installation of the tool is checked like every other
 * IDE: the skill files it lacks are named.
 */
export function checkToolSkills(input: ToolCheckInput): ToolCheckReport {
  const env = input.env ?? process.env
  const registryPath = cmoniqToolsPath(env)
  const registry = readCmoniqToolsRegistry(registryPath)
  const entry = registry.tools[input.tool]
  const deckFolder = input.deckFolder ?? deckOf(entry)
  if (entry === undefined && deckFolder === undefined) {
    const known = Object.keys(registry.tools).sort()
    throw new Error(
      `the tool "${input.tool}" is not registered in ${registryPath}. ` +
        (known.length > 0 ? `Registered tools: ${known.join(", ")}.` : "No tools are registered yet."),
    )
  }
  if (deckFolder === undefined) {
    throw new Error(`the tool "${input.tool}" has no rizzdeck: there are no skills to check.`)
  }
  const deck = input.deck ?? loadRizzdeck(deckFolder)
  const configFiles = [...(input.configFiles ?? configFilesOf(entry))]
  const presentConfigFiles = configFiles.filter((file) => existsSync(file))
  const ides = input.ides ?? detectEnabledIdes(env, input.tool)
  const tools = input.tools ?? registry.tools
  // The rizzplay of the store is compiled against the reduced tools of the machine, so that a
  // tool that changes its version does not recompile the prompts of every other tool.
  const rizzplayTools = reducedTools(registry)
  const recorded = nativeSkillsOf(entry)
  const config = input.config ?? resolveRizzdeckConfig(deck, presentConfigFiles)
  const hash = rizzplayInputHashOf(deckFolder, presentConfigFiles, registry)
  const surfaces: readonly RizzplaySurface[] = rizzdeckUsesTargetSurface(deck) ? ["tools+cli", "cli"] : ["any"]

  const reports: ToolCheckIdeReport[] = []
  for (const ide of ides) {
    const skillsDir = skillAreaDir(ide, env)
    const delivered = rizzstructionsDelivers(entry, registry, ide, env, input.interfaceModule)
    const recordedHere = recorded.filter((path) => isInside(path, skillsDir))

    if (delivered) {
      // Rizzstructions delivers the skills of the tool to this IDE: the skill folder holds no
      // skill file of the tool, and the rizzplay of the tool belongs in the store.
      const partition = partitionDeliveredLeftOver(deck, skillsDir, recordedHere)
      const rizzplays = surfaces
        .map((surface) => rizzplayDrift(env, input.tool, surface, deck, config, rizzplayTools, hash))
        .filter((drift): drift is RizzplayDrift => drift !== undefined)
      reports.push({
        ide,
        delivered: true,
        skillsDir,
        missing: [],
        outdated: [],
        stale: [],
        leftOver: partition.all,
        manualLeftOver: partition.manual,
        rizzplays,
      })
      continue
    }

    // The tool delivers its own skills to this IDE: the skill files are the fallback.
    const context: RizzdeckContext = {
      config,
      tools,
      target: { ide, surface: sessionSurface(ide, input.tool, env) },
    }
    const planned = compileStandaloneSkills(deck, context).map((file) => ({
      path: join(skillsDir, file.path),
      content: file.content,
    }))
    const missing: string[] = []
    const outdated: string[] = []
    for (const file of planned) {
      const text = readText(file.path)
      if (text === undefined) missing.push(file.path)
      else if (text !== file.content) outdated.push(file.path)
    }
    const plannedCanonical = new Set(planned.map((file) => canonicalizePath(file.path)))
    const stale = recordedHere.filter((path) => !plannedCanonical.has(canonicalizePath(path)) && existsSync(path))
    reports.push({ ide, delivered: false, skillsDir, missing, outdated, stale, leftOver: [], manualLeftOver: [], rizzplays: [] })
  }

  const missing = reports.flatMap((report) => report.missing)
  const outdated = reports.flatMap((report) => report.outdated)
  const stale = reports.flatMap((report) => report.stale)
  const leftOver = reports.flatMap((report) => report.leftOver)
  const manualLeftOver = reports.flatMap((report) => report.manualLeftOver)
  const rizzplays = uniqueRizzplays(reports.flatMap((report) => report.rizzplays))
  const recordedMissing = recorded.filter((path) => !existsSync(path))
  return {
    tool: input.tool,
    upToDate:
      missing.length === 0 &&
      outdated.length === 0 &&
      stale.length === 0 &&
      leftOver.length === 0 &&
      rizzplays.length === 0 &&
      recordedMissing.length === 0,
    ides: reports,
    missing,
    outdated,
    stale,
    leftOver,
    manualLeftOver,
    rizzplays,
    recordedMissing,
  }
}
