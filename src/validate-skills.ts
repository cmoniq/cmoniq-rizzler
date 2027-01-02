/**
 * The checks of the skills of a rizzdeck: the description, the rizzplay part, the sections, the
 * slices and the emphasis.
 *
 * The check of the skills collects the sections of every skill, because the fallback of a
 * prompt names the section that carries it.
 */
import { isPlainObject } from "@cmoniq/cmoniq-config"
import type { RizzdeckProblem } from "./errors.js"
import { checkPredicate } from "./validate-predicates.js"
import { checkAllowedKeys, checkCallout, checkPriority, checkPriorityWhen, checkText, checkWhen } from "./validate-checks.js"
import { checkAdherenceChecks } from "./validate-adherence-checks.js"
import { checkWorkflowSliceReference } from "./validate-workflows.js"
import { checkFollowUpCheck, checkFollowUpChecks, checkSituationCheck, checkTriggers } from "./validate-work-conditions.js"
import type { ParsedWorkflowFile } from "./workflow-parse.js"
import { RIZZDECK_SKILL_CONDITIONS, type Rizzdeck } from "./types.js"

/** The sections of every skill of the deck, by the name of the skill. */
export type SectionsOfSkills = Map<string, Set<string>>

/** Check the description of a skill: the fixed text and the parts that come and go. */
function checkDescription(
  description: unknown,
  where: string,
  problems: RizzdeckProblem[],
  knownConditions: readonly string[],
): void {
  if (!isPlainObject(description)) {
    problems.push({
      cause: `the description of ${where} is not an object.`,
      nearest: "A description holds a base text and the parts that come and go.",
      wayOut: `Write the description of ${where} as an object with a base text.`,
    })
    return
  }
  checkAllowedKeys(description, ["base", "activeParts"], `the description of ${where}`, problems)
  checkText(description["base"], where, "base text", problems)
  const parts = description["activeParts"]
  if (parts === undefined) return
  if (!Array.isArray(parts)) {
    problems.push({
      cause: `the activeParts of ${where} is not a list.`,
      nearest: "The activeParts of a description is a list of parts.",
      wayOut: `Write the activeParts of ${where} as a list.`,
    })
    return
  }
  parts.forEach((part, index) => {
    const place = `${where}.description.activeParts[${index}]`
    if (!isPlainObject(part)) {
      problems.push({
        cause: `the part at ${place} is not an object.`,
        nearest: "A part holds a condition and a text.",
        wayOut: `Write the part at ${place} as an object with a condition and a text.`,
      })
      return
    }
    checkAllowedKeys(part, ["when", "text"], place, problems)
    problems.push(...checkPredicate(part["when"], `${place}.when`, knownConditions).problems)
    checkText(part["text"], place, "text", problems)
  })
}

/** Check the rizzplay part of a skill. */
function checkRizzplay(
  rizzplay: unknown,
  where: string,
  problems: RizzdeckProblem[],
  knownConditions: readonly string[],
): void {
  if (rizzplay === undefined) {
    problems.push({
      cause: `${where} holds no rizzplay, so it would compile to a standalone skill only.`,
      nearest: "Every skill compiles both ways: into a standalone SKILL.md and into the rizzplay of rizzstructions.",
      wayOut: `Give ${where} a rizzplay with a priority and the forms brief and nudge.`,
    })
    return
  }
  if (!isPlainObject(rizzplay)) {
    problems.push({
      cause: `the rizzplay of ${where} is not an object.`,
      nearest: "A rizzplay holds a priority, the triggers and the two short forms.",
      wayOut: `Write the rizzplay of ${where} as an object.`,
    })
    return
  }
  checkAllowedKeys(
    rizzplay,
    ["always", "priority", "priorityWhen", "triggers", "followUpCheck", "followUpChecks", "situationCheck", "forms", "briefParts"],
    `${where}.rizzplay`,
    problems,
  )
  if (rizzplay["always"] !== undefined && typeof rizzplay["always"] !== "boolean") {
    problems.push({
      cause: `the always of ${where}.rizzplay is not a boolean.`,
      nearest: "The always flag of a rizzplay is true or false.",
      wayOut: `Write the always of ${where}.rizzplay as true or false.`,
    })
  }
  checkPriority(rizzplay["priority"], `${where}.rizzplay`, problems)
  checkPriorityWhen(rizzplay["priorityWhen"], `${where}.rizzplay`, problems, knownConditions)
  checkTriggers(rizzplay["triggers"], `${where}.rizzplay`, RIZZDECK_SKILL_CONDITIONS, problems)
  checkFollowUpCheck(rizzplay["followUpCheck"], `${where}.rizzplay`, problems)
  checkFollowUpChecks(rizzplay["followUpChecks"], `${where}.rizzplay`, problems)
  checkSituationCheck(rizzplay["situationCheck"], `${where}.rizzplay`, problems)
  const forms = rizzplay["forms"]
  if (!isPlainObject(forms)) {
    problems.push({
      cause: `the forms of ${where}.rizzplay are not an object.`,
      nearest: "The forms of a rizzplay hold a brief and a nudge.",
      wayOut: `Write the forms of ${where}.rizzplay as an object with a brief and a nudge.`,
    })
    return
  }
  checkAllowedKeys(forms, ["brief", "nudge"], `the forms of ${where}.rizzplay`, problems)
  checkText(forms["brief"], `${where}.rizzplay`, "brief", problems)
  checkText(forms["nudge"], `${where}.rizzplay`, "nudge", problems)
  const briefParts = rizzplay["briefParts"]
  if (briefParts === undefined) return
  if (!Array.isArray(briefParts)) {
    problems.push({
      cause: `the briefParts of ${where}.rizzplay is not a list.`,
      nearest: "The briefParts of a rizzplay is a list of parts.",
      wayOut: `Write the briefParts of ${where}.rizzplay as a list.`,
    })
    return
  }
  briefParts.forEach((part, index) => {
    const place = `${where}.rizzplay.briefParts[${index}]`
    if (!isPlainObject(part)) {
      problems.push({
        cause: `the part at ${place} is not an object.`,
        nearest: "A part holds a condition and a text.",
        wayOut: `Write the part at ${place} as an object with a condition and a text.`,
      })
      return
    }
    checkAllowedKeys(part, ["when", "text"], place, problems)
    problems.push(...checkPredicate(part["when"], `${place}.when`, knownConditions).problems)
    checkText(part["text"], place, "text", problems)
  })
}

