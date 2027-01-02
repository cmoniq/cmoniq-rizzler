/**
 * The compilation of one skill of a rizzdeck: what is active, what it says and what it wakes
 * up.
 *
 * Both compilers work from this: the standalone skill writes the body of the skill into a
 * `SKILL.md`, and the rizzplay writes the same body into the full form of the prompt.
 */
import type { RizzdeckContext } from "./context.js"
import { compileWorkflowInstructionEntries, renderWorkflowSlice } from "./compile-workflows.js"
import { formatRizzdeckProblems, RizzdeckValidationError } from "./errors.js"
import { evaluateRizzdeckPredicate } from "./predicates.js"
import { applyEmphasis, headingOfSection, renderCallout } from "./markdown.js"
import { readDeckFile } from "./read-deck-file.js"
import { isWorkflowConditionalInstruction, isWorkflowSlice, parseDeclaredWorkflows } from "./workflow-parse.js"
import type {
  Rizzdeck,
  RizzdeckCallout,
  RizzdeckDescriptionPart,
  RizzdeckEmphasis,
  RizzdeckPredicate,
  RizzdeckSkill,
  RizzdeckStandaloneFallback,
  RizzdeckTrigger,
} from "./types.js"

/**
 * The callout of a fallback that names none: a note carries the text without stopping the reader.
 */
const DEFAULT_CALLOUT_KIND: RizzdeckCallout = "note"

/** One section of a skill, with the blocks that are active in it. */
export interface CompiledSection {
  readonly id: string
  readonly heading: string
  /** The text of the section: the slices and the prompts that take their place in it. */
  readonly blocks: readonly string[]
}

/** The emphasis that applies to a slice, as the rizzplay carries it. */
export interface CompiledEmphasis {
  readonly slice: string
  readonly prefix?: string
  readonly callout?: RizzdeckCallout
}

/** One skill of a deck, compiled against a context. */
export interface CompiledSkill {
  readonly id: string
  readonly title: string
  /** The description of the skill: the fixed text and the parts that are active. */
  readonly description: string
  readonly sections: readonly CompiledSection[]
  /** The triggers of the skill: the ones of the deck and the ones of the active slices. */
  readonly triggers: readonly RizzdeckTrigger[]
  readonly emphasis: readonly CompiledEmphasis[]
}

/** A prompt that takes its place in a standalone skill. */
export interface CompiledFallback {
  readonly skill: string
  readonly section: string
  readonly title: string
  /** The text of the callout: the title of the prompt and its brief form. */
  readonly text: string
  readonly callout: RizzdeckCallout
}

/** A prompt of the deck, seen from the place it takes in a standalone skill. */
interface FallbackPrompt {
  readonly title: string
  readonly when?: RizzdeckPredicate
  readonly forms: { readonly brief: string; readonly nudge: string }
  readonly fallback?: RizzdeckStandaloneFallback
}

/** The text of a trigger, so that two triggers can be told apart. */
function triggerKey(trigger: RizzdeckTrigger): string {
  return JSON.stringify(trigger)
}

/** The triggers of a list, without the ones that are already there. */
function unionTriggers(lists: readonly (readonly RizzdeckTrigger[])[]): RizzdeckTrigger[] {
  const seen = new Set<string>()
  const union: RizzdeckTrigger[] = []
  for (const list of lists) {
    for (const trigger of list) {
      const key = triggerKey(trigger)
      if (seen.has(key)) continue
      seen.add(key)
      union.push(trigger)
    }
  }
  return union
}

/**
 * The description of a skill: the fixed text and the parts that are active.
 *
 * The parts are whole texts that are put behind the fixed text, never a value inside a
 * sentence: a description that reads as a sentence stays a sentence.
 */
function composeDescription(
  base: string,
  parts: readonly RizzdeckDescriptionPart[] | undefined,
  context: RizzdeckContext,
  conditions: Rizzdeck["conditions"],
): string {
  const texts = [base]
  for (const part of parts ?? []) {
    if (!evaluateRizzdeckPredicate(part.when, context, conditions)) continue
    if (part.text.trim().length === 0) continue
    texts.push(part.text)
  }
  return texts
    .map((text) => text.trim())
    .filter((text) => text.length > 0)
    .join(" ")
}

/** The emphasis that applies to a slice: the first one whose condition holds. */
function matchingEmphasis(
  emphasis: readonly RizzdeckEmphasis[] | undefined,
  context: RizzdeckContext,
  conditions: Rizzdeck["conditions"],
): RizzdeckEmphasis | undefined {
  for (const entry of emphasis ?? []) {
    if (entry.when !== undefined && !evaluateRizzdeckPredicate(entry.when, context, conditions)) continue
    return entry
  }
  return undefined
}

/**
 * Compile one skill of a deck against a context.
 *
 * A section without an active slice is left out: a skill that carries an empty section says
 * less than a skill without it. A section that carries a prompt which takes its place in it
 * stays, even when it holds no slice.
 */
