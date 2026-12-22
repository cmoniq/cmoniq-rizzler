/**
 * The doctor of the rizzler: is the machine in step with the rizzler that is installed on it?
 *
 * The doctor answers with one check per thing that the init of the rizzler puts on the machine:
 * the skills of the rizzdeck of the rizzler in the skill folders of the IDEs of the machine, and
 * the entry of the rizzler in the list of the Cmoniq tools.
 *
 * The check of the skills is the check of the installed skills of a tool - the same check that
 * `rizzler check-tool <tool>` runs - so that the doctor and the check of a tool never disagree
 * about the state of the machine. Every check that fails names the command that repairs it.
 */
import { cmoniqToolsPath, readCmoniqToolsRegistry, type CmoniqToolEntry } from "@cmoniq/cmoniq-config"
import { findDeckFolderOfPackage, RIZZLER_TOOL } from "../init.js"
import { checkToolSkills, type ToolCheckReport } from "../tool-check.js"
import { deckOf } from "../tool-record.js"

/** One check of the doctor and what it found. */
export interface RizzlerDoctorCheck {
  /** The name of the check. */
  readonly name: string
  /** Whether the check passed. */
  readonly ok: boolean
  /** What the check found, in words. */
  readonly detail: string
  /** The command that repairs the check, when the check failed. */
  readonly remediation?: string
}

/** What the doctor found. */
export interface RizzlerDoctorReport {
  /** Whether every check passed. */
  readonly ok: boolean
  /** The checks of the doctor, in the order they ran. */
  readonly checks: readonly RizzlerDoctorCheck[]
}

/** Everything the doctor of the rizzler reads. */
export interface RizzlerDoctorInput {
  /** The environment of the machine; the environment of the process when it is not given. */
  readonly env?: NodeJS.ProcessEnv
}

/** The message of a failure, in one line. */
function causeOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

/** The drift of the skills of the rizzler, in words. */
function driftOf(report: ToolCheckReport): string[] {
  return [
    ...report.missing.map((path) => `missing ${path}`),
    ...report.outdated.map((path) => `outdated ${path}`),
    ...report.stale.map((path) => `stale ${path}`),
    ...report.leftOver.map((path) => `left over ${path}`),
    ...report.rizzplays.map((drift) => `rizzplay ${drift.state} ${drift.path}`),
    ...report.recordedMissing.map((path) => `recorded, missing ${path}`),
  ]
}

/**
 * The check of the skills of the rizzler.
 *
 * The check is the check of the installed skills of a tool, and it runs against the deck of the
 * package of the rizzler: it is the deck that the init installs. A machine where the rizzler is
 * not installed at all is repaired by the init, a machine where the rizzler is installed but out
 * of step by the update.
 */
function checkSkills(
  env: NodeJS.ProcessEnv,
  deckFolder: string | undefined,
  installed: boolean,
): RizzlerDoctorCheck {
  if (deckFolder === undefined) {
    return {
      name: "skills",
      ok: false,
      detail: "the package of the rizzler holds no rizzdeck: there are no skills to check",
      remediation: "rizzler init <deck> --yes",
    }
  }
  let report: ToolCheckReport
  try {
    report = checkToolSkills({ tool: RIZZLER_TOOL, deckFolder, env })
  } catch (cause) {
    return {
      name: "skills",
      ok: false,
      detail: `the skills of the rizzler could not be checked: ${causeOf(cause)}`,
      remediation: "rizzler init --yes",
    }
  }
  if (report.upToDate) {
    return { name: "skills", ok: true, detail: "the skills of the rizzler are in step with the machine" }
  }
  const drift = driftOf(report)
  return {
    name: "skills",
    ok: false,
    detail: drift.length > 0 ? drift.join(", ") : "the skills of the rizzler are not in step with the machine",
    remediation: installed ? "rizzler update" : "rizzler init --yes",
  }
}

/** The entry of the rizzler in the list of the Cmoniq tools, and the failure of the read. */
interface FoundEntry {
  /** The entry of the rizzler; nothing when the list does not hold the rizzler. */
  readonly entry?: CmoniqToolEntry
  /** The refusal of the list of the tools, when the list could not be read. */
  readonly failure?: string
}

/** The entry of the rizzler in the list of the Cmoniq tools of the machine. */
function findEntry(env: NodeJS.ProcessEnv): FoundEntry {
  try {
    return { entry: readCmoniqToolsRegistry(cmoniqToolsPath(env)).tools[RIZZLER_TOOL] }
  } catch (cause) {
    return { failure: causeOf(cause) }
  }
}

/** The check of the entry of the rizzler in the list of the Cmoniq tools. */
function checkRegistry(env: NodeJS.ProcessEnv, found: FoundEntry): RizzlerDoctorCheck {
  const path = cmoniqToolsPath(env)
  if (found.failure !== undefined) {
    return {
      name: "registry",
      ok: false,
      detail: `the list of the Cmoniq tools refused: ${found.failure}`,
      remediation: "rizzler init --yes",
    }
  }
  const entry = found.entry
  if (entry === undefined) {
    return {
      name: "registry",
      ok: false,
      detail: `the rizzler is not installed - it is not in the list of the Cmoniq tools (${path})`,
      remediation: "rizzler init --yes",
    }
  }
  if (deckOf(entry) === undefined) {
    return {
      name: "registry",
      ok: false,
      detail: `the entry of the rizzler in the list of the Cmoniq tools names no rizzdeck (${path})`,
      remediation: "rizzler init --yes",
    }
  }
  return { name: "registry", ok: true, detail: `the rizzler is in the list of the Cmoniq tools (${path})` }
}

/**
 * Examine the machine and tell whether the rizzler is in step with it.
 *
 * The doctor writes nothing: it reads the machine and answers what is ready and what is missing.
 */
export function doctorRizzler(input: RizzlerDoctorInput = {}): RizzlerDoctorReport {
  const env = input.env ?? process.env
  const found = findEntry(env)
  const checks = [
    checkSkills(env, findDeckFolderOfPackage(), found.entry !== undefined),
    checkRegistry(env, found),
  ]
  return { ok: checks.every((check) => check.ok), checks }
}