/** Check the emphasis of a slice: the prefix and the callout that frame the block. */
function checkEmphasis(
  emphasis: unknown,
  where: string,
  problems: RizzdeckProblem[],
  knownConditions: readonly string[],
): void {
  if (emphasis === undefined) return
  if (!Array.isArray(emphasis)) {
    problems.push({
      cause: `the emphasis of ${where} is not a list.`,
      nearest: "The emphasis of a slice is a list of emphases.",
      wayOut: `Write the emphasis of ${where} as a list.`,
    })
    return
  }
  emphasis.forEach((entry, index) => {
    const place = `${where}.emphasis[${index}]`
    if (!isPlainObject(entry)) {
      problems.push({
        cause: `the emphasis at ${place} is not an object.`,
        nearest: "An emphasis holds a condition, a prefix and a callout.",
        wayOut: `Write the emphasis at ${place} as an object.`,
      })
      return
    }
    checkAllowedKeys(entry, ["when", "prefix", "callout"], place, problems)
    checkWhen(entry["when"], place, problems, knownConditions)
    if (entry["prefix"] !== undefined && typeof entry["prefix"] !== "string") {
      problems.push({
        cause: `the prefix of ${place} is not a text.`,
        nearest: "A prefix is a text.",
        wayOut: `Write the prefix of ${place} as a text.`,
      })
    }
    checkCallout(entry["callout"], place, problems)
  })
}

/** Check the slices of a section: the file or workflow of every slice and its emphasis. */
function checkSlices(
  slices: unknown,
  where: string,
  problems: RizzdeckProblem[],
  knownConditions: readonly string[],
  deck: Rizzdeck,
  parsedWorkflows: ParsedWorkflowFile | undefined,
): void {
  const files = deck.files
  if (!Array.isArray(slices)) {
    problems.push({
      cause: `the slices of ${where} are not a list.`,
      nearest: "The slices of a section is a list of slices.",
      wayOut: `Write the slices of ${where} as a list.`,
    })
    return
  }
  slices.forEach((slice, index) => {
    const place = `${where}.slices[${index}]`
    if (!isPlainObject(slice)) {
      problems.push({
        cause: `the slice at ${place} is not an object.`,
        nearest: "A slice holds a file or a workflow, a condition, an emphasis and the triggers.",
        wayOut: `Write the slice at ${place} as an object with a file or a workflow.`,
      })
      return
    }
    const hasFile = Object.hasOwn(slice, "file")
    const hasWorkflow = Object.hasOwn(slice, "workflow")
    if (hasFile && hasWorkflow) {
      checkAllowedKeys(slice, ["file", "workflow", "when", "emphasis", "triggers"], place, problems)
      problems.push({
        cause: `the slice at ${place} names both "file" and "workflow".`,
        nearest: 'A slice names either a markdown "file" inside the rizzdeck or a "workflow" of the declared workflow file.',
        wayOut: `Remove either "file" or "workflow" from the slice at ${place}.`,
      })
    } else if (hasWorkflow) {
      checkAllowedKeys(slice, ["workflow", "when", "emphasis", "triggers"], place, problems)
      checkWorkflowSliceReference(slice["workflow"], place, deck, parsedWorkflows, problems)
    } else {
      checkAllowedKeys(slice, ["file", "when", "emphasis", "triggers"], place, problems)
      const file = slice["file"]
      if (typeof file !== "string" || file.length === 0) {
        problems.push({
          cause: `the slice at ${place} names no file.`,
          nearest: 'A slice names the file of its text (e.g. "slices/install.md") or a workflow id (e.g. "WF-DEMO-01").',
          wayOut: `Give the slice at ${place} a "file" or a "workflow".`,
        })
      } else if (!(file in files)) {
        problems.push({
          cause: `the slice at ${place} names the file "${file}", and the rizzdeck holds no such file.`,
          nearest:
            Object.keys(files).length > 0
              ? `The files the rizzdeck holds: ${Object.keys(files).join(", ")}.`
              : "The rizzdeck holds no file at all.",
          wayOut: `Add the file ${file} to the rizzdeck, or change the file of the slice at ${place}.`,
        })
      }
    }
    checkWhen(slice["when"], place, problems, knownConditions)
    checkTriggers(slice["triggers"], place, RIZZDECK_SKILL_CONDITIONS, problems)
    checkEmphasis(slice["emphasis"], place, problems, knownConditions)
  })
}

