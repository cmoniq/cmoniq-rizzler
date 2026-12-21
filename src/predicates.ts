/**
 * The evaluation of the predicates of a rizzdeck.
 *
 * A predicate reads the context of a compilation and answers with true or false. The named
 * conditions of the deck are predicates too, so a condition can be used by another condition
 * and by every place of the deck that asks a question.
 */
import { resolveContextPath, type RizzdeckContext } from "./context.js"
import type { RizzdeckPredicate } from "./types.js"

/** The conditions of a deck, by the name a predicate names them with. */
export type RizzdeckConditions = Readonly<Record<string, RizzdeckPredicate>>

/**
 * Tell whether two values of a config are the same value.
 *
 * The values of a config are JSON, so the comparison of an object or an array goes through its
 * parts; a primitive is compared with itself.
 */
function rizzdeckValuesEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true
  if (typeof left !== typeof right) return false
  if (typeof left !== "object" || left === null || right === null) return false

  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right)) return false
    if (left.length !== right.length) return false
    return left.every((item, index) => rizzdeckValuesEqual(item, right[index]))
  }

  const leftKeys = Object.keys(left as Record<string, unknown>).sort()
  const rightKeys = Object.keys(right as Record<string, unknown>).sort()
  if (leftKeys.length !== rightKeys.length) return false
  if (!leftKeys.every((key, index) => key === rightKeys[index])) return false
  return leftKeys.every((key) =>
    rizzdeckValuesEqual((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]),
  )
}

/**
 * The value of a path of the context, and whether the path leads to one.
 *
 * `resolveContextPath` answers `undefined` for a path that leads nowhere and for a path that
 * leads to `undefined`, so no predicate can tell the two apart.
 */
function readPath(context: RizzdeckContext, path: string): { readonly found: boolean; readonly value: unknown } {
  const value = resolveContextPath(context, path)
  return { found: value !== undefined, value }
}

/**
 * The predicate of a deck, evaluated against the context of a compilation.
 *
 * A named condition that the deck does not hold answers with false: the deck is refused by the
 * validation before it is compiled, so a missing condition is a broken deck and not a silent
 * "yes".
 */
export function evaluateRizzdeckPredicate(
  predicate: RizzdeckPredicate,
  context: RizzdeckContext,
  conditions: RizzdeckConditions = {},
): boolean {
  if ("all" in predicate) return predicate.all.every((part) => evaluateRizzdeckPredicate(part, context, conditions))
  if ("any" in predicate) return predicate.any.some((part) => evaluateRizzdeckPredicate(part, context, conditions))
  if ("not" in predicate) return !evaluateRizzdeckPredicate(predicate.not, context, conditions)
  if ("eq" in predicate) {
    const { found, value } = readPath(context, predicate.eq.path)
    return found && rizzdeckValuesEqual(value, predicate.eq.value)
  }
  if ("neq" in predicate) {
    const { found, value } = readPath(context, predicate.neq.path)
    return !found || !rizzdeckValuesEqual(value, predicate.neq.value)
  }
  if ("in" in predicate) {
    const { found, value } = readPath(context, predicate.in.path)
    return found && predicate.in.values.some((candidate) => rizzdeckValuesEqual(value, candidate))
  }
  if ("exists" in predicate) {
    const { found, value } = readPath(context, predicate.exists.path)
    return found && value !== null
  }
  if ("condition" in predicate) {
    const named = conditions[predicate.condition.name]
    if (named === undefined) return false
    return evaluateRizzdeckPredicate(named, context, conditions)
  }
  return false
}

/**
 * Every path a predicate reads.
 *
 * The paths of the nested predicates are collected too, so that a caller can ask what a deck
 * depends on without walking the deck by hand.
 */
export function collectPredicatePaths(predicate: RizzdeckPredicate): string[] {
  const paths: string[] = []
  if ("all" in predicate) predicate.all.forEach((part) => paths.push(...collectPredicatePaths(part)))
  else if ("any" in predicate) predicate.any.forEach((part) => paths.push(...collectPredicatePaths(part)))
  else if ("not" in predicate) paths.push(...collectPredicatePaths(predicate.not))
  else if ("eq" in predicate) paths.push(predicate.eq.path)
  else if ("neq" in predicate) paths.push(predicate.neq.path)
  else if ("in" in predicate) paths.push(predicate.in.path)
  else if ("exists" in predicate) paths.push(predicate.exists.path)
  return paths
}
