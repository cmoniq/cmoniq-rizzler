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
  namesPath: ["src/api/"],
  addsText: " as any",
  contractPhases: ["validated"],
}

/** The conditions of the trigger of a skill: a phase belongs to the request contract, a named path and a written text to an instruction. */
const { contractPhases: _phase, namesPath: _named, addsText: _written, ...EVERY_CONDITION_OF_A_SKILL } = EVERY_CONDITION

/** The history-observable conditions allowed in an optional followUpCheck. */
const EVERY_FOLLOW_UP_CONDITION: Json = {
  tools: ["bash"],
  pathContains: ["src/"],
  commandMatches: "npm test",
}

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
  { name: "the situation of a reminder", where: "the reminder at 0.triggers[0]", known: EVERY_CONDITION, put: (deck, conditions) => Object.assign(deck.reminders[0]!, { situation: "you run the tests", triggers: [conditions] }) },
  { name: "the trigger of a conditional instruction", where: "the trigger of the conditional instruction at 0", known: EVERY_CONDITION, put: (deck, conditions) => (deck.conditionalInstructions[0]!["trigger"] = { when: conditions, followUpAction: "Do it." }) },
  { name: "the until of a conditional instruction", where: "the until of the conditional instruction at 0", known: EVERY_CONDITION, put: (deck, conditions) => (deck.conditionalInstructions[0]!["until"] = conditions) },
  { name: "the followUpCheck of a skill", where: "the followUpCheck of the skill at skills[0].rizzplay", known: EVERY_FOLLOW_UP_CONDITION, put: (deck, conditions) => (deck.skills[0]!.rizzplay["followUpCheck"] = conditions) },
  { name: "the followUpCheck of a reminder", where: "the followUpCheck of the reminder at 0", known: EVERY_FOLLOW_UP_CONDITION, put: (deck, conditions) => (deck.reminders[0]!["followUpCheck"] = conditions) },
  { name: "the followUpCheck of a conditional instruction", where: "the followUpCheck of the conditional instruction at 0", known: EVERY_FOLLOW_UP_CONDITION, put: (deck, conditions) => (deck.conditionalInstructions[0]!["followUpCheck"] = conditions) },
  { name: "the situationCheck of a skill", where: "the situationCheck of the skill at skills[0].rizzplay", known: EVERY_FOLLOW_UP_CONDITION, put: (deck, conditions) => (deck.skills[0]!.rizzplay["situationCheck"] = conditions) },
  { name: "the situationCheck of a reminder", where: "the situationCheck of the reminder at 0", known: EVERY_FOLLOW_UP_CONDITION, put: (deck, conditions) => (deck.reminders[0]!["situationCheck"] = conditions) },
  { name: "the situationCheck of a conditional instruction", where: "the situationCheck of the conditional instruction at 0", known: EVERY_FOLLOW_UP_CONDITION, put: (deck, conditions) => (deck.conditionalInstructions[0]!["situationCheck"] = conditions) },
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

test("the trigger of a skill knows neither the phase of the request contract nor a named path nor a written text", () => {
  const refusalFor = (conditions: Json) => refusalOf((deck) => PLACES[0]!.put(deck, conditions))
  assert.match(refusalFor({ contractPhases: ["validated"] }), /names contractPhases, which is no predicate/)
  assert.match(refusalFor({ namesPath: ["src/api/"] }), /names namesPath, which is no predicate/)
  assert.match(refusalFor({ addsText: " as any" }), /names addsText, which is no predicate/)
})

