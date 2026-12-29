/**
 * Schema validation tests for `adherenceChecks` and `situationCheck` (SRQ-RZL-002).
 */
import { strict as assert } from "node:assert"
import { existsSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { test } from "node:test"
import { runRizzler } from "../src/cli.js"
import { loadRizzdeck } from "../src/load-rizzdeck.js"
import { validateRizzdeck } from "../src/validate-rizzdeck.js"

interface DeckFixture {
  readonly root: string
  readonly deckDir: string
}

function makeFixture(
  document: Record<string, unknown>,
  files: Record<string, string> = { "slices/commands.md": "Run demo.\n" },
): DeckFixture {
  const root = mkdtempSync(join(tmpdir(), "rizzler-adherence-schema-"))
  const deckDir = join(root, "rizzdeck")
  mkdirSync(deckDir, { recursive: true })
  writeFileSync(join(deckDir, "rizzdeck.json"), JSON.stringify(document), "utf8")
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(deckDir, rel)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, content, "utf8")
  }
  return { root, deckDir }
}

function baseDoc(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    tool: "demo",
    version: "1.0.0",
    skills: [
      {
        id: "use-demo",
        title: "Using demo",
        description: { base: "Demo skill." },
        rizzplay: { priority: "normal", forms: { brief: "B.", nudge: "N." } },
        sections: [{ id: "commands", slices: [{ file: "slices/commands.md" }] }],
      },
    ],
  }
}

test("valid adherenceChecks on skills, reminders, and conditional instructions pass validation", () => {
  const doc = baseDoc()
  ;(doc["skills"] as Record<string, unknown>[])[0]!["adherenceChecks"] = [
    { id: "wording", where: "land-gate", run: "checks/wording.py" },
  ]
  doc["reminders"] = [
    {
      id: "rem-1",
      title: "Reminder 1",
      forms: { fullFile: "files/rem.md", brief: "B.", nudge: "N." },
      adherenceChecks: [{ id: "rem-check", where: "pre-commit", run: "checks/rem.py" }],
    },
  ]
  doc["conditionalInstructions"] = [
    {
      id: "ci-1",
      label: "CI 1",
      on: "tool.after",
      forms: { fullFile: "files/ci.md", brief: "B.", nudge: "N." },
      adherenceChecks: [{ id: "ci-check", where: "land-gate", run: "checks/ci.py" }],
    },
  ]
  const { deckDir } = makeFixture(doc, {
    "slices/commands.md": "Run demo.\n",
    "files/rem.md": "Full rem.\n",
    "files/ci.md": "Full ci.\n",
    "checks/wording.py": "#!/usr/bin/env python3\n",
    "checks/rem.py": "#!/usr/bin/env python3\n",
    "checks/ci.py": "#!/usr/bin/env python3\n",
  })
  validateRizzdeck(loadRizzdeck(deckDir))
})

test("missing check script is refused with path and fix", () => {
  const doc = baseDoc()
  ;(doc["skills"] as Record<string, unknown>[])[0]!["adherenceChecks"] = [
    { id: "wording", where: "land-gate", run: "checks/missing.py" },
  ]
  const { deckDir } = makeFixture(doc)

  assert.throws(
    () => validateRizzdeck(loadRizzdeck(deckDir)),
    (error: Error) => {
      assert.match(error.message, /REFUSED:/)
      assert.match(error.message, /checks\/missing\.py/)
      assert.match(error.message, /does not exist|no such file/i)
      return true
    },
  )
})

test("check script outside the rizzdeck folder via .., absolute path, or symbolic link is refused", () => {
  const outsideDoc = baseDoc()
  const { root, deckDir } = makeFixture(outsideDoc, {
    "slices/commands.md": "Run demo.\n",
  })
  const outsideScript = join(root, "outside.py")
  writeFileSync(outsideScript, "#!/usr/bin/env python3\n", "utf8")
  mkdirSync(join(deckDir, "checks"), { recursive: true })
  symlinkSync(outsideScript, join(deckDir, "checks", "escape.py"))

  const cases: readonly [string, string][] = [
    ["parent traversal ..", "../outside.py"],
    ["nested traversal ..", "checks/../../outside.py"],
    ["absolute path", outsideScript],
    ["symbolic link outside folder", "checks/escape.py"],
  ]

  for (const [label, runPath] of cases) {
    const doc = baseDoc()
    ;(doc["skills"] as Record<string, unknown>[])[0]!["adherenceChecks"] = [
      { id: "escape", where: "land-gate", run: runPath },
    ]
    writeFileSync(join(deckDir, "rizzdeck.json"), JSON.stringify(doc), "utf8")
    assert.throws(
      () => validateRizzdeck(loadRizzdeck(deckDir)),
      (error: Error) => {
        assert.match(error.message, /REFUSED:/, `${label}: ${error.message}`)
        assert.match(error.message, /outside the folder of the rizzdeck/i, `${label}: ${error.message}`)
        return true
      },
      `expected refusal for ${label}`,
    )
  }
})

