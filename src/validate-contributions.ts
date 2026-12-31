/**
 * Strict schema validation for `contributions[]` in `rizzdeck.json` (`SRQ-RZL-002`, `SRQ-RIZ-109`).
 *
 * Refuses unknown fields, executable payload markers, undeclared `{{factKey}}` placeholders,
 * forbidden secret/prompt/output fact keys, invalid matching/pacing/expiry settings, and
 * malformed follow-up/settlement checks in one aggregated refusal.
 */
import { isPlainObject } from "@cmoniq/cmoniq-config"
import {
  FORBIDDEN_CONTRIBUTION_FACT_KEY_PATTERN,
  RIZZDECK_CONTRIBUTION_CADENCES,
  RIZZDECK_CONTRIBUTION_ID_PATTERN,
  RIZZDECK_FACT_KEY_PATTERN,
} from "./contribution-types.js"
import type { RizzdeckProblem } from "./errors.js"
import type { Rizzdeck } from "./types.js"
import { checkAdherenceChecks } from "./validate-adherence-checks.js"
import { checkAllowedKeys, checkPriority, checkPriorityWhen, checkText, checkWhen } from "./validate-checks.js"
import {
  checkContributionEvents,
  checkContributionMatch,
  checkContributionPace,
  checkContributionSettledBy,
  checkPositiveIntOption,
} from "./validate-contribution-rules.js"
import { checkFollowUpCheck, checkFollowUpChecks, checkSituationCheck } from "./validate-work-conditions.js"

const CONTRIBUTION_ALLOWED_KEYS = [
  "id",
  "label",
  "purpose",
  "wireId",
  "supersedesLegacyRuleId",
  "when",
  "on",
  "priority",
  "priorityWhen",
  "cadence",
  "factKeys",
  "factJoin",
  "match",
  "pace",
  "maxAgeMs",
  "settledBy",
  "followUpCheck",
  "followUpChecks",
  "situationCheck",
  "adherenceChecks",
  "forms",
] as const

const PLACEHOLDER_PATTERN = /\{\{\s*([^{}\s]+)\s*\}\}/g
const EXECUTABLE_TEMPLATE_PATTERN = /<script\b|javascript:|data:text\/html/i
const MAX_CONTRIBUTION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000
const MAX_FACT_JOIN_BYTES = 16

function checkContributionCadence(value: unknown, where: string, problems: RizzdeckProblem[]): void {
  if (value === undefined) return
  if (
    typeof value !== "string" ||
    !(RIZZDECK_CONTRIBUTION_CADENCES as readonly string[]).includes(value)
  ) {
    problems.push({
      cause: `the cadence of ${where} (${JSON.stringify(value)}) is not valid.`,
      nearest: `Allowed cadences: ${RIZZDECK_CONTRIBUTION_CADENCES.join(", ")}.`,
      wayOut: `Set cadence of ${where} to "ongoing" or "per-turn", or omit it.`,
    })
  }
}

function checkFactJoin(
  value: unknown,
  where: string,
  declaredFactKeys: ReadonlySet<string>,
  problems: RizzdeckProblem[],
): void {
  if (value === undefined) return
  if (!isPlainObject(value)) {
    problems.push({
      cause: `the factJoin of ${where} is not an object.`,
      wayOut: `Write factJoin of ${where} as an object mapping declared factKeys to short join separators.`,
    })
    return
  }
  for (const [key, sep] of Object.entries(value)) {
    if (!declaredFactKeys.has(key)) {
      problems.push({
        cause: `factJoin.${key} of ${where} is not listed in factKeys.`,
        nearest: declaredFactKeys.size > 0 ? `Declared factKeys: ${[...declaredFactKeys].join(", ")}.` : "No factKeys declared.",
        wayOut: `Declare "${key}" in factKeys of ${where} or remove factJoin.${key}.`,
      })
      continue
    }
    if (typeof sep !== "string" || Buffer.byteLength(sep, "utf8") > MAX_FACT_JOIN_BYTES || EXECUTABLE_TEMPLATE_PATTERN.test(sep)) {
      problems.push({
        cause: `factJoin.${key} of ${where} must be a short safe separator string (<= ${MAX_FACT_JOIN_BYTES} bytes).`,
        wayOut: `Set factJoin.${key} of ${where} to a plain separator such as "\\n", " | ", or ", ".`,
      })
    }
  }
}