export function compileSkill(
  deck: Rizzdeck,
  skill: RizzdeckSkill,
  context: RizzdeckContext,
  fallbacks: readonly CompiledFallback[] = [],
): CompiledSkill {
  const conditions = deck.conditions ?? {}
  const parsedWorkflows = parseDeclaredWorkflows(deck)
  const sections: CompiledSection[] = []
  const emphasis: CompiledEmphasis[] = []
  const sliceTriggers: RizzdeckTrigger[][] = []

  for (const section of skill.sections) {
    if (section.when !== undefined && !evaluateRizzdeckPredicate(section.when, context, conditions)) continue

    const blocks: string[] = []
    for (const slice of section.slices) {
      if (slice.when !== undefined && !evaluateRizzdeckPredicate(slice.when, context, conditions)) continue
      const matched = matchingEmphasis(slice.emphasis, context, conditions)
      let text: string
      let sliceKey: string
      if (isWorkflowSlice(slice)) {
        const workflow = parsedWorkflows?.workflows.get(slice.workflow)
        if (workflow === undefined) {
          throw new RizzdeckValidationError(
            formatRizzdeckProblems(deck.source, [
              {
                cause: `the rizzdeck references workflow "${slice.workflow}", which is not defined in the declared workflow file.`,
                wayOut: `Declare "workflows" pointing to a file that defines "${slice.workflow}".`,
              },
            ]),
          )
        }
        text = renderWorkflowSlice(workflow).trim()
        sliceKey = slice.workflow
      } else {
        text = readDeckFile(deck, slice.file).trim()
        sliceKey = slice.file
      }
      blocks.push(applyEmphasis(text, matched))
      if (matched !== undefined) {
        emphasis.push({
          slice: sliceKey,
          ...(matched.prefix !== undefined ? { prefix: matched.prefix } : {}),
          ...(matched.callout !== undefined ? { callout: matched.callout } : {}),
        })
      }
      sliceTriggers.push([...(slice.triggers ?? [])])
    }

    for (const fallback of fallbacks) {
      if (fallback.skill !== skill.id || fallback.section !== section.id) continue
      blocks.push(renderCallout(fallback.callout, fallback.text))
    }

    if (blocks.length === 0) continue
    sections.push({ id: section.id, heading: headingOfSection(section.id, section.heading), blocks })
  }

  return {
    id: skill.id,
    title: skill.title,
    description: composeDescription(skill.description.base, skill.description.activeParts, context, conditions),
    sections,
    triggers: unionTriggers([skill.rizzplay?.triggers ?? [], ...sliceTriggers]),
    emphasis,
  }
}

/**
 * The prompts that take their place in a standalone skill.
 *
 * A prompt that `rizzstructions` delivers would vanish in a standalone skill, so the deck
 * names the skill and the section that carry it. The callout holds the brief form of the
 * prompt: the full form is a file of the rizzdeck that the IDE does not read.
 */
export function compileFallbacks(deck: Rizzdeck, context: RizzdeckContext): CompiledFallback[] {
  const conditions = deck.conditions ?? {}
  const parsedWorkflows = parseDeclaredWorkflows(deck)
  const fallbacks: CompiledFallback[] = []

  const prompts: FallbackPrompt[] = [
    ...(deck.reminders ?? []).map((reminder) => ({
      title: reminder.title,
      when: reminder.when,
      forms: reminder.forms,
      fallback: reminder.standaloneFallback,
    })),
  ]

  for (const instruction of deck.conditionalInstructions ?? []) {
    if (isWorkflowConditionalInstruction(instruction)) {
      if (instruction.standaloneFallback === undefined || parsedWorkflows === undefined) continue
      if (instruction.when !== undefined && !evaluateRizzdeckPredicate(instruction.when, context, conditions)) continue
      for (const compiled of compileWorkflowInstructionEntries(instruction, parsedWorkflows, "normal")) {
        prompts.push({
          title: compiled.title,
          forms: { brief: compiled.forms.brief, nudge: compiled.forms.nudge },
          fallback: instruction.standaloneFallback,
        })
      }
      continue
    }
    prompts.push({
      title: instruction.label,
      when: instruction.when,
      forms: instruction.forms,
      fallback: instruction.standaloneFallback,
    })
  }

  for (const prompt of prompts) {
    if (prompt.fallback === undefined) continue
    if (prompt.when !== undefined && !evaluateRizzdeckPredicate(prompt.when, context, conditions)) continue
    const body = prompt.forms.brief.trim().length > 0 ? prompt.forms.brief.trim() : prompt.forms.nudge.trim()
    fallbacks.push({
      skill: prompt.fallback.skill,
      section: prompt.fallback.section,
      title: prompt.title,
      text: `**${prompt.title}**: ${body}`,
      callout: prompt.fallback.callout ?? DEFAULT_CALLOUT_KIND,
    })
  }
  return fallbacks
}

/**
 * The body of a skill: the title and the sections that are active.
 *
 * The body is the same for the standalone skill and for the full form of the rizzplay, so
 * that an agent reads the same text in both.
 */
export function renderSkillBody(compiled: CompiledSkill): string {
  const parts = [`# ${compiled.title}`]
  for (const section of compiled.sections) {
    parts.push(`## ${section.heading}`)
    for (const block of section.blocks) parts.push(block)
  }
  return `${parts.join("\n\n")}\n`
}
