/**
 * The uninstall of the rizzler from the machine.
 *
 * The uninstall removes exactly what the init of the rizzler puts on the machine: the skill files
 * of the rizzdeck of the rizzler in the skill folders of the IDEs of the machine, the rizzplay of
 * the rizzler in the store of rizzstructions, the record of the rizzler in the list of the Cmoniq
 * tools and the entry of the rizzler in that list.
 *
 * The removal of the files is the removal of the installed skills of a tool - the same logic that
 * `rizzler remove <deck> --target <dir>` runs - so that the uninstall takes away the files that
 * rizzler wrote and nothing else: a file of another tool in the same folder stays where it is.
 */
import { cmoniqToolsPath, removeCmoniqToolEntry } from "@cmoniq/cmoniq-config"
import { RIZZLER_TOOL } from "../init.js"
import { removeToolSkills } from "../tool-install.js"

/** Everything the uninstall of the rizzler reads. */
export interface RizzlerUninstallInput {
  /** The environment of the machine; the environment of the process when it is not given. */
  readonly env?: NodeJS.ProcessEnv
  /** Write nothing; the report still says what would go away. */
  readonly dryRun?: boolean
}

/** What the uninstall of the rizzler did. */
export interface RizzlerUninstallReport {
  /** Whether the uninstall did what it was asked to do. */
  readonly ok: boolean
  /** The name of the tool that was uninstalled. */
  readonly tool: string
  /** The files that were removed: the skill files and the rizzplays of the rizzler. */
  readonly removed: readonly string[]
  /** The files that were not there. */
  readonly absent: readonly string[]
  /** Whether the rizzler left the list of the Cmoniq tools. */
  readonly registryRemoved: boolean
  /** Whether a running background service of the rizzler was stopped. */
  readonly serviceStopped: boolean
  /** Whether the uninstall wrote nothing. */
  readonly dryRun: boolean
}

/**
 * Take the rizzler off the machine.
 *
 * The files that rizzler wrote are removed and the rizzler leaves the list of the Cmoniq tools:
 * a machine without the rizzler does not name it.
 */
export function uninstallRizzler(input: RizzlerUninstallInput = {}): RizzlerUninstallReport {
  const env = input.env ?? process.env
  const report = removeToolSkills({ tool: RIZZLER_TOOL, env, dryRun: input.dryRun })
  const registryRemoved = input.dryRun ? false : removeCmoniqToolEntry(cmoniqToolsPath(env), RIZZLER_TOOL)
  return {
    ok: true,
    tool: report.tool,
    removed: report.removed,
    absent: report.absent,
    registryRemoved,
    serviceStopped: report.serviceStopped,
    dryRun: input.dryRun === true,
  }
}