/** Check the skills of the deck and collect the sections of every skill. */
export function checkSkills(
  deck: Rizzdeck,
  problems: RizzdeckProblem[],
  knownConditions: readonly string[],
  deckFolder: string,
  seenCheckIds: Map<string, string>,
  parsedWorkflows?: ParsedWorkflowFile,
): SectionsOfSkills {
  const sectionsOfSkills: SectionsOfSkills = new Map()
  if (!Array.isArray(deck.skills)) {
    problems.push({
      cause: "the skills of the rizzdeck are not a list.",
      nearest: "The skills of a rizzdeck is a list of skills.",
      wayOut: "Write the skills of the rizzdeck as a list.",
    })
    return sectionsOfSkills
  }

  const seen = new Set<string>()
  deck.skills.forEach((skill, index) => {
    const where = `the skill at skills[${index}]`
    if (!isPlainObject(skill)) {
      problems.push({
        cause: `${where} is not an object.`,
        nearest: "A skill holds an id, a title, a description and the sections.",
        wayOut: `Write ${where} as an object with an id.`,
      })
      return
    }
    checkAllowedKeys(
      skill,
      ["id", "when", "license", "title", "description", "rizzplay", "adherenceChecks", "sections"],
      where,
      problems,
    )
    if (skill["license"] !== undefined && typeof skill["license"] !== "string") {
      problems.push({
        cause: `the license of ${where} is not a text.`,
        nearest: "A license is a text, e.g. \"Apache-2.0\".",
        wayOut: `Write the license of ${where} as a text.`,
      })
    }
    const id = skill["id"]
    if (typeof id !== "string" || id.length === 0) {
      problems.push({
        cause: `${where} names no id.`,
        nearest: "A skill is named by its id, e.g. \"use-rattorney\".",
        wayOut: `Give ${where} an id.`,
      })
    } else if (seen.has(id)) {
      problems.push({
        cause: `the skill "${id}" is in the rizzdeck twice.`,
        nearest: `The skills the rizzdeck holds: ${[...seen].join(", ")}.`,
        wayOut: `Give the second skill "${id}" another id.`,
      })
    } else {
      seen.add(id)
    }
    checkText(skill["title"], where, "title", problems)
    checkDescription(skill["description"], where, problems, knownConditions)
    checkRizzplay(skill["rizzplay"], where, problems, knownConditions)
    checkAdherenceChecks(skill["adherenceChecks"], where, deckFolder, seenCheckIds, problems)
    checkWhen(skill["when"], where, problems, knownConditions)

    const sections = skill["sections"]
    const sectionIds = new Set<string>()
    if (!Array.isArray(sections)) {
      problems.push({
        cause: `the sections of ${where} are not a list.`,
        nearest: "The sections of a skill is a list of sections.",
        wayOut: `Write the sections of ${where} as a list.`,
      })
    } else {
      sections.forEach((section, sectionIndex) => {
        const place = `${where}.sections[${sectionIndex}]`
        if (!isPlainObject(section)) {
          problems.push({
            cause: `the section at ${place} is not an object.`,
            nearest: "A section holds an id, a heading, a condition and the slices.",
            wayOut: `Write the section at ${place} as an object with an id.`,
          })
          return
        }
        checkAllowedKeys(section, ["id", "heading", "when", "slices"], place, problems)
        if (section["heading"] !== undefined && typeof section["heading"] !== "string") {
          problems.push({
            cause: `the heading of ${place} is not a text.`,
            nearest: "A heading is a text.",
            wayOut: `Write the heading of ${place} as a text.`,
          })
        }
        const sectionId = section["id"]
        if (typeof sectionId !== "string" || sectionId.length === 0) {
          problems.push({
            cause: `the section at ${place} names no id.`,
            nearest: "A section is named by its id.",
            wayOut: `Give the section at ${place} an id.`,
          })
        } else {
          sectionIds.add(sectionId)
        }
        checkWhen(section["when"], place, problems, knownConditions)
        checkSlices(section["slices"], place, problems, knownConditions, deck, parsedWorkflows)
      })
    }
    if (typeof id === "string" && id.length > 0) sectionsOfSkills.set(id, sectionIds)
  })
  return sectionsOfSkills
}
