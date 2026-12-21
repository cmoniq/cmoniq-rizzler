/**
 * The refusals of the library.
 *
 * A refusal names the cause with the values it was given, the nearest match when the program
 * knows one, and the way out - the reader of a refusal is usually an agent that has to act on
 * it literally.
 */

/** One problem of a rizzdeck: the cause, the nearest match and the way out. */
export interface RizzdeckProblem {
  /** What is wrong, with the value that is wrong. */
  readonly cause: string
  /** What exists instead, when the program knows it. */
  readonly nearest?: string
  /** The way out: what to change to make the rizzdeck right. */
  readonly wayOut: string
}

/** The refusal of a rizzdeck that does not hold together. */
export class RizzdeckValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "RizzdeckValidationError"
  }
}

/** The name of a rizzdeck in a message: its file, or the deck itself when it has none. */
function rizzdeckName(source: string): string {
  return source.length > 0 ? source : "the rizzdeck"
}

/**
 * The message of a refusal that names the problems of a rizzdeck.
 *
 * Every problem carries its own cause and its own way out, so that one reading of the message
 * is enough to fix the deck.
 */
export function formatRizzdeckProblems(source: string, problems: readonly RizzdeckProblem[]): string {
  const name = rizzdeckName(source)
  const head =
    problems.length === 1
      ? `REFUSED: ${name} holds one problem.`
      : `REFUSED: ${name} holds ${problems.length} problems.`
  const body = problems
    .map((problem, index) => {
      const lines = [`  ${index + 1}. ${problem.cause}`]
      if (problem.nearest !== undefined && problem.nearest.length > 0) lines.push(`     Nearest: ${problem.nearest}`)
      lines.push(`     Fix: ${problem.wayOut}`)
      return lines.join("\n")
    })
    .join("\n")
  const wayOut =
    source.length === 0
      ? "    rizzler validate <deck>"
      : `    rizzler validate ${source.includes(" ") ? `"${source}"` : source}`
  return `${head}\n${body}\n  Fix the problems above and validate the rizzdeck again:\n${wayOut}`
}
