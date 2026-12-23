/**
 * The self-fill of a tool: the call every tool makes at the start of each command.
 *
 * Every test runs on a machine of its own: a temp home, a temp config, a temp registry of the
 * tools and a temp store of the rizzplays. The deck of the tests is written into the temp folder.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { test } from "node:test"
import assert from "node:assert/strict"
import { type AgenticIde, idePluginSlot, isolatedIdeEnv, resolveInterfaceModulePath, skillAreaDir } from "@cmoniq/cmoniq-ide-adapter"
import { installToolSkills } from "../src/tool-install.js"
import { syncToolSkills } from "../src/tool-sync.js"
import { rizzplayPath } from "../src/rizzplay-store.js"

/** A machine of its own: the env that names its folders and its registry of the tools. */
function machine(): { readonly env: NodeJS.ProcessEnv; readonly dir: string } {
  const dir = mkdtempSync(join(tmpdir(), "rizz-tool-sync-"))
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

/** The registry of the tools of the machine. */
function writeRegistry(env: NodeJS.ProcessEnv, tools: Record<string, unknown>): void {
  writeFileSync(env["CMONIQ_TOOLS_FILE"]!, JSON.stringify({ version: 1, tools }, null, 2), "utf8")
}

/** The registry of the tools of the machine, read back. */
function readRegistry(env: NodeJS.ProcessEnv): { tools: Record<string, Record<string, unknown>> } {
  return JSON.parse(readFileSync(env["CMONIQ_TOOLS_FILE"]!, "utf8")) as {
    tools: Record<string, Record<string, unknown>>
  }
}

/**
 * A deck with three skills and a section that the config of the tool gives.
 *
 * The section of the feature is there when the config of the tool says so, so that the skill
 * files and the rizzplay of the tool show what the context of the tool holds.
 */
function writeDeck(folder: string, tool: string): void {
  mkdirSync(join(folder, "slices"), { recursive: true })
  writeFileSync(join(folder, "slices", "overview.md"), "# Overview\n\nThe demo tool.\n", "utf8")
  writeFileSync(join(folder, "slices", "feature.md"), "# Feature\n\nThe feature is on.\n", "utf8")
  const skill = (id: string): Record<string, unknown> => ({
    id,
    license: "FSL-1.1-ALv2",
    title: `Using ${tool}`,
    description: { base: `Use ${tool} through its command line.` },
    rizzplay: { priority: "normal", forms: { brief: "B.", nudge: "N." } },
    sections: [{ id: "overview", heading: "Overview", slices: [{ file: "slices/overview.md" }] }],
  })
  const deck: Record<string, unknown> = {
    schemaVersion: 1,
    tool,
    version: "1.0.0",
    configDefaults: { features: { demo: false } },
    skills: [
      skill("use-demo"),
      skill("use-demo-notes"),
      {
        id: "use-demo-feature",
        license: "FSL-1.1-ALv2",
        title: `Using ${tool} with the feature`,
        description: { base: `Use the feature of ${tool}.` },
        rizzplay: { priority: "normal", forms: { brief: "B.", nudge: "N." } },
        sections: [
          {
            id: "feature",
            heading: "Feature",
            when: { eq: { path: "config.features.demo", value: true } },
            slices: [{ file: "slices/feature.md" }],
          },
        ],
      },
    ],
  }
  writeFileSync(join(folder, "rizzdeck.json"), JSON.stringify(deck, null, 2), "utf8")
}

/** Install the plugin of the interface into an IDE, so that rizzstructions reaches it. */
function installPlugin(ide: AgenticIde, env: NodeJS.ProcessEnv): void {
  const slot = idePluginSlot(ide, resolveInterfaceModulePath(), env)
  for (const file of slot.files) {
    mkdirSync(dirname(file.path), { recursive: true })
    writeFileSync(file.path, file.content, "utf8")
  }
}

/** The skill files of the skill folder of an IDE. */
function skillFiles(ide: AgenticIde, env: NodeJS.ProcessEnv): string[] {
  const folder = skillAreaDir(ide, env)
  if (!existsSync(folder)) return []
  return readdirSync(folder)
    .filter((name) => existsSync(join(folder, name, "SKILL.md")))
    .map((name) => join(folder, name, "SKILL.md"))
    .sort()
}

/** Put the IDEs on the machine: the folder of the plugins is what makes an IDE installed. */
function installIdes(env: NodeJS.ProcessEnv, ides: readonly AgenticIde[] = ["opencode", "claude-code"]): void {
  if (ides.includes("opencode")) mkdirSync(join(env["XDG_CONFIG_HOME"]!, "opencode", "plugins"), { recursive: true })
  if (ides.includes("claude-code")) mkdirSync(join(env["HOME"]!, ".claude", "plugins"), { recursive: true })
  if (ides.includes("antigravity")) mkdirSync(join(env["HOME"]!, ".gemini", "config", "plugins"), { recursive: true })
}

test("an IDE that comes to the machine after the install gets the skill files on the next command", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "rizzstructions", rizzdeck: deckFolder },
  })
  installIdes(env)
  installPlugin("opencode", env)

  installToolSkills({ tool: "demo", env })
  assert.equal(skillFiles("claude-code", env).length, 3)
  assert.deepEqual(skillFiles("antigravity", env), [])

  // Antigravity comes to the machine after the install.
  installIdes(env, ["antigravity"])
  const report = syncToolSkills({ tool: "demo", env })

  // The new IDE holds the skill files of the tool now.
  assert.equal(skillFiles("antigravity", env).length, 3)
  assert.equal(report.written.length, 3)
  // The record of the tool names the skill files of the new IDE.
  const entry = readRegistry(env).tools["demo"]!
  assert.deepEqual(
    (entry["nativeSkills"] as string[]).filter((path) => path.includes(".gemini")).length,
    3,
  )
})

