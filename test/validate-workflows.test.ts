/**
 * Validation tests for declared workflow files, workflow references, `Step commands`, and
 * duplicate `tool.before` command/MCP triggers (SRQ-RZL-002).
 */
import { strict as assert } from "node:assert"
import { execFileSync } from "node:child_process"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { test } from "node:test"
import { runRizzler } from "../src/cli.js"
import { loadRizzdeck } from "../src/load-rizzdeck.js"
import { validateRizzdeck } from "../src/validate-rizzdeck.js"

const VALID_WORKFLOWS = `# demo — Workflows

## \`WF-DEM-01\` — Run demo command

- **Kind:** \`cli\`
- **Step commands:** \`demo run\`, \`mcp__demo__run\` -> steps 1-2

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | CLI | Run \`demo check\` | Verified | Step 2 |
| 2 | CLI | Run \`demo run\` | Completed | Done |

- **Recovery & edge branches:**
  - **Check failed:** Fix config → rejoin Step 1.

## \`WF-DEM-02\` — Workflow without step commands

- **Kind:** \`ops\`

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | CLI | Inspect status | Status shown | Done |

- **Recovery & edge branches:**
  - **Unavailable:** Retry later.
`

function makeProject(
  document: Record<string, unknown>,
  workflowsText: string | undefined = VALID_WORKFLOWS,
  extraFiles: Record<string, string> = { "rizzdeck/slices/intro.md": "Intro.\n" },
): { readonly outerDir: string; readonly projectDir: string; readonly deckDir: string; readonly cleanup: () => void } {
  const outerDir = mkdtempSync(join(tmpdir(), "rizzler-wf-val-"))
  const projectDir = join(outerDir, "project")
  const deckDir = join(projectDir, "rizzdeck")
  mkdirSync(deckDir, { recursive: true })
  writeFileSync(join(projectDir, "package.json"), JSON.stringify({ name: "demo" }), "utf8")
  if (workflowsText !== undefined) {
    writeFileSync(join(projectDir, "WORKFLOWS.md"), workflowsText, "utf8")
  }
  writeFileSync(join(deckDir, "rizzdeck.json"), JSON.stringify(document, null, 2), "utf8")
  for (const [rel, content] of Object.entries(extraFiles)) {
    const abs = join(projectDir, rel)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, content, "utf8")
  }
  return {
    outerDir,
    projectDir,
    deckDir,
    cleanup: () => rmSync(outerDir, { recursive: true, force: true }),
  }
}

function baseDoc(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    tool: "demo",
    version: "1.0.0",
    workflows: "../WORKFLOWS.md",
    skills: [
      {
        id: "use-demo",
        title: "Using demo",
        description: { base: "Demo." },
        rizzplay: { priority: "normal", forms: { brief: "Use demo.", nudge: "Use demo." } },
        sections: [{ id: "intro", slices: [{ file: "slices/intro.md" }] }],
      },
    ],
    ...overrides,
  }
}

test("missing workflow file is refused naming the missing path", () => {
  const fixture = makeProject(baseDoc({ workflows: "../MISSING.md" }), undefined)
  try {
    assert.throws(
      () => validateRizzdeck(loadRizzdeck(fixture.deckDir)),
      (error: Error) => {
        assert.match(error.message, /REFUSED:/)
        assert.match(error.message, /\.\.\/MISSING\.md/)
        assert.match(error.message, /does not exist/i)
        return true
      },
    )
  } finally {
    fixture.cleanup()
  }
})

test("workflow file outside enclosing project folder via .., absolute path, symlink, or directory is refused", () => {
  const fixture = makeProject(baseDoc())
  try {
    const outsideFile = join(fixture.outerDir, "OUTSIDE.md")
    writeFileSync(outsideFile, VALID_WORKFLOWS, "utf8")
    symlinkSync(outsideFile, join(fixture.projectDir, "ESCAPED.md"))

    const cases: readonly [string, unknown, RegExp][] = [
      ["parent traversal outside project", "../../OUTSIDE.md", /outside the project folder/i],
      ["absolute path", outsideFile, /absolute path outside the project folder/i],
      ["symlink escaping project", "../ESCAPED.md", /symbolic link outside the project folder/i],
      ["directory instead of file", "..", /outside the project folder|not a file/i],
      ["empty string", "", /non-empty relative path/i],
      ["non-string", 42, /non-empty relative path/i],
    ]

    for (const [label, workflowsValue, expected] of cases) {
      writeFileSync(join(fixture.deckDir, "rizzdeck.json"), JSON.stringify(baseDoc({ workflows: workflowsValue })), "utf8")
      assert.throws(
        () => validateRizzdeck(loadRizzdeck(fixture.deckDir)),
        (error: Error) => {
          assert.match(error.message, /REFUSED:/, `${label}: ${error.message}`)
          assert.match(error.message, expected, `${label}: ${error.message}`)
          return true
        },
        `expected refusal for ${label}`,
      )
    }
  } finally {
    fixture.cleanup()
  }
})

