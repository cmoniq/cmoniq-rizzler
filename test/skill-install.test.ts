import { strict as assert } from "node:assert"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { test } from "node:test"
import { loadRizzdeck } from "../src/load-rizzdeck.js"
import { checkDeckSkills, installDeckSkills, planSkillFiles, removeDeckSkills } from "../src/skill-install.js"
import { fixtureFolder } from "./fixture-path.js"

/** The static deck of tracehound. */
const DECK = loadRizzdeck(fixtureFolder("tracehound-deck"))

/** A skill folder of a machine. */
function targetFolder(): string {
  return mkdtempSync(join(tmpdir(), "rizzler-skills-"))
}

/** The file of the skill of the deck in a target. */
function skillFile(folder: string, target = "opencode"): string {
  return join(folder, target, "use-tracehound", "SKILL.md")
}

test("the plan of the skills names the file of every skill of every target", () => {
  const folder = targetFolder()
  try {
    const planned = planSkillFiles(DECK, {}, [{ id: "opencode", dir: join(folder, "opencode") }])
    assert.equal(planned.length, 1)
    assert.equal(planned[0]?.skillId, "use-tracehound")
    assert.equal(planned[0]?.target, "opencode")
    assert.equal(planned[0]?.path, join(folder, "opencode", "use-tracehound", "SKILL.md"))
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the installation writes the file of the skill and says that it is in step afterwards", () => {
  const folder = targetFolder()
  try {
    const targets = [{ id: "opencode", dir: join(folder, "opencode") }]
    const installed = installDeckSkills({ deck: DECK, context: {}, targets })
    assert.equal(installed.written.length, 1)
    assert.equal(installed.unchanged.length, 0)
    assert.equal(existsSync(skillFile(folder)), true)

    // The second installation knows the file of the first one: it is in step.
    const again = installDeckSkills({ deck: DECK, context: {}, targets, recorded: installed.written })
    assert.equal(again.written.length, 0)
    assert.equal(again.unchanged.length, 1)

    const checked = checkDeckSkills({ deck: DECK, context: {}, targets, recorded: installed.written })
    assert.equal(checked.upToDate, true)
    assert.deepEqual(checked.missing, [])
    assert.deepEqual(checked.outdated, [])
    assert.deepEqual(checked.stale, [])
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("a dry run of the installation writes nothing", () => {
  const folder = targetFolder()
  try {
    const report = installDeckSkills({
      deck: DECK,
      context: {},
      targets: [{ id: "opencode", dir: join(folder, "opencode") }],
      dryRun: true,
    })
    assert.equal(report.written.length, 1)
    assert.equal(existsSync(skillFile(folder)), false)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the check names the file that is missing and the file that is another text", () => {
  const folder = targetFolder()
  try {
    const targets = [{ id: "opencode", dir: join(folder, "opencode") }]
    const missing = checkDeckSkills({ deck: DECK, context: {}, targets })
    assert.equal(missing.upToDate, false)
    assert.equal(missing.missing.length, 1)

    const installed = installDeckSkills({ deck: DECK, context: {}, targets })
    writeFileSync(skillFile(folder), "another text\n")
    const outdated = checkDeckSkills({ deck: DECK, context: {}, targets, recorded: installed.written })
    assert.equal(outdated.upToDate, false)
    assert.deepEqual(outdated.missing, [])
    assert.equal(outdated.outdated.length, 1)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the removal takes the file of the skill and leaves the skills of the other tools alone", () => {
  const folder = targetFolder()
  try {
    const targets = [{ id: "opencode", dir: join(folder, "opencode") }]
    const other = join(folder, "opencode", "use-something-else", "SKILL.md")
    mkdirSync(dirname(other), { recursive: true })
    writeFileSync(other, "# the skill of another tool\n")
    const installed = installDeckSkills({ deck: DECK, context: {}, targets })

    const removed = removeDeckSkills({ deck: DECK, context: {}, targets, recorded: installed.written })
    assert.equal(removed.removed.length, 1)
    assert.equal(removed.absent.length, 0)
    assert.equal(existsSync(skillFile(folder)), false)
    assert.equal(existsSync(other), true)
    assert.equal(readFileSync(other, "utf8"), "# the skill of another tool\n")
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the removal says that the file was not there when it is not", () => {
  const folder = targetFolder()
  try {
    const report = removeDeckSkills({
      deck: DECK,
      context: {},
      targets: [{ id: "opencode", dir: join(folder, "opencode") }],
      recorded: [skillFile(folder)],
    })
    assert.equal(report.removed.length, 0)
    assert.equal(report.absent.length, 1)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the removal leaves a file that rizzler never wrote alone", () => {
  const folder = targetFolder()
  try {
    const targets = [{ id: "opencode", dir: join(folder, "opencode") }]
    // The developer wrote a skill of their own under the folder name of the skill of the deck.
    const developer = skillFile(folder)
    mkdirSync(dirname(developer), { recursive: true })
    writeFileSync(developer, "# the skill of the developer\n")
    const installed = installDeckSkills({ deck: DECK, context: {}, targets })

    // The file of the developer is not rizzler's file: the installation keeps it.
    assert.equal(installed.kept.length, 1)
    assert.equal(installed.kept[0], developer)
    assert.equal(installed.written.length, 0)
    assert.equal(readFileSync(developer, "utf8"), "# the skill of the developer\n")

    const removed = removeDeckSkills({ deck: DECK, context: {}, targets, recorded: installed.written })
    assert.equal(removed.removed.length, 0)
    assert.equal(existsSync(developer), true)
    assert.equal(readFileSync(developer, "utf8"), "# the skill of the developer\n")
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the installation takes the file of a skill the deck no longer compiles away", () => {
  const folder = targetFolder()
  try {
    const targets = [{ id: "opencode", dir: join(folder, "opencode") }]
    const installed = installDeckSkills({ deck: DECK, context: {}, targets })
    const stale = join(folder, "opencode", "use-tracehound", "SKILL.md")

    // The deck holds the skill no more: the file of rizzler is stale and goes away.
    const report = installDeckSkills({
      deck: { ...DECK, skills: [] },
      context: {},
      targets,
      recorded: installed.written,
    })
    assert.deepEqual(report.removed, [stale])
    assert.equal(existsSync(stale), false)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the installation writes into every target it is given", () => {
  const folder = targetFolder()
  try {
    const report = installDeckSkills({
      deck: DECK,
      context: {},
      targets: [
        { id: "opencode", dir: join(folder, "opencode") },
        { id: "claude-code", dir: join(folder, "claude-code") },
      ],
    })
    assert.equal(report.written.length, 2)
    assert.equal(existsSync(skillFile(folder, "opencode")), true)
    assert.equal(existsSync(skillFile(folder, "claude-code")), true)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the file of the skill is the file of the compilation", () => {
  const folder = targetFolder()
  try {
    const targets = [{ id: "opencode", dir: join(folder, "opencode") }]
    installDeckSkills({ deck: DECK, context: {}, targets })
    const written = readFileSync(skillFile(folder), "utf8")
    assert.match(written, /^---\nname: "use-tracehound"\n/)
    assert.match(written, /# Using `tracehound`/)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
