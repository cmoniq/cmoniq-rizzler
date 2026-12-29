/**
 * Validation of `adherenceChecks` on skills, reminders, and conditional instructions (SRQ-RZL-002).
 *
 * Every entry holds exactly `id` (unique across the whole rizzdeck), `where` (`pre-commit` or
 * `land-gate`), and `run` (a check script path relative to the rizzdeck folder and strictly
 * inside it, including after resolving symbolic links). Every problem is appended to `problems`
 * so one refusal names all of them at once.
 */
import { existsSync, realpathSync, statSync } from "node:fs"
import { isAbsolute, relative, resolve, sep } from "node:path"
import { isPlainObject } from "@cmoniq/cmoniq-config"
import type { RizzdeckProblem } from "./errors.js"
import { RIZZDECK_ADHERENCE_PLACEMENTS } from "./types.js"
import { checkAllowedKeys } from "./validate-checks.js"

const ADHERENCE_CHECK_ALLOWED_KEYS = ["id", "where", "run"] as const

/** Whether `target` lies strictly inside `folder` (not equal to `folder` and not escaping via `..`). */
function isStrictlyInside(folder: string, target: string): boolean {
  const rel = relative(folder, target)
  return rel !== "" && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

/** Validate the `run` path of one adherence check against `deckFolder`. */
function checkRunPath(run: unknown, place: string, deckFolder: string, problems: RizzdeckProblem[]): void {
  if (run === undefined) {
    problems.push({
      cause: `${place} is missing the required field "run".`,
      nearest: 'The "run" field names the check script relative to the folder of the rizzdeck, e.g. "checks/check_style.py".',
      wayOut: `Add a "run" path inside the folder of the rizzdeck to ${place}.`,
    })
    return
  }
  if (typeof run !== "string" || run.trim().length === 0) {
    problems.push({
      cause: `the run of ${place} is not a non-empty path.`,
      nearest: 'A check script path is relative to the folder of the rizzdeck, e.g. "checks/check_style.py".',
      wayOut: `Write the run of ${place} as a relative file path inside the folder of the rizzdeck.`,
    })
    return
  }
  if (isAbsolute(run) || run.startsWith("/") || run.startsWith("\\")) {
    problems.push({
      cause: `the run of ${place} names "${run}", which is an absolute path outside the folder of the rizzdeck.`,
      nearest: `A check script path must be relative to and inside ${deckFolder}.`,
      wayOut: `Move the check script inside ${deckFolder} and reference it by a relative path in ${place}.`,
    })
    return
  }
  const candidate = resolve(deckFolder, run)
  if (!isStrictlyInside(deckFolder, candidate)) {
    problems.push({
      cause: `the run of ${place} names "${run}", which points outside the folder of the rizzdeck.`,
      nearest: `Every check script must live inside ${deckFolder}.`,
      wayOut: `Move the check script inside ${deckFolder} and reference it without ".." in ${place}.`,
    })
    return
  }
  if (!existsSync(candidate)) {
    problems.push({
      cause: `the run of ${place} names the check script "${run}", and that file does not exist in ${deckFolder}.`,
      nearest: `Expected check script at ${candidate}.`,
      wayOut: `Add the check script ${run} inside ${deckFolder}, or update the run of ${place}.`,
    })
    return
  }
  let realFolder: string
  let realCandidate: string
  try {
    realFolder = realpathSync(deckFolder)
    realCandidate = realpathSync(candidate)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    problems.push({
      cause: `the run of ${place} names "${run}", and the check script could not be resolved (${detail}).`,
      nearest: `Expected a readable file inside ${deckFolder}.`,
      wayOut: `Fix the path or symbolic link for ${run} inside ${deckFolder}.`,
    })
    return
  }
  if (!isStrictlyInside(realFolder, realCandidate)) {
    problems.push({
      cause: `the run of ${place} names "${run}", which resolves through a symbolic link outside the folder of the rizzdeck (${realCandidate}).`,
      nearest: `Every check script must resolve inside ${realFolder}.`,
      wayOut: `Replace the symbolic link ${run} with a real file inside ${deckFolder}.`,
    })
    return
  }
  if (!statSync(realCandidate).isFile()) {
    problems.push({
      cause: `the run of ${place} names "${run}", which is not a file.`,
      nearest: `A check script must be a file inside ${deckFolder}.`,
      wayOut: `Point the run of ${place} at a check script file inside ${deckFolder}.`,
    })
  }
}

/** Validate the optional `adherenceChecks` list of a skill, reminder, or conditional instruction. */
export function checkAdherenceChecks(
  adherenceChecks: unknown,
  where: string,
  deckFolder: string,
  seenCheckIds: Map<string, string>,
  problems: RizzdeckProblem[],
): void {
  if (adherenceChecks === undefined) return
  if (!Array.isArray(adherenceChecks)) {
    problems.push({
      cause: `the adherenceChecks of ${where} is not a list.`,
      nearest: "adherenceChecks is a list of entries with id, where, and run.",
      wayOut: `Write the adherenceChecks of ${where} as a list.`,
    })
    return
  }
  adherenceChecks.forEach((entry, index) => {
    const place = `${where}.adherenceChecks[${index}]`
    if (!isPlainObject(entry)) {
      problems.push({
        cause: `${place} is not an object.`,
        nearest: "An adherence check holds id, where, and run.",
        wayOut: `Write ${place} as an object with id, where, and run.`,
      })
      return
    }
    checkAllowedKeys(entry, ADHERENCE_CHECK_ALLOWED_KEYS, place, problems)

    const id = entry["id"]
    if (id === undefined) {
      problems.push({
        cause: `${place} is missing the required field "id".`,
        nearest: 'Every adherence check needs a unique "id" across the rizzdeck.',
        wayOut: `Add a unique "id" to ${place}.`,
      })
    } else if (typeof id !== "string" || id.trim().length === 0) {
      problems.push({
        cause: `the id of ${place} is not a non-empty text.`,
        nearest: 'An adherence check "id" is a non-empty string unique across the rizzdeck.',
        wayOut: `Write a non-empty "id" for ${place}.`,
      })
    } else {
      const previous = seenCheckIds.get(id)
      if (previous !== undefined) {
        problems.push({
          cause: `the adherence check id "${id}" at ${place} is repeated in the rizzdeck (already defined at ${previous}).`,
          nearest: `Every adherence check id must be unique across the whole rizzdeck.`,
          wayOut: `Give ${place} an id different from "${id}".`,
        })
      } else {
        seenCheckIds.set(id, place)
      }
    }

    const placement = entry["where"]
    if (placement === undefined) {
      problems.push({
        cause: `${place} is missing the required field "where".`,
        nearest: `The allowed placements: ${RIZZDECK_ADHERENCE_PLACEMENTS.join(", ")}.`,
        wayOut: `Add "where" with one of ${RIZZDECK_ADHERENCE_PLACEMENTS.join(", ")} to ${place}.`,
      })
    } else if (!(RIZZDECK_ADHERENCE_PLACEMENTS as readonly unknown[]).includes(placement)) {
      problems.push({
        cause: `the where of ${place} is "${String(placement)}", which is an unknown placement.`,
        nearest: `The allowed placements: ${RIZZDECK_ADHERENCE_PLACEMENTS.join(", ")}.`,
        wayOut: `Set the where of ${place} to one of: ${RIZZDECK_ADHERENCE_PLACEMENTS.join(", ")}.`,
      })
    }

    checkRunPath(entry["run"], place, deckFolder, problems)
  })
}