test("unknown workflow ID in skill slice or conditional instruction is refused listing known IDs", () => {
  const doc = baseDoc({
    skills: [
      {
        id: "use-demo",
        title: "Using demo",
        description: { base: "Demo." },
        rizzplay: { priority: "normal", forms: { brief: "Use demo.", nudge: "Use demo." } },
        sections: [{ id: "flow", slices: [{ workflow: "WF-DEM-99" }] }],
      },
    ],
    conditionalInstructions: [{ workflow: "WF-DEM-88" }],
  })
  const fixture = makeProject(doc)
  try {
    assert.throws(
      () => validateRizzdeck(loadRizzdeck(fixture.deckDir)),
      (error: Error) => {
        assert.match(error.message, /WF-DEM-99/)
        assert.match(error.message, /WF-DEM-88/)
        assert.match(error.message, /WF-DEM-01/)
        return true
      },
    )
  } finally {
    fixture.cleanup()
  }
})

test("workflow reference without top-level workflows field is refused", () => {
  const doc = baseDoc({ conditionalInstructions: [{ workflow: "WF-DEM-01" }] })
  delete doc["workflows"]
  const fixture = makeProject(doc)
  try {
    assert.throws(
      () => validateRizzdeck(loadRizzdeck(fixture.deckDir)),
      (error: Error) => {
        assert.match(error.message, /no top-level "workflows"/i)
        return true
      },
    )
  } finally {
    fixture.cleanup()
  }
})

test("conditional instruction refuses workflow with missing, malformed, or out-of-range Step commands (while skill slice without Step commands passes)", () => {
  const brokenWorkflows = `${VALID_WORKFLOWS}
## \`WF-DEM-03\` — Malformed step commands

- **Kind:** \`cli\`
- **Step commands:** demo broken -> bad-range; \`demo ok\` -> steps 3-1

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | CLI | Run \`demo ok\` | Ok | Done |

- **Recovery & edge branches:**
  - **Fail:** Stop.

## \`WF-DEM-04\` — Unknown step in step commands and local pointer

- **Kind:** \`cli\`
- **Step commands:** \`demo badstep\` -> steps 1-5

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | CLI | Follow Step 9 of \`WF-DEM-02\` and Step 9 of \`WF-EXT-01\` | Done | Done |

- **Recovery & edge branches:**
  - **Fail:** Stop.
`

  // Skill slice referencing WF-DEM-02 (which has no Step commands) is valid.
  const okFixture = makeProject(
    baseDoc({
      skills: [
        {
          id: "use-demo",
          title: "Using demo",
          description: { base: "Demo." },
          rizzplay: { priority: "normal", forms: { brief: "Use demo.", nudge: "Use demo." } },
          sections: [{ id: "flow", slices: [{ workflow: "WF-DEM-02" }] }],
        },
      ],
    }),
    brokenWorkflows,
  )
  try {
    validateRizzdeck(loadRizzdeck(okFixture.deckDir))
  } finally {
    okFixture.cleanup()
  }

  // Conditional instructions referencing WF-DEM-02 (no Step commands), WF-DEM-03 (malformed), and WF-DEM-04 (missing steps) are all refused in one error.
  const badFixture = makeProject(
    baseDoc({
      conditionalInstructions: [
        { workflow: "WF-DEM-02" },
        { workflow: "WF-DEM-03" },
        { workflow: "WF-DEM-04" },
      ],
    }),
    brokenWorkflows,
  )
  try {
    assert.throws(
      () => validateRizzdeck(loadRizzdeck(badFixture.deckDir)),
      (error: Error) => {
        assert.match(error.message, /WF-DEM-02.*declares no "Step commands"/i)
        assert.match(error.message, /WF-DEM-03.*malformed Step commands/i)
        assert.match(error.message, /WF-DEM-04.*names step 2, 3, 4, 5/i)
        assert.match(error.message, /points to step 9 of "WF-DEM-02"/i)
        // External workflow pointer WF-EXT-01 must NOT trigger a refusal.
        assert.doesNotMatch(error.message, /WF-EXT-01/)
        return true
      },
    )
  } finally {
    badFixture.cleanup()
  }
})

