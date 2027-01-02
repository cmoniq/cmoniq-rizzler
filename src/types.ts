/**
 * The schema of a rizzdeck: the one source of the usage skills, the reminders and the
 * conditional instructions of a tool.
 *
 * The wording is the wording of `rizzstructions`: a prompt has three forms and a priority, and the
 * deck adds what a registry cannot hold - conditions that are computed from the config, the tools
 * and the target of the machine.
 */

import type { CmoniqToolService } from "@cmoniq/cmoniq-config"
import type { RizzdeckContribution } from "./contribution-types.js"
export * from "./contribution-types.js"

/** The version of the schema of a rizzdeck that this library understands. */
export const RIZZDECK_SCHEMA_VERSION = 1

/** The priority of a prompt, from the strongest to the weakest. */
export type RizzdeckPriority = "critical" | "high" | "normal" | "low"

/** The kind of a callout: a block that stands out in the text of a skill. */
export type RizzdeckCallout = "important" | "warning" | "note"

/** The kinds of a predicate, the ways a rizzdeck asks a question. */
export const RIZZDECK_PREDICATE_KINDS = [
  "all",
  "any",
  "not",
  "eq",
  "neq",
  "in",
  "exists",
  "condition",
] as const

/** The kinds of a callout, the ways a block of a skill stands out. */
export const RIZZDECK_CALLOUT_KINDS = ["important", "warning", "note"] as const

/** The priorities of a prompt, from the strongest to the weakest. */
export const RIZZDECK_PRIORITIES = ["critical", "high", "normal", "low"] as const

/**
 * A condition on the machine, computed from the context of a compilation.
 *
 * Every kind of the predicate reads one path of the context: `config.<key>` for the config of
 * the tool, `tools.<name>.<key>` for the tools of the machine and `target.<key>` for the IDE
 * the session runs in.
 */
export type RizzdeckPredicate =
  | { readonly all: readonly RizzdeckPredicate[] }
  | { readonly any: readonly RizzdeckPredicate[] }
  | { readonly not: RizzdeckPredicate }
  | { readonly eq: { readonly path: string; readonly value: unknown } }
  | { readonly neq: { readonly path: string; readonly value: unknown } }
  | { readonly in: { readonly path: string; readonly values: readonly unknown[] } }
  | { readonly exists: { readonly path: string } }
  | { readonly condition: { readonly name: string } }

/** The condition on the work under which a prompt of `rizzstructions` is needed now. */
export interface RizzdeckTrigger {
  readonly tools?: readonly string[]
  readonly pathContains?: readonly string[]
  readonly commandMatches?: string
  readonly outputMatches?: string
  readonly promptMatches?: string
  /** The pattern the agent's reading of an open request has to match. */
  readonly requestMatches?: string
}

/** The condition on the work of a session, as `rizzstructions` writes it. */
export interface RizzdeckWorkCondition {
  readonly tools?: readonly string[]
  readonly pathContains?: readonly string[]
  readonly commandMatches?: string
  /** The files or folders of which the path of a tool call or a shell command has to name one. */
  readonly namesPath?: readonly string[]
  /** The text that a line has to hold which a tool call added to a file of a git repository; read literally. */
  readonly addsText?: string
  readonly outputMatches?: string
  readonly promptMatches?: string
  /** The pattern the agent's reading of an open request has to match. */
  readonly requestMatches?: string
  readonly contractPhases?: readonly string[]
}

/** The conditions that the trigger of a skill or of a slice may name. */
export const RIZZDECK_SKILL_CONDITIONS = [
  "tools",
  "pathContains",
  "commandMatches",
  "outputMatches",
  "promptMatches",
  "requestMatches",
] as const satisfies readonly (keyof RizzdeckTrigger)[]

/** The conditions that the trigger and the until of a prompt may name: the ones `rizzstructions` knows. */
export const RIZZDECK_WORK_CONDITIONS = [
  ...RIZZDECK_SKILL_CONDITIONS,
  "namesPath",
  "addsText",
  "contractPhases",
] as const satisfies readonly (keyof RizzdeckWorkCondition)[]

/** The history-observable work condition proving the follow-up action of a prompt was carried out. */
export interface RizzdeckFollowUpCheck {
  readonly tools?: readonly string[]
  readonly pathContains?: readonly string[]
  readonly commandMatches?: string
}

/** The history-observable work condition showing that the situation of a prompt occurred. */
export type RizzdeckSituationCheck = RizzdeckFollowUpCheck

/** The conditions that the optional followUpCheck or situationCheck of a prompt may name. */
export const RIZZDECK_FOLLOW_UP_CONDITIONS = [
  "tools",
  "pathContains",
  "commandMatches",
] as const satisfies readonly (keyof RizzdeckFollowUpCheck)[]

/** Where an adherence check script runs. */
export const RIZZDECK_ADHERENCE_PLACEMENTS = ["pre-commit", "land-gate"] as const

