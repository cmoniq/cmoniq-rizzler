import { strict as assert } from "node:assert"
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { test } from "node:test"
import { runRizzler } from "../src/cli.js"
import { loadRizzdeck } from "../src/load-rizzdeck.js"
import { installDeckSkills } from "../src/skill-install.js"
import { validateRizzdeck } from "../src/validate-rizzdeck.js"
import type { Rizzdeck } from "../src/types.js"
import { fixtureFolder } from "./fixture-path.js"

/** A deck of a test: a rizzdeck.json and the slices it names, in a folder of its own. */
function deckOf(document: Record<string, unknown>, files: Record<string, string> = {}): Rizzdeck {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-validate-"))
  writeFileSync(join(folder, "rizzdeck.json"), JSON.stringify(document), "utf8")
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, name)), { recursive: true })
    writeFileSync(join(folder, name), text, "utf8")
  }
  return loadRizzdeck(folder)
}

/** A deck with one skill and one slice, the shape every refusal below breaks in one place. */
function baseDeck(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    tool: "nothing",
    version: "1.0.0",
    skills: [
      {
        id: "use-nothing",
        title: "Using nothing",
        description: { base: "Nothing at all." },
        rizzplay: { priority: "normal", forms: { brief: "B.", nudge: "N." } },
        sections: [{ id: "commands", slices: [{ file: "slices/commands.md" }] }],
      },
    ],
  }
}

test("the two decks of the fixtures hold together", () => {
  validateRizzdeck(loadRizzdeck(fixtureFolder("tracehound-deck")))
  validateRizzdeck(loadRizzdeck(fixtureFolder("rattorney-deck")))
})

test("a slice file that is not there is refused with the file and the way out", () => {
  const deck = deckOf(baseDeck())

  assert.throws(
    () => validateRizzdeck(deck),
    (error: Error) => {
      assert.match(error.message, /REFUSED:/)
      assert.match(error.message, /names the file "slices\/commands\.md", and the rizzdeck holds no such file/)
      assert.match(error.message, /Fix: Add the file slices\/commands\.md/)
      return true
    },
  )
})

test("a condition that names a condition the deck does not hold is refused", () => {
  const document = baseDeck()
  ;(document["skills"] as Record<string, unknown>[])[0]!["when"] = { condition: { name: "nowhere" } }
  const deck = deckOf(document, { "slices/commands.md": "nothing to run" })

  assert.throws(
    () => validateRizzdeck(deck),
    (error: Error) => {
      assert.match(error.message, /names the condition "nowhere", and the rizzdeck holds no such condition/)
      assert.match(error.message, /Fix: Name a condition the rizzdeck holds/)
      return true
    },
  )
})

test("a cycle between the conditions is refused with the way round", () => {
  const document = baseDeck()
  document["conditions"] = {
    first: { condition: { name: "second" } },
    second: { condition: { name: "first" } },
  }
  const deck = deckOf(document, { "slices/commands.md": "nothing to run" })

  assert.throws(
    () => validateRizzdeck(deck),
    (error: Error) => {
      assert.match(error.message, /form a cycle: first -> second -> first/)
      assert.match(error.message, /Fix: Break the cycle/)
      return true
    },
  )
})

test("a condition that names no known kind is refused with the kinds", () => {
  const document = baseDeck()
  document["conditions"] = { broken: { maybe: { path: "config.a" } } }
  const deck = deckOf(document, { "slices/commands.md": "nothing to run" })

  assert.throws(
    () => validateRizzdeck(deck),
    (error: Error) => {
      assert.match(error.message, /names no known kind/)
      assert.match(error.message, /The kinds a condition may hold: all, any, not, eq, neq, in, exists, condition/)
      return true
    },
  )
})

test("a schema version the library does not read is refused", () => {
  const document = baseDeck()
  document["schemaVersion"] = 2
  const deck = deckOf(document, { "slices/commands.md": "nothing to run" })

  assert.throws(
    () => validateRizzdeck(deck),
    (error: Error) => {
      assert.match(error.message, /the schemaVersion of the rizzdeck is 2, and this library reads version 1/)
      return true
    },
  )
})