test("duplicate tool.before command or MCP tool triggers are refused across workflow and manual instructions", () => {
  const extraWorkflows = `${VALID_WORKFLOWS}
## \`WF-DEM-05\` — Duplicate command and MCP tool

- **Kind:** \`cli\`
- **Step commands:** \`demo run\`, \`mcp__demo__run\` -> step 1

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | CLI | Run \`demo run\` | Done | Done |

- **Recovery & edge branches:**
  - **Fail:** Stop.
`

  // 1) Workflow vs workflow duplicate command and MCP tool.
  const wfDup = makeProject(
    baseDoc({ conditionalInstructions: [{ workflow: "WF-DEM-01" }, { workflow: "WF-DEM-05" }] }),
    extraWorkflows,
  )
  try {
    assert.throws(
      () => validateRizzdeck(loadRizzdeck(wfDup.deckDir)),
      (error: Error) => {
        assert.match(error.message, /same command "demo run"/i)
        assert.match(error.message, /same MCP tool "mcp__demo__run"/i)
        return true
      },
    )
  } finally {
    wfDup.cleanup()
  }

  // 2) Workflow vs manual tool.before regex overlap (including flag-gated pattern like `init --yes` and subcommand like `run sub`).
  const manualOverlap = makeProject(
    baseDoc({
      conditionalInstructions: [
        { workflow: "WF-DEM-01" },
        {
          id: "manual-run-guard",
          label: "Manual run guard",
          on: ["tool.before"],
          trigger: {
            when: { commandMatches: "\\bdemo\\s+run\\b[^\\n]*--yes" },
            any: [{ tools: ["mcp__demo__run"] }],
            followUpAction: "Check before running.",
          },
          until: "step-end",
          forms: { fullFile: "files/guard.md", brief: "Guard.", nudge: "Guard." },
        },
      ],
    }),
    VALID_WORKFLOWS,
    { "rizzdeck/slices/intro.md": "Intro.\n", "rizzdeck/files/guard.md": "Guard.\n" },
  )
  try {
    assert.throws(
      () => validateRizzdeck(loadRizzdeck(manualOverlap.deckDir)),
      (error: Error) => {
        assert.match(error.message, /manual-run-guard/)
        assert.match(error.message, /WF-DEM-01/)
        assert.match(error.message, /same command/i)
        assert.match(error.message, /same MCP tool "mcp__demo__run"/i)
        return true
      },
    )
  } finally {
    manualOverlap.cleanup()
  }

  // 3) Two manual tool.before instructions overlapping on the same command.
  const manualPair = makeProject(
    baseDoc({
      conditionalInstructions: [
        {
          id: "guard-a",
          label: "Guard A",
          on: ["tool.before"],
          trigger: { when: { commandMatches: "\\bgit\\s+push\\b" }, followUpAction: "Use land." },
          until: "step-end",
          forms: { fullFile: "files/guard.md", brief: "Guard.", nudge: "Guard." },
        },
        {
          id: "guard-b",
          label: "Guard B",
          on: "tool.before",
          trigger: { when: { commandMatches: "(?:^|\\s)git\\s+(?:merge|push)(?=$|\\s)" }, followUpAction: "Use land." },
          until: "step-end",
          forms: { fullFile: "files/guard.md", brief: "Guard.", nudge: "Guard." },
        },
      ],
    }),
    VALID_WORKFLOWS,
    { "rizzdeck/slices/intro.md": "Intro.\n", "rizzdeck/files/guard.md": "Guard.\n" },
  )
  try {
    assert.throws(
      () => validateRizzdeck(loadRizzdeck(manualPair.deckDir)),
      (error: Error) => {
        assert.match(error.message, /guard-a/)
        assert.match(error.message, /guard-b/)
        assert.match(error.message, /git push/i)
        return true
      },
    )
  } finally {
    manualPair.cleanup()
  }

  // 4) tool.after with the same command as tool.before is allowed.
  const beforeAndAfter = makeProject(
    baseDoc({
      conditionalInstructions: [
        { workflow: "WF-DEM-01" },
        {
          id: "after-run",
          label: "After run",
          on: ["tool.after"],
          trigger: { when: { commandMatches: "\\bdemo\\s+run\\b" }, followUpAction: "Verify output." },
          until: "step-end",
          forms: { fullFile: "files/guard.md", brief: "Verify.", nudge: "Verify." },
        },
      ],
    }),
    VALID_WORKFLOWS,
    { "rizzdeck/slices/intro.md": "Intro.\n", "rizzdeck/files/guard.md": "Verify.\n" },
  )
  try {
    validateRizzdeck(loadRizzdeck(beforeAndAfter.deckDir))
  } finally {
    beforeAndAfter.cleanup()
  }
})

