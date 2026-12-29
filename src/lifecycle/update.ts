/**
 * The update of the rizzler on the machine.
 *
 * The update is the self-fill of the rizzler: the files that the init installs - the skill files
 * of the rizzdeck of the rizzler in the skill folders of the IDEs of the machine, the rizzplay of
 * the rizzler in the store of rizzstructions and the record of the rizzler in the list of the
 * Cmoniq tools - are written again where they differ and left alone where they are in step.
 *
 * A machine that is in step is not written at all: the deck is not compiled again, the rizzplay
 * that is in step keeps the moment it was compiled, and the entry of the rizzler is written only
 * when it is not in step.
 */
import { findDeckFolderOfPackage, RIZZLER_TOOL, rizzlerPushFunction } from "../init.js"
import { loadRizzdeck } from "../load-rizzdeck.js"
import { syncToolSkills } from "../tool-sync.js"
import { validateRizzdeck } from "../validate-rizzdeck.js"

/** Everything the update of the rizzler reads. */
export interface RizzlerUpdateInput {
  /** The folder of the rizzdeck of the rizzler; the deck of the package when it is not given. */
  readonly deckFolder?: string
  /** The environment of the machine; the environment of the process when it is not given. */
  readonly env?: NodeJS.ProcessEnv
  /** Write nothing; the report still says what would happen. */
  readonly dryRun?: boolean
}

/** What the update of the rizzler did. */
export interface RizzlerUpdateReport {
  /** Whether the update did what it was asked to do. */
  readonly ok: boolean
  /** The name of the tool that was updated. */
  readonly tool: string
  /** The skill files that were written. */
  readonly written: readonly string[]
  /** The skill files that were already there with the same text. */
  readonly unchanged: readonly string[]
  /** The files that were there and that rizzler did not touch: they are not the files of rizzler. */
  readonly kept: readonly string[]
  /** The skill files of the rizzler that were removed. */
  readonly removed: readonly string[]
  /** The files of the rizzplay store that hold the rizzplay of the rizzler. */
  readonly rizzplays: readonly string[]
  /** Whether the deck of the rizzler was compiled again. */
  readonly compiled: boolean
  /** Whether the update wrote nothing. */
  readonly dryRun: boolean
}

/**
 * Bring the installation of the rizzler on the machine back in step.
 *
 * The deck of the package of the rizzler is the deck that is updated: it is the deck that the
 * init installs. A package that holds no deck has nothing to update, and the update says so.
 */
export function updateRizzler(input: RizzlerUpdateInput = {}): RizzlerUpdateReport {
  const deckFolder = input.deckFolder ?? findDeckFolderOfPackage()
  if (deckFolder === undefined) {
    throw new Error(
      [
        "ERROR: the package of the rizzler holds no rizzdeck: there are no skills to update.",
        "  Name the folder of a rizzdeck that is there:  rizzler init <deck> --yes",
      ].join("\n"),
    )
  }
  const deck = loadRizzdeck(deckFolder)
  validateRizzdeck(deck)
  const report = syncToolSkills({
    tool: RIZZLER_TOOL,
    deck,
    deckFolder,
    pushFunction: rizzlerPushFunction(deckFolder),
    env: input.env,
    dryRun: input.dryRun,
  })
  return {
    ok: true,
    tool: report.tool,
    written: report.written,
    unchanged: report.unchanged,
    kept: report.kept,
    removed: report.removed,
    rizzplays: report.rizzplays,
    compiled: report.compiled,
    dryRun: report.dryRun,
  }
}
