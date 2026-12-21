/**
 * The installation of the skills of a tool into the IDEs of the machine, by the record.
 *
 * Every test runs on a machine of its own: a temp home, a temp config, a temp registry of the
 * tools and a temp store of the rizzplays. The deck of the tests is written into the temp folder.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { test } from "node:test"
import assert from "node:assert/strict"
import { skillAreaDir } from "@cmoniq/cmoniq-ide-adapter"
import { installToolSkills, removeToolSkills } from "../src/tool-install.js"
import { listRizzplayFiles, rizzplayStoreDir } from "../src/rizzplay-store.js"
import {
  installIdes,
  installPlugin,
  machine,
  readRegistry,
  skillFiles,
  writeDeck,
  writeRegistry,
} from "./tool-fixture.js"

test("rizzstructions delivers to OpenCode only: OpenCode has no skill file, Claude Code has all, the store has the rizzplay of every surface", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "rizzstructions", rizzdeck: deckFolder },
  })
  installIdes(env)
  // The plugin of the interface is in OpenCode only.
  installPlugin("opencode", env)

  const report = installToolSkills({ tool: "demo", env })

  assert.deepEqual(report.ides.map((ide) => [ide.ide, ide.delivered]), [
    ["opencode", true],
    ["claude-code", false],
  ])

  // OpenCode is served by the rizzplay: no skill file of the tool is in its skill folder.
  assert.deepEqual(skillFiles("opencode", env), [])
  // Claude Code is not served by rizzstructions: it holds every skill file of the deck.
  assert.deepEqual(skillFiles("claude-code", env), [
    join(skillAreaDir("claude-code", env), "use-demo-notes", "SKILL.md"),
    join(skillAreaDir("claude-code", env), "use-demo", "SKILL.md"),
  ])

  // The store holds the rizzplay of every surface of the deck.
  const store = listRizzplayFiles(env)
  assert.deepEqual(store.map((path) => path.slice(rizzplayStoreDir(env).length)), [
    "/demo.cli.json",
    "/demo.tools-cli.json",
  ])
  for (const path of store) {
    const stored = JSON.parse(readFileSync(path, "utf8")) as {
      tool: string
      surface: string
      inputHash: string
      rizzplay: { skills: unknown[] }
    }
    assert.equal(stored.tool, "demo")
    assert.notEqual(stored.inputHash, "")
  }

  // The record of the tool names what rizzler wrote.
  const entry = readRegistry(env).tools["demo"]!
  assert.equal(entry["rizzdeck"], deckFolder)
  assert.deepEqual([...(entry["nativeSkills"] as string[])].sort(), skillFiles("claude-code", env))
  assert.equal(entry["rizzplay"], join(rizzplayStoreDir(env), "demo.tools-cli.json"))
})

test("after the unadoption every IDE has the skill files and the store none", () => {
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
  assert.equal(listRizzplayFiles(env).length, 2)

  // The unadoption: the tool takes its skills back and the rizzplay leaves the store.
  const registry = readRegistry(env)
  registry.tools["demo"] = { ...registry.tools["demo"]!, governedBy: "self" }
  writeFileSync(env["CMONIQ_TOOLS_FILE"]!, JSON.stringify(registry, null, 2), "utf8")
  for (const file of listRizzplayFiles(env)) rmSync(file, { force: true })

  const report = installToolSkills({ tool: "demo", env })

  // Every IDE holds the skill files of the tool now.
  assert.deepEqual(skillFiles("opencode", env), [
    join(skillAreaDir("opencode", env), "use-demo-notes", "SKILL.md"),
    join(skillAreaDir("opencode", env), "use-demo", "SKILL.md"),
  ])
  assert.deepEqual(skillFiles("claude-code", env), [
    join(skillAreaDir("claude-code", env), "use-demo-notes", "SKILL.md"),
    join(skillAreaDir("claude-code", env), "use-demo", "SKILL.md"),
  ])
  assert.deepEqual(report.ides.map((ide) => ide.delivered), [false, false])
  // The store holds no rizzplay of the tool.
  assert.deepEqual(listRizzplayFiles(env), [])
})

test("a skill of the developer with the same folder name stays as it is", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "self", rizzdeck: deckFolder },
  })
  installIdes(env)

  // The developer wrote a skill of their own under the folder name of a skill of the tool.
  const developerFile = join(skillAreaDir("claude-code", env), "use-demo", "SKILL.md")
  mkdirSync(dirname(developerFile), { recursive: true })
  const developerText = "---\nname: use-demo\ndescription: The skill of the developer.\n---\n\nMine.\n"
  writeFileSync(developerFile, developerText, "utf8")

  // Another tool wrote a skill of its own in the same skill folder.
  const otherFile = join(skillAreaDir("claude-code", env), "use-other-tool", "SKILL.md")
  mkdirSync(dirname(otherFile), { recursive: true })
  const otherText = "---\nname: use-other-tool\ndescription: The skill of another tool.\n---\n\nTheirs.\n"
  writeFileSync(otherFile, otherText, "utf8")

  const report = installToolSkills({ tool: "demo", env })

  // The files of the developer and of the other tool are untouched, and rizzler does not claim them.
  assert.equal(readFileSync(developerFile, "utf8"), developerText)
  assert.equal(readFileSync(otherFile, "utf8"), otherText)
  assert.ok(report.kept.includes(developerFile))
  const entry = readRegistry(env).tools["demo"]!
  assert.ok(!(entry["nativeSkills"] as string[]).includes(developerFile))
  assert.ok(!(entry["nativeSkills"] as string[]).includes(otherFile))

  // The removal takes the files of rizzler away and leaves the skills of the others alone.
  const removal = removeToolSkills({ tool: "demo", env })
  assert.ok(!removal.removed.includes(developerFile))
  assert.ok(!removal.removed.includes(otherFile))
  assert.equal(readFileSync(developerFile, "utf8"), developerText)
  assert.equal(readFileSync(otherFile, "utf8"), otherText)
  assert.equal(existsSync(join(skillAreaDir("claude-code", env), "use-demo-notes", "SKILL.md")), false)
})

test("rizzstructions is not installed: the tool writes its skill files into every IDE", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  // The registry holds no entry for rizzstructions, and the entry of the tool names no governor.
  writeRegistry(env, { demo: { rizzdeck: deckFolder } })
  installIdes(env)

  const report = installToolSkills({ tool: "demo", env })

  assert.deepEqual(report.ides.map((ide) => ide.delivered), [false, false])
  assert.equal(skillFiles("opencode", env).length, 2)
  assert.equal(skillFiles("claude-code", env).length, 2)
  // The store holds no rizzplay: nobody reads it.
  assert.deepEqual(listRizzplayFiles(env), [])
})

test("the record of the tool names the rizzdeck, the config files, the push function and the files rizzler wrote", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  const configFile = join(dir, "demo.json")
  writeFileSync(configFile, JSON.stringify({ features: { demo: true } }), "utf8")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "self", rizzdeck: deckFolder },
  })
  installIdes(env)

  installToolSkills({
    tool: "demo",
    env,
    configFiles: [configFile],
    pushFunction: { entry: join(dir, "demo-push.mjs"), push: "pushRizzplay" },
  })

  const entry = readRegistry(env).tools["demo"]!
  assert.equal(entry["rizzdeck"], deckFolder)
  assert.deepEqual(entry["configFiles"], [configFile])
  assert.deepEqual(entry["pushFunction"], { entry: join(dir, "demo-push.mjs"), push: "pushRizzplay" })
  assert.deepEqual([...(entry["nativeSkills"] as string[])].sort(), [
    join(skillAreaDir("opencode", env), "use-demo-notes", "SKILL.md"),
    join(skillAreaDir("opencode", env), "use-demo", "SKILL.md"),
    join(skillAreaDir("claude-code", env), "use-demo-notes", "SKILL.md"),
    join(skillAreaDir("claude-code", env), "use-demo", "SKILL.md"),
  ].sort())
})

test("the plugin of rizzstructions comes into an IDE: the skill files of the tool go away there", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "rizzstructions", rizzdeck: deckFolder },
  })
  installIdes(env)

  // The plugin of the interface is in no IDE: the tool writes its skill files everywhere.
  installToolSkills({ tool: "demo", env })
  assert.equal(skillFiles("opencode", env).length, 2)
  assert.equal(skillFiles("claude-code", env).length, 2)

  // The plugin comes into OpenCode: rizzstructions delivers the skills there from now on.
  installPlugin("opencode", env)
  const report = installToolSkills({ tool: "demo", env })

  assert.deepEqual(skillFiles("opencode", env), [])
  assert.equal(report.ides.find((ide) => ide.ide === "opencode")?.removed.length, 2)
  assert.equal(skillFiles("claude-code", env).length, 2)
  // The record holds the skill files of the IDEs that rizzstructions does not serve.
  const entry = readRegistry(env).tools["demo"]!
  assert.deepEqual([...(entry["nativeSkills"] as string[])].sort(), skillFiles("claude-code", env))
})

test("the deck of the tool holds a skill no more: the file of the skill goes away", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "self", rizzdeck: deckFolder },
  })
  installIdes(env)

  installToolSkills({ tool: "demo", env })
  const gone = join(skillAreaDir("claude-code", env), "use-demo-notes", "SKILL.md")
  assert.equal(existsSync(gone), true)

  // The deck holds the skill no more.
  const deck = JSON.parse(readFileSync(join(deckFolder, "rizzdeck.json"), "utf8")) as {
    skills: Array<{ id: string }>
  }
  writeFileSync(
    join(deckFolder, "rizzdeck.json"),
    JSON.stringify({ ...deck, skills: deck.skills.filter((skill) => skill.id !== "use-demo-notes") }, null, 2),
    "utf8",
  )

  const report = installToolSkills({ tool: "demo", env })
  assert.ok(report.removed.includes(gone))
  assert.equal(existsSync(gone), false)
})

test("the removal takes the rizzplay of the tool out of the store and the record with it", () => {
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
  assert.equal(listRizzplayFiles(env).length, 2)

  const removal = removeToolSkills({ tool: "demo", env })

  // The rizzplay of the tool is out of the store, and the skill files are gone.
  assert.deepEqual(listRizzplayFiles(env), [])
  assert.equal(existsSync(join(skillAreaDir("claude-code", env), "use-demo", "SKILL.md")), false)
  assert.equal(removal.removed.length, 4)

  // The entry of the tool holds no rizzdeck and no record of the skill files and of the rizzplay.
  const entry = readRegistry(env).tools["demo"]!
  assert.equal(entry["rizzdeck"], undefined)
  assert.equal(entry["nativeSkills"], undefined)
  assert.equal(entry["rizzplay"], undefined)
  assert.equal(entry["rizzplays"], undefined)
})