function checkFactKeys(value: unknown, where: string, problems: RizzdeckProblem[]): Set<string> {
  const keys = new Set<string>()
  if (!Array.isArray(value)) {
    problems.push({
      cause: `the factKeys of ${where} is not a list.`,
      nearest: "factKeys is a list of declared dynamic fact key names (empty list allowed).",
      wayOut: `Write factKeys of ${where} as an array of strings.`,
    })
    return keys
  }
  value.forEach((raw, idx) => {
    if (typeof raw !== "string" || !RIZZDECK_FACT_KEY_PATTERN.test(raw)) {
      problems.push({
        cause: `factKeys[${idx}] of ${where} (${JSON.stringify(raw)}) is not a valid fact key.`,
        nearest: "A fact key starts with a letter and uses only letters, digits, '.', '_' or '-'.",
        wayOut: `Rename factKeys[${idx}] of ${where} to a valid identifier.`,
      })
      return
    }
    if (FORBIDDEN_CONTRIBUTION_FACT_KEY_PATTERN.test(raw)) {
      problems.push({
        cause: `factKeys[${idx}] of ${where} ("${raw}") names a forbidden prompt, command output, env, or credential key.`,
        nearest: "Contributions carry minimal structured domain facts only — never raw prompts, command output, env, or credentials.",
        wayOut: `Remove "${raw}" from factKeys of ${where} and publish only a minimal domain summary fact.`,
      })
      return
    }
    if (keys.has(raw)) {
      problems.push({
        cause: `factKeys of ${where} repeats "${raw}".`,
        wayOut: `List "${raw}" once in factKeys of ${where}.`,
      })
      return
    }
    keys.add(raw)
  })
  return keys
}

function checkTemplateText(
  text: string,
  formName: string,
  where: string,
  declaredFactKeys: ReadonlySet<string>,
  problems: RizzdeckProblem[],
): void {
  if (EXECUTABLE_TEMPLATE_PATTERN.test(text)) {
    problems.push({
      cause: `the ${formName} template of ${where} contains an executable markup or script payload.`,
      nearest: "Compiled contribution templates are strictly static prose with literal {{factKey}} placeholders.",
      wayOut: `Remove executable markup from ${formName} of ${where}.`,
    })
  }
  for (const match of text.matchAll(PLACEHOLDER_PATTERN)) {
    const key = match[1]
    if (!key || !declaredFactKeys.has(key)) {
      problems.push({
        cause: `the ${formName} template of ${where} uses placeholder "{{${key ?? ""}}}" which is not listed in factKeys.`,
        nearest: declaredFactKeys.size > 0 ? `Declared factKeys: ${[...declaredFactKeys].join(", ")}.` : "No factKeys declared.",
        wayOut: `Declare "${key ?? ""}" in factKeys of ${where} or remove the placeholder.`,
      })
    }
  }
}

function checkContributionForms(
  forms: unknown,
  where: string,
  files: Readonly<Record<string, string>>,
  declaredFactKeys: ReadonlySet<string>,
  problems: RizzdeckProblem[],
): void {
  if (!isPlainObject(forms)) {
    problems.push({
      cause: `the forms of ${where} are not an object.`,
      nearest: "Contribution forms hold fullFile, brief, and nudge.",
      wayOut: `Write forms of ${where} as an object with fullFile, brief, and nudge.`,
    })
    return
  }
  checkAllowedKeys(forms, ["fullFile", "brief", "nudge"], `the forms of ${where}`, problems)
  const fullFile = forms["fullFile"]
  if (typeof fullFile !== "string" || fullFile.length === 0) {
    problems.push({ cause: `the fullFile of ${where} names no file.`, wayOut: `Give fullFile of ${where} a markdown template path.` })
  } else if (!(fullFile in files)) {
    problems.push({
      cause: `the fullFile of ${where} names "${fullFile}", and the rizzdeck holds no such file.`,
      wayOut: `Add ${fullFile} to the rizzdeck or fix fullFile of ${where}.`,
    })
  } else {
    checkTemplateText(files[fullFile]!, "full", where, declaredFactKeys, problems)
  }
  checkText(forms["brief"], where, "brief", problems)
  checkText(forms["nudge"], where, "nudge", problems)
  if (typeof forms["brief"] === "string") checkTemplateText(forms["brief"], "brief", where, declaredFactKeys, problems)
  if (typeof forms["nudge"] === "string") checkTemplateText(forms["nudge"], "nudge", where, declaredFactKeys, problems)
}

