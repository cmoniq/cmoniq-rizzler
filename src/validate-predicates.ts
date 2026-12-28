/**
 * The check of the shape of a predicate and of the conditions of a deck.
 *
 * A predicate that does not hold its shape is refused by name, and a condition that names a
 * condition the deck does not hold is refused with the names the deck does hold. A cycle
 * between the conditions is refused as well: it would make the evaluation of the deck endless.
 */
import { isPlainObject } from "@cmoniq/cmoniq-config"
import type { RizzdeckProblem } from "./errors.js"
import { RIZZDECK_PREDICATE_KINDS } from "./types.js"
import { checkAllowedKeys } from "./validate-checks.js"

/** The result of the check of one predicate: its problems and the conditions it names. */
export interface PredicateCheck {
  readonly problems: RizzdeckProblem[]
  /** The names of the conditions the predicate names. */
  readonly references: string[]
}

/** The kinds of a predicate, as a list a message can show. */
const KNOWN_KINDS = RIZZDECK_PREDICATE_KINDS.join(", ")

/** The problem of a predicate that is not an object. */
function notAnObject(where: string): RizzdeckProblem {
  return {
    cause: `the condition at ${where} is not an object.`,
    nearest: `A condition is an object with one kind: ${KNOWN_KINDS}.`,
    wayOut: `Write the condition at ${where} as an object with one kind.`,
  }
}

/** The problem of a predicate that names no known kind. */
function unknownKind(where: string, keys: readonly string[]): RizzdeckProblem {
  return {
    cause: `the condition at ${where} names no known kind (it holds ${keys.length > 0 ? keys.join(", ") : "nothing"}).`,
    nearest: `The kinds a condition may hold: ${KNOWN_KINDS}.`,
    wayOut: `Name one of the kinds above at ${where}.`,
  }
}

/** The problem of a predicate that names two kinds. */
function twoKinds(where: string, first: string, second: string): RizzdeckProblem {
  return {
    cause: `the condition at ${where} names two kinds (${first} and ${second}).`,
    nearest: `A condition names exactly one kind: ${KNOWN_KINDS}.`,
    wayOut: `Keep one kind at ${where} and move the other into a nested condition.`,
  }
}

/** The problem of a path that is not a path. */
function badPath(where: string, kind: string): RizzdeckProblem {
  return {
    cause: `the ${kind} at ${where} names no path.`,
    nearest: `A path is dotted and starts at config, tools or target, e.g. "config.storage.backend".`,
    wayOut: `Give the ${kind} at ${where} a path.`,
  }
}

/** The problem of a condition that names a condition the deck does not hold. */
function unknownCondition(where: string, name: string, known: readonly string[]): RizzdeckProblem {
  return {
    cause: `the condition at ${where} names the condition "${name}", and the rizzdeck holds no such condition.`,
    nearest:
      known.length > 0
        ? `The conditions the rizzdeck holds: ${known.join(", ")}.`
        : "The rizzdeck holds no named condition.",
    wayOut: `Name a condition the rizzdeck holds at ${where}, or add the condition "${name}" to the deck.`,
  }
}

/**
 * Check one predicate: its shape, and the conditions it names.
 *
 * The check walks the nested predicates, so a predicate that hides a broken one deep down is
 * refused with the place it hides in.
 */
