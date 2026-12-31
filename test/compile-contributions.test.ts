import test from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { compileRizzplay, computeContributionDigest, loadRizzdeck, RizzdeckValidationError, type Rizzdeck } from "../src/index.js"

function makeDeck(overrides: Partial<Rizzdeck> = {}): Rizzdeck {
  return {
    schemaVersion: 1,
    tool: "beacon",
    version: "1.0.0",
    skills: [],
    files: {
      "files/stale-index.md": "Beacon index for {{repoName}} has {{staleFiles}} stale file(s). Run `beacon refresh`.",
    },
    source: "/tmp/beacon/rizzdeck.json",
    contributions: [
      {
        id: "stale-index",
        label: "Beacon stale index notice",
        wireId: "beacon/stale-index",
        supersedesLegacyRuleId: "legacy-beacon-index",
        on: ["prompt", "tool.after"],
        priority: "low",
        factKeys: ["repoName", "staleFiles"],
        match: {
          programs: ["claude-code", "opencode"],
          factConditions: [{ fact: "staleFiles", op: "gte", value: 1 }],
        },
        pace: { maxPerTurn: 1, maxPerSession: 2, perRevision: true },
        maxAgeMs: 1_800_000,
        settledBy: [{ commandMatches: "\\bbeacon\\s+refresh\\b" }],
        followUpChecks: [{ tools: ["mcp__beacon__refresh"] }, { commandMatches: "\\bbeacon\\s+refresh\\b" }],
        forms: {
          fullFile: "files/stale-index.md",
          brief: "Beacon index for {{repoName}} has {{staleFiles}} stale file(s); run `beacon refresh`.",
          nudge: "Run `beacon refresh` for {{repoName}}.",
        },
      },
    ],
    ...overrides,
  }
}

test("compileRizzplay compiles declarative contributions with deterministic ref and digest", () => {
  const deck = makeDeck()
  const first = compileRizzplay(deck)
  const second = compileRizzplay(deck)

  assert.equal(first.inputHash, second.inputHash)
  assert.equal(first.contributions?.length, 1)
  const entry = first.contributions![0]!
  assert.equal(entry.ref, "beacon/stale-index")
  assert.match(entry.digest, /^sha256:[a-f0-9]{64}$/)
  assert.equal(entry.digest, second.contributions![0]!.digest)
  const { digest: actualDigest, ...withoutDigest } = entry
  assert.equal(actualDigest, computeContributionDigest(withoutDigest))
  assert.deepEqual(entry.settledBy, [{ commandMatches: "\\bbeacon\\s+refresh\\b" }])
  assert.equal(entry.followUpChecks?.length, 2)
  assert.equal(entry.supersedesLegacyRuleId, "legacy-beacon-index")
})

test("compileRizzplay omits contributions field and preserves inputHash when deck declares no contributions", () => {
  const base: Rizzdeck = {
    schemaVersion: 1,
    tool: "plain",
    version: "1.0.0",
    skills: [],
    files: {},
    source: "/tmp/plain/rizzdeck.json",
  }
  const compiled = compileRizzplay(base)
  assert.equal("contributions" in compiled, false)
})

