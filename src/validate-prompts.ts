/**
 * The checks of the prompts of a rizzdeck: the reminders and the conditional instructions.
 *
 * A prompt of `rizzstructions` holds three forms and, when it is to be folded into a
 * standalone skill, the skill and the section that carry it.
 */
import { isPlainObject } from "@cmoniq/cmoniq-config"
import type { RizzdeckProblem } from "./errors.js"
import { checkPriority, checkPriorityWhen, checkText, checkWhen } from "./validate-checks.js"
import type { SectionsOfSkills } from "./validate-skills.js"
import type { Rizzdeck } from "./types.js"

/** The predicates a condition on the work of a session may name. */
const WORK_CONDITION_KEYS = [
  "tools",
  "pathContains",
  "commandMatches",
  "outputMatches",
  "promptMatches",
  "contractPhases",
] as const

/** Check the three forms of a prompt and the file of the full form. */
function checkForms(
  forms: unknown,
  where: string,
  problems: RizzdeckProblem[],
  files: Readonly<Record<string, string>>,
): void {
  if (!isPlainObject(forms)) {
    problems.push({
      cause: `the forms of ${where} are not an object.`,
      nearest: "The forms of a prompt hold a fullFile, a brief and a nudge.",
      wayOut: `Write the forms of ${where} as an object with a fullFile, a brief and a nudge.`,
    })
    return
  }
  const fullFile = forms["fullFile"]
  if (typeof fullFile !== "string" || fullFile.length === 0) {
    problems.push({
      cause: `the fullFile of ${where} names no file.`,
      nearest: "The fullFile of a prompt names the file of its full text.",
      wayOut: `Give the fullFile of ${where} the file of its full text.`,
    })
  } else if (!(fullFile in files)) {
    problems.push({
      cause: `the fullFile of ${where} names the file "${fullFile}", and the rizzdeck holds no such file.`,
      nearest:
        Object.keys(files).length > 0
          ? `The files the rizzdeck holds: ${Object.keys(files).join(", ")}.`
          : "The rizzdeck holds no file at all.",
      wayOut: `Add the file ${fullFile} to the rizzdeck, or change the fullFile of ${where}.`,
    })
  }
  checkText(forms["brief"], where, "brief", problems)
  checkText(forms["nudge"], where, "nudge", problems)
}

/** Check where a prompt takes its place in a standalone skill. */
function checkFallback(
  fallback: unknown,
  where: string,
  problems: RizzdeckProblem[],
  sectionsOfSkills: SectionsOfSkills,
): void {
  if (fallback === undefined) return
  if (!isPlainObject(fallback)) {
    problems.push({
      cause: `the standaloneFallback of ${where} is not an object.`,
      nearest: "A standaloneFallback holds a skill, a section and a callout.",
      wayOut: `Write the standaloneFallback of ${where} as an object with a skill and a section.`,
    })
    return
  }
  const skill = fallback["skill"]
  const section = fallback["section"]
  if (typeof skill !== "string" || skill.length === 0 || typeof section !== "string" || section.length === 0) {
    problems.push({
      cause: `the standaloneFallback of ${where} names no skill and no section.`,
      nearest: "A standaloneFallback names the skill and the section that carry the prompt.",
      wayOut: `Give the standaloneFallback of ${where} a skill and a section.`,
    })
    return
  }
  const sections = sectionsOfSkills.get(skill)
  if (sections === undefined) {
    problems.push({
      cause: `the standaloneFallback of ${where} names the skill "${skill}", and the rizzdeck holds no such skill.`,
      nearest:
        sectionsOfSkills.size > 0
          ? `The skills the rizzdeck holds: ${[...sectionsOfSkills.keys()].join(", ")}.`
          : "The rizzdeck holds no skill at all.",
      wayOut: `Name a skill the rizzdeck holds in the standaloneFallback of ${where}, or add the skill "${skill}".`,
    })
    return
  }
  if (!sections.has(section)) {
    problems.push({
      cause: `the standaloneFallback of ${where} names the section "${section}" of the skill "${skill}", and that skill holds no such section.`,
      nearest:
        sections.size > 0
          ? `The sections of the skill "${skill}": ${[...sections].join(", ")}.`
          : `The skill "${skill}" holds no section at all.`,
      wayOut: `Name a section of the skill "${skill}" in the standaloneFallback of ${where}, or add the section "${section}".`,
    })
  }
}