/** Validate the optional `contributions[]` entries of a rizzdeck. */
export function checkContributions(
  deck: Rizzdeck,
  problems: RizzdeckProblem[],
  knownConditions: readonly string[],
  deckFolder: string,
  seenCheckIds: Map<string, string>,
): void {
  if (deck.contributions === undefined) return
  if (!Array.isArray(deck.contributions)) {
    problems.push({
      cause: "the contributions of the rizzdeck are not a list.",
      wayOut: "Write contributions as a list of contribution template objects.",
    })
    return
  }
  const seenIds = new Set<string>()
  deck.contributions.forEach((entry, index) => {
    const where = `the contribution at contributions[${index}]`
    if (!isPlainObject(entry)) {
      problems.push({ cause: `${where} is not an object.`, wayOut: `Write ${where} as an object.` })
      return
    }
    checkAllowedKeys(entry, CONTRIBUTION_ALLOWED_KEYS, where, problems)
    const id = entry["id"]
    if (typeof id !== "string" || !RIZZDECK_CONTRIBUTION_ID_PATTERN.test(id)) {
      problems.push({
        cause: `the id of ${where} (${JSON.stringify(id)}) is invalid.`,
        nearest: "A contribution id uses lowercase letters, digits, '.', '_' or '-' (starting with letter or digit).",
        wayOut: `Set id of ${where} to a valid identifier.`,
      })
    } else if (seenIds.has(id)) {
      problems.push({ cause: `the contribution id "${id}" appears twice in the rizzdeck.`, wayOut: `Give ${where} a unique id.` })
    } else {
      seenIds.add(id)
    }
    checkText(entry["label"], where, "label", problems)
    if (entry["purpose"] !== undefined && typeof entry["purpose"] !== "string") {
      problems.push({ cause: `the purpose of ${where} is not a text.`, wayOut: `Write purpose of ${where} as a text.` })
    }
    if (entry["wireId"] !== undefined) checkText(entry["wireId"], where, "wireId", problems)
    if (entry["supersedesLegacyRuleId"] !== undefined) {
      checkText(entry["supersedesLegacyRuleId"], where, "supersedesLegacyRuleId", problems)
    }
    checkWhen(entry["when"], where, problems, knownConditions)
    checkContributionEvents(entry["on"], where, "on", true, problems)
    checkPriority(entry["priority"], where, problems)
    checkPriorityWhen(entry["priorityWhen"], where, problems, knownConditions)
    checkContributionCadence(entry["cadence"], where, problems)
    const declaredFactKeys = checkFactKeys(entry["factKeys"], where, problems)
    checkFactJoin(entry["factJoin"], where, declaredFactKeys, problems)
    checkContributionMatch(entry["match"], where, declaredFactKeys, problems)
    checkContributionPace(entry["pace"], where, problems)
    if (entry["maxAgeMs"] !== undefined) {
      checkPositiveIntOption(entry["maxAgeMs"], where, "maxAgeMs", problems)
      if (typeof entry["maxAgeMs"] === "number" && entry["maxAgeMs"] > MAX_CONTRIBUTION_MAX_AGE_MS) {
        problems.push({
          cause: `maxAgeMs of ${where} exceeds the 30-day upper bound.`,
          wayOut: `Set maxAgeMs of ${where} to <= ${MAX_CONTRIBUTION_MAX_AGE_MS}.`,
        })
      }
    }
    checkContributionSettledBy(entry["settledBy"], where, problems)
    checkFollowUpCheck(entry["followUpCheck"], where, problems)
    checkFollowUpChecks(entry["followUpChecks"], where, problems)
    checkSituationCheck(entry["situationCheck"], where, problems)
    checkAdherenceChecks(entry["adherenceChecks"], where, deckFolder, seenCheckIds, problems)
    checkContributionForms(entry["forms"], where, deck.files, declaredFactKeys, problems)
  })
}
