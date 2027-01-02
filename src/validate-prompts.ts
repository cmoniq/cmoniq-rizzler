/**
 * The checks of the prompts of a rizzdeck: the reminders and the conditional instructions.
 *
 * A prompt of `rizzstructions` holds three forms and, when it is to be folded into a
 * standalone skill, the skill and the section that carry it.
 */
import { isPlainObject } from "@cmoniq/cmoniq-config"
import type { RizzdeckProblem } from "./errors.js"
import {
  checkAllowedKeys,
  checkCallout,
  checkNoCadence,
  checkPriority,
  checkPriorityWhen,
  checkText,
  checkWhen,
} from "./validate-checks.js"
import type { SectionsOfSkills } from "./validate-skills.js"
import { checkAdherenceChecks } from "./validate-adherence-checks.js"
import { checkWorkflowInstructionReference } from "./validate-workflows.js"
import {
  checkFollowUpCheck,
  checkFollowUpChecks,
  checkSituation,
  checkSituationCheck,
  checkTrigger,
  checkUntil,
} from "./validate-work-conditions.js"
import type { ParsedWorkflowFile } from "./workflow-parse.js"
import type { Rizzdeck } from "./types.js"

const REMINDER_ALLOWED_KEYS = [
  "id",
  "title",
  "purpose",
  "situation",
  "triggers",
  "when",
  "on",
  "priority",
  "priorityWhen",
  "trigger",
  "until",
  "followUpCheck",
  "followUpChecks",
  "situationCheck",
  "adherenceChecks",
  "forms",
  "standaloneFallback",
] as const

const INSTRUCTION_ALLOWED_KEYS = [
  "id",
  "label",
  "purpose",
  "when",
  "on",
  "priority",
  "priorityWhen",
  "trigger",
  "until",
  "followUpCheck",
  "followUpChecks",
  "situationCheck",
  "adherenceChecks",
  "forms",
  "standaloneFallback",
] as const

const WORKFLOW_INSTRUCTION_ALLOWED_KEYS = [
  "workflow",
  "when",
  "priority",
  "priorityWhen",
  "standaloneFallback",
  "followUpCheck",
  "followUpChecks",
  "situationCheck",
  "adherenceChecks",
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
  checkAllowedKeys(forms, ["fullFile", "brief", "nudge"], `the forms of ${where}`, problems)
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
  checkAllowedKeys(fallback, ["skill", "section", "callout"], `the standaloneFallback of ${where}`, problems)
  checkCallout(fallback["callout"], `the standaloneFallback of ${where}`, problems)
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

/** Check the reminders and the conditional instructions of the deck. */
export function checkPrompts(
  deck: Rizzdeck,
  problems: RizzdeckProblem[],
  knownConditions: readonly string[],
  sectionsOfSkills: SectionsOfSkills,
  deckFolder: string,
  seenCheckIds: Map<string, string>,
  parsedWorkflows?: ParsedWorkflowFile,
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
      if (kind === "conditional instruction" && Object.hasOwn(prompt, "workflow")) {
        checkAllowedKeys(prompt, WORKFLOW_INSTRUCTION_ALLOWED_KEYS, where, problems, ["cadence"])
        checkWorkflowInstructionReference(prompt["workflow"], where, deck, parsedWorkflows, problems)
        checkWhen(prompt["when"], where, problems, knownConditions)
        checkPriority(prompt["priority"], where, problems)
        checkPriorityWhen(prompt["priorityWhen"], where, problems, knownConditions)
        checkNoCadence(prompt["cadence"], where, problems)
        checkFollowUpCheck(prompt["followUpCheck"], where, problems)
        checkFollowUpChecks(prompt["followUpChecks"], where, problems)
        checkSituationCheck(prompt["situationCheck"], where, problems)
        checkAdherenceChecks(prompt["adherenceChecks"], where, deckFolder, seenCheckIds, problems)
        checkFallback(prompt["standaloneFallback"], where, problems, sectionsOfSkills)
        return
      }
      checkAllowedKeys(
        prompt,
        kind === "reminder" ? REMINDER_ALLOWED_KEYS : INSTRUCTION_ALLOWED_KEYS,
        where,
        problems,
        ["cadence"],
      )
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
      checkNoCadence(prompt["cadence"], where, problems)
      if (kind === "reminder") checkSituation(prompt, where, problems)
      checkTrigger(prompt["trigger"], where, problems)
      checkUntil(prompt["until"], where, problems)
      checkFollowUpCheck(prompt["followUpCheck"], where, problems)
      checkFollowUpChecks(prompt["followUpChecks"], where, problems)
      checkSituationCheck(prompt["situationCheck"], where, problems)
      checkAdherenceChecks(prompt["adherenceChecks"], where, deckFolder, seenCheckIds, problems)
      checkForms(prompt["forms"], where, problems, deck.files)
      checkFallback(prompt["standaloneFallback"], where, problems, sectionsOfSkills)
    })
  }
}