test("unknown placement is refused naming pre-commit and land-gate", () => {
  const doc = baseDoc()
  ;(doc["skills"] as Record<string, unknown>[])[0]!["adherenceChecks"] = [
    { id: "wording", where: "post-merge", run: "checks/wording.py" },
  ]
  const { deckDir } = makeFixture(doc, {
    "slices/commands.md": "Run demo.\n",
    "checks/wording.py": "#!/usr/bin/env python3\n",
  })

  assert.throws(
    () => validateRizzdeck(loadRizzdeck(deckDir)),
    (error: Error) => {
      assert.match(error.message, /post-merge/)
      assert.match(error.message, /pre-commit/)
      assert.match(error.message, /land-gate/)
      return true
    },
  )
})

test("repeated adherence check id across the whole rizzdeck is refused", () => {
  const doc = baseDoc()
  ;(doc["skills"] as Record<string, unknown>[])[0]!["adherenceChecks"] = [
    { id: "dup-id", where: "land-gate", run: "checks/a.py" },
  ]
  doc["reminders"] = [
    {
      id: "rem-1",
      title: "Reminder 1",
      forms: { fullFile: "files/rem.md", brief: "B.", nudge: "N." },
      adherenceChecks: [{ id: "dup-id", where: "pre-commit", run: "checks/b.py" }],
    },
  ]
  const { deckDir } = makeFixture(doc, {
    "slices/commands.md": "Run demo.\n",
    "files/rem.md": "Full rem.\n",
    "checks/a.py": "#!/usr/bin/env python3\n",
    "checks/b.py": "#!/usr/bin/env python3\n",
  })

  assert.throws(
    () => validateRizzdeck(loadRizzdeck(deckDir)),
    (error: Error) => {
      assert.match(error.message, /dup-id/)
      assert.match(error.message, /twice|already/i)
      return true
    },
  )
})

test("unknown field and missing required fields on an adherenceChecks entry are refused", () => {
  const { deckDir } = makeFixture(baseDoc(), {
    "slices/commands.md": "Run demo.\n",
    "checks/a.py": "#!/usr/bin/env python3\n",
  })

  const variants: readonly [string, Record<string, unknown>, RegExp][] = [
    ["unknown field", { id: "a", where: "land-gate", run: "checks/a.py", timeout: 10 }, /timeout/],
    ["missing id", { where: "land-gate", run: "checks/a.py" }, /\bid\b/],
    ["missing where", { id: "a", run: "checks/a.py" }, /\bwhere\b|placement/i],
    ["missing run", { id: "a", where: "land-gate" }, /\brun\b|script/i],
  ]

  for (const [label, entry, expected] of variants) {
    const doc = baseDoc()
    ;(doc["skills"] as Record<string, unknown>[])[0]!["adherenceChecks"] = [entry]
    writeFileSync(join(deckDir, "rizzdeck.json"), JSON.stringify(doc), "utf8")
    assert.throws(
      () => validateRizzdeck(loadRizzdeck(deckDir)),
      (error: Error) => {
        assert.match(error.message, expected, `${label}: ${error.message}`)
        return true
      },
      `expected refusal for ${label}`,
    )
  }
})

test("two different problems appear together in one refusal and refused compile writes no files", () => {
  const doc = baseDoc()
  const skill = (doc["skills"] as Record<string, unknown>[])[0]!
  ;(skill["rizzplay"] as Record<string, unknown>)["situationCheck"] = { outputMatches: "bad" }
  skill["adherenceChecks"] = [
    { id: "c1", where: "not-a-place", run: "checks/missing.py", extra: true },
  ]
  const { root, deckDir } = makeFixture(doc)
  const skillsOut = join(root, "skills-out")
  const rizzplayOut = join(root, "rizzplay-out", "demo.json")

  let stderr = ""
  const code = runRizzler(["compile", deckDir, "--skills", skillsOut, "--rizzplay", rizzplayOut], {
    out: () => {},
    err: (text) => {
      stderr += text
    },
  })

  assert.equal(code, 1)
  assert.match(stderr, /outputMatches/)
  assert.match(stderr, /not-a-place/)
  assert.match(stderr, /checks\/missing\.py/)
  assert.match(stderr, /extra/)
  assert.equal(existsSync(skillsOut), false)
  assert.equal(existsSync(rizzplayOut), false)
})