/** One placement where an adherence check script runs. */
export type RizzdeckAdherencePlacement = (typeof RIZZDECK_ADHERENCE_PLACEMENTS)[number]

/** One adherence check declared on a skill, a reminder, or a conditional instruction. */
export interface RizzdeckAdherenceCheck {
  readonly id: string
  readonly where: RizzdeckAdherencePlacement
  readonly run: string
}

/** The ends of an activation window that need no condition. */
export const RIZZDECK_WINDOW_ENDS = ["step-end", "turn-end", "scope-end"] as const

/** The activation window of a prompt: the condition and the action that follows it. */
export interface RizzdeckTriggerWindow {
  readonly when: RizzdeckWorkCondition
  /**
   * The other conditions that open the window as well.
   *
   * The conditions of a window are alternatives: the window opens when one of them answers to
   * the work of the session. The condition above is the first of them, the ones below are the
   * rest - a close of rattorney through its tool and the same close through its command line
   * are two ways of one work, and a window that names both answers to both.
   */
  readonly any?: readonly RizzdeckWorkCondition[]
  readonly followUpAction: string
}

/** The end of the activation window of a prompt. */
export type RizzdeckUntil = (typeof RIZZDECK_WINDOW_ENDS)[number] | RizzdeckWorkCondition

/** The emphasis of a slice: a prefix and a callout that frame the block of the slice. */
export interface RizzdeckEmphasis {
  readonly when?: RizzdeckPredicate
  readonly prefix?: string
  readonly callout?: RizzdeckCallout
}

/** One slice of a section backed by a Markdown file inside the rizzdeck folder. */
export interface RizzdeckFileSlice {
  readonly file: string
  readonly workflow?: undefined
  readonly when?: RizzdeckPredicate
  readonly emphasis?: readonly RizzdeckEmphasis[]
  readonly triggers?: readonly RizzdeckTrigger[]
}

/** One slice of a section compiled explicitly from a workflow of the deck's declared workflow file. */
export interface RizzdeckWorkflowSlice {
  readonly file?: undefined
  readonly workflow: string
  readonly when?: RizzdeckPredicate
  readonly emphasis?: readonly RizzdeckEmphasis[]
  readonly triggers?: readonly RizzdeckTrigger[]
}

/** One slice of a section: either a file of the rizzdeck or a workflow of the declared workflow file. */
export type RizzdeckSlice = RizzdeckFileSlice | RizzdeckWorkflowSlice

/** One section of a skill: the slices that carry one part of the skill. */
export interface RizzdeckSection {
  readonly id: string
  readonly heading?: string
  readonly when?: RizzdeckPredicate
  readonly slices: readonly RizzdeckSlice[]
}

/** One part of a description that is only in the description while its condition holds. */
export interface RizzdeckDescriptionPart {
  readonly when: RizzdeckPredicate
  readonly text: string
}

/** The description of a skill: a fixed text and the parts that come and go. */
export interface RizzdeckDescription {
  readonly base: string
  readonly activeParts?: readonly RizzdeckDescriptionPart[]
}

/** The priority of a prompt, and the condition under which it changes. */
export interface RizzdeckPriorityWhen {
  readonly when: RizzdeckPredicate
  readonly priority: RizzdeckPriority
}

/** The rizzplay part of a skill: the prompt that `rizzstructions` delivers. */
export interface RizzdeckRizzplay {
  /** The prompt is delivered in every session, without waiting for a trigger. */
  readonly always?: boolean
  readonly priority: RizzdeckPriority
  readonly priorityWhen?: RizzdeckPriorityWhen
  readonly triggers?: readonly RizzdeckTrigger[]
  readonly followUpCheck?: RizzdeckFollowUpCheck
  readonly followUpChecks?: readonly RizzdeckFollowUpCheck[]
  readonly situationCheck?: RizzdeckSituationCheck
  readonly forms: { readonly brief: string; readonly nudge: string }
  readonly briefParts?: readonly RizzdeckDescriptionPart[]
}

/** One skill of a rizzdeck. */
export interface RizzdeckSkill {
  readonly id: string
  readonly when?: RizzdeckPredicate
  readonly license?: string
  readonly title: string
  readonly description: RizzdeckDescription
  readonly rizzplay: RizzdeckRizzplay
  readonly adherenceChecks?: readonly RizzdeckAdherenceCheck[]
  readonly sections: readonly RizzdeckSection[]
}

/** The three forms of a prompt of a rizzdeck: the full one lives in a file of the rizzdeck. */
export interface RizzdeckForms {
  readonly fullFile: string
  readonly brief: string
  readonly nudge: string
}

/**
 * The place a prompt takes in a standalone skill.
 *
 * A prompt that `rizzstructions` delivers does not vanish in a standalone skill: the fallback
 * names the skill and the section that carry it.
 */
export interface RizzdeckStandaloneFallback {
  readonly skill: string
  readonly section: string
  readonly callout?: RizzdeckCallout
}

