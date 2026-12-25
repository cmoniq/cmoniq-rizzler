/**
 * The check of the conditions on the work: the ones of a trigger and the ones of an until.
 *
 * `rizzstructions` reads only the conditions it knows and passes over every other name. A
 * misspelled condition would make a prompt speak at every step, or never: the check refuses it
 * by its name and by its place.
 */
import { isPlainObject } from "@cmoniq/cmoniq-config"
import type { RizzdeckProblem } from "./errors.js"
import { RIZZDECK_SKILL_CONDITIONS, RIZZDECK_WINDOW_ENDS, RIZZDECK_WORK_CONDITIONS } from "./types.js"
import { checkText } from "./validate-checks.js"

/**
 * Check a condition on the work of a session against the predicates that hold at its place.
 *
 * A condition that names no predicate answers to every moment of the session: a window that
 * opens on everything opens on nothing in particular. Such a condition is refused, and so is a
 * predicate the place does not know - a name that is misspelled would answer to everything too.
 */
function checkWorkCondition(
  condition: unknown,
  where: string,
  known: readonly string[],
  problems: RizzdeckProblem[],
): void {
  if (!isPlainObject(condition)) {
    problems.push({
      cause: `the condition of ${where} is not an object.`,
      nearest: `A condition on the work holds ${known.join(", ")}.`,
      wayOut: `Write the condition of ${where} as an object with at least one of these predicates.`,
    })
    return
  }
  if (!known.some((name) => condition[name] !== undefined)) {
    problems.push({
      cause: `the condition of ${where} names no predicate.`,
      nearest: `A condition on the work holds ${known.join(", ")}.`,
      wayOut: `Name at least one predicate in the condition of ${where}.`,
    })
  }
  const unknown = Object.keys(condition).filter((name) => !known.includes(name))
  if (unknown.length > 0) {
    problems.push({
      cause: `the condition of ${where} names ${unknown.join(", ")}, which is no predicate of the work.`,
      nearest: `The predicates of a condition on the work: ${known.join(", ")}.`,
      wayOut: `Write the condition of ${where} with the predicates above.`,
    })
  }
}

/** Check the triggers of a skill or of a slice: a list, and each entry is a condition on the work. */
export function checkTriggers(triggers: unknown, where: string, problems: RizzdeckProblem[]): void {
  if (triggers === undefined) return
  if (!Array.isArray(triggers)) {
    problems.push({
      cause: `the triggers of ${where} are not a list.`,
      nearest: "The triggers are a list, and each entry holds conditions on the work.",
      wayOut: `Write the triggers of ${where} as a list.`,
    })
    return
  }
  triggers.forEach((trigger, index) =>
    checkWorkCondition(trigger, `${where}.triggers[${index}]`, RIZZDECK_SKILL_CONDITIONS, problems),
  )
}

/** Check what opens the window of a prompt: the conditions, and the action that follows them. */
export function checkTrigger(trigger: unknown, where: string, problems: RizzdeckProblem[]): void {
  if (trigger === undefined) return
  if (!isPlainObject(trigger)) {
    problems.push({
      cause: `the trigger of ${where} is not an object.`,
      nearest: "A trigger holds a condition, the conditions that open the window as well, and the action that follows it.",
      wayOut: `Write the trigger of ${where} as an object with a "when" and a "followUpAction".`,
    })
    return
  }
  checkWorkCondition(trigger["when"], `the trigger of ${where}`, RIZZDECK_WORK_CONDITIONS, problems)
  const alternatives = trigger["any"]
  if (Array.isArray(alternatives)) {
    alternatives.forEach((alternative, index) =>
      checkWorkCondition(alternative, `the trigger of ${where} (alternative ${index})`, RIZZDECK_WORK_CONDITIONS, problems),
    )
  } else if (alternatives !== undefined) {
    problems.push({
      cause: `the alternative conditions of the trigger of ${where} are not a list.`,
      nearest: "The alternative conditions of a trigger are a list of conditions.",
      wayOut: `Write the alternative conditions of the trigger of ${where} as a list.`,
    })
  }
  checkText(trigger["followUpAction"], `the trigger of ${where}`, "followUpAction", problems)
}

/** Check what closes the window of a prompt: one of the named ends, or a condition on the work. */
export function checkUntil(until: unknown, where: string, problems: RizzdeckProblem[]): void {
  if (until === undefined || (RIZZDECK_WINDOW_ENDS as readonly unknown[]).includes(until)) return
  if (typeof until === "string") {
    problems.push({
      cause: `the until of ${where} is "${until}", and it is not the end of a window.`,
      nearest: `The ends of a window: ${RIZZDECK_WINDOW_ENDS.join(", ")}, or an object with conditions on the work.`,
      wayOut: `Use one of the ends above as the until of ${where}.`,
    })
    return
  }
  checkWorkCondition(until, `the until of ${where}`, RIZZDECK_WORK_CONDITIONS, problems)
}