test("validateRizzdeck refuses undeclared placeholders, forbidden secret/prompt factKeys, and executable payload fields", () => {
  const undeclaredPlaceholder = makeDeck({
    files: {
      "files/stale-index.md": "Beacon sees {{undeclaredKey}}.",
    },
  })
  assert.throws(() => compileRizzplay(undeclaredPlaceholder), (err: unknown) => {
    assert.ok(err instanceof RizzdeckValidationError)
    assert.match(err.message, /undeclaredKey/)
    return true
  })

  const forbiddenFactKey = makeDeck({
    contributions: [
      {
        ...makeDeck().contributions![0]!,
        factKeys: ["repoName", "staleFiles", "rawPrompt", "apiKey"],
      },
    ],
  })
  assert.throws(() => compileRizzplay(forbiddenFactKey), (err: unknown) => {
    assert.ok(err instanceof RizzdeckValidationError)
    assert.match(err.message, /rawPrompt/)
    assert.match(err.message, /apiKey/)
    return true
  })

  const executableField = makeDeck({
    contributions: [
      {
        ...(makeDeck().contributions![0]! as unknown as Record<string, unknown>),
        script: "rm -rf /",
        privilegeLevel: "owner",
      } as unknown as NonNullable<Rizzdeck["contributions"]>[number],
    ],
  })
  assert.throws(() => compileRizzplay(executableField), (err: unknown) => {
    assert.ok(err instanceof RizzdeckValidationError)
    assert.match(err.message, /script/)
    assert.match(err.message, /privilegeLevel/)
    return true
  })

  const executableTemplate = makeDeck({
    files: {
      "files/stale-index.md": "<script>alert(1)</script> {{repoName}} {{staleFiles}}",
    },
  })
  assert.throws(() => compileRizzplay(executableTemplate), (err: unknown) => {
    assert.ok(err instanceof RizzdeckValidationError)
    assert.match(err.message, /executable/)
    return true
  })
})

test("loadRizzdeck reads contribution fullFile templates from disk", () => {
  const dir = mkdtempSync(join(tmpdir(), "rizzler-contrib-"))
  try {
    mkdirSync(join(dir, "files"), { recursive: true })
    writeFileSync(join(dir, "files", "notice.md"), "Notice for {{target}}.", "utf8")
    writeFileSync(
      join(dir, "rizzdeck.json"),
      JSON.stringify({
        schemaVersion: 1,
        tool: "beacon",
        version: "1.0.0",
        skills: [],
        contributions: [
          {
            id: "disk-notice",
            label: "Disk notice",
            on: ["prompt"],
            factKeys: ["target"],
            forms: {
              fullFile: "files/notice.md",
              brief: "Brief for {{target}}.",
              nudge: "Nudge {{target}}.",
            },
          },
        ],
      }),
      "utf8",
    )
    const deck = loadRizzdeck(dir)
    const compiled = compileRizzplay(deck)
    assert.equal(compiled.contributions?.length, 1)
    assert.equal(compiled.contributions![0]!.forms.full, "Notice for {{target}}.")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("compileRizzplay compiles cadence and factJoin deterministically and refuses invalid values", () => {
  const validDeck = {
    schemaVersion: 1,
    tool: "beacon",
    version: "1.0.0",
    skills: [],
    files: { "files/card.md": "Items:\n{{rows}}" },
    source: "/tmp/beacon/rizzdeck.json",
    contributions: [
      {
        id: "card",
        label: "Recurring card",
        on: ["prompt", "compaction.after"] as const,
        priority: "high" as const,
        cadence: "per-turn" as const,
        factKeys: ["rows", "briefRows"],
        factJoin: { rows: "\n", briefRows: " | " },
        forms: {
          fullFile: "files/card.md",
          brief: "Items: {{briefRows}}.",
          nudge: "Check items.",
        },
      },
    ],
  }
  const compiled = compileRizzplay(validDeck)
  const entry = compiled.contributions?.[0]
  assert.ok(entry)
  assert.equal(entry.cadence, "per-turn")
  assert.deepEqual(entry.factJoin, { rows: "\n", briefRows: " | " })

  const stepCompiled = compileRizzplay({
    ...validDeck,
    contributions: [{ ...validDeck.contributions[0]!, id: "mirror", cadence: "step" as const }],
  })
  assert.equal(stepCompiled.contributions?.[0]?.cadence, "step")

  assert.throws(
    () =>
      compileRizzplay({
        ...validDeck,
        contributions: [{ ...validDeck.contributions[0]!, cadence: "hourly" as never }],
      }),
    /cadence/,
  )
  assert.throws(
    () =>
      compileRizzplay({
        ...validDeck,
        contributions: [{ ...validDeck.contributions[0]!, factJoin: { undeclared: "\n" } }],
      }),
    /factJoin\.undeclared/,
  )
})
