import { strict as assert } from "node:assert"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { loadRizzdeck } from "../src/load-rizzdeck.js"
import { fixtureFolder } from "./fixture-path.js"

/** A folder of the temp folder of the system, for the decks a test writes itself. */
function tempFolder(): string {
  return mkdtempSync(join(tmpdir(), "rizzler-load-"))
}

test("the static deck of tracehound loads with its slice", () => {
  const deck = loadRizzdeck(fixtureFolder("tracehound-deck"))

  assert.equal(deck.schemaVersion, 1)
  assert.equal(deck.tool, "tracehound")
  assert.equal(deck.version, "1.4.0")
  assert.equal(deck.skills.length, 1)
  assert.equal(deck.skills[0]?.id, "use-tracehound")
  assert.ok(deck.files["slices/commands.md"]?.includes("tracehound runs"))
  assert.deepEqual(deck.configDefaults, { limit: 50, dir: "~/.local/state/cmon-logging" })
})

test("the dynamic deck of rattorney loads with its conditions and its prompts", () => {
  const deck = loadRizzdeck(fixtureFolder("rattorney-deck"))

  assert.equal(deck.tool, "rattorney")
  assert.equal(deck.skills.length, 8)
  assert.equal(Object.keys(deck.conditions ?? {}).length, 4)
  assert.equal(deck.reminders?.length, 2)
  assert.equal(deck.conditionalInstructions?.length, 2)
  assert.ok(deck.files["slices/gates.md"]?.includes("pre-commit hook"))
  assert.ok(deck.files["files/offline-mode.md"]?.includes("Offline mode is active"))
})

test("a deck loads from the file of the deck as well as from its folder", () => {
  const byFolder = loadRizzdeck(fixtureFolder("tracehound-deck"))
  const byFile = loadRizzdeck(join(fixtureFolder("tracehound-deck"), "rizzdeck.json"))

  assert.equal(byFile.tool, byFolder.tool)
  assert.equal(byFile.source, byFolder.source)
  assert.deepEqual(Object.keys(byFile.files).sort(), Object.keys(byFolder.files).sort())
})

test("a deck that is not there is refused with the file and the way out", () => {
  const folder = tempFolder()

  assert.throws(
    () => loadRizzdeck(join(folder, "nothing")),
    (error: Error) => {
      assert.match(error.message, /ERROR: the rizzdeck file .*rizzdeck\.json does not exist/)
      assert.match(error.message, /Fix|Read a rizzdeck that is there/)
      return true
    },
  )
})

test("a deck that holds no JSON is refused with the file and the way out", () => {
  const folder = tempFolder()
  writeFileSync(join(folder, "rizzdeck.json"), "{ this is no json", "utf8")

  assert.throws(
    () => loadRizzdeck(folder),
    (error: Error) => {
      assert.match(error.message, /ERROR: the rizzdeck file .* holds no JSON/)
      assert.match(error.message, /fix the JSON/)
      return true
    },
  )
})

test("a deck that holds no object is refused", () => {
  const folder = tempFolder()
  writeFileSync(join(folder, "rizzdeck.json"), "[1, 2, 3]", "utf8")

  assert.throws(
    () => loadRizzdeck(folder),
    (error: Error) => {
      assert.match(error.message, /ERROR: the rizzdeck file .* holds no object/)
      return true
    },
  )
})

test("a slice file that is not there is not a refusal of the loading", () => {
  const folder = tempFolder()
  writeFileSync(
    join(folder, "rizzdeck.json"),
    JSON.stringify({
      schemaVersion: 1,
      tool: "nothing",
      version: "1.0.0",
      skills: [{ id: "a", title: "A", description: { base: "A." }, rizzplay: { priority: "normal", forms: { brief: "B.", nudge: "N." } }, sections: [{ id: "s", slices: [{ file: "slices/gone.md" }] }] }],
    }),
    "utf8",
  )

  const deck = loadRizzdeck(folder)

  assert.deepEqual(Object.keys(deck.files), [])
})