test("a skill that is in the deck twice is refused", () => {
  const document = baseDeck()
  const skill = (document["skills"] as Record<string, unknown>[])[0]!
  document["skills"] = [skill, { ...skill }]
  const deck = deckOf(document, { "slices/commands.md": "nothing to run" })

  assert.throws(
    () => validateRizzdeck(deck),
    (error: Error) => {
      assert.match(error.message, /the skill "use-nothing" is in the rizzdeck twice/)
      return true
    },
  )
})

test("a fallback that names a skill the deck does not hold is refused", () => {
  const document = baseDeck()
  document["reminders"] = [
    {
      id: "a-reminder",
      title: "A reminder",
      forms: { fullFile: "files/a.md", brief: "A brief.", nudge: "A nudge." },
      standaloneFallback: { skill: "use-ghost", section: "commands" },
    },
  ]
  const deck = deckOf(document, { "slices/commands.md": "nothing to run", "files/a.md": "the full text" })

  assert.throws(
    () => validateRizzdeck(deck),
    (error: Error) => {
      assert.match(error.message, /names the skill "use-ghost", and the rizzdeck holds no such skill/)
      assert.match(error.message, /The skills the rizzdeck holds: use-nothing/)
      return true
    },
  )
})

test("a callout that is not a callout is refused with the callouts", () => {
  const document = baseDeck()
  const skill = (document["skills"] as Record<string, unknown>[])[0]!
  const sections = skill["sections"] as Record<string, unknown>[]
  sections[0]!["slices"] = [{ file: "slices/commands.md", emphasis: [{ callout: "urgent" }] }]
  const deck = deckOf(document, { "slices/commands.md": "nothing to run" })

  assert.throws(
    () => validateRizzdeck(deck),
    (error: Error) => {
      assert.match(error.message, /the callout of .* is "urgent", and it is not a callout/)
      assert.match(error.message, /The callouts: important, warning, note/)
      return true
    },
  )
})

test("a skill without a rizzplay is refused: every skill compiles both ways", () => {
  const document = baseDeck()
  const skill = (document["skills"] as Record<string, unknown>[])[0]!
  delete skill["rizzplay"]
  const deck = deckOf(document, { "slices/commands.md": "nothing to run" })

  assert.throws(
    () => validateRizzdeck(deck),
    (error: Error) => {
      assert.match(error.message, /holds no rizzplay, so it would compile to a standalone skill only/)
      return true
    },
  )
})

test("a prompt that names a cadence is refused: no prompt comes by a clock", () => {
  const prompt = {
    id: "wrap-up",
    on: "prompt",
    cadence: { kind: "every-n", n: 20 },
    forms: { fullFile: "slices/wrap-up.md", brief: "B.", nudge: "N." },
    standaloneFallback: { skill: "use-nothing", section: "commands" },
  }
  const deck = deckOf(
    { ...baseDeck(), reminders: [{ ...prompt, title: "Wrap up" }], conditionalInstructions: [{ ...prompt, label: "Wrap up" }] },
    { "slices/commands.md": "nothing to run", "slices/wrap-up.md": "Wrap up." },
  )

  assert.throws(
    () => validateRizzdeck(deck),
    (error: Error) => {
      assert.match(error.message, /the reminder at 0 names a cadence, and no prompt has one/)
      assert.match(error.message, /the conditional instruction at 0 names a cadence, and no prompt has one/)
      assert.match(error.message, /Fix: Take the cadence out of the reminder at 0/)
      return true
    },
  )
})

test("every problem of a deck is named in one refusal", () => {
  const document = baseDeck()
  document["schemaVersion"] = 7
  document["version"] = ""
  const deck = deckOf(document, { "slices/commands.md": "nothing to run" })

  assert.throws(
    () => validateRizzdeck(deck),
    (error: Error) => {
      assert.match(error.message, /holds 2 problems/)
      assert.match(error.message, /schemaVersion of the rizzdeck is 7/)
      assert.match(error.message, /the version of the rizzdeck is not a text/)
      return true
    },
  )
})

