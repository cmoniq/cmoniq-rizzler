/**
 * The check of the installed skills of a tool: every kind of finding has its own fixture.
 *
 * Every test runs on a machine of its own: a temp home, a temp config, a temp registry of the
 * tools and a temp store of the rizzplays. The deck of the tests is written into the temp folder
 * and the installation of the tool builds the machine, so that every fixture differs from the
 * machine in step by one thing only.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { test } from "node:test"
import assert from "node:assert/strict"
import { type AgenticIde, idePluginSlot, isolatedIdeEnv, resolveInterfaceModulePath, skillAreaDir } from "@cmoniq/cmoniq-ide-adapter"
import { installToolSkills } from "../src/tool-install.js"
import { checkToolSkills } from "../src/tool-check.js"

/** A machine of its own: the env that names its folders and its registry of the tools. */
function machine(): { readonly env: NodeJS.ProcessEnv; readonly dir: string } {
  const dir = mkdtempSync(join(tmpdir(), "rizz-tool-check-"))
  // Every IDE of the machine lives in the folder of the test, whatever the shell pins.
  const ideEnv = isolatedIdeEnv(dir)
  const configDir = ideEnv.XDG_CONFIG_HOME
  const home = ideEnv.HOME
  const playbook = join(dir, "playbook")
  mkdirSync(configDir, { recursive: true })
  mkdirSync(home, { recursive: true })
  mkdirSync(playbook, { recursive: true })
  return {
    dir,
    env: {
      ...process.env,
      ...ideEnv,
      CMONIQ_TOOLS_FILE: join(configDir, "cmoniq-tools.json"),
      RIZZSTRUCTIONS_CONFIG_DIR: playbook,
    },
  }
}

/**
 * A deck with a rizzplay part and the skills that are named.
 *
 * The rizzplay part gives the store a rizzplay of the tool, so that the check can compare it.
 */
function writeDeck(folder: string, tool: string, skills: readonly string[] = ["use-demo", "use-demo-notes"]): void {
  mkdirSync(join(folder, "slices"), { recursive: true })
  writeFileSync(join(folder, "slices", "overview.md"), "# Overview\n\nThe demo tool.\n", "utf8")
  const skill = (id: string): Record<string, unknown> => ({
    id,
    license: "FSL-1.1-ALv2",
    title: `Using ${tool}`,
    description: { base: `Use ${tool} through its command line.` },
    rizzplay: {
      always: false,
      priority: "normal",
      triggers: [{ tools: [tool] }],
      forms: { brief: `Use ${tool}.`, nudge: `Use ${tool}.` },
    },
    sections: [{ id: "overview", heading: "Overview", slices: [{ file: "slices/overview.md" }] }],
  })
  const deck: Record<string, unknown> = {
    schemaVersion: 1,
    tool,
    version: "1.0.0",
    skills: skills.map(skill),
  }
  writeFileSync(join(folder, "rizzdeck.json"), JSON.stringify(deck, null, 2), "utf8")
}

/** The registry of the tools of the machine. */
function writeRegistry(env: NodeJS.ProcessEnv, tools: Record<string, unknown>): void {
  writeFileSync(env["CMONIQ_TOOLS_FILE"]!, JSON.stringify({ version: 1, tools }, null, 2), "utf8")
}

/** Put an IDE on the machine: the folder of the plugins is what makes an IDE installed. */
function installIde(env: NodeJS.ProcessEnv, ide: AgenticIde): void {
  if (ide === "opencode") {
    mkdirSync(join(env["XDG_CONFIG_HOME"]!, "opencode", "plugins"), { recursive: true })
    return
  }
  mkdirSync(join(env["HOME"]!, ".claude", "plugins"), { recursive: true })
}

/** Install the plugin of the interface into an IDE, so that rizzstructions reaches it. */
function installPlugin(ide: AgenticIde, env: NodeJS.ProcessEnv): void {
  const slot = idePluginSlot(ide, resolveInterfaceModulePath(), env)
  for (const file of slot.files) {
    mkdirSync(dirname(file.path), { recursive: true })
    writeFileSync(file.path, file.content, "utf8")
  }
}

/** The path of the skill file of a skill in the skill folder of an IDE. */
function skillFileOf(ide: AgenticIde, env: NodeJS.ProcessEnv, skillId: string): string {
  return join(skillAreaDir(ide, env), skillId, "SKILL.md")
}

/** Write a skill file of the tool into the skill folder of an IDE. */
function writeSkillFile(ide: AgenticIde, env: NodeJS.ProcessEnv, skillId: string, text: string): string {
  const path = skillFileOf(ide, env, skillId)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text, "utf8")
  return path
}

/** The path of the rizzplay of the tool in the store of the machine. */
function rizzplayOf(env: NodeJS.ProcessEnv, tool: string): string {
  return join(env["RIZZSTRUCTIONS_CONFIG_DIR"]!, ".generated", "rizzplays", `${tool}.json`)
}

/** The report of the check for one IDE of the machine. */
function ideReport(report: ReturnType<typeof checkToolSkills>, ide: AgenticIde) {
  const found = report.ides.find((entry) => entry.ide === ide)
  assert.ok(found, `the check did not look at the IDE ${ide}`)
  return found
}

test("the check of a machine in step finds nothing", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "rizzstructions", rizzdeck: deckFolder },
  })
  installIde(env, "opencode")
  installIde(env, "claude-code")
  installPlugin("opencode", env)
  installToolSkills({ tool: "demo", env })

  const report = checkToolSkills({ tool: "demo", env })

  assert.equal(report.upToDate, true)
  assert.deepEqual(report.missing, [])
  assert.deepEqual(report.outdated, [])
  assert.deepEqual(report.stale, [])
  assert.deepEqual(report.leftOver, [])
  assert.deepEqual(report.rizzplays, [])
  assert.deepEqual(report.recordedMissing, [])
})

