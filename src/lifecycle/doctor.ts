/**
 * The doctor of the rizzler: is the machine in step with the rizzler that is installed on it?
 *
 * The doctor answers with one check per thing that the init of the rizzler puts on the machine:
 * the skills of the rizzdeck of the rizzler in the skill folders of the IDEs of the machine, and
 * the entry of the rizzler in the list of the Cmoniq tools. It answers with one check more for
 * every Cmoniq tool of the machine: the version of its running service and the answer of its IDE
 * hook.
 *
 * The check of the skills is the check of the installed skills of a tool - the same check that
 * `rizzler check-tool <tool>` runs - so that the doctor and the check of a tool never disagree
 * about the state of the machine. Every check that fails names the command that repairs it.
 *
 * The questions the doctor asks the tools of the machine live in `doctor-tools.ts`.
 */
import {
  cmoniqToolsPath,
  readCmoniqToolsRegistry,
  readConnectionData,
  readMapExtension,
  type CmoniqToolEntry,
  type CmoniqToolsRegistry,
} from "@cmoniq/cmoniq-config"
import { inspectDoctorConnections, type DoctorConnectionsReport } from "@cmoniq/cmoniq-map"
import { findDeckFolderOfPackage, RIZZLER_TOOL } from "../init.js"
import { formatToolSkillDrift, skillDriftRemediation } from "../skills-report.js"
import { checkToolSkills, type ToolCheckReport } from "../tool-check.js"
import { deckOf } from "../tool-record.js"
import { askIdeHook, askServiceVersion, installedVersionOf } from "./doctor-tools.js"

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
  /** Map connection results owned by rizzler doctor (SRQ-HRN-147). */
  readonly connections: DoctorConnectionsReport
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
  const drift = formatToolSkillDrift(report)
  const refreshCommand = installed ? "rizzler update" : "rizzler init --yes"
  return {
    name: "skills",
    ok: false,
    detail: drift.length > 0 ? drift.join(", ") : "the skills of the rizzler are not in step with the machine",
    remediation: skillDriftRemediation(report, refreshCommand),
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
 * The checks of the running services of the Cmoniq tools of the machine.
 *
 * A service that answers with a version that differs from the version of the installed package of
 * its tool runs a build that the machine no longer holds, and the tool is repaired by the update
 * of the tool. A service that answers without a version tells nothing to compare: the check says
 * so instead of failing on a difference it cannot see.
 */
function checkServiceVersions(registry: CmoniqToolsRegistry): RizzlerDoctorCheck[] {
  const checks: RizzlerDoctorCheck[] = []
  for (const [tool, entry] of Object.entries(registry.tools)) {
    if (entry.service === undefined) continue
    const name = `service:${tool}`
    const installed = installedVersionOf(entry)
    const healthUrl = entry.service.healthUrl.trim()
    if (healthUrl.length === 0) continue
    const answer = askServiceVersion(healthUrl)
    if (answer.version === undefined) {
      checks.push({
        name,
        ok: true,
        detail: `the service of ${tool} tells no version (${answer.reason ?? "unknown reason"}), so the doctor cannot compare it with the installed version ${installed ?? "it cannot read"}`,
      })
      continue
    }
    const reported = answer.version
    if (installed === undefined) {
      checks.push({
        name,
        ok: true,
        detail: `the service of ${tool} runs version ${reported}, and the installed version of ${tool} is unknown`,
      })
      continue
    }
    if (reported === installed) {
      checks.push({ name, ok: true, detail: `the service of ${tool} runs the installed version ${installed}` })
      continue
    }
    checks.push({
      name,
      ok: false,
      detail: `the service of ${tool} runs version ${reported}, the installed ${tool} is version ${installed}`,
      remediation: `update ${tool} and restart its service`,
    })
  }
  return checks
}

/**
 * The checks of the IDE hooks of the Cmoniq tools of the machine.
 *
 * A hook that is registered but gives no answer reaches no session of an IDE, and the tool is
 * repaired by the update of the tool. The wait for the answer of a hook is the wait of the doctor
 * for an answer of the machine.
 */
function checkIdeHookAnswers(registry: CmoniqToolsRegistry): RizzlerDoctorCheck[] {
  const checks: RizzlerDoctorCheck[] = []
  for (const [tool, entry] of Object.entries(registry.tools)) {
    const hooks = Array.isArray(entry.ideHooks) ? entry.ideHooks : []
    for (const hook of hooks) {
      const id = hook.id ?? `${tool}:${hook.create}`
      const name = `ide hook:${id}`
      const answer = askIdeHook(hook)
      if (answer.ok) {
        checks.push({ name, ok: true, detail: `the IDE hook ${id} answers` })
        continue
      }
      checks.push({
        name,
        ok: false,
        detail: `the IDE hook ${id} gives no answer: ${answer.reason ?? "unknown reason"}`,
        remediation: `update ${tool}`,
      })
    }
  }
  return checks
}

/**
 * Examine the machine and tell whether the rizzler is in step with it.
 *
 * The doctor writes nothing: it reads the machine and answers what is ready and what is missing.
 */
export function doctorRizzler(input: RizzlerDoctorInput = {}): RizzlerDoctorReport {
  const env = input.env ?? process.env
  const found = findEntry(env)
  let registry: CmoniqToolsRegistry = { version: 1, tools: {} }
  try {
    registry = readCmoniqToolsRegistry(cmoniqToolsPath(env))
  } catch {
    // The check of the registry names the refusal; the checks of the tools of the machine find no
    // tool to look at.
  }
  const checks = [
    checkSkills(env, findDeckFolderOfPackage(), found.entry !== undefined),
    checkRegistry(env, found),
    ...checkServiceVersions(registry),
    ...checkIdeHookAnswers(registry),
  ]

  const connections = inspectDoctorConnections(
    RIZZLER_TOOL,
    () => readConnectionData(env),
    () => readMapExtension(env),
  )
  return { ok: checks.every((check) => check.ok), checks, connections }
}
