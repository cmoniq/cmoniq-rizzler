/**
 * The config a tool brings to the tool-level API of rizzler (SRQ-RZL-003, SRQ-RZL-004, SRQ-RZL-005).
 *
 * A tool whose configuration lives in no file of its own (rattorney reads its features from its
 * charter) hands the config to rizzler. The install compiles against it, and the check compares
 * against the same config, so a check of a machine in step finds nothing.
 *
 * Every test runs on a machine of its own: a temp home, a temp config and a temp registry of the
 * tools. The deck of the tests is written into the temp folder.
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import assert from "node:assert/strict"
import { isolatedIdeEnv, skillAreaDir } from "@cmoniq/cmoniq-ide-adapter"
import { checkToolSkills } from "../src/tool-check.js"
import { installToolSkills } from "../src/tool-install.js"

/** A machine of its own with Claude Code installed, and a demo tool whose deck is registered. */
function machine(): NodeJS.ProcessEnv {
  const dir = mkdtempSync(join(tmpdir(), "rizz-tool-config-"))
  // Every IDE of the machine lives in the folder of the test, whatever the shell pins.
  const ideEnv = isolatedIdeEnv(dir)
  const configDir = ideEnv.XDG_CONFIG_HOME
  const home = ideEnv.HOME
  const playbook = join(dir, "playbook")
  for (const folder of [configDir, home, playbook]) mkdirSync(folder, { recursive: true })
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...ideEnv,
    CMONIQ_TOOLS_FILE: join(configDir, "cmoniq-tools.json"),
    RIZZSTRUCTIONS_CONFIG_DIR: playbook,
  }
  // The folder of the plugins is what makes Claude Code an installed IDE.
  mkdirSync(join(home, ".claude", "plugins"), { recursive: true })
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder)
  writeFileSync(
    env["CMONIQ_TOOLS_FILE"]!,
    JSON.stringify({ version: 1, tools: { demo: { rizzdeck: deckFolder } } }, null, 2),
    "utf8",
  )
  return env
}

/**
 * A deck with one skill whose slice `demo.md` lies behind the condition `demoFeature`, so that a
 * config that turns the feature off takes the slice out of the skill file.
 */
function writeDeck(folder: string): void {
  mkdirSync(join(folder, "slices"), { recursive: true })
  writeFileSync(join(folder, "slices", "overview.md"), "# Overview\n\nThe demo tool.\n", "utf8")
  writeFileSync(join(folder, "slices", "demo.md"), "The demo feature is on.\n", "utf8")
  const deck = {
    schemaVersion: 1,
    tool: "demo",
    version: "1.0.0",
    configDefaults: { features: { demo: true } },
    conditions: { demoFeature: { eq: { path: "config.features.demo", value: true } } },
    skills: [
      {
        id: "use-demo",
        license: "FSL-1.1-ALv2",
        title: "Using demo",
        description: { base: "Use demo through its command line." },
        rizzplay: { priority: "normal", forms: { brief: "B.", nudge: "N." } },
        sections: [
          { id: "overview", heading: "Overview", slices: [{ file: "slices/overview.md" }] },
          {
            id: "demo",
            heading: "Demo",
            slices: [{ file: "slices/demo.md", when: { condition: { name: "demoFeature" } } }],
          },
        ],
      },
    ],
  }
  writeFileSync(join(folder, "rizzdeck.json"), JSON.stringify(deck, null, 2), "utf8")
}

const FEATURE_OFF = { features: { demo: false } }

test("the config of the tool decides what the skill files hold", () => {
  const env = machine()

  installToolSkills({ tool: "demo", env, config: FEATURE_OFF })

  const skill = readFileSync(join(skillAreaDir("claude-code", env), "use-demo", "SKILL.md"), "utf8")
  assert.ok(!skill.includes("The demo feature is on."), "the slice of the turned off feature is not in the skill file")
})

test("the check compares against the config the tool brings", () => {
  const env = machine()
  installToolSkills({ tool: "demo", env, config: FEATURE_OFF })

  const inStep = checkToolSkills({ tool: "demo", env, config: FEATURE_OFF })
  assert.equal(inStep.upToDate, true, "the same config finds the machine in step")

  const withDefaults = checkToolSkills({ tool: "demo", env })
  assert.deepEqual(withDefaults.outdated, [join(skillAreaDir("claude-code", env), "use-demo", "SKILL.md")])
})