/**
 * One reminder of a rizzdeck: an instruction that holds in every session, from its situation on.
 *
 * A reminder without a situation comes with the first message.
 */
export interface RizzdeckReminder {
  readonly id: string
  readonly title: string
  readonly purpose?: string
  /** When the work needs the reminder: the end of the sentence "You need it when ...". */
  readonly situation?: string
  /** The conditions that show that the situation begins; one that matches is enough. */
  readonly triggers?: readonly RizzdeckWorkCondition[]
  readonly when?: RizzdeckPredicate
  readonly on?: string | readonly string[]
  readonly priority?: RizzdeckPriority
  readonly priorityWhen?: RizzdeckPriorityWhen
  readonly trigger?: RizzdeckTriggerWindow
  readonly until?: RizzdeckUntil
  readonly followUpCheck?: RizzdeckFollowUpCheck
  readonly followUpChecks?: readonly RizzdeckFollowUpCheck[]
  readonly situationCheck?: RizzdeckSituationCheck
  readonly adherenceChecks?: readonly RizzdeckAdherenceCheck[]
  readonly forms: RizzdeckForms
  readonly standaloneFallback?: RizzdeckStandaloneFallback
}

/** One hand-authored conditional instruction of a rizzdeck: an instruction that speaks on its events. */
export interface RizzdeckManualConditionalInstruction {
  readonly id: string
  readonly label: string
  readonly purpose?: string
  readonly workflow?: undefined
  readonly when?: RizzdeckPredicate
  readonly on: string | readonly string[]
  readonly priority?: RizzdeckPriority
  readonly priorityWhen?: RizzdeckPriorityWhen
  readonly trigger?: RizzdeckTriggerWindow
  readonly until?: RizzdeckUntil
  readonly followUpCheck?: RizzdeckFollowUpCheck
  readonly followUpChecks?: readonly RizzdeckFollowUpCheck[]
  readonly situationCheck?: RizzdeckSituationCheck
  readonly adherenceChecks?: readonly RizzdeckAdherenceCheck[]
  readonly forms: RizzdeckForms
  readonly standaloneFallback?: RizzdeckStandaloneFallback
}

/**
 * One workflow-compiled conditional instruction entry of a rizzdeck (SRQ-RZL-019).
 *
 * Compiles each step-command group of the named workflow into a `tool.before` conditional
 * instruction with `until: "step-end"`.
 */
export interface RizzdeckWorkflowConditionalInstruction {
  readonly workflow: string
  readonly when?: RizzdeckPredicate
  readonly priority?: RizzdeckPriority
  readonly priorityWhen?: RizzdeckPriorityWhen
  readonly standaloneFallback?: RizzdeckStandaloneFallback
  readonly followUpCheck?: RizzdeckFollowUpCheck
  readonly followUpChecks?: readonly RizzdeckFollowUpCheck[]
  readonly situationCheck?: RizzdeckSituationCheck
  readonly adherenceChecks?: readonly RizzdeckAdherenceCheck[]
}

/** One conditional instruction of a rizzdeck: either hand-authored or compiled from a declared workflow. */
export type RizzdeckConditionalInstruction =
  | RizzdeckManualConditionalInstruction
  | RizzdeckWorkflowConditionalInstruction

/** Non-enumerable key storing the raw top-level keys read from `rizzdeck.json` for schema validation. */
export const RIZZDECK_DOCUMENT_KEYS = Symbol("rizzdeckDocumentKeys")

/** A rizzdeck: the schema, the conditions and the files the deck refers to. */
export interface Rizzdeck {
  readonly schemaVersion: number
  readonly tool: string
  readonly version: string
  readonly configDefaults?: Record<string, unknown>
  /**
   * The service of the tool: the command that starts it, its health address and whether the tool
   * needs a configuration before it starts. The init and the update of the tool write these three
   * values into the entry of the tool in the registry of the tools of the machine.
   */
  readonly service?: CmoniqToolService
  /**
   * Optional workflow specification file relative to the rizzdeck folder and inside the enclosing
   * project folder (e.g. `../WORKFLOWS.md`), used when slices or conditional instructions reference
   * workflows explicitly (SRQ-RZL-019).
   */
  readonly workflows?: string
  /** The UTF-8 text of the declared workflow file when present inside the enclosing project folder. */
  readonly workflowContent?: string
  readonly conditions?: Readonly<Record<string, RizzdeckPredicate>>
  readonly skills: readonly RizzdeckSkill[]
  readonly reminders?: readonly RizzdeckReminder[]
  readonly conditionalInstructions?: readonly RizzdeckConditionalInstruction[]
  readonly contributions?: readonly RizzdeckContribution[]
  /** The text of every file the deck refers to, by its name relative to the rizzdeck folder. */
  readonly files: Readonly<Record<string, string>>
  /** The rizzdeck.json the deck was loaded from. */
  readonly source: string
}