export function checkPredicate(
  predicate: unknown,
  where: string,
  knownConditions: readonly string[] = [],
): PredicateCheck {
  const problems: RizzdeckProblem[] = []
  const references: string[] = []
  const known = new Set(knownConditions)

  if (!isPlainObject(predicate)) {
    problems.push(notAnObject(where))
    return { problems, references }
  }

  const keys = Object.keys(predicate)
  const kinds = keys.filter((key) => (RIZZDECK_PREDICATE_KINDS as readonly string[]).includes(key))
  if (kinds.length === 0) {
    problems.push(unknownKind(where, keys))
    return { problems, references }
  }
  if (kinds.length > 1) {
    problems.push(twoKinds(where, kinds[0] as string, kinds[1] as string))
    return { problems, references }
  }

  const kind = kinds[0] as string
  checkAllowedKeys(predicate, [kind], `the condition at ${where}`, problems)
  const value = predicate[kind]

  if (kind === "all" || kind === "any") {
    if (!Array.isArray(value)) {
      problems.push({
        cause: `the ${kind} at ${where} holds no list of conditions.`,
        nearest: `A ${kind} holds a list of conditions.`,
        wayOut: `Write the ${kind} at ${where} as a list of conditions.`,
      })
      return { problems, references }
    }
    value.forEach((part, index) => {
      const check = checkPredicate(part, `${where}.${kind}[${index}]`, knownConditions)
      problems.push(...check.problems)
      references.push(...check.references)
    })
    return { problems, references }
  }

  if (kind === "not") {
    const check = checkPredicate(value, `${where}.not`, knownConditions)
    problems.push(...check.problems)
    references.push(...check.references)
    return { problems, references }
  }

  if (kind === "eq" || kind === "neq" || kind === "in" || kind === "exists") {
    if (!isPlainObject(value)) {
      problems.push({
        cause: `the ${kind} at ${where} holds no object with a path.`,
        nearest: `A ${kind} holds an object with a path${kind === "in" ? " and a list of values" : ""}.`,
        wayOut: `Write the ${kind} at ${where} as an object with a path.`,
      })
      return { problems, references }
    }
    const allowed =
      kind === "exists" ? ["path"] : kind === "in" ? ["path", "values"] : ["path", "value"]
    checkAllowedKeys(value, allowed, `the ${kind} at ${where}`, problems)
    if (typeof value["path"] !== "string" || value["path"].length === 0) {
      problems.push(badPath(`${where}.${kind}`, kind))
    }
    if (kind === "eq" || kind === "neq") {
      if (!("value" in value)) {
        problems.push({
          cause: `the ${kind} at ${where} names no value.`,
          nearest: `An ${kind} holds a path and a value.`,
          wayOut: `Give the ${kind} at ${where} the value it compares against.`,
        })
      }
    }
    if (kind === "in" && !Array.isArray(value["values"])) {
      problems.push({
        cause: `the in at ${where} holds no list of values.`,
        nearest: "An in holds a path and a list of values.",
        wayOut: `Write the values of the in at ${where} as a list.`,
      })
    }
    return { problems, references }
  }

  if (!isPlainObject(value)) {
    problems.push({
      cause: `the condition at ${where} names no condition.`,
      nearest: "A condition holds the name of a condition of the rizzdeck.",
      wayOut: `Give the condition at ${where} the name of a condition of the rizzdeck.`,
    })
    return { problems, references }
  }
  checkAllowedKeys(value, ["name"], `the condition at ${where}`, problems)
  if (typeof value["name"] !== "string" || value["name"].length === 0) {
    problems.push({
      cause: `the condition at ${where} names no condition.`,
      nearest: "A condition holds the name of a condition of the rizzdeck.",
      wayOut: `Give the condition at ${where} the name of a condition of the rizzdeck.`,
    })
    return { problems, references }
  }

  const name = value["name"]
  references.push(name)
  if (!known.has(name)) problems.push(unknownCondition(where, name, knownConditions))
  return { problems, references }
}

/**
 * The cycle of the conditions of a deck, if there is one.
 *
 * The names of the cycle are returned in the order of the cycle, so that the message can show
 * where the deck loops.
 */
export function findConditionCycle(conditions: Readonly<Record<string, unknown>>): string[] | undefined {
  const edges = new Map<string, string[]>()
  for (const [name, predicate] of Object.entries(conditions)) {
    const check = checkPredicate(predicate, `conditions.${name}`, [])
    edges.set(name, check.references)
  }

  const visiting = new Set<string>()
  const done = new Set<string>()
  const stack: string[] = []

  const walk = (name: string): string[] | undefined => {
    if (visiting.has(name)) {
      const start = stack.indexOf(name)
      return [...stack.slice(start), name]
    }
    if (done.has(name)) return undefined
    visiting.add(name)
    stack.push(name)
    for (const next of edges.get(name) ?? []) {
      if (!edges.has(next)) continue
      const cycle = walk(next)
      if (cycle !== undefined) return cycle
    }
    stack.pop()
    visiting.delete(name)
    done.add(name)
    return undefined
  }

  for (const name of edges.keys()) {
    const cycle = walk(name)
    if (cycle !== undefined) return cycle
  }
  return undefined
}
