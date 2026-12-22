/**
 * The report of the skills of a tool, in words.
 *
 * The command line shows what a command did: the files it wrote, the files that were already
 * in step, the files it kept and the files it removed. A run that wrote nothing says what it
 * would do - a report that names a file as written when nothing was written is a report that
 * lies.
 */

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
