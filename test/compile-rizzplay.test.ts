import { strict as assert } from "node:assert"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { compileRizzplay } from "../src/compile-rizzplay.js"
import { compileStandaloneSkills } from "../src/compile-standalone-skills.js"
import { loadRizzdeck } from "../src/load-rizzdeck.js"
import type { RizzdeckContext } from "../src/context.js"
import type { Rizzdeck } from "../src/types.js"
import { fixtureFolder } from "./fixture-path.js"

/** The dynamic deck of rattorney. */
const DECK = loadRizzdeck(fixtureFolder("rattorney-deck"))

/** The static deck of tracehound. */
const STATIC_DECK = loadRizzdeck(fixtureFolder("tracehound-deck"))

/** The context of a machine with a local store. */
const LOCAL: RizzdeckContext = {
  config: { storage: { backend: "sqlite" } },
  tools: { reqcoon: { enabled: true }, rattorney: { enabled: true } },
  target: { surface: "tools+cli", ide: "opencode" },
}

/** The context of a machine with a remote store. */
const REMOTE: RizzdeckContext = {
  config: { storage: { backend: "remote" } },
  tools: { reqcoon: { enabled: true }, rattorney: { enabled: true } },
  target: { surface: "cli", ide: "antigravity" },
}

/** The context of a machine whose board is unreachable. */
const OFFLINE: RizzdeckContext = {
  config: { storage: { backend: "offline" } },
  tools: { reqcoon: { enabled: true }, rattorney: { enabled: true } },
  target: { surface: "tools+cli", ide: "opencode" },
}