test("followUpCheck accepts only history-observable conditions (tools, pathContains, commandMatches)", () => {
  for (const place of PLACES.slice(6)) {
    for (const disallowed of [
      { outputMatches: "ok" },
      { promptMatches: "fix" },
      { requestMatches: "fix" },
      { contractPhases: ["validated"] },
    ]) {
      const key = Object.keys(disallowed)[0]!
      const refusal = refusalOf((deck) => place.put(deck, disallowed))
      assert.ok(refusal.includes(place.where), `${place.name} names place: ${refusal}`)
      assert.match(refusal, new RegExp(`names ${key}, which is no predicate`))
    }
  }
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
  for (const { where, put } of PLACES.slice(0, 5)) {
    const refusal = refusalOf((deck) => put(deck, "npm test"))
    assert.ok(refusal.includes(where), `${where}: ${refusal}`)
  }
})

test("two misspelled conditions of a deck are named in one refusal", () => {
  const refusal = refusalOf((deck) => {
    PLACES[0]!.put(deck, { tool: ["bash"] })
    PLACES[4]!.put(deck, { comandMatches: "npm test" })
  })
  assert.match(refusal, /names tool, which is no predicate/)
  assert.match(refusal, /names comandMatches, which is no predicate/)
})

test("a reminder with a situation needs a trigger that brings it, and nothing else", () => {
  const situation = "you commit a change"
  const triggers = [{ commandMatches: "git commit" }]
  const refusal = (reminder: Json) => refusalOf((deck) => Object.assign(deck.reminders[0]!, reminder))

  assert.equal(refusal({ situation, triggers }), "")
  assert.match(refusal({ situation }), /the reminder at 0 names a situation and no trigger/)
  assert.match(refusal({ situation, triggers: [] }), /names a situation and no trigger/)
  assert.match(refusal({ situation: " ", triggers }), /the situation of the reminder at 0 is not a text/)
  assert.match(refusal({ triggers }), /the reminder at 0 names triggers and no situation/)
  assert.match(refusal({ situation, triggers, trigger: { when: triggers[0], followUpAction: "Do it." } }), /names a situation and an activation window/)
})

test("a value that matches never or always is refused at every place, with the value and the way out", () => {
  const values: readonly (readonly [Json, RegExp])[] = [
    [{ commandMatches: "git push(" }, /the commandMatches of PLACE is "git push\(", and that is no regular expression, so it matches never \(.+\)\.[\s\S]*Fix: Write a pattern that compiles/],
    [{ commandMatches: "" }, /the commandMatches of PLACE is "", and an empty pattern matches every text\.[\s\S]*Fix: Write the pattern/],
    [{ commandMatches: ["npm test"] }, /the commandMatches of PLACE is \["npm test"\], and that is not a pattern\./],
    [{ tools: [] }, /the tools of PLACE is \[\], and an empty list matches every moment\.[\s\S]*Fix: Name at least one word/],
    [{ pathContains: [""] }, /the pathContains of PLACE is \[""\], and an empty word matches every moment\.[\s\S]*Fix: Take the empty word out/],
    [{ tools: "bash" }, /the tools of PLACE is "bash", and that is not a list of words\./],
  ]
  const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  for (const { where, put } of PLACES) {
    for (const [conditions, refusal] of values) {
      const answer = refusalOf((deck) => put(deck, conditions))
      assert.match(answer, new RegExp(refusal.source.replace("PLACE", `.*${literal(where)}`)), `${where}: ${answer}`)
    }
  }
})

test("a written text is one text of one line, read literally", () => {
  const refusalFor = (text: unknown) => refusalOf((deck) => PLACES[4]!.put(deck, { addsText: text }))
  for (const text of ["asyncio.gather(", " as any", "[", "a\\nb", "Größe"]) assert.equal(refusalFor(text), "", text)
  assert.match(refusalFor([" as any"]), /the addsText of .* is \[" as any"\], and that is not a text\.[\s\S]*Fix: Write one text, not a list/)
  for (const text of ["", "  "]) assert.match(refusalFor(text), /and an empty text stands in every line\.[\s\S]*Fix: Write the text/)
  for (const text of ["a\nb", "a\r\n"]) assert.match(refusalFor(text), /and no line holds a line break, so it matches never\.[\s\S]*Fix: Write a text of one line/)
})
