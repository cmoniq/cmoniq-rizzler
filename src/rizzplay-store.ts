/**
 * The store of the compiled rizzplays.
 *
 * A rizzplay is written once and read by everybody: the file is the compiled prompts of a tool,
 * and nobody edits it. The store keeps one file per tool and per surface, so that a deck that
 * reads the surface of the session has one rizzplay for the tools and one for the command line.
 *
 * The store belongs to rizzler, because rizzler writes it: the tool that compiles the rizzplay
 * of a tool asks rizzler to do it, and `rizzstructions` reads what rizzler wrote.
 */
import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs"
import { join } from "node:path"
import { writeJsonConfigAtomic, xdgConfigHome, type CmoniqToolsRegistry } from "@cmoniq/cmoniq-config"
import { connectTo } from "@cmoniq/cmoniq-logging"
import { compileRizzplay, type Rizzplay } from "./compile-rizzplay.js"
import { resolveRizzdeckConfig } from "./context.js"
import { inputHashOf } from "./input-hash.js"
import { rizzdeckUsesTargetSurface } from "./target-surface.js"
import type { Rizzdeck } from "./types.js"

/**
 * The surface a rizzplay serves.
 *
 * `tools+cli` and `cli` are the surfaces of a session; `any` is the surface of a deck that
 * reads neither the surface nor the IDE: its prompts are the same everywhere, and one file
 * serves both.
 */
export type RizzplaySurface = "tools+cli" | "cli" | "any"

/** The suffix of a surface in the name of a file: the sign of the surface is a dash. */
const SURFACE_SUFFIX: Record<RizzplaySurface, string> = {
  any: "",
  "tools+cli": ".tools-cli",
  cli: ".cli",
}

/** Every surface a rizzplay can serve. */
export const RIZZPLAY_SURFACES: readonly RizzplaySurface[] = ["any", "tools+cli", "cli"]

/** One stored rizzplay: the file of a tool and a surface. */
export interface StoredRizzplay {
  /** The name of the tool the rizzplay belongs to. */
  readonly tool: string
  /** The surface the rizzplay serves. */
  readonly surface: RizzplaySurface
  /** The hash of the inputs of the compilation. */
  readonly inputHash: string
  /** When the rizzplay was compiled. */
  readonly compiledAt: string
  /** The compiled prompts of the tool. */
  readonly rizzplay: Rizzplay
}

/**
 * The folder that holds the compiled rizzplays of the machine.
 *
 * The folder is the playbook folder of rizzstructions with `.generated` under it: the store
 * holds generated files, and a playbook of the user holds the files of the user.
 */
export function rizzplayStoreDir(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env.RIZZSTRUCTIONS_CONFIG_DIR?.trim()
  const base = explicit !== undefined && explicit.length > 0 ? explicit : join(xdgConfigHome(env), "rizzstructions")
  return join(base, ".generated", "rizzplays")
}

/** The name of the file of a tool and a surface. */
export function rizzplayFileName(tool: string, surface: RizzplaySurface): string {
  return `${tool}${SURFACE_SUFFIX[surface]}.json`
}

/** The file of a tool and a surface in the store of the machine. */
export function rizzplayPath(env: NodeJS.ProcessEnv, tool: string, surface: RizzplaySurface): string {
  return join(rizzplayStoreDir(env), rizzplayFileName(tool, surface))
}

/**
 * The stored rizzplay of a file.
 *
 * A file that is not there or that cannot be read holds no rizzplay: the compilation reads the
 * file it would write, and a file it cannot read is a file it writes again.
 */
export function readStoredRizzplay(path: string): StoredRizzplay | undefined {
  if (!existsSync(path)) return undefined
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Partial<StoredRizzplay>
    if (typeof parsed?.inputHash !== "string") return undefined
    if (typeof parsed?.tool !== "string") return undefined
    return parsed as StoredRizzplay
  } catch {
    return undefined
  }
}

/** Write the rizzplay of a tool and a surface into the store of the machine. */
export function writeStoredRizzplay(path: string, stored: StoredRizzplay): string {
  connectTo("rizzstructions", "file")
  return writeJsonConfigAtomic(path, stored)
}

/** The files of the store of the machine. */
export function listRizzplayFiles(env: NodeJS.ProcessEnv = process.env): string[] {
  const dir = rizzplayStoreDir(env)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => join(dir, name))
}

/** Take a file out of the store of the machine. */
export function removeRizzplayFile(path: string): void {
  rmSync(path, { force: true })
}

/** The files of a tool in the store of the machine. */
export function filesOfTool(env: NodeJS.ProcessEnv, tool: string): string[] {
  const dir = rizzplayStoreDir(env)
  const files = listRizzplayFiles(env)
  return RIZZPLAY_SURFACES.map((surface) => join(dir, rizzplayFileName(tool, surface))).filter((path) =>
    files.includes(path),
  )
}

/** The tools that have a rizzplay in the store of the machine. */
export function toolNames(env: NodeJS.ProcessEnv): string[] {
  const names = new Set<string>()
  for (const path of listRizzplayFiles(env)) {
    const stored = readStoredRizzplay(path)
    if (stored) names.add(stored.tool)
  }
  return [...names].sort()
}

/** The surfaces the files of a tool hold. */
export function surfacesOf(files: readonly string[]): string[] {
  return files.flatMap((path) => {
    const stored = readStoredRizzplay(path)
    return stored ? [stored.surface] : []
  })
}

