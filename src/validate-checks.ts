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
import { RIZZDECK_CALLOUT_KINDS, RIZZDECK_PRIORITIES } from "./types.js"

/** Refuse every field of an object that the schema of the rizzdeck does not allow at this place. */
export function checkAllowedKeys(
  value: Readonly<Record<string, unknown>>,
  allowed: readonly string[],
  where: string,
  problems: RizzdeckProblem[],
  handledSeparately: readonly string[] = [],
): void {
  const unknown = Object.keys(value).filter((key) => !allowed.includes(key) && !handledSeparately.includes(key))
  if (unknown.length === 0) return
  const plural = unknown.length > 1
  problems.push({
    cause: `${where} holds the unknown field${plural ? "s" : ""} ${unknown.join(", ")}.`,
    nearest: `The fields allowed at ${where}: ${allowed.join(", ")}.`,
    wayOut: `Remove ${unknown.join(", ")} from ${where}, or rename ${plural ? "them" : "it"} to an allowed field.`,
  })
}

/** Check a callout kind when one is present. */
export function checkCallout(callout: unknown, where: string, problems: RizzdeckProblem[]): void {
  if (callout === undefined) return
  if ((RIZZDECK_CALLOUT_KINDS as readonly string[]).includes(callout as string)) return
  problems.push({
    cause: `the callout of ${where} is "${String(callout)}", and it is not a callout.`,
    nearest: `The callouts: ${RIZZDECK_CALLOUT_KINDS.join(", ")}.`,
    wayOut: `Use one of the callouts above at ${where}.`,
  })
}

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
  checkAllowedKeys(priorityWhen, ["when", "priority"], `the priorityWhen of ${where}`, problems)
  problems.push(...checkPredicate(priorityWhen["when"], `${where}.priorityWhen.when`, knownConditions).problems)
  if (priorityWhen["priority"] === undefined) {
    problems.push({
      cause: `the priorityWhen of ${where} names no priority.`,
      nearest: `The priorities: ${RIZZDECK_PRIORITIES.join(", ")}.`,
      wayOut: `Give the priorityWhen of ${where} one of the priorities above.`,
    })
  } else {
    checkPriority(priorityWhen["priority"], `${where}.priorityWhen`, problems)
  }
}
