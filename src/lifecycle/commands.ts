/**
 * The commands of the lifecycle of the rizzler on the command line.
 *
 * The three commands - the update, the doctor and the uninstall - work on the rizzler itself:
 * they take no path of a rizzdeck, they refuse one that is given, and every refusal names the
 * verdict, the cause and the way out.
 */
import { cmoniqToolsPath } from "@cmoniq/cmoniq-config"
import {
  EXIT_FAILED,
  EXIT_OK,
  EXIT_USAGE,
  type Command,
  type ParsedArgs,
  type RizzlerIo,
} from "../commands.js"
import { skillsReport } from "../skills-report.js"
import { refuse } from "../usage.js"
import { formatDoctorConnectionLines } from "@cmoniq/cmoniq-map"
import { doctorRizzler, type RizzlerDoctorReport } from "./doctor.js"
import { uninstallRizzler } from "./uninstall.js"
import { updateRizzler } from "./update.js"

/**
 * The refusal of a command of the lifecycle of the rizzler that was given a path.
 *
 * The commands of the lifecycle work on the rizzler itself: they take no path of a rizzdeck.
 */
function refusePositional(parsed: ParsedArgs, command: Command): string | undefined {
  const given = parsed.positional[0]
  if (given === undefined) return undefined
  return refuse(
    `the command "${command}" takes no path of a rizzdeck, and it was given one: ${given}.`,
    'The command that installs a named deck is "init"; the command that checks a named deck is "check".',
    `  rizzler ${command}`,
  )
}

/**
 * Update the installation of the rizzler on the machine.
 *
 * The update re-runs what the init installs and keeps what is already in place: a machine that is
 * in step is not written at all.
 */
export function updateCommand(parsed: ParsedArgs, io: RizzlerIo): number {
  const refusal = refusePositional(parsed, "update")
  if (refusal !== undefined) {
    io.err(refusal)
    return EXIT_USAGE
  }
  const dryRun = parsed.switches.has("dry-run")
  const report = updateRizzler({ env: process.env, dryRun })
  if (parsed.switches.has("json")) {
    io.out(`${JSON.stringify({ command: "update", ...report }, null, 2)}\n`)
  } else {
    io.out(
      skillsReport(
        `the skills of the ${report.tool}`,
        report.written,
        report.unchanged.length,
        report.kept.length,
        report.removed,
        dryRun,
      ),
    )
    for (const path of report.rizzplays) {
      io.out(`  ${dryRun ? "would write rizzplay" : "rizzplay"}: ${path}\n`)
    }
  }
  return EXIT_OK
}

/**
 * Examine the machine and tell whether the rizzler is in step with it.
 *
 * The doctor writes nothing. It answers with one check per thing that the init of the rizzler
 * puts on the machine, and it names the command that repairs every check that failed.
 */
export function doctorCommand(parsed: ParsedArgs, io: RizzlerIo): number {
  const refusal = refusePositional(parsed, "doctor")
  if (refusal !== undefined) {
    io.err(refusal)
    return EXIT_USAGE
  }
  const report: RizzlerDoctorReport = doctorRizzler({ env: process.env })
  if (parsed.switches.has("json")) {
    io.out(`${JSON.stringify({ command: "doctor", ...report }, null, 2)}\n`)
    return report.ok ? EXIT_OK : EXIT_FAILED
  }
  const mapLines = formatDoctorConnectionLines(report.connections)
  if (report.ok) {
    io.out("the machine is in step with the rizzler:\n")
    for (const check of report.checks) io.out(`  ok   ${check.name}: ${check.detail}\n`)
    for (const line of mapLines) io.out(`  map  ${line}\n`)
    return EXIT_OK
  }
  const lines = ["the machine is not in step with the rizzler:"]
  for (const check of report.checks) {
    const way = check.remediation === undefined ? "" : ` - run: ${check.remediation}`
    lines.push(`  ${check.ok ? "ok  " : "FAIL"} ${check.name}: ${check.detail}${way}`)
  }
  for (const line of mapLines) lines.push(`  map  ${line}`)
  io.err(refuse(lines.join("\n")))
  return EXIT_FAILED
}

/**
 * Take the rizzler off the machine.
 *
 * The uninstall removes exactly what the init of the rizzler put on the machine: the skill files
 * of the rizzdeck of the rizzler, the rizzplay of the rizzler and the entry of the rizzler in the
 * list of the Cmoniq tools.
 */
export function uninstallCommand(parsed: ParsedArgs, io: RizzlerIo): number {
  const refusal = refusePositional(parsed, "uninstall")
  if (refusal !== undefined) {
    io.err(refusal)
    return EXIT_USAGE
  }
  const dryRun = parsed.switches.has("dry-run")
  const report = uninstallRizzler({ env: process.env, dryRun })
  const registry = cmoniqToolsPath(process.env)
  if (parsed.switches.has("json")) {
    io.out(`${JSON.stringify({ command: "uninstall", ...report, registry }, null, 2)}\n`)
  } else {
    io.out(
      `the uninstall of the ${report.tool}: ${report.removed.length} ${dryRun ? "to remove" : "removed"}, ` +
        `${report.absent.length} were not there.\n`,
    )
    for (const path of report.removed) io.out(`  ${dryRun ? "would remove" : "removed"}: ${path}\n`)
    io.out(
      dryRun
        ? `the ${report.tool} would leave the list of the Cmoniq tools: ${registry}\n`
        : `the ${report.tool} is not in the list of the Cmoniq tools any more: ${registry}\n`,
    )
  }
  return EXIT_OK
}
