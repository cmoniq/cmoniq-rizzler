/**
 * Schema types for owner-defined generic live-guidance contributions compiled into a rizzplay
 * (`SRQ-RIZ-109`, `SRQ-RZL-001`, `SRQ-RZL-002`).
 *
 * Compiled contributions hold strictly declarative templates, allowed `factKeys`, generic
 * session/fact matching, pacing, expiry, settlement checks, and adherence checks — never
 * executable payloads and never mutable session facts.
 */
import { createHash } from "node:crypto"
import { canonicalJson } from "./canonical-json.js"
import type {
  RizzdeckAdherenceCheck,
  RizzdeckFollowUpCheck,
  RizzdeckForms,
  RizzdeckPredicate,
  RizzdeckPriority,
  RizzdeckPriorityWhen,
  RizzdeckSituationCheck,
  RizzdeckWorkCondition,
} from "./types.js"

/** Canonical runtime events that a generic contribution may evaluate on. */
export const RIZZDECK_CONTRIBUTION_EVENTS = [
  "prompt",
  "tool.before",
  "tool.after",
  "compaction.after",
] as const

/** One canonical runtime event for a generic contribution. */
export type RizzdeckContributionEvent = (typeof RIZZDECK_CONTRIBUTION_EVENTS)[number]

/** Delivery cadence for a generic contribution: standing (`ongoing`), recurring per-turn (`per-turn`), or one-shot step (`step`). */
export const RIZZDECK_CONTRIBUTION_CADENCES = ["ongoing", "per-turn", "step"] as const

/** One delivery cadence for a generic contribution. */
export type RizzdeckContributionCadence = (typeof RIZZDECK_CONTRIBUTION_CADENCES)[number]

/** Declarative comparison operators supported against published `contribute.facts`. */
export const RIZZDECK_FACT_CONDITION_OPS = [
  "eq",
  "neq",
  "gt",
  "gte",
  "lt",
  "lte",
  "in",
  "includes",
  "exists",
  "matches",
] as const

/** One declarative comparison operator for a contribution fact check. */
export type RizzdeckFactConditionOp = (typeof RIZZDECK_FACT_CONDITION_OPS)[number]

/** Valid owner or local contribution identifier pattern (`<owner>/<id>`). */
export const RIZZDECK_CONTRIBUTION_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/

/** Valid dynamic fact key pattern declared in `factKeys`. */
export const RIZZDECK_FACT_KEY_PATTERN = /^[a-zA-Z][a-zA-Z0-9._-]{0,63}$/

/**
 * Fact key names forbidden in the common contribution contract so raw prompts, command outputs,
 * process environments, and credentials are never exported through live contributions.
 */
export const FORBIDDEN_CONTRIBUTION_FACT_KEY_PATTERN =
  /(?:^|[._-])(raw[_-]?prompt|prompt[_-]?text|user[_-]?prompt|command[_-]?output|stdout|stderr|secret|password|passwd|token|api[_-]?key|credential|auth(?:orization)?|cookie|private[_-]?key|env|environ)(?:$|[._-])/i

/** Primitive value accepted inside a declarative fact condition. */
export type RizzdeckFactScalar = string | number | boolean

/** One declarative predicate over a single declared fact key in `contribute.facts`. */
export interface RizzdeckFactCondition {
  readonly fact: string
  readonly op: RizzdeckFactConditionOp
  readonly value?: RizzdeckFactScalar | readonly RizzdeckFactScalar[]
}

/**
 * Declarative matching criteria evaluated generically by `rizzstructions` using common session
 * facts and published `contribute.facts`.
 */
export interface RizzdeckContributionMatch {
  readonly events?: readonly RizzdeckContributionEvent[]
  readonly programs?: readonly string[]
  readonly excludePrograms?: readonly string[]
  readonly models?: readonly string[]
  readonly excludeModels?: readonly string[]
  readonly modelMatches?: string
  readonly projects?: readonly string[]
  readonly scopes?: readonly string[]
  readonly when?: RizzdeckWorkCondition
  readonly any?: readonly RizzdeckWorkCondition[]
  readonly factConditions?: readonly RizzdeckFactCondition[]
}

