/**
 * The compilation of a rizzdeck into a rizzplay.
 *
 * A rizzplay is the read-only JSON of the prompts of a tool: `rizzstructions` reads it and
 * paces the prompts, and nobody edits it. The compilation carries the hash of its inputs, so
 * that a consumer can tell two rizzplays apart without reading them.
 */
import { createHash } from "node:crypto"
import { canonicalJson } from "./canonical-json.js"
import { compileSkill, renderSkillBody, type CompiledEmphasis } from "./compile-skill.js"
import { compileWorkflowInstructionEntries } from "./compile-workflows.js"
import { readDeckFile } from "./read-deck-file.js"
import type { RizzdeckContext } from "./context.js"
import { evaluateRizzdeckPredicate } from "./predicates.js"
import { validateRizzdeck } from "./validate-rizzdeck.js"
import { computeContributionDigest, type RizzplayContribution } from "./contribution-types.js"
import {
  isWorkflowConditionalInstruction,
  parseDeclaredWorkflows,
  readDeclaredWorkflowContent,
} from "./workflow-parse.js"
import type {
  Rizzdeck,
  RizzdeckFollowUpCheck,
  RizzdeckPredicate,
  RizzdeckPriority,
  RizzdeckPriorityWhen,
  RizzdeckSituationCheck,
  RizzdeckStandaloneFallback,
  RizzdeckTrigger,
  RizzdeckTriggerWindow,
  RizzdeckUntil,
  RizzdeckWorkCondition,
} from "./types.js"

/** The three forms of a prompt of a rizzplay. */
export interface RizzplayForms {
  readonly full: string
  readonly brief: string
  readonly nudge: string
}

/** One skill of a rizzplay. */
export interface RizzplaySkill {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly license?: string
  /** The prompt is delivered in every session, without waiting for a trigger. */
  readonly always: boolean
  readonly priority: RizzdeckPriority
  /** The condition under which the priority of the prompt changes. */
  readonly priorityWhen?: RizzdeckPriorityWhen
  /** The triggers of the prompt: the ones of the deck and the ones of the active slices. */
  readonly triggers: readonly RizzdeckTrigger[]
  /** Optional history-observable condition proving the follow-up action was carried out. */
  readonly followUpCheck?: RizzdeckFollowUpCheck
  /** Optional alternative follow-up conditions (satisfied when any condition matches). */
  readonly followUpChecks?: readonly RizzdeckFollowUpCheck[]
  /** Optional history-observable condition showing that the situation of the skill occurred. */
  readonly situationCheck?: RizzdeckSituationCheck
  /** The emphasis of the active slices. */
  readonly emphasis: readonly CompiledEmphasis[]
  readonly forms: RizzplayForms
}

/** One prompt of a rizzplay: a reminder or a conditional instruction. */
export interface RizzplayPrompt {
  readonly id: string
  readonly title: string
  readonly purpose?: string
  /** The situation of a reminder and the conditions that show it; a conditional instruction has none. */
  readonly situation?: string
  readonly triggers?: readonly RizzdeckWorkCondition[]
  readonly when?: RizzdeckPredicate
  readonly on?: string | readonly string[]
  readonly priority: RizzdeckPriority
  readonly priorityWhen?: RizzdeckPriorityWhen
  readonly trigger?: RizzdeckTriggerWindow
  readonly until?: RizzdeckUntil
  readonly followUpCheck?: RizzdeckFollowUpCheck
  readonly followUpChecks?: readonly RizzdeckFollowUpCheck[]
  readonly situationCheck?: RizzdeckSituationCheck
  readonly forms: RizzplayForms
  readonly standaloneFallback?: RizzdeckStandaloneFallback
}

/** A rizzplay: the read-only JSON of the prompts of a tool. */
export interface Rizzplay {
  readonly schemaVersion: number
  readonly tool: string
  readonly version: string
  /** The rizzdeck the rizzplay was compiled from. */
  readonly sourceRizzdeck: string
  /** The hash of the inputs of the compilation. */
  readonly inputHash: string
  readonly readOnly: true
  readonly skills: readonly RizzplaySkill[]
  readonly reminders: readonly RizzplayPrompt[]
  readonly conditionalInstructions: readonly RizzplayPrompt[]
  /** Optional compiled owner-defined live guidance contributions (`SRQ-RIZ-109`). */
  readonly contributions?: readonly RizzplayContribution[]
}

