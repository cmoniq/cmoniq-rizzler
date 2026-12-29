/**
 * The usage of the command line of the rizzdeck compiler.
 *
 * The usage is printed when the command line asks for it, and it is printed again in every
 * refusal: a refusal that does not name the way out is a dead end for the reader.
 */

/** The usage of the command line. */
export const RIZZLER_USAGE = [
  "Usage: rizzler <command> [options]",
  "       rizzler --help | -h | help",
  "       rizzler --version | -V",
  "",
  "Commands:",
  "  compile    Compile a rizzdeck into the skills and the rizzplay of a tool",
  "  validate   Validate a rizzdeck and name every problem it holds",
  "  run-checks Run adherence checks declared in Git-tracked rizzdecks for a placement",
  "  install    Install the skills of a rizzdeck into the skill folders",
  "  check      Check the installed skills of a rizzdeck against the deck",
  "  check-tool Check the installed skills of a tool against its deck, for every IDE",
  "  remove     Remove the installed skills of a rizzdeck",
  "  init       Install the skills of the rizzdeck of the rizzler into the IDEs of the machine",
  "            (without --yes it previews the change and writes nothing)",
  "  update     Update the skills of the rizzdeck of the rizzler in the IDEs of the machine",
  "  doctor     Check that the machine is in step with the rizzler that is installed on it",
  "  uninstall  Remove the skills of the rizzdeck of the rizzler from the IDEs of the machine",
  "",
  "Options of every command:",
  "  --help, -h                Print the usage of rizzler",
  "",
  "Options of compile:",
  "  <deck>                    The folder of the rizzdeck (default: rizzdeck)",
  "  --skills <dir>            The folder that holds the compiled skills (default: skills)",
  "  --skill <id>              One skill of the deck, the one that is written (default: all)",
  "  --rizzplay <file>         The file the compiled rizzplay is written to",
  "                           (default: rizzplay/<tool>.json)",
  "  --config <file>           A config file of the tool, read over the defaults of the deck",
  "                           (repeatable)",
  "  --check                   Write nothing and name the drift between the deck and the files",
  "  --json                    The result as JSON on stdout",
  "",
  "Options of validate:",
  "  <deck>                    The folder of the rizzdeck (default: rizzdeck)",
  "  --json                    The result as JSON on stdout",
  "",
  "Options of run-checks:",
  "  --where <placement>       Placement to run: pre-commit or land-gate (required)",
  "  --base <ref>              Base Git ref to compare against (required)",
  "  --head <ref>              Head Git ref for committed changes (omit for staged changes)",
  "  --repo <dir>              Git repository directory (default: current working directory)",
  "  --json                    The result as JSON on stdout",
  "  (Logs one cmon-logging event `rizzler.adherence_check.finished` per finished check script.)",
  "",
  "Options of install, check and remove:",
  "  <deck>                    The folder of the rizzdeck (default: rizzdeck)",
  "  --target <dir>            A skill folder the skills are written into (repeatable)",
  "  --dry-run                 Write nothing and say what would happen",
  "  --json                    The result as JSON on stdout",
  "",
  "Options of check-tool:",
  "  <tool>                    The name of the tool in the registry of the tools of the machine",
  "  --json                    The result as JSON on stdout",
  "",
  "Options of init:",
  "  <deck>                    The folder of the rizzdeck (default: the deck of the package)",
  "  --yes                     Apply changes (without --yes, init previews without writing)",
  "  --dry-run                 Write nothing and say what would happen",
  "  --json                    The result as JSON on stdout",
  "",
  "Options of update:",
  "  --dry-run                 Write nothing and say what would happen",
  "  --json                    The result as JSON on stdout",
  "",
  "Options of doctor:",
  "  --json                    The result as JSON on stdout",
  "",
  "Options of uninstall:",
  "  --dry-run                 Write nothing and say what would happen",
  "  --json                    The result as JSON on stdout",
  "",
  "The exit code is 0 when the command did what it was asked, 1 when it could not - and when the",
  "init ran without --yes - and 2 when the command line was used wrongly.",
].join("\n")

/**
 * The refusal of a command line that was used wrongly.
 *
 * The verdict comes first, the nearest match and the way out follow, and the usage closes the
 * message: a refusal that does not name the way out is a dead end for the reader.
 */
export function refuse(message: string, nearest?: string, wayOut?: string): string {
  const lines = [`REFUSED: ${message}`]
  if (nearest !== undefined) lines.push(nearest)
  if (wayOut !== undefined) lines.push(wayOut)
  lines.push("", RIZZLER_USAGE)
  return lines.join("\n")
}

/** The verdict of a message that a rule refused. */
export const VERDICT_REFUSED = "REFUSED:"

/** The verdict of a message that something broke. */
export const VERDICT_ERROR = "ERROR:"

/** The verdict of a message that warns. */
export const VERDICT_WARNING = "WARNING:"

/** The verdicts a message may already carry. */
export const VERDICTS = [VERDICT_REFUSED, VERDICT_ERROR, VERDICT_WARNING]

/**
 * A message that carries a verdict on its first line.
 *
 * The refusals of the library carry their own verdict; a failure that no refusal of the
 * library prepared gets one here, so that the reader of the message always learns first
 * whether the command did what it was asked.
 */
export function withVerdict(message: string, command: string): string {
  if (VERDICTS.some((verdict) => message.startsWith(verdict))) return message
  return `ERROR: the command "${command}" failed: ${message}`
}