/** Generic pacing and delivery-allowance settings (spent strictly on confirmed emission). */
export interface RizzdeckContributionPace {
  readonly maxPerTurn?: number
  readonly maxPerSession?: number
  /** When true, one confirmed delivery of a revision suppresses further deliveries of that same revision. */
  readonly perRevision?: boolean
  readonly cooldownTurns?: number
}

/** One owner-defined generic contribution declared in `rizzdeck.json`. */
export interface RizzdeckContribution {
  readonly id: string
  readonly label: string
  readonly purpose?: string
  /** Optional stable historical delivery/adherence ID preserved when migrating a legacy built-in rule. */
  readonly wireId?: string
  /** Optional legacy built-in rule ID suppressed while this live contribution is active in a session. */
  readonly supersedesLegacyRuleId?: string
  readonly when?: RizzdeckPredicate
  readonly on: readonly RizzdeckContributionEvent[]
  readonly priority?: RizzdeckPriority
  readonly priorityWhen?: RizzdeckPriorityWhen
  /** Optional delivery cadence (`"ongoing"` default, or `"per-turn"` for recurring full/nudge cues). */
  readonly cadence?: RizzdeckContributionCadence
  /** Closed allowlist of dynamic fact keys permitted in `contribute.facts` and `{{factKey}}` slots. */
  readonly factKeys: readonly string[]
  /** Optional per-fact-key array join separator when rendering array facts into templates (defaults to `", "`). */
  readonly factJoin?: Readonly<Record<string, string>>
  readonly match?: RizzdeckContributionMatch
  readonly pace?: RizzdeckContributionPace
  /** Maximum freshness age of `contribute.observedAt` in milliseconds. */
  readonly maxAgeMs?: number
  /** Declarative `tool.after` condition(s) that settle a confirmed delivery for its current revision. */
  readonly settledBy?: RizzdeckFollowUpCheck | readonly RizzdeckFollowUpCheck[]
  readonly followUpCheck?: RizzdeckFollowUpCheck
  readonly followUpChecks?: readonly RizzdeckFollowUpCheck[]
  readonly situationCheck?: RizzdeckSituationCheck
  readonly adherenceChecks?: readonly RizzdeckAdherenceCheck[]
  readonly forms: RizzdeckForms
}

/** Compiled, read-only contribution content stored in a rizzplay and referenced by `content.ref` + `content.digest`. */
export interface RizzplayContribution {
  readonly id: string
  /** Owner-scoped canonical reference `<owner>/<id>`. */
  readonly ref: string
  /** Deterministic content digest `sha256:<64-hex>` covering all compiled content fields. */
  readonly digest: string
  readonly owner: string
  readonly label: string
  readonly purpose?: string
  readonly wireId?: string
  readonly supersedesLegacyRuleId?: string
  readonly on: readonly RizzdeckContributionEvent[]
  readonly priority: RizzdeckPriority
  readonly priorityWhen?: RizzdeckPriorityWhen
  readonly cadence?: RizzdeckContributionCadence
  readonly factKeys: readonly string[]
  readonly factJoin?: Readonly<Record<string, string>>
  readonly match?: RizzdeckContributionMatch
  readonly pace?: RizzdeckContributionPace
  readonly maxAgeMs?: number
  readonly settledBy?: readonly RizzdeckFollowUpCheck[]
  readonly followUpCheck?: RizzdeckFollowUpCheck
  readonly followUpChecks?: readonly RizzdeckFollowUpCheck[]
  readonly situationCheck?: RizzdeckSituationCheck
  readonly forms: {
    readonly full: string
    readonly brief: string
    readonly nudge: string
  }
}

/** Compute the deterministic `sha256:<hex>` digest of one compiled `RizzplayContribution`. */
export function computeContributionDigest(content: Omit<RizzplayContribution, "digest">): string {
  return `sha256:${createHash("sha256").update(canonicalJson(content)).digest("hex")}`
}