/** A deck with one conditional instruction whose trigger is the given one. */
function deckWithTrigger(trigger: Record<string, unknown>): Rizzdeck {
  const document = baseDeck()
  document["conditionalInstructions"] = [
    {
      id: "closed-task",
      label: "The closed task",
      on: "tool.after",
      priority: "normal",
      trigger,
      forms: { fullFile: "files/closed-task.md", brief: "The close was refused.", nudge: "Confirm it." },
    },
  ]
  return deckOf(document, {
    "slices/commands.md": "nothing to run",
    "files/closed-task.md": "The close of the task was refused.",
  })
}

test("a trigger whose alternative names no predicate is refused: it would answer to every moment", () => {
  const deck = deckWithTrigger({
    when: { tools: ["rattorney_close_task"] },
    any: [{}],
    followUpAction: "Confirm the delivery, then close the task.",
  })

  assert.throws(
    () => validateRizzdeck(deck),
    (error: Error) => {
      assert.match(error.message, /the condition of the trigger of the conditional instruction at 0 \(alternative 0\) names no predicate/)
      assert.match(error.message, /Name at least one predicate/)
      return true
    },
  )
})

test("a trigger that names a predicate the work does not know is refused", () => {
  const deck = deckWithTrigger({
    when: { commandMatches: "rattorney task close" },
    any: [{ commandMatch: "rattorney task close" }],
    followUpAction: "Confirm the delivery, then close the task.",
  })

  assert.throws(
    () => validateRizzdeck(deck),
    (error: Error) => {
      assert.match(error.message, /names commandMatch, which is no predicate of the work/)
      assert.match(error.message, /The predicates of a condition on the work: tools, pathContains, commandMatches, outputMatches, promptMatches, requestMatches, namesPath, addsText, contractPhases/)
      return true
    },
  )
})

test("a trigger of a deck with alternatives holds together", () => {
  const deck = deckWithTrigger({
    when: { tools: ["rattorney_close_task"], outputMatches: "Complete delivery" },
    any: [{ commandMatches: "rattorney[ \\t]+task[ \\t]+close", outputMatches: "Complete delivery" }],
    followUpAction: "Confirm the delivery, then close the task.",
  })

  validateRizzdeck(deck)
})