/** The priority of a prompt: the one of the deck, or the one of its priorityWhen. */
function priorityOf(
  priority: RizzdeckPriority | undefined,
  priorityWhen: RizzdeckPriorityWhen | undefined,
  context: RizzdeckContext,
  conditions: Rizzdeck["conditions"],
): RizzdeckPriority {
  if (priorityWhen !== undefined && evaluateRizzdeckPredicate(priorityWhen.when, context, conditions)) {
    return priorityWhen.priority
  }
  return priority ?? "normal"
}

/** Remove `adherenceChecks` from an entry before hashing compiled rizzplay inputs. */
function withoutAdherenceChecks<T extends { readonly adherenceChecks?: unknown }>(entry: T): Omit<T, "adherenceChecks"> {
  if (!("adherenceChecks" in entry)) return entry
  const { adherenceChecks: _ignored, ...rest } = entry
  return rest
}

/** The hash of the inputs of a compilation: the deck and the context it was compiled against. */
function inputHashOf(deck: Rizzdeck, context: RizzdeckContext): string {
  const material = {
    deck: {
      schemaVersion: deck.schemaVersion,
      tool: deck.tool,
      version: deck.version,
      configDefaults: deck.configDefaults ?? {},
      conditions: deck.conditions ?? {},
      skills: deck.skills.map(withoutAdherenceChecks),
      reminders: (deck.reminders ?? []).map(withoutAdherenceChecks),
      conditionalInstructions: (deck.conditionalInstructions ?? []).map(withoutAdherenceChecks),
      ...((deck.contributions ?? []).length > 0
        ? { contributions: (deck.contributions ?? []).map(withoutAdherenceChecks) }
        : {}),
      ...(deck.workflows !== undefined
        ? { workflows: deck.workflows, workflowContent: readDeclaredWorkflowContent(deck) }
        : {}),
      files: deck.files,
    },
    context: {
      config: context.config ?? {},
      tools: context.tools ?? {},
      target: context.target ?? {},
    },
  }
  return createHash("sha256").update(canonicalJson(material)).digest("hex")
}

/**
 * Compile the prompts of a deck into a rizzplay.
 *
 * Only the prompts that are active in this context are compiled, and only the skills that
 * declare a rizzplay part: a skill without one is a standalone skill of the tool itself.
 */