test("the plugin of rizzstructions comes into that IDE: the next command takes the skill files away there", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "rizzstructions", rizzdeck: deckFolder },
  })
  installIdes(env)
  installPlugin("opencode", env)

  installToolSkills({ tool: "demo", env })
  installIdes(env, ["antigravity"])
  syncToolSkills({ tool: "demo", env })
  assert.equal(skillFiles("antigravity", env).length, 3)

  // The plugin of rizzstructions comes into Antigravity: rizzstructions delivers the skills there.
  installPlugin("antigravity", env)
  const report = syncToolSkills({ tool: "demo", env })

  // The skill files of rizzler go away there, and the other IDE keeps them.
  assert.deepEqual(skillFiles("antigravity", env), [])
  assert.equal(report.removed.length, 3)
  assert.equal(skillFiles("claude-code", env).length, 3)
  // The record of the tool names no skill file of that IDE any more.
  const entry = readRegistry(env).tools["demo"]!
  assert.deepEqual((entry["nativeSkills"] as string[]).filter((path) => path.includes(".gemini")), [])
})

test("a changed config file makes the next command write the rizzplay again", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  const configFile = join(dir, "demo.json")
  writeFileSync(configFile, JSON.stringify({ features: { demo: false } }), "utf8")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "rizzstructions", rizzdeck: deckFolder, configFiles: [configFile] },
  })
  installIdes(env)
  installPlugin("opencode", env)

  installToolSkills({ tool: "demo", env, configFiles: [configFile] })
  const path = rizzplayPath(env, "demo", "any")
  const before = JSON.parse(readFileSync(path, "utf8")) as { inputHash: string }
  assert.notEqual(before.inputHash, "")

  // The config file of the tool changed.
  writeFileSync(configFile, JSON.stringify({ features: { demo: true } }), "utf8")
  const report = syncToolSkills({ tool: "demo", env })

  // The rizzplay of the tool is written again, with the hash of the new inputs.
  assert.deepEqual(report.rizzplaysWritten, [path])
  const after = JSON.parse(readFileSync(path, "utf8")) as { inputHash: string; rizzplay: { skills: Array<{ forms: { full: string } }> } }
  assert.notEqual(after.inputHash, before.inputHash)
  assert.equal(after.rizzplay.skills.length, 3)
})

test("a changed rizzdeck makes the next command write the rizzplay again", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "rizzstructions", rizzdeck: deckFolder },
  })
  installIdes(env)
  installPlugin("opencode", env)

  installToolSkills({ tool: "demo", env })
  const path = rizzplayPath(env, "demo", "any")
  const before = JSON.parse(readFileSync(path, "utf8")) as { inputHash: string }
  assert.notEqual(before.inputHash, "")

  // The deck of the tool changed: the skill file of the feature holds its section now.
  const deck = JSON.parse(readFileSync(join(deckFolder, "rizzdeck.json"), "utf8")) as {
    configDefaults: Record<string, unknown>
  }
  writeFileSync(
    join(deckFolder, "rizzdeck.json"),
    JSON.stringify({ ...deck, configDefaults: { features: { demo: true } } }, null, 2),
    "utf8",
  )
  const report = syncToolSkills({ tool: "demo", env })

  // The rizzplay of the tool is written again, with the hash of the new inputs.
  assert.deepEqual(report.rizzplaysWritten, [path])
  const after = JSON.parse(readFileSync(path, "utf8")) as { inputHash: string }
  assert.notEqual(after.inputHash, before.inputHash)
  // The skill file of the feature holds the section of the feature now.
  const feature = join(skillAreaDir("claude-code", env), "use-demo-feature", "SKILL.md")
  assert.equal(readFileSync(feature, "utf8").includes("The feature is on."), true)
})

