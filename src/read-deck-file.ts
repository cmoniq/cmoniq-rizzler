/**
 * The reading of a file of a rizzdeck.
 *
 * The loader skips a file that is not there and the validation refuses the deck that names it,
 * so a file that is missing here is a deck that does not hold together: the compilation refuses
 * it instead of writing an empty block in its place.
 */
import { formatRizzdeckProblems, RizzdeckValidationError } from "./errors.js"
import type { Rizzdeck } from "./types.js"

/** The text of a file of the deck: a file the deck does not hold is a refusal, not an empty text. */
export function readDeckFile(deck: Rizzdeck, name: string): string {
  if (!Object.hasOwn(deck.files, name)) {
    const names = Object.keys(deck.files)
    throw new RizzdeckValidationError(
      formatRizzdeckProblems(deck.source, [
        {
          cause: `the rizzdeck names the file "${name}", and the rizzdeck holds no such file.`,
          nearest:
            names.length > 0 ? `The files the rizzdeck holds: ${names.join(", ")}.` : "The rizzdeck holds no file at all.",
          wayOut: `Add the file ${name} to the rizzdeck, or change the file that names it.`,
        },
      ]),
    )
  }
  return deck.files[name]
}