export function compileRizzplay(deck: Rizzdeck, context: RizzdeckContext = {}): Rizzplay {
  validateRizzdeck(deck)
  const conditions = deck.conditions ?? {}

  const skills: RizzplaySkill[] = []
  for (const skill of deck.skills) {
    if (skill.when !== undefined && !evaluateRizzdeckPredicate(skill.when, context, conditions)) continue
    const compiled = compileSkill(deck, skill, context)
    const brief = [skill.rizzplay.forms.brief, ...activeBriefParts(skill.rizzplay.briefParts, context, conditions)]
      .map((text) => text.trim())
      .filter((text) => text.length > 0)
      .join(" ")
    skills.push({
      id: skill.id,
      title: skill.title,
      description: compiled.description,
      ...(skill.license !== undefined ? { license: skill.license } : {}),
      always: skill.rizzplay.always ?? false,
      priority: priorityOf(skill.rizzplay.priority, skill.rizzplay.priorityWhen, context, conditions),
      ...(skill.rizzplay.priorityWhen !== undefined ? { priorityWhen: skill.rizzplay.priorityWhen } : {}),
      triggers: compiled.triggers,
      ...(skill.rizzplay.followUpCheck !== undefined ? { followUpCheck: skill.rizzplay.followUpCheck } : {}),
      ...(skill.rizzplay.followUpChecks !== undefined ? { followUpChecks: skill.rizzplay.followUpChecks } : {}),
      ...(skill.rizzplay.situationCheck !== undefined ? { situationCheck: skill.rizzplay.situationCheck } : {}),
      emphasis: compiled.emphasis,
      forms: { full: renderSkillBody(compiled), brief, nudge: skill.rizzplay.forms.nudge },
    })
  }

  const reminders: RizzplayPrompt[] = []
  for (const reminder of deck.reminders ?? []) {
    if (reminder.when !== undefined && !evaluateRizzdeckPredicate(reminder.when, context, conditions)) continue
    reminders.push({
      id: reminder.id,
      title: reminder.title,
      ...(reminder.purpose !== undefined ? { purpose: reminder.purpose } : {}),
      ...(reminder.situation !== undefined ? { situation: reminder.situation } : {}),
      ...(reminder.triggers !== undefined ? { triggers: reminder.triggers } : {}),
      ...(reminder.when !== undefined ? { when: reminder.when } : {}),
      ...(reminder.on !== undefined ? { on: reminder.on } : {}),
      priority: priorityOf(reminder.priority, reminder.priorityWhen, context, conditions),
      ...(reminder.priorityWhen !== undefined ? { priorityWhen: reminder.priorityWhen } : {}),
      ...(reminder.trigger !== undefined ? { trigger: reminder.trigger } : {}),
      ...(reminder.until !== undefined ? { until: reminder.until } : {}),
      ...(reminder.followUpCheck !== undefined ? { followUpCheck: reminder.followUpCheck } : {}),
      ...(reminder.followUpChecks !== undefined ? { followUpChecks: reminder.followUpChecks } : {}),
      ...(reminder.situationCheck !== undefined ? { situationCheck: reminder.situationCheck } : {}),
      forms: {
        full: readDeckFile(deck, reminder.forms.fullFile).trim(),
        brief: reminder.forms.brief,
        nudge: reminder.forms.nudge,
      },
      ...(reminder.standaloneFallback !== undefined ? { standaloneFallback: reminder.standaloneFallback } : {}),
    })
  }

  const conditionalInstructions: RizzplayPrompt[] = []
  const parsedWorkflows = parseDeclaredWorkflows(deck)
  for (const instruction of deck.conditionalInstructions ?? []) {
    if (instruction.when !== undefined && !evaluateRizzdeckPredicate(instruction.when, context, conditions)) continue
    if (isWorkflowConditionalInstruction(instruction)) {
      if (parsedWorkflows === undefined) continue
      const resolvedPriority = priorityOf(instruction.priority, instruction.priorityWhen, context, conditions)
      for (const compiled of compileWorkflowInstructionEntries(instruction, parsedWorkflows, resolvedPriority)) {
        conditionalInstructions.push({
          id: compiled.id,
          title: compiled.title,
          ...(instruction.when !== undefined ? { when: instruction.when } : {}),
          on: [...compiled.on],
          priority: compiled.priority,
          ...(instruction.priorityWhen !== undefined ? { priorityWhen: instruction.priorityWhen } : {}),
          trigger: compiled.trigger,
          until: compiled.until,
          ...(instruction.followUpCheck !== undefined ? { followUpCheck: instruction.followUpCheck } : {}),
          ...(instruction.followUpChecks !== undefined ? { followUpChecks: instruction.followUpChecks } : {}),
          ...(instruction.situationCheck !== undefined ? { situationCheck: instruction.situationCheck } : {}),
          forms: compiled.forms,
          ...(instruction.standaloneFallback !== undefined
            ? { standaloneFallback: instruction.standaloneFallback }
            : {}),
        })
      }
      continue
    }
    conditionalInstructions.push({
      id: instruction.id,
      title: instruction.label,
      ...(instruction.purpose !== undefined ? { purpose: instruction.purpose } : {}),
      ...(instruction.when !== undefined ? { when: instruction.when } : {}),
      on: instruction.on,
      priority: priorityOf(instruction.priority, instruction.priorityWhen, context, conditions),
      ...(instruction.priorityWhen !== undefined ? { priorityWhen: instruction.priorityWhen } : {}),
      ...(instruction.trigger !== undefined ? { trigger: instruction.trigger } : {}),
      ...(instruction.until !== undefined ? { until: instruction.until } : {}),
      ...(instruction.followUpCheck !== undefined ? { followUpCheck: instruction.followUpCheck } : {}),
      ...(instruction.followUpChecks !== undefined ? { followUpChecks: instruction.followUpChecks } : {}),
      ...(instruction.situationCheck !== undefined ? { situationCheck: instruction.situationCheck } : {}),
      forms: {
        full: readDeckFile(deck, instruction.forms.fullFile).trim(),
        brief: instruction.forms.brief,
        nudge: instruction.forms.nudge,
      },
      ...(instruction.standaloneFallback !== undefined
        ? { standaloneFallback: instruction.standaloneFallback }
        : {}),
    })
  }

  const contributions: RizzplayContribution[] = []
  for (const contribution of deck.contributions ?? []) {
    if (contribution.when !== undefined && !evaluateRizzdeckPredicate(contribution.when, context, conditions)) continue
    const settledBy =
      contribution.settledBy === undefined
        ? undefined
        : Array.isArray(contribution.settledBy)
          ? [...contribution.settledBy]
          : [contribution.settledBy]
    const body: Omit<RizzplayContribution, "digest"> = {
      id: contribution.id,
      ref: `${deck.tool}/${contribution.id}`,
      owner: deck.tool,
      label: contribution.label,
      ...(contribution.purpose !== undefined ? { purpose: contribution.purpose } : {}),
      ...(contribution.wireId !== undefined ? { wireId: contribution.wireId } : {}),
      ...(contribution.supersedesLegacyRuleId !== undefined
        ? { supersedesLegacyRuleId: contribution.supersedesLegacyRuleId }
        : {}),
      on: [...contribution.on],
      priority: priorityOf(contribution.priority, contribution.priorityWhen, context, conditions),
      ...(contribution.priorityWhen !== undefined ? { priorityWhen: contribution.priorityWhen } : {}),
      ...(contribution.cadence !== undefined ? { cadence: contribution.cadence } : {}),
      factKeys: [...contribution.factKeys],
      ...(contribution.factJoin !== undefined ? { factJoin: { ...contribution.factJoin } } : {}),
      ...(contribution.match !== undefined ? { match: contribution.match } : {}),
      ...(contribution.pace !== undefined ? { pace: contribution.pace } : {}),
      ...(contribution.maxAgeMs !== undefined ? { maxAgeMs: contribution.maxAgeMs } : {}),
      ...(settledBy !== undefined ? { settledBy } : {}),
      ...(contribution.followUpCheck !== undefined ? { followUpCheck: contribution.followUpCheck } : {}),
      ...(contribution.followUpChecks !== undefined ? { followUpChecks: contribution.followUpChecks } : {}),
      ...(contribution.situationCheck !== undefined ? { situationCheck: contribution.situationCheck } : {}),
      forms: {
        full: readDeckFile(deck, contribution.forms.fullFile).trim(),
        brief: contribution.forms.brief,
        nudge: contribution.forms.nudge,
      },
    }
    contributions.push({ ...body, digest: computeContributionDigest(body) })
  }

  return {
    schemaVersion: 1,
    tool: deck.tool,
    version: deck.version,
    sourceRizzdeck: deck.source,
    inputHash: inputHashOf(deck, context),
    readOnly: true,
    skills,
    reminders,
    conditionalInstructions,
    ...(contributions.length > 0 ? { contributions } : {}),
  }
}

/** The parts of the brief form that are active in this context. */
function activeBriefParts(
  parts: readonly { readonly when: RizzdeckPredicate; readonly text: string }[] | undefined,
  context: RizzdeckContext,
  conditions: Rizzdeck["conditions"],
): string[] {
  const texts: string[] = []
  for (const part of parts ?? []) {
    if (!evaluateRizzdeckPredicate(part.when, context, conditions)) continue
    texts.push(part.text)
  }
  return texts
}