test("a command without a change writes nothing", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  const configFile = join(dir, "demo.json")
  writeFileSync(configFile, JSON.stringify({ features: { demo: true } }), "utf8")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "rizzstructions", rizzdeck: deckFolder, configFiles: [configFile] },
  })
  installIdes(env)
  installPlugin("opencode", env)

  installToolSkills({ tool: "demo", env, configFiles: [configFile] })
  const skillFile = join(skillAreaDir("claude-code", env), "use-demo", "SKILL.md")
  const rizzplay = rizzplayPath(env, "demo", "any")
  const registryFile = env["CMONIQ_TOOLS_FILE"]!
  const before = {
    skill: statSync(skillFile).mtimeMs,
    rizzplay: statSync(rizzplay).mtimeMs,
    registry: statSync(registryFile).mtimeMs,
  }

  const report = syncToolSkills({ tool: "demo", env })

  // Nothing was written: no skill file, no rizzplay and no entry of the registry of the tools.
  assert.deepEqual(report.written, [])
  assert.deepEqual(report.removed, [])
  assert.deepEqual(report.rizzplaysWritten, [])
  assert.equal(statSync(skillFile).mtimeMs, before.skill)
  assert.equal(statSync(rizzplay).mtimeMs, before.rizzplay)
  assert.equal(statSync(registryFile).mtimeMs, before.registry)
  // The cost of the command is no compile: the deck of the tool was not compiled again.
  assert.equal(report.compiled, false)
})

test("standalone syncToolSkills reconciles symlink-recorded active skills, removes stale ones, and preserves developer skills", () => {
  const { env: baseEnv, dir } = machine()
  try {
    const deckFolder = join(dir, "demo-deck")
    writeDeck(deckFolder, "demo")
    const realOpenCode = join(dir, "repo-opencode")
    mkdirSync(join(realOpenCode, "plugins"), { recursive: true })
    mkdirSync(join(realOpenCode, "skills"), { recursive: true })
    const linkOpenCode = join(baseEnv["XDG_CONFIG_HOME"]!, "opencode")
    symlinkSync(realOpenCode, linkOpenCode, "dir")
    const env: NodeJS.ProcessEnv = { ...baseEnv, OPENCODE_CONFIG_DIR: realOpenCode }
    const symlinkSkillsDir = join(linkOpenCode, "skills")
    const realSkillsDir = skillAreaDir("opencode", env)
    assert.notEqual(symlinkSkillsDir, realSkillsDir)

    const activeViaSymlink = join(symlinkSkillsDir, "use-demo", "SKILL.md")
    const retiredViaSymlink = join(symlinkSkillsDir, "retired-skill", "SKILL.md")
    const devCollision = join(realSkillsDir, "use-demo-notes", "SKILL.md")
    mkdirSync(dirname(activeViaSymlink), { recursive: true })
    mkdirSync(dirname(retiredViaSymlink), { recursive: true })
    mkdirSync(dirname(devCollision), { recursive: true })
    writeFileSync(activeViaSymlink, "# outdated generated skill\n", "utf8")
    writeFileSync(retiredViaSymlink, "# retired generated skill\n", "utf8")
    writeFileSync(devCollision, "# Developer-owned use-demo-notes\n", "utf8")

    writeRegistry(env, {
      demo: {
        governedBy: "self",
        rizzdeck: deckFolder,
        nativeSkills: [activeViaSymlink, retiredViaSymlink],
      },
    })

    const report = syncToolSkills({ tool: "demo", env })

    assert.equal(report.compiled, true)
    assert.ok(readFileSync(join(realSkillsDir, "use-demo", "SKILL.md"), "utf8").includes("The demo tool."))
    assert.equal(existsSync(retiredViaSymlink), false, "retired symlink-recorded skill must be removed")
    assert.equal(readFileSync(devCollision, "utf8"), "# Developer-owned use-demo-notes\n")
    assert.ok(report.kept.includes(devCollision))

    const nativeSkills = (readRegistry(env).tools["demo"]!["nativeSkills"] as string[]).slice().sort()
    assert.deepEqual(
      nativeSkills,
      [
        join(realSkillsDir, "use-demo", "SKILL.md"),
        join(realSkillsDir, "use-demo-feature", "SKILL.md"),
      ].sort(),
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