test("unknown fields at every object level of rizzdeck.json are refused in one refusal alongside missing slices, undefined conditions, and cycles", () => {
  const document: Record<string, unknown> = {
    schemaVersion: 1,
    tool: "nothing",
    version: "1.0.0",
    bogusRoot: true,
    files: { illegal: "yes" },
    conditions: {
      loopA: { condition: { name: "loopB", extraCond: 1 }, extraOuter: 1 },
      loopB: { condition: { name: "loopA" } },
      checkEq: { eq: { path: "config.a", value: 1, extraEq: 1 } },
      checkIn: { in: { path: "config.b", values: ["x"], extraIn: 1 } },
      checkExists: { exists: { path: "config.c", extraExists: 1 } },
    },
    skills: [
      {
        id: "use-nothing",
        title: "Using nothing",
        bogusSkill: true,
        when: { condition: { name: "missingCondition" } },
        description: {
          base: "Nothing at all.",
          bogusDesc: 1,
          activeParts: [{ when: { condition: { name: "checkEq" } }, text: "Part.", bogusActivePart: 1 }],
        },
        rizzplay: {
          priority: "normal",
          bogusRizzplay: 1,
          priorityWhen: { when: { condition: { name: "checkEq" } }, priority: "high", bogusPriorityWhen: 1 },
          forms: { brief: "B.", nudge: "N.", bogusRizzplayForm: 1 },
          briefParts: [{ when: { condition: { name: "checkEq" } }, text: "More.", bogusBriefPart: 1 }],
        },
        sections: [
          {
            id: "commands",
            bogusSection: 1,
            slices: [
              {
                file: "slices/missing.md",
                bogusSlice: 1,
                emphasis: [{ callout: "note", bogusEmphasis: 1 }],
              },
            ],
          },
        ],
      },
    ],
    reminders: [
      {
        id: "rem-1",
        title: "Reminder 1",
        bogusReminder: 1,
        trigger: { when: { tools: ["bash"] }, followUpAction: "Do it.", bogusReminderTrigger: 1 },
        forms: { fullFile: "files/rem.md", brief: "B.", nudge: "N.", bogusReminderForm: 1 },
        standaloneFallback: { skill: "use-nothing", section: "commands", callout: "note", bogusReminderFallback: 1 },
      },
    ],
    conditionalInstructions: [
      {
        id: "ci-1",
        label: "Instruction 1",
        on: "tool.after",
        bogusInstruction: 1,
        priorityWhen: { when: { condition: { name: "checkEq" } }, priority: "high", bogusCiPriorityWhen: 1 },
        trigger: { when: { tools: ["bash"] }, followUpAction: "Check it.", bogusCiTrigger: 1 },
        forms: { fullFile: "files/ci.md", brief: "B.", nudge: "N.", bogusCiForm: 1 },
        standaloneFallback: { skill: "use-nothing", section: "commands", bogusCiFallback: 1 },
      },
    ],
  }
  const deck = deckOf(document, { "files/rem.md": "Full rem.", "files/ci.md": "Full ci." })

  assert.throws(
    () => validateRizzdeck(deck),
    (error: Error) => {
      const expected = [
        "bogusRoot",
        "files",
        "extraCond",
        "extraOuter",
        "extraEq",
        "extraIn",
        "extraExists",
        "bogusSkill",
        "bogusDesc",
        "bogusActivePart",
        "bogusRizzplay",
        "bogusPriorityWhen",
        "bogusRizzplayForm",
        "bogusBriefPart",
        "bogusSection",
        "bogusSlice",
        "bogusEmphasis",
        "bogusReminder",
        "bogusReminderTrigger",
        "bogusReminderForm",
        "bogusReminderFallback",
        "bogusInstruction",
        "bogusCiPriorityWhen",
        "bogusCiTrigger",
        "bogusCiForm",
        "bogusCiFallback",
        'names the file "slices/missing.md"',
        'names the condition "missingCondition"',
        "form a cycle: loopA -> loopB -> loopA",
      ]
      for (const token of expected) {
        assert.ok(error.message.includes(token), `expected refusal to mention ${token}:\n${error.message}`)
      }
      return true
    },
  )
})

test("a refused compile or install writes zero files to disk (SRQ-RZL-002)", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-zero-write-"))
  const deckDir = join(folder, "deck")
  const skillsOut = join(folder, "skills-out")
  const rizzplayOut = join(folder, "rizzplay-out", "nothing.json")
  const targetDir = join(folder, "target-out")
  mkdirSync(join(deckDir, "slices"), { recursive: true })
  writeFileSync(join(deckDir, "slices", "commands.md"), "Run nothing.\n", "utf8")

  const broken = baseDeck()
  broken["unknownField"] = "nope"
  const skill = (broken["skills"] as Record<string, unknown>[])[0]!
  ;(skill["rizzplay"] as Record<string, unknown>)["followUpCheck"] = { outputMatches: "not-allowed" }
  writeFileSync(join(deckDir, "rizzdeck.json"), JSON.stringify(broken), "utf8")

  let stdout = ""
  let stderr = ""
  const exitCode = runRizzler(
    ["compile", deckDir, "--skills", skillsOut, "--rizzplay", rizzplayOut],
    {
      out: (text) => {
        stdout += text
      },
      err: (text) => {
        stderr += text
      },
    },
  )

  assert.equal(exitCode, 1)
  assert.equal(stdout, "")
  assert.match(stderr, /unknownField/)
  assert.match(stderr, /outputMatches/)
  assert.equal(existsSync(skillsOut), false, "refused compile must not create skills output dir")
  assert.equal(existsSync(rizzplayOut), false, "refused compile must not write rizzplay file")
  assert.equal(existsSync(dirname(rizzplayOut)), false, "refused compile must not create rizzplay parent dir")

  const deck = loadRizzdeck(deckDir)
  assert.throws(() => installDeckSkills({ deck, targets: [{ id: "test", dir: targetDir }] }), /REFUSED:/)
  assert.equal(existsSync(targetDir), false, "refused installDeckSkills must not create target dir")
  assert.deepEqual(readdirSync(folder).sort(), ["deck"])
})
