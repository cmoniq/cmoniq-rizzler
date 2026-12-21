import { strict as assert } from "node:assert"
import { readFileSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { test } from "node:test"
import { loadRizzdeck } from "../src/load-rizzdeck.js"
import { validateRizzdeck } from "../src/validate-rizzdeck.js"
import { packageFolder } from "./fixture-path.js"

/** The folder of the package: the deck of the rizzler and the files it compiles into live there. */
const PACKAGE = packageFolder()

/** The deck of the rizzler: the deck that ships with the package. */
const DECK = loadRizzdeck(join(PACKAGE, "rizzdeck"))

test("the deck of the rizzler holds the skill write-rizzdeck", () => {
  validateRizzdeck(DECK)

  assert.equal(DECK.tool, "rizzler")
  assert.deepEqual(DECK.skills.map((skill) => skill.id), ["write-rizzdeck"])
})

test("the skill of the rizzler carries the slices of the rizzdeck", () => {
  const skill = DECK.skills[0]
  assert.ok(skill !== undefined, "the deck of the rizzler holds no skill")

  assert.deepEqual(
    skill.sections.map((section) => section.id),
    ["the-schema", "the-conditions", "the-slices", "the-rizzplay-forms", "compile-and-check"],
  )
  assert.deepEqual(
    skill.sections.flatMap((section) => section.slices.map((slice) => slice.file)),
    [
      "slices/schema.md",
      "slices/conditions.md",
      "slices/slices.md",
      "slices/rizzplay-forms.md",
      "slices/compile-and-check.md",
    ],
  )
})

test("the skill of the rizzler carries the rizzstructions form of the skill", () => {
  const skill = DECK.skills[0]
  assert.ok(skill !== undefined, "the deck of the rizzler holds no skill")

  assert.equal(skill.rizzplay?.priority, "normal")
  assert.equal(skill.rizzplay?.always, false)
  assert.ok((skill.rizzplay?.triggers ?? []).length > 0, "the skill of the rizzler has no trigger")
  assert.ok((skill.rizzplay?.forms?.brief ?? "").length > 0, "the skill of the rizzler has no brief")
  assert.ok((skill.rizzplay?.forms?.nudge ?? "").length > 0, "the skill of the rizzler has no nudge")
})

test("the deck of the rizzler compiles into the skill file the package ships", () => {
  const content = readFileSync(join(PACKAGE, "skills", "write-rizzdeck", "SKILL.md"), "utf8")

  assert.match(content, /^---\nname: "write-rizzdeck"\n/)
  assert.match(content, /\n## The schema of a rizzdeck\n/)
  assert.match(content, /\n## The conditions\n/)
  assert.match(content, /\n## The slices, written once and used many times\n/)
  assert.match(content, /\n## The rizzplay forms\n/)
  assert.match(content, /\n## Compile and check\n/)
})

test("the check of the deck finds no drift between the deck and the files of the package", () => {
  const result = spawnSync(
    process.execPath,
    [join(PACKAGE, "dist", "src", "cli.js"), "compile", "--check"],
    { cwd: PACKAGE, encoding: "utf8" },
  )

  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`)
  assert.match(result.stdout, /every file is in step with it/)
})

test("the deck of the rizzler names no person and no private path", () => {
  const content = readFileSync(join(PACKAGE, "skills", "write-rizzdeck", "SKILL.md"), "utf8")

  assert.doesNotMatch(content, /\/home\/[a-z]+/)
  assert.doesNotMatch(content, /\b192\.168\.\d{1,3}\.\d{1,3}\b/)
})
