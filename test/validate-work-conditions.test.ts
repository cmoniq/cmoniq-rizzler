/**
 * The conditions of a trigger and of an until (SRQ-RZL-002).
 *
 * A misspelled condition is no condition: the instruction that carries it would speak at every
 * call, and the skill that carries it would never answer to its trigger.
 */
import { strict as assert } from "node:assert"
import { test } from "node:test"
import type { Rizzdeck } from "../src/types.js"
import { validateRizzdeck } from "../src/validate-rizzdeck.js"

type Json = Record<string, unknown>

/** Every condition of an instruction, each in the shape it is written in. */
const EVERY_CONDITION: Json = {
  tools: ["bash"],
  pathContains: ["src/"],
  commandMatches: "npm test",
  outputMatches: "failed",
  promptMatches: "deploy",
  requestMatches: "\\bbugs?\\b",
  contractPhases: ["validated"],
}

/** The conditions of the trigger of a skill: the phase belongs to the request contract, not to the work. */
const { contractPhases: _phase, ...EVERY_CONDITION_OF_A_SKILL } = EVERY_CONDITION

/** Where a deck may name conditions on the work, and which ones hold there. */
interface Place {
  readonly name: string
  /** The words with which the refusal names the place. */
  readonly where: string
  readonly known: Json
  readonly put: (deck: DeckDocument, conditions: unknown) => void
}

interface DeckDocument extends Json {
  readonly skills: { rizzplay: Json; sections: { slices: Json[] }[] }[]
  readonly reminders: Json[]
  readonly conditionalInstructions: Json[]
}

const PLACES: readonly Place[] = [
  { name: "the trigger of a skill", where: "skills[0].rizzplay.triggers[0]", known: EVERY_CONDITION_OF_A_SKILL, put: (deck, conditions) => (deck.skills[0]!.rizzplay["triggers"] = [conditions]) },
  { name: "the trigger of a slice", where: "sections[0].slices[0].triggers[0]", known: EVERY_CONDITION_OF_A_SKILL, put: (deck, conditions) => (deck.skills[0]!.sections[0]!.slices[0]!["triggers"] = [conditions]) },
  { name: "the trigger of a reminder", where: "the trigger of the reminder at 0", known: EVERY_CONDITION, put: (deck, conditions) => (deck.reminders[0]!["trigger"] = { when: conditions, followUpAction: "Do it." }) },
  { name: "the trigger of a conditional instruction", where: "the trigger of the conditional instruction at 0", known: EVERY_CONDITION, put: (deck, conditions) => (deck.conditionalInstructions[0]!["trigger"] = { when: conditions, followUpAction: "Do it." }) },
  { name: "the until of a conditional instruction", where: "the until of the conditional instruction at 0", known: EVERY_CONDITION, put: (deck, conditions) => (deck.conditionalInstructions[0]!["until"] = conditions) },
]

/** A deck that holds together, with one prompt of every kind. */
function deckWith(change: (deck: DeckDocument) => void): Rizzdeck {
  const forms = { fullFile: "slices/text.md", brief: "B.", nudge: "N." }
  const document: DeckDocument = {
    schemaVersion: 1,
    tool: "nothing",
    version: "1.0.0",
    skills: [
      {
        id: "use-nothing",
        title: "Using nothing",
        description: { base: "Nothing at all." },
        rizzplay: { priority: "normal", forms: { brief: "B.", nudge: "N." } },
        sections: [{ id: "commands", slices: [{ file: "slices/text.md" }] }],
      } as unknown as DeckDocument["skills"][number],
    ],
    reminders: [{ id: "stay-calm", title: "Stay calm", forms }],
    conditionalInstructions: [{ id: "read-it", label: "Read it", on: "tool.after", forms }],
  }
  change(document)
  return { ...document, files: { "slices/text.md": "Nothing to do." }, source: "rizzdeck.json" } as unknown as Rizzdeck
}

/** The refusal of a deck, or the empty text when the deck holds together. */
function refusalOf(change: (deck: DeckDocument) => void): string {
  try {
    validateRizzdeck(deckWith(change))
    return ""
  } catch (error) {
    return (error as Error).message
  }
}

for (const { name, where, known, put } of PLACES) {
  test(`${name} may name every condition that holds there, and no other one`, () => {
    assert.equal(refusalOf((deck) => put(deck, known)), "")
    const refusal = refusalOf((deck) => put(deck, { ...known, comandMatches: "npm test" }))
    assert.ok(refusal.includes(where), `the refusal names the place: ${refusal}`)
    assert.match(refusal, /names comandMatches, which is no predicate/)
    for (const condition of Object.keys(known)) assert.ok(refusal.includes(condition), `the refusal offers ${condition}`)
  })
}

test("the trigger of a skill does not know the phase of the request contract", () => {
  const refusal = refusalOf((deck) => PLACES[0]!.put(deck, { contractPhases: ["validated"] }))
  assert.match(refusal, /names contractPhases, which is no predicate/)
})

test("an until may be one of the three ends of a window, and no other word", () => {
  const until = (end: string) => refusalOf((deck) => (deck.conditionalInstructions[0]!["until"] = end))
  for (const end of ["step-end", "turn-end", "scope-end"]) assert.equal(until(end), "")
  assert.match(until("session-end"), /"session-end"/)
})

test("a condition that names nothing would answer to every moment, so every place refuses it", () => {
  for (const { where, put } of PLACES) {
    const refusal = refusalOf((deck) => put(deck, {}))
    assert.ok(refusal.includes(where), `the refusal names the place: ${refusal}`)
    assert.match(refusal, /names no predicate/)
  }
})

test("a trigger that is not an object is refused by its place", () => {
  for (const { where, put } of PLACES.slice(0, 4)) {
    const refusal = refusalOf((deck) => put(deck, "npm test"))
    assert.ok(refusal.includes(where), `${where}: ${refusal}`)
  }
})

test("two misspelled conditions of a deck are named in one refusal", () => {
  const refusal = refusalOf((deck) => {
    PLACES[0]!.put(deck, { tool: ["bash"] })
    PLACES[3]!.put(deck, { comandMatches: "npm test" })
  })
  assert.match(refusal, /names tool, which is no predicate/)
  assert.match(refusal, /names comandMatches, which is no predicate/)
})
