/**
 * Compilation tests for explicit `WORKFLOWS.md` references in rizzdecks (SRQ-RZL-019).
 */
import { strict as assert } from "node:assert"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { test } from "node:test"
import { runRizzler } from "../src/cli.js"
import { compileRizzplay } from "../src/compile-rizzplay.js"
import { compileStandaloneSkills } from "../src/compile-standalone-skills.js"
import { inputHashOf } from "../src/input-hash.js"
import { loadRizzdeck } from "../src/load-rizzdeck.js"
import { checkToolSkills } from "../src/tool-check.js"
import { installToolSkills } from "../src/tool-install.js"
import { pushRizzplay } from "../src/push-function.js"

const SAMPLE_WORKFLOWS = `# demo — Workflows

## \`WF-DEM-01\` — Sync demo state and install timer

- **Kind:** \`ops\`
- **Traces to:** \`UC-DEM-001\`
- **Actor & surfaces:** Operator · \`demo\` CLI
- **Trigger:** Operator syncs state
- **Interaction budget:** \`2\` commands
- **Success criterion:** State synced and timer installed
- **Proof:** \`test/demo.test.ts\` (\`WF-DEM-01\`)
- **Step commands:** \`demo sync\`, \`mcp__demo__sync_state\` -> steps 1-2; \`demo sync install\` -> step 3

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | CLI | Run \`demo sync --check\` as in Steps 1-2 of \`WF-DEM-02\` | Local state verified | Step 2 |
| 2 | CLI | Push snapshot and follow Step 1 of \`WF-EXT-09\` | Snapshot persisted | Step 3 |
| 3 | CLI | Run \`demo sync install --yes\` | Timer installed | Done |

- **Recovery & edge branches:**
  - **Snapshot rejected:** Follow the recovery branches of \`WF-DEM-03\` → rejoin Step 1.
  - **External remote down:** Follow \`WF-EXT-10\` → retry later.

## \`WF-DEM-02\` — Verify local configuration

- **Kind:** \`cli\`
- **Traces to:** \`SRQ-DEM-002\`
- **Actor & surfaces:** Operator · \`demo\` CLI
- **Trigger:** Before syncing
- **Interaction budget:** \`1\` command
- **Success criterion:** Config valid
- **Proof:** \`test/demo.test.ts\` (\`WF-DEM-02\`)

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | CLI | Run \`demo config check\` | Prints OK | Step 2 |
| 2 | CLI | Verify loopback bind address | Loopback confirmed | Step 3 |
| 3 | CLI | Unused step three | Never inlined | Done |

- **Recovery & edge branches:**
  - **Config invalid:** Run \`demo init --yes\` → rejoin Step 1.

## \`WF-DEM-03\` — Repair rejected snapshot

- **Kind:** \`ops\`
- **Traces to:** \`SRQ-DEM-003\`
- **Actor & surfaces:** Operator · \`demo\` CLI
- **Trigger:** Snapshot rejected
- **Interaction budget:** \`1\` command
- **Success criterion:** Snapshot repaired
- **Proof:** \`test/demo.test.ts\` (\`WF-DEM-03\`)

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | CLI | Run \`demo repair\` | State repaired | Done |

- **Recovery & edge branches:**
  - **Repair fails:** Escalate to developer, clean end.

## \`WF-DEM-04\` — Review screen in browser

- **Kind:** \`ui\`
- **Traces to:** \`UC-DEM-002\`
- **Actor & surfaces:** Developer · Browser UI
- **Trigger:** Open dashboard
- **Interaction budget:** \`1\` click
- **Success criterion:** Panel renders
- **Proof:** \`test/ui.test.ts\` (\`WF-DEM-04\`)

| Step | Place | Affordance (Mouse / Keyboard) | UI State & Feedback | Moment | Next Place |
|---|---|---|---|---|---|
| 1 | Dashboard | Click Refresh / press \`r\` | Reloads panel via AJAX | Live refresh | Dashboard |

- **Recovery & edge branches:**
  - **Offline:** Shows offline banner → retry when online.
`