test("the rizzplay of the static deck holds the three forms of its skill", () => {
  const rizzplay = compileRizzplay(STATIC_DECK, {})

  assert.equal(rizzplay.schemaVersion, 1)
  assert.equal(rizzplay.tool, "tracehound")
  assert.equal(rizzplay.version, "1.4.0")
  assert.equal(rizzplay.readOnly, true)
  assert.match(rizzplay.sourceRizzdeck, /tracehound-deck\/rizzdeck\.json$/)
  assert.match(rizzplay.inputHash, /^[0-9a-f]{64}$/)
  assert.equal(rizzplay.skills.length, 1)

  const skill = rizzplay.skills[0]
  assert.equal(skill?.id, "use-tracehound")
  assert.equal(skill?.forms.brief, "Read the archives of the machine with tracehound.")
  assert.equal(skill?.forms.nudge, "The archives of the machine are read with tracehound.")
  assert.match(skill?.forms.full ?? "", /# Using `tracehound`/)
  assert.match(skill?.forms.full ?? "", /tracehound runs/)
})

test("the rizzplay holds every skill of the deck", () => {
  const rizzplay = compileRizzplay(DECK, LOCAL)

  assert.deepEqual(
    rizzplay.skills.map((skill) => skill.id),
    ["use-rattorney", "request-contract", "tasks", "commits", "worktree-discipline", "memories", "incidents", "board"],
  )
})

test("the priority of a skill changes with the condition that holds", () => {
  const local = compileRizzplay(DECK, LOCAL).skills.find((skill) => skill.id === "request-contract")
  const remote = compileRizzplay(DECK, REMOTE).skills.find((skill) => skill.id === "request-contract")

  assert.equal(local?.priority, "critical")
  assert.equal(remote?.priority, "high")
  assert.deepEqual(local?.priorityWhen, {
    when: { condition: { name: "localStorage" } },
    priority: "critical",
  })
})

test("the brief of a skill carries the parts that are active", () => {
  const local = compileRizzplay(DECK, LOCAL).skills.find((skill) => skill.id === "request-contract")
  const remote = compileRizzplay(DECK, REMOTE).skills.find((skill) => skill.id === "request-contract")

  assert.equal(local?.forms.brief.includes("The verdict waits for the network."), false)
  assert.match(remote?.forms.brief ?? "", /The verdict waits for the network\./)
})

test("the triggers of a skill are the union of the ones of the deck and of its slices", () => {
  const skill = compileRizzplay(DECK, LOCAL).skills.find((entry) => entry.id === "commits")

  assert.deepEqual(skill?.triggers, [{ tools: ["rattorney"], commandMatches: "git commit" }])
})

test("a trigger on the output of a command travels into the rizzplay", () => {
  const deck = loadRizzdeck(fixtureFolder("rattorney-deck"))
  const withOutput: Rizzdeck = {
    ...deck,
    skills: deck.skills.map((skill) =>
      skill.id !== "commits" || !skill.rizzplay
        ? skill
        : {
            ...skill,
            rizzplay: {
              ...skill.rizzplay,
              triggers: [{ tools: ["rattorney"], outputMatches: "split base branch" }],
            },
          },
    ),
  }

  const skill = compileRizzplay(withOutput, LOCAL).skills.find((entry) => entry.id === "commits")

  assert.deepEqual(skill?.triggers, [{ tools: ["rattorney"], outputMatches: "split base branch" }])
})

test("the alternative conditions of the trigger of an instruction travel into the rizzplay", () => {
  const deck = loadRizzdeck(fixtureFolder("rattorney-deck"))
  const withAlternatives: Rizzdeck = {
    ...deck,
    files: { ...deck.files, "files/closed-task.md": "The close of the task was refused." },
    conditionalInstructions: [
      {
        id: "closed-task",
        label: "The closed task",
        on: ["tool.after"],
        priority: "high",
        trigger: {
          when: { tools: ["rattorney_close_task"], outputMatches: "Complete delivery" },
          any: [{ commandMatches: "rattorney[ \\t]+task[ \\t]+close", outputMatches: "Complete delivery" }],
          followUpAction: "Confirm the delivery, then close the task.",
        },
        forms: { fullFile: "files/closed-task.md", brief: "The close was refused.", nudge: "Confirm the delivery." },
      },
    ],
  }

  const instruction = compileRizzplay(withAlternatives, LOCAL).conditionalInstructions[0]

  assert.deepEqual(instruction?.trigger?.when, {
    tools: ["rattorney_close_task"],
    outputMatches: "Complete delivery",
  })
  assert.deepEqual(instruction?.trigger?.any, [
    { commandMatches: "rattorney[ \\t]+task[ \\t]+close", outputMatches: "Complete delivery" },
  ])
})

test("the emphasis of the active slices travels with the skill", () => {
  const local = compileRizzplay(DECK, LOCAL).skills.find((skill) => skill.id === "request-contract")
  const remote = compileRizzplay(DECK, REMOTE).skills.find((skill) => skill.id === "request-contract")

  assert.deepEqual(local?.emphasis, [])
  assert.deepEqual(remote?.emphasis, [{ slice: "slices/reading.md", callout: "warning" }])
  assert.match(remote?.forms.full ?? "", /> \[!WARNING\]/)
})

test("the rizzplay holds the prompts that are active in the context", () => {
  const local = compileRizzplay(DECK, LOCAL)
  const offline = compileRizzplay(DECK, OFFLINE)

  assert.deepEqual(
    local.reminders.map((reminder) => reminder.id),
    ["memory-recall"],
  )
  assert.deepEqual(
    offline.reminders.map((reminder) => reminder.id),
    ["offline-mode", "memory-recall"],
  )
  assert.deepEqual(
    local.conditionalInstructions.map((instruction) => instruction.id),
    ["requirement-identification"],
  )
})

test("the situation of a reminder and its triggers reach the rizzplay", () => {
  const situation = "you close a task"
  const triggers = [{ tools: ["close_task"] }, { commandMatches: "task close" }]
  const reminders = (DECK.reminders ?? []).map((reminder) => (reminder.id === "memory-recall" ? { ...reminder, situation, triggers } : reminder))
  const compiled = compileRizzplay({ ...DECK, reminders }, OFFLINE).reminders

  assert.deepEqual(compiled.map(({ id, situation }) => [id, situation]), [["offline-mode", undefined], ["memory-recall", situation]])
  assert.deepEqual(compiled[1]?.triggers, triggers)
  assert.ok(!("triggers" in compiled[0]!), "a reminder without a situation names no triggers")
})

test("the full form of a prompt is the text of its file", () => {
  const rizzplay = compileRizzplay(DECK, OFFLINE)
  const reminder = rizzplay.reminders.find((entry) => entry.id === "offline-mode")

  assert.match(reminder?.forms.full ?? "", /Offline mode is active/)
  assert.equal(reminder?.forms.brief, "The remote server is unreachable: land on the local main and say so in one line.")
  assert.equal(reminder?.forms.nudge, "The remote server is unreachable.")
  assert.equal(reminder?.priority, "high")
  assert.deepEqual(reminder?.standaloneFallback, {
    skill: "use-rattorney",
    section: "commands",
    callout: "warning",
  })
})

test("the hash of the inputs changes with the context", () => {
  const local = compileRizzplay(DECK, LOCAL)
  const remote = compileRizzplay(DECK, REMOTE)
  const again = compileRizzplay(DECK, LOCAL)

  assert.notEqual(local.inputHash, remote.inputHash)
  assert.equal(local.inputHash, again.inputHash)
})

test("the rizzplay of the same deck and the same context is the same", () => {
  assert.deepEqual(compileRizzplay(DECK, LOCAL), compileRizzplay(DECK, LOCAL))
})

test("followUpCheck on skills, reminders, and conditional instructions travels into the rizzplay and changes inputHash", () => {
  const skillCheck = { tools: ["bash"], commandMatches: "rattorney\\s+land" }
  const reminderCheck = { commandMatches: "rattorney\\s+memory\\s+search" }
  const instructionCheck = { pathContains: ["src/"], commandMatches: "npm\\s+test" }
  const base = compileRizzplay(DECK, OFFLINE)
  const deckWithFollowUp: Rizzdeck = {
    ...DECK,
    files: { ...DECK.files, "files/check-tests.md": "Run tests after editing source." },
    skills: DECK.skills.map((skill) =>
      skill.id === "commits" ? { ...skill, rizzplay: { ...skill.rizzplay, followUpCheck: skillCheck } } : skill,
    ),
    reminders: (DECK.reminders ?? []).map((reminder) =>
      reminder.id === "memory-recall" ? { ...reminder, followUpCheck: reminderCheck } : reminder,
    ),
    conditionalInstructions: [
      ...(DECK.conditionalInstructions ?? []),
      {
        id: "run-tests",
        label: "Run tests",
        on: "tool.after",
        trigger: { when: { pathContains: ["src/"] }, followUpAction: "Run npm test." },
        until: "turn-end",
        followUpCheck: instructionCheck,
        forms: { fullFile: "files/check-tests.md", brief: "Run npm test.", nudge: "Run npm test." },
      },
    ],
  }

  const compiled = compileRizzplay(deckWithFollowUp, OFFLINE)
  assert.notEqual(compiled.inputHash, base.inputHash)
  assert.deepEqual(compiled.skills.find((s) => s.id === "commits")?.followUpCheck, skillCheck)
  assert.equal("followUpCheck" in compiled.skills.find((s) => s.id === "use-rattorney")!, false)
  assert.deepEqual(compiled.reminders.find((r) => r.id === "memory-recall")?.followUpCheck, reminderCheck)
  assert.equal("followUpCheck" in compiled.reminders.find((r) => r.id === "offline-mode")!, false)
  assert.deepEqual(compiled.conditionalInstructions.find((c) => c.id === "run-tests")?.followUpCheck, instructionCheck)
})

test("situationCheck travels into the rizzplay while adherenceChecks reaches neither skill files nor rizzplay", () => {
  const dir = mkdtempSync(join(tmpdir(), "rizzler-compile-checks-"))
  mkdirSync(join(dir, "slices"), { recursive: true })
  mkdirSync(join(dir, "files"), { recursive: true })
  mkdirSync(join(dir, "checks"), { recursive: true })
  writeFileSync(join(dir, "slices", "commands.md"), "Run demo.\n", "utf8")
  writeFileSync(join(dir, "files", "rem.md"), "Remember demo.\n", "utf8")
  writeFileSync(join(dir, "files", "ci.md"), "Check demo.\n", "utf8")
  writeFileSync(join(dir, "checks", "skill_check.py"), "#!/usr/bin/env python3\n", "utf8")
  writeFileSync(join(dir, "checks", "rem_check.py"), "#!/usr/bin/env python3\n", "utf8")
  writeFileSync(join(dir, "checks", "ci_check.py"), "#!/usr/bin/env python3\n", "utf8")

  const skillSituation = { pathContains: ["02_configs/opencode/"] }
  const remSituation = { tools: ["edit_file"] }
  const ciSituation = { commandMatches: "git\\s+commit" }
  const followUp = { commandMatches: "npm\\s+test" }

  const plainDoc = {
    schemaVersion: 1,
    tool: "demo",
    version: "1.0.0",
    skills: [
      {
        id: "use-demo",
        title: "Using demo",
        description: { base: "Demo skill." },
        rizzplay: {
          priority: "normal",
          followUpCheck: followUp,
          situationCheck: skillSituation,
          forms: { brief: "Use demo.", nudge: "Use demo." },
        },
        sections: [{ id: "commands", slices: [{ file: "slices/commands.md" }] }],
      },
    ],
    reminders: [
      {
        id: "rem-demo",
        title: "Demo reminder",
        followUpCheck: followUp,
        situationCheck: remSituation,
        forms: { fullFile: "files/rem.md", brief: "B.", nudge: "N." },
      },
    ],
    conditionalInstructions: [
      {
        id: "ci-demo",
        label: "Demo instruction",
        on: "tool.after",
        followUpCheck: followUp,
        situationCheck: ciSituation,
        forms: { fullFile: "files/ci.md", brief: "B.", nudge: "N." },
      },
    ],
  }

  writeFileSync(join(dir, "rizzdeck.json"), JSON.stringify(plainDoc), "utf8")
  const deckPlain = loadRizzdeck(dir)
  const rizzplayPlain = compileRizzplay(deckPlain, {})
  const skillsPlain = compileStandaloneSkills(deckPlain, {})

  const withChecksDoc = {
    ...plainDoc,
    skills: [
      {
        ...plainDoc.skills[0],
        adherenceChecks: [{ id: "skill-wording", where: "land-gate", run: "checks/skill_check.py" }],
      },
    ],
    reminders: [
      {
        ...plainDoc.reminders[0],
        adherenceChecks: [{ id: "rem-wording", where: "pre-commit", run: "checks/rem_check.py" }],
      },
    ],
    conditionalInstructions: [
      {
        ...plainDoc.conditionalInstructions[0],
        adherenceChecks: [{ id: "ci-wording", where: "land-gate", run: "checks/ci_check.py" }],
      },
    ],
  }

  writeFileSync(join(dir, "rizzdeck.json"), JSON.stringify(withChecksDoc), "utf8")
  const deckWithChecks = loadRizzdeck(dir)
  const rizzplayWithChecks = compileRizzplay(deckWithChecks, {})
  const skillsWithChecks = compileStandaloneSkills(deckWithChecks, {})

  assert.deepEqual(rizzplayWithChecks.skills[0]?.situationCheck, skillSituation)
  assert.deepEqual(rizzplayWithChecks.reminders[0]?.situationCheck, remSituation)
  assert.deepEqual(rizzplayWithChecks.conditionalInstructions[0]?.situationCheck, ciSituation)
  assert.equal("adherenceChecks" in rizzplayWithChecks.skills[0]!, false)
  assert.equal("adherenceChecks" in rizzplayWithChecks.reminders[0]!, false)
  assert.equal("adherenceChecks" in rizzplayWithChecks.conditionalInstructions[0]!, false)
  assert.equal(JSON.stringify(rizzplayWithChecks).includes("adherenceChecks"), false)
  assert.equal(JSON.stringify(rizzplayWithChecks).includes("skill-wording"), false)
  assert.equal(JSON.stringify(skillsWithChecks).includes("adherenceChecks"), false)
  assert.equal(JSON.stringify(skillsWithChecks).includes("skill-wording"), false)
  assert.deepEqual(rizzplayWithChecks, rizzplayPlain)
  assert.deepEqual(skillsWithChecks, skillsPlain)
})