/** Check the window of a prompt: the conditions that open it and the action that follows it. */
function checkTrigger(trigger: unknown, where: string, problems: RizzdeckProblem[]): void {
  if (trigger === undefined) return
  if (!isPlainObject(trigger)) {
    problems.push({
      cause: `the trigger of ${where} is not an object.`,
      nearest: "A trigger holds a condition, the conditions that open the window as well, and the action that follows it.",
      wayOut: `Write the trigger of ${where} as an object with a "when" and a "followUpAction".`,
    })
    return
  }
  checkWorkCondition(trigger["when"], `the trigger of ${where}`, problems)
  const alternatives = trigger["any"]
  if (alternatives !== undefined) {
    if (!Array.isArray(alternatives)) {
      problems.push({
        cause: `the alternative conditions of the trigger of ${where} are not a list.`,
        nearest: "The alternative conditions of a trigger are a list of conditions.",
        wayOut: `Write the alternative conditions of the trigger of ${where} as a list.`,
      })
    } else {
      alternatives.forEach((alternative, index) =>
        checkWorkCondition(alternative, `the trigger of ${where} (alternative ${index})`, problems),
      )
    }
  }
  checkText(trigger["followUpAction"], `the trigger of ${where}`, "followUpAction", problems)
}

/**
 * Check a condition on the work of a session.
 *
 * A condition that names no predicate answers to every moment of the session: a window that
 * opens on everything opens on nothing in particular. Such a condition is refused, and so is a
 * predicate the work does not know - a name that is misspelled would answer to everything too.
 */
function checkWorkCondition(condition: unknown, where: string, problems: RizzdeckProblem[]): void {
  if (!isPlainObject(condition)) {
    problems.push({
      cause: `the condition of ${where} is not an object.`,
      nearest: `A condition on the work holds ${WORK_CONDITION_KEYS.join(", ")}.`,
      wayOut: `Write the condition of ${where} as an object with at least one of these predicates.`,
    })
    return
  }
  if (!WORK_CONDITION_KEYS.some((key) => condition[key] !== undefined)) {
    problems.push({
      cause: `the condition of ${where} names no predicate.`,
      nearest: `A condition on the work holds ${WORK_CONDITION_KEYS.join(", ")}.`,
      wayOut: `Name at least one predicate in the condition of ${where}.`,
    })
  }
  const unknown = Object.keys(condition).filter((key) => !(WORK_CONDITION_KEYS as readonly string[]).includes(key))
  if (unknown.length > 0) {
    problems.push({
      cause: `the condition of ${where} names ${unknown.join(", ")}, which is no predicate of the work.`,
      nearest: `The predicates of a condition on the work: ${WORK_CONDITION_KEYS.join(", ")}.`,
      wayOut: `Write the condition of ${where} with the predicates above.`,
    })
  }
}

/** Check the reminders and the conditional instructions of the deck. */
export function checkPrompts(
  deck: Rizzdeck,
  problems: RizzdeckProblem[],
  knownConditions: readonly string[],
  sectionsOfSkills: SectionsOfSkills,
): void {
  const prompts: { readonly list: unknown; readonly kind: string; readonly titleKey: "title" | "label" }[] = [
    { list: deck.reminders, kind: "reminder", titleKey: "title" },
    { list: deck.conditionalInstructions, kind: "conditional instruction", titleKey: "label" },
  ]

  for (const { list, kind, titleKey } of prompts) {
    if (list === undefined) continue
    if (!Array.isArray(list)) {
      problems.push({
        cause: `the ${kind}s of the rizzdeck are not a list.`,
        nearest: `The ${kind}s of a rizzdeck is a list.`,
        wayOut: `Write the ${kind}s of the rizzdeck as a list.`,
      })
      continue
    }
    list.forEach((prompt, index) => {
      const where = `the ${kind} at ${index}`
      if (!isPlainObject(prompt)) {
        problems.push({
          cause: `${where} is not an object.`,
          nearest: `A ${kind} holds an id, a ${titleKey}, the three forms and the fallback.`,
          wayOut: `Write ${where} as an object with an id.`,
        })
        return
      }
      checkText(prompt["id"], where, "id", problems)
      checkText(prompt[titleKey], where, titleKey, problems)
      if (prompt["purpose"] !== undefined && typeof prompt["purpose"] !== "string") {
        problems.push({
          cause: `the purpose of ${where} is not a text.`,
          nearest: "A purpose is a text.",
          wayOut: `Write the purpose of ${where} as a text.`,
        })
      }
      checkWhen(prompt["when"], where, problems, knownConditions)
      checkPriority(prompt["priority"], where, problems)
      checkPriorityWhen(prompt["priorityWhen"], where, problems, knownConditions)
      checkTrigger(prompt["trigger"], where, problems)
      checkForms(prompt["forms"], where, problems, deck.files)
      checkFallback(prompt["standaloneFallback"], where, problems, sectionsOfSkills)
    })
  }
}
