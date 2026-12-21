import { strict as assert } from "node:assert"
import { test } from "node:test"
import { compileFallbacks, compileSkill } from "../src/compile-skill.js"
import { loadRizzdeck } from "../src/load-rizzdeck.js"
import type { Rizzdeck } from "../src/types.js"
import { fixtureFolder } from "./fixture-path.js"

/** The static deck of tracehound. */
const DECK = loadRizzdeck(fixtureFolder("tracehound-deck"))

/** The same deck with a prompt that takes its place in a skill without naming a callout. */
const DECK_WITH_FALLBACK: Rizzdeck = {
  ...DECK,
  conditionalInstructions: [
    {
      id: "the-instruction",
      label: "The instruction",
      on: "use-tracehound",
      forms: { fullFile: "slices/commands.md", brief: "Do it.", nudge: "Do it now." },
      standaloneFallback: { skill: "use-tracehound", section: "commands" },
    },
  ],
}

test("a slice file that the deck does not hold is refused with the file and the way out", () => {
  const deck: Rizzdeck = { ...DECK, files: {} }

  assert.throws(
    () => compileSkill(deck, deck.skills[0]!, {}),
    (error: Error) => {
      assert.match(error.message, /REFUSED:/)
      assert.match(error.message, /names the file "slices\/commands\.md", and the rizzdeck holds no such file/)
      assert.match(error.message, /Fix: Add the file slices\/commands\.md to the rizzdeck/)
      return true
    },
  )
})

test("a fallback that names no callout is a note", () => {
  const fallbacks = compileFallbacks(DECK_WITH_FALLBACK, {})

  assert.equal(fallbacks.length, 1)
  assert.equal(fallbacks[0]?.callout, "note")
})
