/**
 * Declarative matching, pacing, settlement, and fact-condition validators for rizzdeck
 * `contributions[]` entries (`SRQ-RZL-002`, `SRQ-RIZ-109`).
 */
import { isPlainObject } from "@cmoniq/cmoniq-config"
import { RIZZDECK_CONTRIBUTION_EVENTS, RIZZDECK_FACT_CONDITION_OPS } from "./contribution-types.js"
import type { RizzdeckProblem } from "./errors.js"
import { RIZZDECK_FOLLOW_UP_CONDITIONS, RIZZDECK_WORK_CONDITIONS } from "./types.js"
import { checkAllowedKeys } from "./validate-checks.js"
import { checkWorkCondition } from "./validate-work-conditions.js"

const MATCH_ALLOWED_KEYS = [
  "events",
  "programs",
  "excludePrograms",
  "models",
  "excludeModels",
  "modelMatches",
  "projects",
  "scopes",
  "when",
  "any",
  "factConditions",
] as const
const PACE_ALLOWED_KEYS = ["maxPerTurn", "maxPerSession", "perRevision", "cooldownTurns"] as const
const FACT_CONDITION_ALLOWED_KEYS = ["fact", "op", "value"] as const

function isFactScalar(value: unknown): value is string | number | boolean {
  return typeof value === "string" || (typeof value === "number" && Number.isFinite(value)) || typeof value === "boolean"
}

function checkStringList(value: unknown, where: string, field: string, problems: RizzdeckProblem[]): void {
  if (value === undefined) return
  if (!Array.isArray(value) || value.length === 0 || value.some((item) => typeof item !== "string" || item.trim() === "")) {
    problems.push({
      cause: `the ${field} of ${where} is not a non-empty list of strings.`,
      nearest: `${field} holds one or more non-empty strings.`,
      wayOut: `Write ${field} of ${where} as a non-empty list of strings, or remove ${field}.`,
    })
  }
}

/** Validate a positive integer option (>= 1). */
export function checkPositiveIntOption(value: unknown, where: string, field: string, problems: RizzdeckProblem[]): void {
  if (value === undefined) return
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    problems.push({
      cause: `the ${field} of ${where} is ${JSON.stringify(value)}, not a positive integer.`,
      nearest: `${field} must be an integer >= 1.`,
      wayOut: `Set ${field} of ${where} to an integer >= 1, or remove it.`,
    })
  }
}

/** Validate a contribution event list (`on` or `match.events`). */
export function checkContributionEvents(
  value: unknown,
  where: string,
  field: string,
  required: boolean,
  problems: RizzdeckProblem[],
): void {
  if (value === undefined) {
    if (!required) return
    problems.push({
      cause: `${where} names no ${field} events.`,
      nearest: `Valid events: ${RIZZDECK_CONTRIBUTION_EVENTS.join(", ")}.`,
      wayOut: `Set ${field} of ${where} to a non-empty list of valid events.`,
    })
    return
  }
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.some((ev) => typeof ev !== "string" || !(RIZZDECK_CONTRIBUTION_EVENTS as readonly string[]).includes(ev))
  ) {
    problems.push({
      cause: `the ${field} of ${where} holds an invalid event list (${JSON.stringify(value)}).`,
      nearest: `Valid events: ${RIZZDECK_CONTRIBUTION_EVENTS.join(", ")}.`,
      wayOut: `Use only valid contribution events in ${field} of ${where}.`,
    })
  }
}

function checkFactConditions(
  list: unknown,
  where: string,
  declaredFactKeys: ReadonlySet<string>,
  problems: RizzdeckProblem[],
): void {
  if (list === undefined) return
  if (!Array.isArray(list) || list.length === 0) {
    problems.push({
      cause: `the factConditions of ${where} is not a non-empty list.`,
      wayOut: `Write factConditions of ${where} as a non-empty list, or omit it.`,
    })
    return
  }
  list.forEach((entry, idx) => {
    const place = `${where}.factConditions[${idx}]`
    if (!isPlainObject(entry)) {
      problems.push({ cause: `${place} is not an object.`, wayOut: `Write ${place} with fact, op, and optional value.` })
      return
    }
    checkAllowedKeys(entry, FACT_CONDITION_ALLOWED_KEYS, place, problems)
    const fact = entry["fact"]
    if (typeof fact !== "string" || !declaredFactKeys.has(fact)) {
      problems.push({
        cause: `${place} references undeclared fact "${String(fact)}".`,
        nearest: declaredFactKeys.size > 0 ? `Declared factKeys: ${[...declaredFactKeys].join(", ")}.` : "No factKeys declared.",
        wayOut: `Declare "${String(fact)}" in factKeys or reference an existing fact key in ${place}.`,
      })
    }
    const op = entry["op"]
    if (typeof op !== "string" || !(RIZZDECK_FACT_CONDITION_OPS as readonly string[]).includes(op)) {
      problems.push({
        cause: `${place} uses unknown operator "${String(op)}".`,
        nearest: `Allowed operators: ${RIZZDECK_FACT_CONDITION_OPS.join(", ")}.`,
        wayOut: `Set op of ${place} to one of the allowed operators.`,
      })
      return
    }
    const value = entry["value"]
    if (op === "exists") {
      if (value !== undefined && typeof value !== "boolean") {
        problems.push({ cause: `${place} with op "exists" must omit value or use a boolean.`, wayOut: `Use true/false or omit value in ${place}.` })
      }
      return
    }
    if (op === "in") {
      if (!Array.isArray(value) || value.length === 0 || !value.every(isFactScalar)) {
        problems.push({ cause: `${place} with op "in" needs a non-empty array of scalar values.`, wayOut: `Provide a non-empty array of strings/numbers/booleans in ${place}.` })
      }
      return
    }
    if (op === "matches") {
      if (typeof value !== "string" || value.length === 0) {
        problems.push({ cause: `${place} with op "matches" needs a non-empty regex string.`, wayOut: `Provide a valid regular expression in ${place}.` })
      } else {
        try {
          new RegExp(value, "i")
        } catch (error) {
          problems.push({ cause: `${place} regex failed to compile (${(error as Error).message}).`, wayOut: `Fix the regex in ${place}.` })
        }
      }
      return
    }
    if (op === "gt" || op === "gte" || op === "lt" || op === "lte") {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        problems.push({ cause: `${place} with op "${op}" needs a finite number.`, wayOut: `Provide a finite number in ${place}.` })
      }
      return
    }
    if (!isFactScalar(value)) {
      problems.push({ cause: `${place} with op "${op}" needs a string, number, or boolean value.`, wayOut: `Provide a scalar value in ${place}.` })
    }
  })
}

