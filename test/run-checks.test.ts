/**
 * Tests for `rizzler run-checks` execution and `cmon-logging` check-result emission (SRQ-RZL-017, SRQ-RZL-018).
 */
import { strict as assert } from "node:assert"
import { execFileSync } from "node:child_process"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { test } from "node:test"
import { parseLogLine, type ParsedLogLine } from "@cmoniq/cmoniq-logging"
import { runRizzler } from "../src/cli.js"
import { ADHERENCE_CHECK_EVENT } from "../src/run-checks.js"
import { RIZZLER_USAGE } from "../src/usage.js"
import { collector } from "./cli-fixture.js"
import { packageFolder } from "./fixture-path.js"

function git(repo: string, args: readonly string[]): string {
  return execFileSync("git", ["-c", "core.hooksPath=/dev/null", ...args], {
    cwd: repo,
    encoding: "utf8",
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1" },
  }).trim()
}

function initTempRepo(): string {
  const repo = mkdtempSync(join(tmpdir(), "rizzler-run-checks-"))
  git(repo, ["init", "-q", "-b", "main"])
  git(repo, ["config", "user.name", "Test"])
  git(repo, ["config", "user.email", "test-author"])
  writeFileSync(join(repo, "README.md"), "init\n", "utf8")
  git(repo, ["add", "README.md"])
  git(repo, ["commit", "-q", "-m", "initial"])
  return repo
}

function writeScript(path: string, body: string, executable = true): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, body, "utf8")
  if (executable) chmodSync(path, 0o755)
}

function makeDeck(
  repo: string,
  relDir: string,
  document: Record<string, unknown>,
  files: Record<string, string>,
): void {
  const deckDir = join(repo, relDir)
  mkdirSync(deckDir, { recursive: true })
  writeFileSync(join(deckDir, "rizzdeck.json"), JSON.stringify(document, null, 2), "utf8")
  for (const [rel, text] of Object.entries(files)) {
    const abs = join(deckDir, rel)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, text, "utf8")
  }
}

function parseFieldTokens(fields: string | Record<string, unknown> | undefined): Record<string, string> {
  if (!fields) return {}
  if (typeof fields === "object") {
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(fields)) out[k] = String(v)
    return out
  }
  const out: Record<string, string> = {}
  const re = /([A-Za-z0-9_.-]+)=("(?:\\.|[^"])*"|\S+)/g
  let match: RegExpExecArray | null
  while ((match = re.exec(fields)) !== null) {
    const raw = match[2]!
    out[match[1]!] = raw.startsWith('"') ? (JSON.parse(raw) as string) : raw
  }
  return out
}

function readCheckResultsFromLogDir(logDir: string): { line: ParsedLogLine; fields: Record<string, string> }[] {
  if (!existsSync(logDir)) return []
  const files = readdirSync(logDir)
    .filter((name) => (name.endsWith(".log") || name.endsWith(".jsonl")) && !name.includes("_csummary"))
    .sort()
  const results: { line: ParsedLogLine; fields: Record<string, string> }[] = []
  for (const file of files) {
    const content = readFileSync(join(logDir, file), "utf8")
    for (const raw of content.split("\n")) {
      const parsed = parseLogLine(raw)
      if (!parsed || parsed.event !== ADHERENCE_CHECK_EVENT) continue
      results.push({ line: parsed, fields: parseFieldTokens(parsed.fields) })
    }
  }
  return results
}