test("the check names the skill file that the registry records and the machine does not hold", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  // The record points outside every skill folder the check sees, as a folder reached through a
  // symlink or of an IDE that left the machine does: the check names it all the same.
  const gone = join(dir, "elsewhere", "skills", "use-demo", "SKILL.md")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "rizzstructions", rizzdeck: deckFolder },
  })
  installIde(env, "opencode")
  installIde(env, "claude-code")
  installPlugin("opencode", env)
  installToolSkills({ tool: "demo", env })
  const registry = JSON.parse(readFileSync(env["CMONIQ_TOOLS_FILE"]!, "utf8")) as { tools: Record<string, Record<string, unknown>> }
  writeRegistry(env, { ...registry.tools, demo: { ...registry.tools["demo"], nativeSkills: [gone] } })

  const report = checkToolSkills({ tool: "demo", env })

  assert.deepEqual(report.recordedMissing, [gone])
  assert.deepEqual(report.missing, [])
  assert.deepEqual(report.leftOver, [])
  assert.equal(report.upToDate, false)
})

test("the check names the skill files that an IDE installed after the tool lacks", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "rizzstructions", rizzdeck: deckFolder },
  })
  installIde(env, "opencode")
  installPlugin("opencode", env)
  installToolSkills({ tool: "demo", env })
  // Claude Code comes to the machine after the installation of the tool.
  installIde(env, "claude-code")

  const report = checkToolSkills({ tool: "demo", env })

  const claude = ideReport(report, "claude-code")
  assert.equal(claude.delivered, false)
  assert.deepEqual([...claude.missing].sort(), [
    skillFileOf("claude-code", env, "use-demo-notes"),
    skillFileOf("claude-code", env, "use-demo"),
  ])
  assert.equal(report.upToDate, false)
})

test("the check names the skill file that holds another text", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "rizzstructions", rizzdeck: deckFolder },
  })
  installIde(env, "opencode")
  installIde(env, "claude-code")
  installPlugin("opencode", env)
  installToolSkills({ tool: "demo", env })
  const changed = writeSkillFile("claude-code", env, "use-demo", "# Another text\n")

  const report = checkToolSkills({ tool: "demo", env })

  const claude = ideReport(report, "claude-code")
  assert.deepEqual(claude.outdated, [changed])
  assert.deepEqual(claude.missing, [])
  assert.equal(report.upToDate, false)
})

test("the check names the skill file that rizzler recorded and the deck no longer gives", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  // No rizzstructions on the machine: the tool delivers its own skills to every IDE.
  writeRegistry(env, { demo: { governedBy: "self", rizzdeck: deckFolder } })
  installIde(env, "opencode")
  installIde(env, "claude-code")
  installToolSkills({ tool: "demo", env })
  // The deck gives one skill less than it gave before.
  writeDeck(deckFolder, "demo", ["use-demo"])

  const report = checkToolSkills({ tool: "demo", env })

  const claude = ideReport(report, "claude-code")
  assert.deepEqual(claude.stale, [skillFileOf("claude-code", env, "use-demo-notes")])
  assert.deepEqual(claude.missing, [])
  assert.deepEqual(claude.outdated, [])
  assert.equal(report.upToDate, false)
})

test("the check names the skill file that lies in an IDE that rizzstructions serves", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "rizzstructions", rizzdeck: deckFolder },
  })
  installIde(env, "opencode")
  installIde(env, "claude-code")
  installPlugin("opencode", env)
  installToolSkills({ tool: "demo", env })
  const left = writeSkillFile("opencode", env, "use-demo", "# The skill file of the tool\n")

  const report = checkToolSkills({ tool: "demo", env })

  const opencode = ideReport(report, "opencode")
  assert.equal(opencode.delivered, true)
  assert.deepEqual(opencode.leftOver, [left])
  assert.equal(report.upToDate, false)
})

test("the check names the rizzplay that the store lacks", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "rizzstructions", rizzdeck: deckFolder },
  })
  installIde(env, "opencode")
  installPlugin("opencode", env)
  installToolSkills({ tool: "demo", env })
  // The store loses the rizzplay of the tool.
  rmSync(rizzplayOf(env, "demo"), { force: true })

  const report = checkToolSkills({ tool: "demo", env })

  const opencode = ideReport(report, "opencode")
  assert.deepEqual(opencode.rizzplays, [{ path: rizzplayOf(env, "demo"), state: "missing" }])
  assert.equal(report.upToDate, false)
})

test("the check names the rizzplay that the store holds with another text", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "rizzstructions", rizzdeck: deckFolder },
  })
  installIde(env, "opencode")
  installPlugin("opencode", env)
  installToolSkills({ tool: "demo", env })
  // The store holds a rizzplay of another text.
  const store = rizzplayOf(env, "demo")
  const stored = JSON.parse(readFileSync(store, "utf8")) as { rizzplay: { version: string } }
  stored.rizzplay.version = "0.0.1"
  writeFileSync(store, JSON.stringify(stored, null, 2), "utf8")

  const report = checkToolSkills({ tool: "demo", env })

  const opencode = ideReport(report, "opencode")
  assert.deepEqual(opencode.rizzplays, [{ path: store, state: "outdated" }])
  assert.equal(report.upToDate, false)
})

test("the check refuses a tool that has no rizzdeck", () => {
  const { env } = machine()
  writeRegistry(env, { demo: { package: "@cmoniq/cmoniq-demo" } })

  assert.throws(() => checkToolSkills({ tool: "demo", env }), /the tool "demo" has no rizzdeck/)
})