/** Validate optional declarative `match` block on a contribution. */
export function checkContributionMatch(
  match: unknown,
  where: string,
  declaredFactKeys: ReadonlySet<string>,
  problems: RizzdeckProblem[],
): void {
  if (match === undefined) return
  if (!isPlainObject(match)) {
    problems.push({ cause: `the match of ${where} is not an object.`, wayOut: `Write match of ${where} as an object.` })
    return
  }
  const place = `${where}.match`
  checkAllowedKeys(match, MATCH_ALLOWED_KEYS, place, problems)
  checkContributionEvents(match["events"], place, "events", false, problems)
  for (const field of ["programs", "excludePrograms", "models", "excludeModels", "projects", "scopes"] as const) {
    checkStringList(match[field], place, field, problems)
  }
  if (match["modelMatches"] !== undefined) {
    if (typeof match["modelMatches"] !== "string" || match["modelMatches"].length === 0) {
      problems.push({ cause: `modelMatches of ${place} must be a non-empty regex string.`, wayOut: `Provide a valid regex for modelMatches in ${place}.` })
    } else {
      try {
        new RegExp(match["modelMatches"], "i")
      } catch (error) {
        problems.push({ cause: `modelMatches of ${place} is not a valid regex (${(error as Error).message}).`, wayOut: `Fix modelMatches in ${place}.` })
      }
    }
  }
  if (match["when"] !== undefined) checkWorkCondition(match["when"], `${place}.when`, RIZZDECK_WORK_CONDITIONS, problems)
  if (match["any"] !== undefined) {
    if (!Array.isArray(match["any"]) || match["any"].length === 0) {
      problems.push({ cause: `${place}.any must be a non-empty list of work conditions.`, wayOut: `Provide one or more work conditions in ${place}.any.` })
    } else {
      match["any"].forEach((entry, idx) => checkWorkCondition(entry, `${place}.any[${idx}]`, RIZZDECK_WORK_CONDITIONS, problems))
    }
  }
  checkFactConditions(match["factConditions"], place, declaredFactKeys, problems)
}

/** Validate optional `pace` block on a contribution. */
export function checkContributionPace(pace: unknown, where: string, problems: RizzdeckProblem[]): void {
  if (pace === undefined) return
  if (!isPlainObject(pace)) {
    problems.push({ cause: `the pace of ${where} is not an object.`, wayOut: `Write pace of ${where} as an object.` })
    return
  }
  const place = `${where}.pace`
  checkAllowedKeys(pace, PACE_ALLOWED_KEYS, place, problems)
  checkPositiveIntOption(pace["maxPerTurn"], place, "maxPerTurn", problems)
  checkPositiveIntOption(pace["maxPerSession"], place, "maxPerSession", problems)
  checkPositiveIntOption(pace["cooldownTurns"], place, "cooldownTurns", problems)
  if (pace["perRevision"] !== undefined && typeof pace["perRevision"] !== "boolean") {
    problems.push({ cause: `perRevision of ${place} must be a boolean.`, wayOut: `Set perRevision of ${place} to true or false.` })
  }
}

/** Validate optional `settledBy` history-observable condition(s) on a contribution. */
export function checkContributionSettledBy(settledBy: unknown, where: string, problems: RizzdeckProblem[]): void {
  if (settledBy === undefined) return
  if (Array.isArray(settledBy)) {
    if (settledBy.length === 0) {
      problems.push({ cause: `settledBy of ${where} is an empty list.`, wayOut: `Add at least one follow-up condition to settledBy of ${where}, or omit it.` })
      return
    }
    settledBy.forEach((entry, idx) => checkWorkCondition(entry, `${where}.settledBy[${idx}]`, RIZZDECK_FOLLOW_UP_CONDITIONS, problems))
    return
  }
  checkWorkCondition(settledBy, `the settledBy of ${where}`, RIZZDECK_FOLLOW_UP_CONDITIONS, problems)
}
