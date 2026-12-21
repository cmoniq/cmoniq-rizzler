/**
 * The validation of a rizzdeck.
 *
 * The validation names every problem of a deck at once: a missing slice file, a condition that
 * names a condition the deck does not hold, a cycle between the conditions and every shape that
 * does not fit the schema. A deck that does not hold together is refused and not compiled.
 */
import { isPlainObject } from "@cmoniq/cmoniq-config"
import { formatRizzdeckProblems, RizzdeckValidationError, type RizzdeckProblem } from "./errors.js"
import { checkPredicate, findConditionCycle } from "./validate-predicates.js"
import { checkSkills } from "./validate-skills.js"
import { checkPrompts } from "./validate-prompts.js"
import { checkText } from "./validate-checks.js"
import { RIZZDECK_SCHEMA_VERSION, type Rizzdeck } from "./types.js"

/** Check the header of the deck: the version of the schema, the tool and the version of the tool. */
function checkHeader(deck: Rizzdeck, problems: RizzdeckProblem[]): void {
  if (deck.schemaVersion !== RIZZDECK_SCHEMA_VERSION) {
    problems.push({
      cause: `the schemaVersion of the rizzdeck is ${String(deck.schemaVersion)}, and this library reads version ${RIZZDECK_SCHEMA_VERSION}.`,
      nearest: `The schema versions this library reads: ${RIZZDECK_SCHEMA_VERSION}.`,
      wayOut: `Set the schemaVersion of the rizzdeck to ${RIZZDECK_SCHEMA_VERSION}, or use a library that reads it.`,
    })
  }
  checkText(deck.tool, "the rizzdeck", "tool", problems)
  checkText(deck.version, "the rizzdeck", "version", problems)
  if (deck.configDefaults !== undefined && !isPlainObject(deck.configDefaults)) {
    problems.push({
      cause: "the configDefaults of the rizzdeck is not an object.",
      nearest: "The configDefaults of a rizzdeck is an object of config values.",
      wayOut: "Write the configDefaults of the rizzdeck as an object.",
    })
  }
}

/** Check the named conditions of the deck. */
function checkConditions(deck: Rizzdeck, problems: RizzdeckProblem[], knownConditions: readonly string[]): void {
  const conditions = deck.conditions ?? {}
  if (!isPlainObject(conditions)) {
    problems.push({
      cause: "the conditions of the rizzdeck is not an object.",
      nearest: "The conditions of a rizzdeck is an object of named conditions.",
      wayOut: "Write the conditions of the rizzdeck as an object.",
    })
    return
  }
  for (const [name, predicate] of Object.entries(conditions)) {
    problems.push(...checkPredicate(predicate, `conditions.${name}`, knownConditions).problems)
  }
}

/**
 * Check a rizzdeck and refuse every problem it holds.
 *
 * The refusal names every problem of the deck at once, so that one reading is enough to fix
 * it. A deck that holds no problem is not reported at all.
 */
export function validateRizzdeck(deck: Rizzdeck): void {
  const problems: RizzdeckProblem[] = []
  const knownConditions = Object.keys(deck.conditions ?? {})

  checkHeader(deck, problems)
  checkConditions(deck, problems, knownConditions)
  const sectionsOfSkills = checkSkills(deck, problems, knownConditions)
  checkPrompts(deck, problems, knownConditions, sectionsOfSkills)

  const cycle = findConditionCycle(deck.conditions ?? {})
  if (cycle !== undefined) {
    problems.push({
      cause: `the conditions of the rizzdeck form a cycle: ${cycle.join(" -> ")}.`,
      nearest: `The conditions the rizzdeck holds: ${knownConditions.join(", ")}.`,
      wayOut: `Break the cycle, so that every condition of the rizzdeck can be read on its own.`,
    })
  }

  if (problems.length > 0) throw new RizzdeckValidationError(formatRizzdeckProblems(deck.source, problems))
}