/**
 * The file of a surface.
 *
 * The file of the surface that is named wins; a tool whose deck reads no surface has one file
 * that serves every surface, and it serves the surface that is asked for.
 */
export function pickSurface(files: readonly string[], surface: RizzplaySurface): string | undefined {
  const exact = files.find((path) => readStoredRizzplay(path)?.surface === surface)
  if (exact !== undefined) return exact
  return files.find((path) => readStoredRizzplay(path)?.surface === "any")
}

/** The tools of the registry with their enabled flag: the only part a prompt may read. */
export function reducedTools(registry: CmoniqToolsRegistry): Record<string, { readonly enabled: boolean }> {
  const tools: Record<string, { enabled: boolean }> = {}
  for (const [name, entry] of Object.entries(registry.tools)) {
    tools[name] = { enabled: entry.enabled !== false }
  }
  return tools
}

/**
 * The hash of the inputs of the rizzplays of a tool.
 *
 * The hash is the hash of the deck folder, of the config files and of the tools of the machine -
 * the same hash that goes into the file of the store, so that a reader of the store and the
 * writer of the store tell the same file in step. A config the tool brings is not hashed: a
 * reader such as rizzstructions does not know it, and the files the config is read from are
 * the config files of the tool.
 */
export function rizzplayInputHashOf(
  deckFolder: string,
  configFiles: readonly string[],
  registry: CmoniqToolsRegistry,
): string {
  return inputHashOf(deckFolder, configFiles, reducedTools(registry))
}

/** What a write of the rizzplays of a tool did. */
export interface RizzplayWriteReport {
  /** The files of the store that hold the rizzplay of the tool. */
  readonly files: readonly string[]
  /** The files of the store that were written. */
  readonly written: readonly string[]
  /** The files of the store that were in step and were left as they were. */
  readonly unchanged: readonly string[]
  /** The hash of the inputs of the compilation. */
  readonly inputHash: string
  /** Whether the deck was compiled again. */
  readonly compiled: boolean
}

/**
 * Write the rizzplays of a tool into the store of the machine.
 *
 * The store holds one file per surface of the deck: a deck that reads the surface of the session
 * has one file for the tools and one for the command line. The hash of the inputs of the
 * compilation goes into every file, so that a reader can tell whether the file is in step.
 *
 * A file that is in step is left as it is when `onlyWhenChanged` holds: the deck of the tool is
 * not compiled again, and the file keeps the moment it was compiled.
 */
function writeRizzplays(
  tool: string,
  deck: Rizzdeck,
  deckFolder: string,
  configFiles: readonly string[],
  registry: CmoniqToolsRegistry,
  env: NodeJS.ProcessEnv,
  dryRun: boolean,
  onlyWhenChanged: boolean,
  config: Record<string, unknown>,
): RizzplayWriteReport {
  const tools = reducedTools(registry)
  const hash = inputHashOf(deckFolder, configFiles, tools)
  const surfaces: RizzplaySurface[] = rizzdeckUsesTargetSurface(deck) ? ["tools+cli", "cli"] : ["any"]
  const files: string[] = []
  const written: string[] = []
  const unchanged: string[] = []
  let compiled = false
  for (const surface of surfaces) {
    const path = rizzplayPath(env, tool, surface)
    files.push(path)
    const stored = readStoredRizzplay(path)
    if (onlyWhenChanged && stored !== undefined && stored.inputHash === hash) {
      unchanged.push(path)
      continue
    }
    if (!dryRun) {
      writeStoredRizzplay(path, {
        tool,
        surface,
        inputHash: hash,
        compiledAt: new Date().toISOString(),
        rizzplay: compileRizzplay(deck, {
          config,
          tools,
          target: surface === "any" ? {} : { surface },
        }),
      })
      compiled = true
    }
    written.push(path)
  }
  return { files, written, unchanged, inputHash: hash, compiled }
}

/**
 * Write the rizzplay of a tool into the store of the machine.
 *
 * Every file of the tool is written, whether it is in step or not: the installation of a tool
 * puts its rizzplay into the store.
 */
export function writeRizzplaysOfTool(
  tool: string,
  deck: Rizzdeck,
  deckFolder: string,
  configFiles: readonly string[],
  registry: CmoniqToolsRegistry,
  env: NodeJS.ProcessEnv = process.env,
  dryRun = false,
  config?: Record<string, unknown>,
): string[] {
  const effective = config ?? resolveRizzdeckConfig(deck, configFiles)
  return [...writeRizzplays(tool, deck, deckFolder, configFiles, registry, env, dryRun, false, effective).files]
}

/**
 * Push the rizzplay of a tool into the store of the machine.
 *
 * A file that is missing or whose hash of the inputs no longer holds is compiled again and
 * written; a file that is in step is left as it is, and the deck of the tool is not compiled.
 * The report says what was written and what was left alone.
 */
export function pushRizzplaysOfTool(
  tool: string,
  deck: Rizzdeck,
  deckFolder: string,
  configFiles: readonly string[],
  registry: CmoniqToolsRegistry,
  env: NodeJS.ProcessEnv = process.env,
  dryRun = false,
  config?: Record<string, unknown>,
): RizzplayWriteReport {
  const effective = config ?? resolveRizzdeckConfig(deck, configFiles)
  return writeRizzplays(tool, deck, deckFolder, configFiles, registry, env, dryRun, true, effective)
}