function makeProjectFixture(
  document: Record<string, unknown>,
  workflowsText = SAMPLE_WORKFLOWS,
  extraFiles: Record<string, string> = {},
): { readonly projectDir: string; readonly deckDir: string; readonly workflowPath: string; readonly cleanup: () => void } {
  const projectDir = mkdtempSync(join(tmpdir(), "rizzler-wf-compile-"))
  const deckDir = join(projectDir, "rizzdeck")
  mkdirSync(deckDir, { recursive: true })
  writeFileSync(join(projectDir, "package.json"), JSON.stringify({ name: "demo-fixture" }), "utf8")
  const workflowPath = join(projectDir, "WORKFLOWS.md")
  writeFileSync(workflowPath, workflowsText, "utf8")
  writeFileSync(join(deckDir, "rizzdeck.json"), JSON.stringify(document, null, 2), "utf8")
  for (const [rel, content] of Object.entries(extraFiles)) {
    const abs = join(projectDir, rel)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, content, "utf8")
  }
  return {
    projectDir,
    deckDir,
    workflowPath,
    cleanup: () => rmSync(projectDir, { recursive: true, force: true }),
  }
}

test("workflow skill slices compile title, step table, and recovery branches into SKILL.md and rizzplay", () => {
  const doc = {
    schemaVersion: 1,
    tool: "demo",
    version: "1.0.0",
    workflows: "../WORKFLOWS.md",
    conditions: {
      uiEnabled: { eq: { path: "config.ui", value: true } },
    },
    skills: [
      {
        id: "use-demo",
        title: "Using demo",
        description: { base: "Operate demo safely." },
        rizzplay: {
          priority: "normal",
          triggers: [{ promptMatches: "\\bdemo\\b" }],
          forms: { brief: "Run demo sync --check.", nudge: "Run demo sync." },
        },
        sections: [
          {
            id: "sync-flow",
            heading: "Sync workflow",
            slices: [
              {
                workflow: "WF-DEM-01",
                triggers: [{ commandMatches: "\\bdemo\\s+sync\\b" }],
                emphasis: [{ callout: "important", prefix: "Follow this order strictly." }],
              },
            ],
          },
          {
            id: "ui-flow",
            heading: "UI workflow",
            slices: [{ workflow: "WF-DEM-04", when: { condition: { name: "uiEnabled" } } }],
          },
        ],
      },
    ],
  }

  const fixture = makeProjectFixture(doc)
  try {
    const deck = loadRizzdeck(fixture.deckDir)
    const skillsOff = compileStandaloneSkills(deck, { config: { ui: false } })
    const rizzplayOff = compileRizzplay(deck, { config: { ui: false } })

    assert.equal(skillsOff.length, 1)
    const body = skillsOff[0]!.content
    assert.match(body, /### `WF-DEM-01` — Sync demo state and install timer/)
    assert.match(body, /\| Step \| Surface \| Action \| State & Output \| Next \|/)
    assert.match(body, /demo sync install --yes/)
    assert.match(body, /Recovery & edge branches:/)
    assert.match(body, /Snapshot rejected:/)
    assert.match(body, /> \[!IMPORTANT\]/)
    assert.match(body, /Follow this order strictly\./)
    // Spec metadata is excluded from skill slices.
    assert.doesNotMatch(body, /\*\*Traces to:\*\*/)
    assert.doesNotMatch(body, /\*\*Step commands:\*\*/)
    // Gated UI workflow omitted when uiEnabled is false.
    assert.doesNotMatch(body, /WF-DEM-04/)

    // Rizzplay carries the exact same skill body, merged slice triggers, and emphasis.
    assert.equal(rizzplayOff.skills[0]!.forms.full.includes("### `WF-DEM-01` — Sync demo state and install timer"), true)
    assert.deepEqual(rizzplayOff.skills[0]!.triggers, [
      { promptMatches: "\\bdemo\\b" },
      { commandMatches: "\\bdemo\\s+sync\\b" },
    ])
    assert.deepEqual(rizzplayOff.skills[0]!.emphasis, [
      { slice: "WF-DEM-01", prefix: "Follow this order strictly.", callout: "important" },
    ])

    // When uiEnabled is true, the 6-column UI Breadboard workflow compiles cleanly.
    const skillsOn = compileStandaloneSkills(deck, { config: { ui: true } })
    assert.match(skillsOn[0]!.content, /### `WF-DEM-04` — Review screen in browser/)
    assert.match(skillsOn[0]!.content, /\| Step \| Place \| Affordance \(Mouse \/ Keyboard\) \| UI State & Feedback \| Moment \| Next Place \|/)
    assert.match(skillsOn[0]!.content, /Live refresh/)
  } finally {
    fixture.cleanup()
  }
})

test("workflow conditional instructions compile per step-command group with local inlining, external preservation, and standaloneFallback", () => {
  const doc = {
    schemaVersion: 1,
    tool: "demo",
    version: "1.0.0",
    workflows: "../WORKFLOWS.md",
    conditions: {
      strict: { eq: { path: "config.strict", value: true } },
    },
    skills: [
      {
        id: "use-demo",
        title: "Using demo",
        description: { base: "Operate demo safely." },
        rizzplay: { priority: "normal", forms: { brief: "Run demo sync.", nudge: "Run demo." } },
        sections: [{ id: "sync", heading: "Sync", slices: [{ workflow: "WF-DEM-02" }] }],
      },
    ],
    conditionalInstructions: [
      {
        workflow: "WF-DEM-01",
        priority: "normal",
        priorityWhen: { when: { condition: { name: "strict" } }, priority: "high" },
        followUpCheck: { commandMatches: "\\bdemo\\s+config\\s+check\\b" },
        situationCheck: { commandMatches: "\\bdemo\\s+sync\\b" },
        standaloneFallback: { skill: "use-demo", section: "sync", callout: "warning" },
      },
    ],
  }

  const fixture = makeProjectFixture(doc)
  try {
    const deck = loadRizzdeck(fixture.deckDir)
    const rizzplay = compileRizzplay(deck, { config: { strict: true } })

    assert.equal(rizzplay.conditionalInstructions.length, 2)
    const [group1, group2] = rizzplay.conditionalInstructions
    assert.ok(group1 && group2)

    assert.equal(group1.id, "workflow-wf-dem-01-1")
    assert.deepEqual(group1.on, ["tool.before"])
    assert.equal(group1.until, "step-end")
    assert.equal(group1.priority, "high")
    assert.deepEqual(group1.followUpCheck, { commandMatches: "\\bdemo\\s+config\\s+check\\b" })
    assert.deepEqual(group1.situationCheck, { commandMatches: "\\bdemo\\s+sync\\b" })
    assert.ok(group1.trigger?.when.commandMatches)
    assert.deepEqual(group1.trigger?.any, [{ tools: ["mcp__demo__sync_state"] }])

    // Group 1 regex matches `demo sync --check` and excludes more-specific sibling `demo sync install`.
    const g1Re = new RegExp(group1.trigger!.when.commandMatches!, "i")
    const g2Re = new RegExp(group2.trigger!.when.commandMatches!, "i")
    assert.equal(g1Re.test("demo sync --check"), true)
    assert.equal(g1Re.test("demo sync install --yes"), false)
    assert.equal(g2Re.test("demo sync install --yes"), true)
    assert.equal(g2Re.test("demo sync --check"), false)

    // Group 1 body contains WF-DEM-01 title, steps 1-2 only, local WF-DEM-02 steps 1-2 & recovery,
    // local WF-DEM-03 recovery, and keeps external pointers WF-EXT-09 & WF-EXT-10 verbatim.
    assert.match(group1.forms.full, /WF-DEM-01 — Sync demo state and install timer/)
    assert.match(group1.forms.full, /^1\. CLI \| Run `demo sync --check`/m)
    assert.match(group1.forms.full, /^2\. CLI \| Push snapshot and follow Step 1 of `WF-EXT-09`/m)
    assert.doesNotMatch(group1.forms.full, /^3\. CLI \| Run `demo sync install --yes`/m)
    assert.match(group1.forms.full, /WF-DEM-02 — Verify local configuration/)
    assert.match(group1.forms.full, /^1\. CLI \| Run `demo config check`/m)
    assert.match(group1.forms.full, /^2\. CLI \| Verify loopback bind address/m)
    assert.doesNotMatch(group1.forms.full, /Unused step three/)
    assert.match(group1.forms.full, /Recovery & edge branches \(WF-DEM-01\):/)
    assert.match(group1.forms.full, /Follow `WF-EXT-10`/)
    assert.match(group1.forms.full, /Recovery & edge branches \(WF-DEM-02\):/)
    assert.match(group1.forms.full, /Config invalid:/)
    assert.match(group1.forms.full, /Recovery & edge branches \(WF-DEM-03\):/)
    assert.match(group1.forms.full, /Repair fails:/)

    // Group 2 carries only step 3 plus WF-DEM-01 and WF-DEM-03 recovery branches.
    assert.equal(group2.id, "workflow-wf-dem-01-2")
    assert.match(group2.forms.full, /^3\. CLI \| Run `demo sync install --yes`/m)
    assert.doesNotMatch(group2.forms.full, /WF-DEM-02 — Verify local configuration/)
    assert.match(group2.forms.full, /Recovery & edge branches \(WF-DEM-01\):/)
    assert.match(group2.forms.full, /Recovery & edge branches \(WF-DEM-03\):/)

    // Standalone fallback callouts appear in standalone SKILL.md under the targeted section.
    const standalone = compileStandaloneSkills(deck, { config: { strict: true } })
    assert.match(standalone[0]!.content, /> \[!WARNING\]/)
    assert.match(standalone[0]!.content, /WF-DEM-01 — Sync demo state and install timer \(steps 1-2\)/)
    assert.match(standalone[0]!.content, /WF-DEM-01 — Sync demo state and install timer \(step 3\)/)
  } finally {
    fixture.cleanup()
  }
})

test("cyclic local workflow pointers terminate cleanly without duplicating blocks", () => {
  const cyclicWorkflows = `# cyc — Workflows

## \`WF-CYC-01\` — First workflow

- **Kind:** \`ops\`
- **Step commands:** \`cyc one\` -> step 1

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | CLI | Run \`cyc one\` and check Step 1 of \`WF-CYC-02\` | Done | Done |

- **Recovery & edge branches:**
  - **Failed:** Follow \`WF-CYC-02\`.

## \`WF-CYC-02\` — Second workflow

- **Kind:** \`ops\`

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | CLI | Run \`cyc two\` and revisit Step 1 of \`WF-CYC-01\` | Done | Done |

- **Recovery & edge branches:**
  - **Failed:** Follow \`WF-CYC-01\`.
`
  const doc = {
    schemaVersion: 1,
    tool: "cyc",
    version: "1.0.0",
    workflows: "../WORKFLOWS.md",
    skills: [
      {
        id: "use-cyc",
        title: "Using cyc",
        description: { base: "Use cyc." },
        rizzplay: { priority: "normal", forms: { brief: "Use cyc.", nudge: "Use cyc." } },
        sections: [{ id: "flow", slices: [{ workflow: "WF-CYC-01" }] }],
      },
    ],
    conditionalInstructions: [{ workflow: "WF-CYC-01" }],
  }

  const fixture = makeProjectFixture(doc, cyclicWorkflows)
  try {
    const rizzplay = compileRizzplay(loadRizzdeck(fixture.deckDir))
    assert.equal(rizzplay.conditionalInstructions.length, 1)
    const full = rizzplay.conditionalInstructions[0]!.forms.full
    assert.equal(full.split("WF-CYC-02 — Second workflow").length - 1, 1)
    assert.equal(full.split("Recovery & edge branches (WF-CYC-02):").length - 1, 1)
  } finally {
    fixture.cleanup()
  }
})

test("editing the declared WORKFLOWS.md triggers drift in inputHash, compile --check, checkToolSkills, and pushRizzplay", () => {
  const doc = {
    schemaVersion: 1,
    tool: "demo",
    version: "1.0.0",
    workflows: "../WORKFLOWS.md",
    skills: [
      {
        id: "use-demo",
        title: "Using demo",
        description: { base: "Use demo." },
        rizzplay: { priority: "normal", forms: { brief: "Run demo sync.", nudge: "Run demo." } },
        sections: [{ id: "flow", slices: [{ workflow: "WF-DEM-01" }] }],
      },
    ],
    conditionalInstructions: [{ workflow: "WF-DEM-01" }],
  }

  const fixture = makeProjectFixture(doc)
  const homeDir = mkdtempSync(join(tmpdir(), "rizzler-wf-home-"))
  try {
    const skillsDir = join(fixture.projectDir, "skills")
    const rizzplayFile = join(fixture.projectDir, "rizzplay", "demo.json")

    const compileOut: string[] = []
    assert.equal(
      runRizzler(["compile", fixture.deckDir, "--skills", skillsDir, "--rizzplay", rizzplayFile], {
        out: (t) => compileOut.push(t),
        err: (t) => compileOut.push(t),
      }),
      0,
    )
    assert.equal(
      runRizzler(["compile", fixture.deckDir, "--skills", skillsDir, "--rizzplay", rizzplayFile, "--check"], {
        out: () => {},
        err: () => {},
      }),
      0,
    )

    const hashBefore = inputHashOf(fixture.deckDir, [], {})
    const rizzplayBefore = JSON.parse(readFileSync(rizzplayFile, "utf8")) as { readonly inputHash: string }

    // Install into an isolated home where rizzstructions governs demo, and verify check-tool & push.
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      HOME: homeDir,
      XDG_CONFIG_HOME: join(homeDir, ".config"),
      XDG_STATE_HOME: join(homeDir, ".local", "state"),
      RIZZSTRUCTIONS_CONFIG_DIR: join(homeDir, ".config", "rizzstructions"),
    }
    const cmoniqDir = join(homeDir, ".config", "cmoniq")
    mkdirSync(cmoniqDir, { recursive: true })
    writeFileSync(
      join(cmoniqDir, "cmoniq-tools.json"),
      JSON.stringify({ version: 1, tools: { rizzstructions: { enabled: true } } }),
      "utf8",
    )
    installToolSkills({ tool: "demo", deckFolder: fixture.deckDir, ides: [], env })
    const initialPush = pushRizzplay({ tool: "demo", deckFolder: fixture.deckDir, env })
    assert.equal(initialPush.written.length, 1)
    assert.equal(pushRizzplay({ tool: "demo", deckFolder: fixture.deckDir, env }).written.length, 0)

    // Edit WORKFLOWS.md without touching rizzdeck/.
    writeFileSync(
      fixture.workflowPath,
      SAMPLE_WORKFLOWS.replace("Timer installed", "Timer installed and enabled"),
      "utf8",
    )

    const hashAfter = inputHashOf(fixture.deckDir, [], {})
    assert.notEqual(hashAfter, hashBefore)

    const rizzplayAfter = compileRizzplay(loadRizzdeck(fixture.deckDir))
    assert.notEqual(rizzplayAfter.inputHash, rizzplayBefore.inputHash)

    let checkErr = ""
    const checkCode = runRizzler(
      ["compile", fixture.deckDir, "--skills", skillsDir, "--rizzplay", rizzplayFile, "--check"],
      {
        out: () => {},
        err: (t) => {
          checkErr += t
        },
      },
    )
    assert.equal(checkCode, 1)
    assert.match(checkErr, /use-demo\/SKILL\.md/)
    assert.match(checkErr, /demo\.json/)

    // pushRizzplay detects WORKFLOWS.md change via inputHash and recompiles the stored rizzplay.
    const repush = pushRizzplay({ tool: "demo", deckFolder: fixture.deckDir, env })
    assert.equal(repush.written.length, 1)
    assert.equal(repush.compiled, true)

    // checkToolSkills passes cleanly once repushed.
    const toolCheck = checkToolSkills({ tool: "demo", deckFolder: fixture.deckDir, ides: [], env })
    assert.equal(toolCheck.upToDate, true)
  } finally {
    fixture.cleanup()
    rmSync(homeDir, { recursive: true, force: true })
  }
})

test("workspace-nested rizzdeck resolves workflows inside its enclosing project root", () => {
  const root = mkdtempSync(join(tmpdir(), "rizzler-wf-nested-"))
  try {
    writeFileSync(join(root, "package.json"), JSON.stringify({ name: "workspace" }), "utf8")
    writeFileSync(join(root, "WORKFLOWS.md"), SAMPLE_WORKFLOWS, "utf8")
    const deckDir = join(root, "02_configs", "rizzstructions", "rizzdecks", "workspace-flows", "rizzdeck")
    mkdirSync(deckDir, { recursive: true })
    writeFileSync(
      join(deckDir, "rizzdeck.json"),
      JSON.stringify({
        schemaVersion: 1,
        tool: "workspace-flows",
        version: "1.0.0",
        workflows: "../../../../../WORKFLOWS.md",
        skills: [
          {
            id: "use-workspace-flows",
            title: "Workspace flows",
            description: { base: "Workspace workflows." },
            rizzplay: { priority: "normal", forms: { brief: "Use workspace flows.", nudge: "Use flows." } },
            sections: [{ id: "sync", slices: [{ workflow: "WF-DEM-01" }] }],
          },
        ],
      }),
      "utf8",
    )

    const compiled = compileStandaloneSkills(loadRizzdeck(deckDir))
    assert.equal(compiled.length, 1)
    assert.match(compiled[0]!.content, /### `WF-DEM-01` — Sync demo state and install timer/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
