/**
 * The context a rizzdeck is compiled against: the config of the tool, the tools of the machine
 * and the target the session runs in.
 *
 * The context is the only input a predicate reads, so a compilation depends on nothing else:
 * the same deck and the same context always compile to the same result.
 */
import { cmoniqToolsPath, readCmoniqToolsRegistry, readMergedJsonConfigs } from "@cmoniq/cmoniq-config"
import type { AgenticIde } from "@cmoniq/cmoniq-ide-adapter"
import type { Rizzdeck } from "./types.js"

/** The surfaces a tool offers: the tools and the command line, or the command line alone. */
export type RizzdeckSurface = "tools+cli" | "cli"

/** The target the session runs in: the surface of the tool and the IDE. */
export interface RizzdeckTarget {
  readonly surface?: RizzdeckSurface
  readonly ide?: AgenticIde
}

/** Everything a predicate of a rizzdeck can read. */
export interface RizzdeckContext {
  /** The config of the tool: the defaults of the deck with the config files of the tool on top. */
  readonly config?: Record<string, unknown>
  /** The tools of the machine, by the name of the tool. */
  readonly tools?: Record<string, unknown>
  /** The target the session runs in. */
  readonly target?: RizzdeckTarget
}

/**
 * The parts of the context a path may name.
 *
 * Every root is a part of the context itself, so the name of a root is the name of the part the
 * path starts at.
 */
const CONTEXT_ROOTS = ["config", "tools", "target"] as const satisfies readonly (keyof RizzdeckContext)[]

/**
 * Read the value of a path of the context.
 *
 * The path is dotted and starts at one of the roots of the context. A path that leads to
 * a value the machine does not have is not an error: it reads as "not there", because a
 * condition may ask about such a value. A path that starts at another root is a broken path of
 * a broken deck, and it is refused by name.
 */
export function resolveContextPath(context: RizzdeckContext, path: string): unknown {
  const parts = path.split(".").filter((part) => part.length > 0)
  if (parts.length === 0) {
    throw new Error(
      `the context path "${path}" names no root - the roots of the context are ${CONTEXT_ROOTS.join(", ")}.`,
    )
  }
  const root = parts[0]
  const known = CONTEXT_ROOTS.find((candidate) => candidate === root)
  if (known === undefined) {
    throw new Error(
      `the context path "${path}" names the unknown root "${root}" - the roots of the context are ${CONTEXT_ROOTS.join(", ")}.`,
    )
  }

  let current: unknown = context[known]
  for (const part of parts.slice(1)) {
    if (typeof current !== "object" || current === null || Array.isArray(current)) return undefined
    current = (current as Record<string, unknown>)[part]
    if (current === undefined) return undefined
  }
  return current
}

/**
 * The config of a tool: the defaults of the deck with the config files of the tool on top.
 *
 * The defaults of the deck are the floor and the files of the tool are the change of the user,
 * so the file wins over the default - the merge of the config layer of the cmoniq tools.
 */
export function resolveRizzdeckConfig(deck: Rizzdeck, configFiles: readonly string[] = []): Record<string, unknown> {
  return readMergedJsonConfigs(configFiles, deck.configDefaults ?? {})
}

/** The parts a caller can give when it asks for the context of a compilation. */
export interface RizzdeckContextOptions {
  /** The config files of the tool, read over the defaults of the deck. */
  readonly configFiles?: readonly string[]
  /** The tools of the machine; without them the registry of the machine is read. */
  readonly tools?: Record<string, unknown>
  /** The target the session runs in. */
  readonly target?: RizzdeckTarget
  /** The registry of the tools, when the tools are not given. */
  readonly registryPath?: string
}

/**
 * The context of a compilation: the merged config, the tools and the target.
 *
 * The tools of the machine are read from the registry unless the caller brings them, so that a
 * caller with a context of its own never depends on the machine it runs on.
 */
export function resolveRizzdeckContext(deck: Rizzdeck, options: RizzdeckContextOptions = {}): RizzdeckContext {
  const registryPath = options.registryPath ?? cmoniqToolsPath()
  const tools = options.tools ?? { ...readCmoniqToolsRegistry(registryPath).tools }
  return {
    config: resolveRizzdeckConfig(deck, options.configFiles),
    tools,
    target: options.target ?? {},
  }
}
