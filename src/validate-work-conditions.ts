/**
 * The check of the conditions on the work: the ones of a trigger and the ones of an until.
 *
 * `rizzstructions` reads only the conditions it knows and passes over every other name. A
 * misspelled condition would make a prompt speak at every step, or never: the check refuses it
 * by its name and by its place. A value that matches never or always - a pattern that does not
 * compile, an empty pattern, an empty list, an empty word - is refused in the same way.
 */
import { isPlainObject } from "@cmoniq/cmoniq-config"
import type { RizzdeckProblem } from "./errors.js"
import { RIZZDECK_FOLLOW_UP_CONDITIONS, RIZZDECK_WINDOW_ENDS, RIZZDECK_WORK_CONDITIONS } from "./types.js"
import { checkAllowedKeys, checkText } from "./validate-checks.js"

/**
 * Why the value of a predicate matches never or always, or nothing when it can tell one moment
 * from another. A predicate whose name ends in `Matches` holds a pattern, and `rizzstructions`
 * compiles it without regard to case; `addsText` holds one literal text; every other predicate
 * holds a list of words.
 */
function faultOfValue(name: string, value: unknown): { readonly cause: string; readonly wayOut: string } | undefined {
  if (name.endsWith("Matches")) {
    if (typeof value !== "string") return { cause: "that is not a pattern.", wayOut: "Write the pattern as one text." }
    if (value === "") return { cause: "an empty pattern matches every text.", wayOut: "Write the pattern, or take the predicate out." }
    try {
      new RegExp(value, "i")
      return undefined
    } catch (error) {
      return {
        cause: `that is no regular expression, so it matches never (${(error as Error).message}).`,
        wayOut: "Write a pattern that compiles.",
      }
    }
  }
  if (name === "addsText") {
    if (typeof value !== "string") return { cause: "that is not a text.", wayOut: "Write one text, not a list." }
    if (value.trim() === "") return { cause: "an empty text stands in every line.", wayOut: "Write the text, or take the predicate out." }
    if (/[\r\n]/.test(value)) return { cause: "no line holds a line break, so it matches never.", wayOut: "Write a text of one line." }
    return undefined
  }
  if (!Array.isArray(value) || value.some((word) => typeof word !== "string")) {
    return { cause: "that is not a list of words.", wayOut: "Write the words as a list of texts." }
  }
  if (value.length === 0) return { cause: "an empty list matches every moment.", wayOut: "Name at least one word, or take the predicate out." }
  if (value.some((word: string) => word.trim() === "")) return { cause: "an empty word matches every moment.", wayOut: "Take the empty word out." }
  return undefined
}

/**
 * Check a condition on the work of a session against the predicates that hold at its place.
 *
 * A condition that names no predicate answers to every moment of the session: a window that
 * opens on everything opens on nothing in particular. Such a condition is refused, and so is a
 * predicate the place does not know - a name that is misspelled would answer to everything too.
 */
export function checkWorkCondition(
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
  for (const name of known) {
    if (condition[name] === undefined) continue
    const fault = faultOfValue(name, condition[name])
    if (fault) problems.push({ cause: `the ${name} of ${where} is ${JSON.stringify(condition[name])}, and ${fault.cause}`, wayOut: fault.wayOut })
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
export function checkTriggers(
  triggers: unknown,
  where: string,
  known: readonly string[],
  problems: RizzdeckProblem[],
): void {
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
    checkWorkCondition(trigger, `${where}.triggers[${index}]`, known, problems),
  )
}

/** Check the situation of a reminder: a trigger has to bring the reminder when the situation begins. */
export function checkSituation(
  reminder: Readonly<Record<string, unknown>>,
  where: string,
  problems: RizzdeckProblem[],
): void {
  const { situation, trigger, triggers } = reminder
  checkTriggers(triggers, where, RIZZDECK_WORK_CONDITIONS, problems)
  if (situation === undefined) {
    if (triggers === undefined) return
    problems.push({
      cause: `${where} names triggers and no situation.`,
      nearest: "A reminder without a situation comes with the first message, and nothing reads its triggers.",
      wayOut: `Add the situation of ${where}, or take its triggers out.`,
    })
    return
  }
  checkText(situation, where, "situation", problems)
  if (!Array.isArray(triggers) || triggers.length === 0) {
    problems.push({
      cause: `${where} names a situation and no trigger, so nothing would ever bring it.`,
      nearest: "The triggers of a reminder are a list of conditions on the work, and one that matches is enough.",
      wayOut: `Add a trigger to ${where}, or take its situation out.`,
    })
  }
  if (trigger !== undefined) {
    problems.push({
      cause: `${where} names a situation and an activation window.`,
      nearest: "A reminder with a situation comes by its triggers, and nothing reads its trigger.",
      wayOut: `Move the conditions of the trigger of ${where} into its triggers.`,
    })
  }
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
  checkAllowedKeys(trigger, ["when", "any", "followUpAction"], `the trigger of ${where}`, problems)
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

/** Check the optional follow-up check of a skill, reminder, or conditional instruction. */
export function checkFollowUpCheck(followUpCheck: unknown, where: string, problems: RizzdeckProblem[]): void {
  if (followUpCheck === undefined) return
  checkWorkCondition(followUpCheck, `the followUpCheck of ${where}`, RIZZDECK_FOLLOW_UP_CONDITIONS, problems)
}

/** Check optional alternative follow-up checks (satisfied when any check matches). */
export function checkFollowUpChecks(followUpChecks: unknown, where: string, problems: RizzdeckProblem[]): void {
  if (followUpChecks === undefined) return
  if (!Array.isArray(followUpChecks) || followUpChecks.length === 0) {
    problems.push({
      cause: `the followUpChecks of ${where} is not a non-empty list.`,
      nearest: "followUpChecks is a list of history-observable follow-up check alternatives.",
      wayOut: `Write followUpChecks of ${where} as a non-empty list, or omit it.`,
    })
    return
  }
  followUpChecks.forEach((entry, index) =>
    checkWorkCondition(entry, `the followUpChecks[${index}] of ${where}`, RIZZDECK_FOLLOW_UP_CONDITIONS, problems),
  )
}

/** Check the optional situation check of a skill, reminder, or conditional instruction. */
export function checkSituationCheck(situationCheck: unknown, where: string, problems: RizzdeckProblem[]): void {
  if (situationCheck === undefined) return
  checkWorkCondition(situationCheck, `the situationCheck of ${where}`, RIZZDECK_FOLLOW_UP_CONDITIONS, problems)
}
