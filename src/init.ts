/**
 * The init of the rizzler: the deck of the package reaches the IDEs of the machine.
 *
 * The deck is installed as the tool that it names, and the record of the tool goes into the
 * registry of the tools of the machine.
 */
import { existsSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import type { CmoniqPushFunction } from "@cmoniq/cmoniq-config"
import { DECK_FOLDER_NAME, loadRizzdeck, RIZZDECK_FILE_NAME } from "./load-rizzdeck.js"
import { pushRizzplay, type PushRizzplayOptions } from "./push-function.js"
import type { PushRizzplayReport } from "./push-report.js"
import { installToolSkills, type ToolInstallReport } from "./tool-install.js"
import { validateRizzdeck } from "./validate-rizzdeck.js"

/** The name of the tool that owns the deck of the rizzler. */
export const RIZZLER_TOOL = "rizzler"

/** The push function record for `tools.rizzler` in `cmoniq-tools.json`. */
export function rizzlerPushFunction(deckFolder: string): CmoniqPushFunction {
  return { entry: resolve(deckFolder, "../dist/src/init.js"), push: "pushRizzlerRizzplay" }
}

/** Write the rizzplay of rizzler into the store of the machine; called by `rizzstructions`. */
export function pushRizzlerRizzplay(options: PushRizzplayOptions = {}): PushRizzplayReport {
  const deckFolder = findDeckFolderOfPackage()
  return pushRizzplay({
    ...options,
    tool: RIZZLER_TOOL,
    ...(deckFolder === undefined ? {} : { deckFolder }),
  })
}

/**
 * How many folders above the module of the compiler the deck of the package may be.
 *
 * The compiled module of the package lies in `dist/src`, so the deck of the package is two
 * folders above it, and two folders of room cover a package whose code sits deeper.
 */
const DECK_SEARCH_DEPTH = 4

/** The folder of the module of the compiler: the search for the deck of the package starts here. */
const MODULE_FOLDER = dirname(fileURLToPath(import.meta.url))

/**
 * The folder of the deck that ships with the package, or undefined when the package holds none.
 *
 * The deck lives beside the code of the package, so the search walks up from the folder of the
 * module of the compiler.
 */
export function findDeckFolderOfPackage(): string | undefined {
  let folder = MODULE_FOLDER
  for (let depth = 0; depth <= DECK_SEARCH_DEPTH; depth += 1) {
    const candidate = join(folder, DECK_FOLDER_NAME)
    if (existsSync(join(candidate, RIZZDECK_FILE_NAME))) return candidate
    const parent = dirname(folder)
    if (parent === folder) return undefined
    folder = parent
  }
  return undefined
}

/** Everything the init of the rizzler reads. */
export interface RizzlerInitInput {
  /** The folder of the deck of the rizzler; `undefined` installs the deck of the package. */
  readonly deckFolder: string | undefined
  /** The environment of the machine; `undefined` reads the environment of the process. */
  readonly env: NodeJS.ProcessEnv | undefined
  /** Write nothing; the report still says what would happen. */
  readonly dryRun: boolean
}

/**
 * Install the skills of the rizzler into the IDEs of the machine.
 *
 * The skills reach the IDEs the way the skills of every Cmoniq tool reach them: rizzstructions
 * delivers the rizzplay where it can, and the skill files are written where it cannot.
 */
export function initRizzler(input: RizzlerInitInput): ToolInstallReport {
  const env = input.env ?? process.env
  const deckFolder = input.deckFolder ?? findDeckFolderOfPackage()
  if (deckFolder === undefined) {
    throw new Error(
      [
        `ERROR: the package of the rizzler holds no rizzdeck: the search from ${MODULE_FOLDER} up to ${DECK_SEARCH_DEPTH} folders above it found no ${DECK_FOLDER_NAME}/${RIZZDECK_FILE_NAME}.`,
        `  Name the folder of a rizzdeck that is there:  rizzler init <deck> --yes`,
      ].join("\n"),
    )
  }
  const deck = loadRizzdeck(deckFolder)
  validateRizzdeck(deck)
  return installToolSkills({
    tool: deck.tool,
    deck,
    deckFolder,
    ...(deck.tool === RIZZLER_TOOL ? { pushFunction: rizzlerPushFunction(deckFolder) } : {}),
    env,
    dryRun: input.dryRun,
  })
}
