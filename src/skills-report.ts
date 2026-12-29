/**
 * The report of the skills of a tool, in words.
 *
 * The command line shows what a command did: the files it wrote, the files that were already
 * in step, the files it kept and the files it removed. A run that wrote nothing says what it
 * would do - a report that names a file as written when nothing was written is a report that
 * lies.
 */
import type { ToolCheckReport } from "./tool-check.js"

/**
 * The report of the skills of a tool, as the command line prints it.
 *
 * The subject names the skills the report is about: the deck of a tool, or the rizzler itself.
 * A dry run says what it would write and what it would remove; a run that wrote says what it
 * wrote and what it removed.
 */
export function skillsReport(
  subject: string,
  written: readonly string[],
  unchanged: number,
  kept: number,
  removed: readonly string[],
  dryRun: boolean,
): string {
  const lines = [
    `${subject}: ${written.length} ${dryRun ? "to write" : "written"}, ${unchanged} in step, ` +
      `${kept} kept, ${removed.length} ${dryRun ? "to remove" : "removed"}.\n`,
  ]
  for (const path of written) lines.push(`  ${dryRun ? "would write" : "written"}: ${path}\n`)
  for (const path of removed) lines.push(`  ${dryRun ? "would remove" : "removed"}: ${path}\n`)
  return lines.join("")
}

/** Format every drift category of a `ToolCheckReport` into human-readable items. */
export function formatToolSkillDrift(report: ToolCheckReport): string[] {
  return [
    ...report.missing.map((path) => `missing ${path}`),
    ...report.outdated.map((path) => `outdated ${path}`),
    ...report.stale.map((path) => `stale ${path}`),
    ...report.leftOver.map((path) => `left over ${path}`),
    ...report.rizzplays.map((drift) => `rizzplay ${drift.state} ${drift.path}`),
    ...report.recordedMissing.map((path) => `recorded, missing ${path}`),
  ]
}

/** Format non-zero category counts of a `ToolCheckReport` (never empty when `upToDate === false`). */
export function formatToolSkillDriftSummary(report: ToolCheckReport): string[] {
  const counts: string[] = []
  if (report.missing.length > 0) counts.push(`${report.missing.length} missing`)
  if (report.outdated.length > 0) counts.push(`${report.outdated.length} outdated`)
  if (report.stale.length > 0) counts.push(`${report.stale.length} stale`)
  if (report.leftOver.length > 0) counts.push(`${report.leftOver.length} left over`)
  if (report.rizzplays.length > 0) counts.push(`${report.rizzplays.length} rizzplay(s) out of step`)
  if (report.recordedMissing.length > 0) counts.push(`${report.recordedMissing.length} recorded missing`)
  return counts
}

/**
 * Produce an accurate, non-looping remediation command for a failing `ToolCheckReport`.
 *
 * When untracked non-generated leftover skill files exist, `init`/`update` intentionally preserves
 * them; name those files directly instead of sending the developer into an infinite `init`/`update`
 * remediation loop.
 */
export function skillDriftRemediation(report: ToolCheckReport, refreshCommand: string): string {
  const manual = report.manualLeftOver
  if (manual.length === 0) return refreshCommand
  const autoFixableLeftOver = report.leftOver.length > manual.length
  const hasAutoFixableDrift =
    report.missing.length > 0 ||
    report.outdated.length > 0 ||
    report.stale.length > 0 ||
    report.rizzplays.length > 0 ||
    report.recordedMissing.length > 0 ||
    autoFixableLeftOver
  const manualStep = `remove or rename untracked skill file(s): ${manual.join(", ")}`
  return hasAutoFixableDrift ? `${refreshCommand} and ${manualStep}` : manualStep
}