test("disallowed fields on workflow slices and workflow conditional instructions aggregate into one zero-write refusal", () => {
  const doc = baseDoc({
    skills: [
      {
        id: "use-demo",
        title: "Using demo",
        description: { base: "Demo." },
        rizzplay: { priority: "normal", forms: { brief: "Use demo.", nudge: "Use demo." } },
        sections: [
          {
            id: "flow",
            slices: [
              { file: "slices/intro.md", workflow: "WF-DEM-01" },
              { workflow: "WF-DEM-01", bogusKey: true },
            ],
          },
        ],
      },
    ],
    conditionalInstructions: [
      {
        workflow: "WF-DEM-01",
        on: ["tool.before"],
        until: "step-end",
        extraField: 123,
      },
    ],
  })

  const fixture = makeProject(doc)
  try {
    const skillsOut = join(fixture.projectDir, "skills-out")
    const rizzplayOut = join(fixture.projectDir, "rizzplay-out", "demo.json")
    let stderr = ""
    const code = runRizzler(["compile", fixture.deckDir, "--skills", skillsOut, "--rizzplay", rizzplayOut], {
      out: () => {},
      err: (t) => {
        stderr += t
      },
    })

    assert.equal(code, 1)
    assert.match(stderr, /both "file" and "workflow"/)
    assert.match(stderr, /bogusKey/)
    assert.match(stderr, /unknown fields? .*on.*until.*extraField|on, until, extraField/i)
    assert.equal(existsSync(skillsOut), false)
    assert.equal(existsSync(rizzplayOut), false)
  } finally {
    fixture.cleanup()
  }
})

test("run-checks runs zero check scripts when a rizzdeck fails workflow validation", () => {
  const repo = mkdtempSync(join(tmpdir(), "rizzler-wf-runchecks-"))
  try {
    execFileSync("git", ["init", "-q"], { cwd: repo })
    execFileSync("git", ["config", "core.hooksPath", "/dev/null"], { cwd: repo })
    execFileSync("git", ["config", "user.email", "test-author"], { cwd: repo })
    execFileSync("git", ["config", "user.name", "Test"], { cwd: repo })
    const markerPath = join(repo, "ran-marker.txt")
    const deckDir = join(repo, "rizzdeck")
    mkdirSync(join(deckDir, "slices"), { recursive: true })
    mkdirSync(join(deckDir, "checks"), { recursive: true })
    writeFileSync(join(repo, "package.json"), JSON.stringify({ name: "demo" }), "utf8")
    writeFileSync(join(deckDir, "slices", "intro.md"), "Intro.\n", "utf8")
    const checkScript = join(deckDir, "checks", "check.sh")
    writeFileSync(checkScript, `#!/bin/sh\necho ran > "${markerPath}"\nexit 0\n`, "utf8")
    chmodSync(checkScript, 0o755)
    writeFileSync(
      join(deckDir, "rizzdeck.json"),
      JSON.stringify({
        schemaVersion: 1,
        tool: "demo",
        version: "1.0.0",
        workflows: "../MISSING_WORKFLOWS.md",
        skills: [
          {
            id: "use-demo",
            title: "Using demo",
            description: { base: "Demo." },
            rizzplay: { priority: "normal", forms: { brief: "Demo.", nudge: "Demo." } },
            adherenceChecks: [{ id: "probe", where: "pre-commit", run: "checks/check.sh" }],
            sections: [{ id: "intro", slices: [{ file: "slices/intro.md" }] }],
          },
        ],
      }),
      "utf8",
    )
    execFileSync("git", ["add", "."], { cwd: repo })
    execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: repo })

    let stderr = ""
    const prevCwd = process.cwd()
    process.chdir(repo)
    let code: number
    try {
      code = runRizzler(["run-checks", "--where", "pre-commit", "--base", "HEAD"], {
        out: () => {},
        err: (t) => {
          stderr += t
        },
      })
    } finally {
      process.chdir(prevCwd)
    }
    assert.equal(code, 1)
    assert.match(stderr, /MISSING_WORKFLOWS\.md/)
    assert.equal(existsSync(markerPath), false)
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})