function withEnv(overrides: Record<string, string | undefined>, fn: () => void): void {
  const saved: Record<string, string | undefined> = {}
  for (const [k, v] of Object.entries(overrides)) {
    saved[k] = process.env[k]
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
  try {
    fn()
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
}

test("two invented rizzes cover both placements, committed and staged changes, and all four results in cmon-logging archives", () => {
  const repo = initTempRepo()
  const logDir = mkdtempSync(join(tmpdir(), "rizzler-check-logs-"))
  const markerFile = join(repo, ".invocations.log")
  try {
    // Deck A (tool alpha): skill with pre-commit check + reminder with land-gate check
    makeDeck(
      repo,
      "packages/alpha/rizzdeck",
      {
        schemaVersion: 1,
        tool: "alpha",
        version: "1.0.0",
        skills: [
          {
            id: "alpha-style",
            title: "Alpha style",
            description: { base: "Style rules for alpha." },
            rizzplay: { priority: "normal", forms: { brief: "B.", nudge: "N." } },
            adherenceChecks: [
              { id: "staged-rule", where: "pre-commit", run: "checks/staged.sh" },
              { id: "land-pass", where: "land-gate", run: "checks/pass.sh" },
            ],
            sections: [{ id: "main", slices: [{ file: "slices/main.md" }] }],
          },
        ],
        reminders: [
          {
            id: "alpha-rem",
            title: "Alpha reminder",
            forms: { fullFile: "files/rem.md", brief: "B.", nudge: "N." },
            adherenceChecks: [{ id: "land-na", where: "land-gate", run: "checks/na.sh" }],
          },
        ],
      },
      { "slices/main.md": "Alpha rules.\n", "files/rem.md": "Reminder.\n" },
    )
    writeScript(
      join(repo, "packages/alpha/rizzdeck/checks/staged.sh"),
      `#!/usr/bin/env bash
set -euo pipefail
printf 'staged:%s\\n' "$*" >> "${markerFile}"
if git -C "$2" diff --cached --name-only | grep -qx 'bad_staged.txt'; then
  echo "bad_staged.txt violates alpha-style"
  exit 10
fi
exit 0
`,
    )
    writeScript(
      join(repo, "packages/alpha/rizzdeck/checks/pass.sh"),
      `#!/usr/bin/env bash
set -euo pipefail
printf 'land-pass:%s\\n' "$*" >> "${markerFile}"
exit 0
`,
    )
    writeScript(
      join(repo, "packages/alpha/rizzdeck/checks/na.sh"),
      `#!/usr/bin/env bash
set -euo pipefail
printf 'land-na:%s\\n' "$*" >> "${markerFile}"
exit 11
`,
    )

    // Deck B (tool beta): conditional instruction with land-gate failing + crashing checks
    makeDeck(
      repo,
      "packages/beta/rizzdeck",
      {
        schemaVersion: 1,
        tool: "beta",
        version: "1.0.0",
        skills: [
          {
            id: "beta-skill",
            title: "Beta skill",
            description: { base: "Beta." },
            rizzplay: { priority: "normal", forms: { brief: "B.", nudge: "N." } },
            sections: [{ id: "main", slices: [{ file: "slices/main.md" }] }],
          },
        ],
        conditionalInstructions: [
          {
            id: "beta-rule",
            label: "Beta rule",
            on: "tool.after",
            forms: { fullFile: "files/ci.md", brief: "B.", nudge: "N." },
            adherenceChecks: [
              { id: "land-fail", where: "land-gate", run: "checks/fail.sh" },
              { id: "land-crash", where: "land-gate", run: "checks/crash.sh" },
            ],
          },
        ],
      },
      { "slices/main.md": "Beta rules.\n", "files/ci.md": "Beta CI.\n" },
    )
    writeScript(
      join(repo, "packages/beta/rizzdeck/checks/fail.sh"),
      `#!/usr/bin/env bash
set -euo pipefail
printf 'land-fail:%s\\n' "$*" >> "${markerFile}"
if git -C "$2" diff --name-only "$4...$6" | grep -qx 'bad_committed.txt'; then
  echo "bad_committed.txt broke beta-rule"
  exit 10
fi
exit 0
`,
    )
    writeScript(
      join(repo, "packages/beta/rizzdeck/checks/crash.sh"),
      `#!/usr/bin/env bash
echo "Traceback: unhandled boom" >&2
exit 1
`,
    )

    git(repo, ["add", "packages"])
    git(repo, ["commit", "-q", "-m", "add decks"])
    git(repo, ["checkout", "-q", "-b", "session/ses-123"])

    // 1. Staged change triggers pre-commit failure (no --head passed to check script)
    writeFileSync(join(repo, "bad_staged.txt"), "oops\n", "utf8")
    git(repo, ["add", "bad_staged.txt"])

    withEnv({ CMON_LOG_DIR: logDir, CLOG_ARCHIVE: undefined, CLOG_SUMMARY: undefined, cmon_session: undefined }, () => {
      const io = collector()
      const rc = runRizzler(["run-checks", "--where", "pre-commit", "--base", "main", "--repo", repo], io.io)
      assert.equal(rc, 1)
      assert.match(io.err.join("\n"), /bad_staged\.txt violates alpha-style/)
      assert.equal(readFileSync(markerFile, "utf8").includes("--head"), false, "staged run must not pass --head")
    })

    // Unstage bad_staged.txt, commit bad_committed.txt on session/ses-123, run land-gate
    git(repo, ["reset", "-q", "HEAD", "bad_staged.txt"])
    rmSync(join(repo, "bad_staged.txt"))
    writeFileSync(join(repo, "bad_committed.txt"), "broken\n", "utf8")
    git(repo, ["add", "bad_committed.txt"])
    git(repo, ["commit", "-q", "-m", "commit bad file"])

    withEnv({ CMON_LOG_DIR: logDir, CLOG_ARCHIVE: undefined, CLOG_SUMMARY: undefined, cmon_session: undefined }, () => {
      const io = collector()
      const rc = runRizzler(
        ["run-checks", "--where", "land-gate", "--base", "main", "--head", "HEAD", "--repo", repo, "--json"],
        io.io,
      )
      assert.equal(rc, 1)
      const parsed = JSON.parse(io.out.join("")) as {
        command: string
        where: string
        authorSession?: string
        ok: boolean
        results: { check: string; rizzId: string; result: string; findings: string }[]
      }
      assert.equal(parsed.command, "run-checks")
      assert.equal(parsed.where, "land-gate")
      assert.equal(parsed.authorSession, "ses-123")
      assert.equal(parsed.ok, false)
      const byCheck = new Map(parsed.results.map((r) => [r.check, r]))
      assert.equal(byCheck.get("land-pass")?.result, "passed")
      assert.equal(byCheck.get("land-na")?.result, "not-applicable")
      assert.equal(byCheck.get("land-fail")?.result, "failed")
      assert.match(byCheck.get("land-fail")?.findings ?? "", /bad_committed\.txt broke beta-rule/)
      assert.equal(byCheck.get("land-crash")?.result, "error")
      assert.match(byCheck.get("land-crash")?.findings ?? "", /unhandled boom/)
    })

    // Read back all 5 logged check results (covering all 4 result states) from cmon-logging archives!
    const logged = readCheckResultsFromLogDir(logDir)
    assert.equal(logged.length, 5)
    const byKey = new Map(logged.map((item) => [`${item.fields.where}:${item.fields.check}`, item.fields]))
    assert.deepEqual(byKey.get("pre-commit:staged-rule"), {
      check: "staged-rule",
      rizz_id: "rizzplay:alpha:skill:alpha-style",
      where: "pre-commit",
      result: "failed",
      author_session: "ses-123",
    })
    assert.deepEqual(byKey.get("land-gate:land-pass"), {
      check: "land-pass",
      rizz_id: "rizzplay:alpha:skill:alpha-style",
      where: "land-gate",
      result: "passed",
      author_session: "ses-123",
    })
    assert.deepEqual(byKey.get("land-gate:land-na"), {
      check: "land-na",
      rizz_id: "rizzplay:alpha:reminder:alpha-rem",
      where: "land-gate",
      result: "not-applicable",
      author_session: "ses-123",
    })
    assert.deepEqual(byKey.get("land-gate:land-fail"), {
      check: "land-fail",
      rizz_id: "rizzplay:beta:instruction:beta-rule",
      where: "land-gate",
      result: "failed",
      author_session: "ses-123",
    })
    assert.deepEqual(byKey.get("land-gate:land-crash"), {
      check: "land-crash",
      rizz_id: "rizzplay:beta:instruction:beta-rule",
      where: "land-gate",
      result: "error",
      author_session: "ses-123",
    })
  } finally {
    rmSync(repo, { recursive: true, force: true })
    rmSync(logDir, { recursive: true, force: true })
  }
})

test("untracked rizzdeck is ignored, and validation failure runs zero check scripts", () => {
  const repo = initTempRepo()
  const logDir = mkdtempSync(join(tmpdir(), "rizzler-untracked-logs-"))
  const touched = join(repo, ".ran")
  try {
    // Tracked passing deck
    makeDeck(
      repo,
      "good/rizzdeck",
      {
        schemaVersion: 1,
        tool: "good",
        version: "1.0.0",
        skills: [
          {
            id: "good-skill",
            title: "Good",
            description: { base: "Good." },
            rizzplay: { priority: "normal", forms: { brief: "B.", nudge: "N." } },
            adherenceChecks: [{ id: "ok", where: "land-gate", run: "checks/ok.sh" }],
            sections: [{ id: "s", slices: [{ file: "slices/s.md" }] }],
          },
        ],
      },
      { "slices/s.md": "Good.\n" },
    )
    writeScript(join(repo, "good/rizzdeck/checks/ok.sh"), `#!/usr/bin/env bash\necho ok > "${touched}"\nexit 0\n`)
    git(repo, ["add", "good"])
    git(repo, ["commit", "-q", "-m", "add good deck"])

    // Untracked failing/broken deck must be completely ignored!
    makeDeck(
      repo,
      "untracked/rizzdeck",
      {
        schemaVersion: 1,
        tool: "untracked",
        version: "1.0.0",
        skills: [
          {
            id: "u",
            title: "U",
            description: { base: "U." },
            rizzplay: { priority: "normal", forms: { brief: "B.", nudge: "N." } },
            adherenceChecks: [{ id: "missing", where: "land-gate", run: "checks/does-not-exist.sh" }],
            sections: [{ id: "s", slices: [{ file: "slices/s.md" }] }],
          },
        ],
      },
      { "slices/s.md": "Untracked.\n" },
    )

    withEnv({ CMON_LOG_DIR: logDir, CLOG_ARCHIVE: undefined, CLOG_SUMMARY: undefined, cmon_session: undefined }, () => {
      const io = collector()
      const rc = runRizzler(["run-checks", "--where", "land-gate", "--base", "main", "--head", "HEAD", "--repo", repo], io.io)
      assert.equal(rc, 0, io.err.join("\n"))
      assert.equal(existsSync(touched), true)
    })

    // Now track the broken deck: validation must refuse BEFORE any check script runs!
    rmSync(touched)
    git(repo, ["add", "untracked"])
    withEnv({ CMON_LOG_DIR: logDir, CLOG_ARCHIVE: undefined, CLOG_SUMMARY: undefined, cmon_session: undefined }, () => {
      const io = collector()
      const rc = runRizzler(["run-checks", "--where", "land-gate", "--base", "main", "--head", "HEAD", "--repo", repo], io.io)
      assert.equal(rc, 1)
      assert.match(io.err.join("\n"), /REFUSED:/)
      assert.equal(existsSync(touched), false, "no check script may run after a validation refusal")
    })
  } finally {
    rmSync(repo, { recursive: true, force: true })
    rmSync(logDir, { recursive: true, force: true })
  }
})

test("session B running checks on branch session/A records author_session=A, and non-session branches omit author_session", () => {
  const repo = initTempRepo()
  const logDir = mkdtempSync(join(tmpdir(), "rizzler-branch-logs-"))
  try {
    makeDeck(
      repo,
      "pkg/rizzdeck",
      {
        schemaVersion: 1,
        tool: "demo",
        version: "1.0.0",
        skills: [
          {
            id: "demo-skill",
            title: "Demo",
            description: { base: "Demo." },
            rizzplay: { priority: "normal", forms: { brief: "B.", nudge: "N." } },
            adherenceChecks: [{ id: "c1", where: "land-gate", run: "checks/pass.sh" }],
            sections: [{ id: "s", slices: [{ file: "slices/s.md" }] }],
          },
        ],
      },
      { "slices/s.md": "Demo.\n" },
    )
    writeScript(join(repo, "pkg/rizzdeck/checks/pass.sh"), "#!/usr/bin/env bash\nexit 0\n")
    git(repo, ["add", "pkg"])
    git(repo, ["commit", "-q", "-m", "add deck"])

    // Create branch session/A with a commit
    git(repo, ["checkout", "-q", "-b", "session/A"])
    writeFileSync(join(repo, "a.txt"), "from A\n", "utf8")
    git(repo, ["add", "a.txt"])
    git(repo, ["commit", "-q", "-m", "work from A"])

    // Create branch feature/other
    git(repo, ["checkout", "-q", "main"])
    git(repo, ["checkout", "-q", "-b", "feature/other"])
    writeFileSync(join(repo, "other.txt"), "from feature\n", "utf8")
    git(repo, ["add", "other.txt"])
    git(repo, ["commit", "-q", "-m", "work from feature"])

    // Switch to session/B and run checks against --head session/A AND --head feature/other
    git(repo, ["checkout", "-q", "main"])
    git(repo, ["checkout", "-q", "-b", "session/B"])

    withEnv({ CMON_LOG_DIR: logDir, CLOG_ARCHIVE: undefined, CLOG_SUMMARY: undefined, cmon_session: "opencode:B" }, () => {
      const ioA = collector()
      assert.equal(
        runRizzler(["run-checks", "--where", "land-gate", "--base", "main", "--head", "session/A", "--repo", repo], ioA.io),
        0,
      )
      const ioOther = collector()
      assert.equal(
        runRizzler(["run-checks", "--where", "land-gate", "--base", "main", "--head", "feature/other", "--repo", repo], ioOther.io),
        0,
      )
    })

    const logged = readCheckResultsFromLogDir(logDir)
    assert.equal(logged.length, 2)
    assert.equal(logged[0]!.fields.author_session, "A")
    assert.equal("author_session" in logged[1]!.fields, false)
  } finally {
    rmSync(repo, { recursive: true, force: true })
    rmSync(logDir, { recursive: true, force: true })
  }
})

test("logging failure never changes check result or exit code, and usage/README document run-checks and event name", () => {
  const repo = initTempRepo()
  const blockerFile = join(repo, "not-a-dir")
  writeFileSync(blockerFile, "file", "utf8")
  try {
    makeDeck(
      repo,
      "pkg/rizzdeck",
      {
        schemaVersion: 1,
        tool: "demo",
        version: "1.0.0",
        skills: [
          {
            id: "demo-skill",
            title: "Demo",
            description: { base: "Demo." },
            rizzplay: { priority: "normal", forms: { brief: "B.", nudge: "N." } },
            adherenceChecks: [{ id: "c1", where: "land-gate", run: "checks/pass.sh" }],
            sections: [{ id: "s", slices: [{ file: "slices/s.md" }] }],
          },
        ],
      },
      { "slices/s.md": "Demo.\n" },
    )
    writeScript(join(repo, "pkg/rizzdeck/checks/pass.sh"), "#!/usr/bin/env bash\nexit 0\n")
    git(repo, ["add", "pkg"])
    git(repo, ["commit", "-q", "-m", "add deck"])

    withEnv({ CMON_LOG_DIR: join(blockerFile, "sub"), CLOG_ARCHIVE: undefined, CLOG_SUMMARY: undefined }, () => {
      const io = collector()
      assert.equal(
        runRizzler(["run-checks", "--where", "land-gate", "--base", "main", "--head", "HEAD", "--repo", repo], io.io),
        0,
      )
    })

    // CLI usage refusals (exit 2)
    assert.equal(runRizzler(["run-checks", "--base", "main"], collector().io), 2)
    assert.equal(runRizzler(["run-checks", "--where", "nope", "--base", "main"], collector().io), 2)
    assert.equal(runRizzler(["run-checks", "--where", "land-gate"], collector().io), 2)

    // Usage and README document run-checks and the event name
    assert.match(RIZZLER_USAGE, /run-checks/)
    assert.ok(RIZZLER_USAGE.includes(ADHERENCE_CHECK_EVENT))
    const readme = readFileSync(join(packageFolder(), "README.md"), "utf8")
    assert.match(readme, /run-checks/)
    assert.ok(readme.includes(ADHERENCE_CHECK_EVENT))
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})
