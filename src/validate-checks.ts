/**
 * The checks that every place of a rizzdeck shares: the text, the condition, the priority, the
 * priority that changes with a condition and the cadence that no prompt has any more.
 *
 * The checks push their problems into the list of the problems of the deck, so that one
 * refusal names every problem of the deck at once.
 */
import { isPlainObject } from "@cmoniq/cmoniq-config"
import type { RizzdeckProblem } from "./errors.js"
import { checkPredicate } from "./validate-predicates.js"
import { RIZZDECK_PRIORITIES } from "./types.js"

/** Check that a value is a text that is not empty. */
export function checkText(value: unknown, where: string, what: string, problems: RizzdeckProblem[]): void {
  if (typeof value === "string" && value.trim().length > 0) return
  problems.push({
    cause: `the ${what} of ${where} is not a text.`,
    nearest: `A ${what} is a text that is not empty.`,
    wayOut: `Write the ${what} of ${where}.`,
  })
}

/** Check the condition of a place of the deck. */
export function checkWhen(
  when: unknown,
  where: string,
  problems: RizzdeckProblem[],
  knownConditions: readonly string[],
): void {
  if (when === undefined) return
  problems.push(...checkPredicate(when, `${where}.when`, knownConditions).problems)
}

/** Check the priority of a place of the deck. */
export function checkPriority(priority: unknown, where: string, problems: RizzdeckProblem[]): void {
  if (priority === undefined) return
  if ((RIZZDECK_PRIORITIES as readonly string[]).includes(priority as string)) return
  problems.push({
    cause: `the priority of ${where} is "${String(priority)}", and it is not a priority.`,
    nearest: `The priorities: ${RIZZDECK_PRIORITIES.join(", ")}.`,
    wayOut: `Use one of the priorities above at ${where}.`,
  })
}

/** Refuse a cadence: a prompt comes when its situation begins, never by a clock. */
export function checkNoCadence(cadence: unknown, where: string, problems: RizzdeckProblem[]): void {
  if (cadence === undefined) return
  problems.push({
    cause: `${where} names a cadence, and no prompt has one.`,
    nearest: "A prompt speaks when its trigger matches, or with the first message when it has none.",
    wayOut: `Take the cadence out of ${where}.`,
  })
}

/** Check the priorityWhen of a place of the deck: a condition and a priority. */
export function checkPriorityWhen(
  priorityWhen: unknown,
  where: string,
  problems: RizzdeckProblem[],
  knownConditions: readonly string[],
): void {
  if (priorityWhen === undefined) return
  if (!isPlainObject(priorityWhen)) {
    problems.push({
      cause: `the priorityWhen of ${where} is not an object.`,
      nearest: "A priorityWhen holds a condition and a priority.",
      wayOut: `Write the priorityWhen of ${where} as an object with a condition and a priority.`,
    })
    return
  }
  problems.push(...checkPredicate(priorityWhen["when"], `${where}.priorityWhen.when`, knownConditions).problems)
  checkPriority(priorityWhen["priority"], `${where}.priorityWhen`, problems)
}
