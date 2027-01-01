import { strict as assert } from "node:assert"
import { join } from "node:path"
import { test } from "node:test"
import { compileStandaloneSkills } from "../src/compile-standalone-skills.js"
import { loadRizzdeck } from "../src/load-rizzdeck.js"
import type { RizzdeckContext } from "../src/context.js"
import { fixtureFolder } from "./fixture-path.js"

/** The dynamic deck of rattorney. */
const DECK = loadRizzdeck(fixtureFolder("rattorney-deck"))

/** The static deck of tracehound. */
const STATIC_DECK = loadRizzdeck(fixtureFolder("tracehound-deck"))

/** The context of a machine with a local store, the tools and the tools of the company. */
const LOCAL: RizzdeckContext = {
  config: { storage: { backend: "sqlite", path: "~/.local/state/rattorney" } },
  tools: { reqcoon: { enabled: true }, rattorney: { enabled: true } },
  target: { surface: "tools+cli", ide: "opencode" },
}

/** The context of a machine with a remote store and one IDE. */
const REMOTE: RizzdeckContext = {
  config: { storage: { backend: "remote" } },
  tools: { reqcoon: { enabled: false }, rattorney: { enabled: true } },
  target: { surface: "cli", ide: "antigravity" },
}

/** The context of a machine whose board is unreachable. */
const OFFLINE: RizzdeckContext = {
  config: { storage: { backend: "offline" } },
  tools: { reqcoon: { enabled: true }, rattorney: { enabled: true } },
  target: { surface: "tools+cli", ide: "opencode" },
}

/** The file of a skill of a compilation. */
function fileOf(files: { readonly skillId: string; readonly content: string }[], skillId: string): string {
  const file = files.find((entry) => entry.skillId === skillId)
  assert.ok(file !== undefined, `the skill ${skillId} is not in the compilation`)
  return file.content
}

test("the static deck compiles into one native skill", () => {
  const files = compileStandaloneSkills(STATIC_DECK, {})

  assert.equal(files.length, 1)
  assert.equal(files[0]?.path, "use-tracehound/SKILL.md")
  assert.match(files[0]?.content ?? "", /^---\nname: "use-tracehound"\n/)
  assert.match(files[0]?.content ?? "", /description: "Read the cmon-logging archives/)
  assert.match(files[0]?.content ?? "", /license: "FSL-1.1-ALv2"/)
  assert.match(files[0]?.content ?? "", /\n# Using `tracehound`\n/)
  assert.match(files[0]?.content ?? "", /\n## The commands\n/)
  assert.match(files[0]?.content ?? "", /tracehound runs/)
})

test("the dynamic deck compiles every skill that is active in the context", () => {
  const files = compileStandaloneSkills(DECK, LOCAL)

  assert.deepEqual(
    files.map((file) => file.skillId),
    [
      "use-rattorney",
      "request-contract",
      "tasks",
      "commits",
      "worktree-discipline",
      "memories",
      "incidents",
      "board",
    ],
  )
})

test("a skill whose condition does not hold is not compiled", () => {
  const files = compileStandaloneSkills(DECK, REMOTE)

  assert.equal(
    files.some((file) => file.skillId === "worktree-discipline"),
    false,
    "the worktree skill needs a local store",
  )
  assert.equal(
    files.some((file) => file.skillId === "board"),
    false,
    "the remote server skill needs the tool of the company",
  )
})

test("a section without an active slice is left out", () => {
  const local = fileOf(compileStandaloneSkills(DECK, LOCAL), "memories")
  const remote = fileOf(compileStandaloneSkills(DECK, REMOTE), "memories")

  assert.equal(local.includes("## On a remote store"), false)
  assert.match(remote, /## On a remote store/)
})

test("a section whose condition does not hold is left out", () => {
  const local = fileOf(compileStandaloneSkills(DECK, LOCAL), "use-rattorney")

  assert.equal(local.includes("## While the remote server is unreachable"), false)
  assert.match(fileOf(compileStandaloneSkills(DECK, OFFLINE), "use-rattorney"), /## While the remote server is unreachable/)
})

test("the emphasis of a slice frames the block of the slice", () => {
  const local = fileOf(compileStandaloneSkills(DECK, LOCAL), "use-rattorney")
  const remote = fileOf(compileStandaloneSkills(DECK, REMOTE), "use-rattorney")

  assert.equal(local.includes("[!IMPORTANT]"), false)
  assert.match(remote, /> \[!IMPORTANT\]\n>\n> \*\*On a remote store:\*\*/)
  assert.match(remote, /> The store of the machine holds the requests/)
})

test("the description of a skill carries the parts that are active", () => {
  const local = fileOf(compileStandaloneSkills(DECK, LOCAL), "use-rattorney")
  const remote = fileOf(compileStandaloneSkills(DECK, REMOTE), "use-rattorney")

  assert.equal(local.includes("On a remote store every call waits for the network."), false)
  assert.match(remote, /On a remote store every call waits for the network\./)
})

test("a prompt that takes its place in a skill is folded into the section that carries it", () => {
  const local = fileOf(compileStandaloneSkills(DECK, LOCAL), "memories")

  assert.match(local, /> \[!NOTE\]\n>\n> \*\*Requirement identification\*\*: /)
})

test("a prompt that is not active is not folded into a skill", () => {
  const local = fileOf(compileStandaloneSkills(DECK, LOCAL), "use-rattorney")
  const offline = fileOf(compileStandaloneSkills(DECK, OFFLINE), "use-rattorney")

  assert.equal(local.includes("[!WARNING]"), false)
  assert.match(offline, /> \[!WARNING\]\n>\n> \*\*Offline mode\*\*: The remote server is unreachable/)
})

test("a slice that is used by two skills is written into both", () => {
  const files = compileStandaloneSkills(DECK, LOCAL)

  assert.match(fileOf(files, "use-rattorney"), /## The gates\n/)
  assert.match(fileOf(files, "commits"), /## The gates\n/)
  assert.match(fileOf(files, "use-rattorney"), /The pre-commit hook refuses a commit/)
  assert.match(fileOf(files, "commits"), /The pre-commit hook refuses a commit/)
})

test("the same deck and the same context compile to the same payload", () => {
  const first = compileStandaloneSkills(DECK, LOCAL)
  const second = compileStandaloneSkills(DECK, LOCAL)

  assert.deepEqual(first, second)
})

test("a deck that does not hold together is refused before it is compiled", () => {
  const broken = { ...STATIC_DECK, files: {} }

  assert.throws(() => compileStandaloneSkills(broken, {}), /REFUSED:/)
})
