/**
 * The delivery of the skills of a tool to the IDEs of the machine.
 *
 * The plugin slot of the Cmoniq IDE adapter decides whether rizzstructions reaches the agents of an
 * IDE; the wiring of the IDE to the MCP server of the tool decides the surface of the session, and
 * the surface decides which rizzplay of the tool rizzstructions reads for the session. Every test
 * runs on a machine of its own.
 */
import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import assert from "node:assert/strict"
import { mcpServerWired } from "@cmoniq/cmoniq-ide-adapter"
import { installToolSkills } from "../src/tool-install.js"
import { listRizzplayFiles, rizzplayStoreDir } from "../src/rizzplay-store.js"
import {
  installIdes,
  installPlugin,
  machine,
  skillFiles,
  writeDeck,
  writeRegistry,
} from "./tool-fixture.js"

test("rizzstructions delivers to an IDE that is not wired to the MCP server of the tool", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "rizzstructions", rizzdeck: deckFolder },
  })
  installIdes(env)
  // The plugin slot of the Cmoniq IDE adapter is in Claude Code only, and Claude Code is not wired
  // to the MCP server of the tool: the session of Claude Code reaches the command line alone.
  installPlugin("claude-code", env)
  assert.equal(mcpServerWired("claude-code", "demo", env), false)

  const report = installToolSkills({ tool: "demo", env })

  // The plugin slot alone makes rizzstructions reach the agents of Claude Code, so Claude Code
  // holds no skill file of the tool; OpenCode, which holds no plugin slot, holds every skill file.
  assert.deepEqual(report.ides.map((ide) => [ide.ide, ide.delivered]), [
    ["opencode", false],
    ["claude-code", true],
  ])
  assert.deepEqual(skillFiles("claude-code", env), [])
  assert.equal(skillFiles("opencode", env).length, 2)
  // The store holds the rizzplay of every surface: the rizzplay of the command line serves the
  // session of Claude Code, and the rizzplay of the tools the session of OpenCode.
  assert.deepEqual(listRizzplayFiles(env).map((path) => path.slice(rizzplayStoreDir(env).length)), [
    "/demo.cli.json",
    "/demo.tools-cli.json",
  ])
})

test("the wiring of an IDE to the MCP server of the tool alone delivers nothing", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "rizzstructions", rizzdeck: deckFolder },
  })
  installIdes(env)
  // Claude Code is wired to the MCP server of the tool, and the plugin slot of the Cmoniq IDE
  // adapter is in no IDE: rizzstructions runs in no session, so it delivers nothing.
  writeFileSync(
    join(env["HOME"]!, ".claude.json"),
    JSON.stringify({ mcpServers: { demo: { command: "demo" } } }),
    "utf8",
  )
  assert.equal(mcpServerWired("claude-code", "demo", env), true)

  const report = installToolSkills({ tool: "demo", env })

  assert.deepEqual(report.ides.map((ide) => ide.delivered), [false, false])
  assert.equal(skillFiles("claude-code", env).length, 2)
  assert.equal(skillFiles("opencode", env).length, 2)
  assert.deepEqual(listRizzplayFiles(env), [])
})

test("the tool names rizzstructions but the list of the Cmoniq tools holds no entry for rizzstructions: the tool writes its skill files into every IDE", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  writeRegistry(env, { demo: { governedBy: "rizzstructions", rizzdeck: deckFolder } })
  installIdes(env)
  installPlugin("opencode", env)

  const report = installToolSkills({ tool: "demo", env })

  // Nobody delivers the rizzplay without rizzstructions on the machine: the tool writes its skill
  // files into every IDE, and the store holds no rizzplay.
  assert.deepEqual(report.ides.map((ide) => ide.delivered), [false, false])
  assert.equal(skillFiles("opencode", env).length, 2)
  assert.equal(skillFiles("claude-code", env).length, 2)
  assert.deepEqual(listRizzplayFiles(env), [])
})

test("a disabled rizzstructions delivers nothing: the tool writes its skill files into every IDE", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions", enabled: false },
    demo: { governedBy: "rizzstructions", rizzdeck: deckFolder },
  })
  installIdes(env)
  installPlugin("opencode", env)

  const report = installToolSkills({ tool: "demo", env })

  // A disabled rizzstructions takes no part in the sessions: the tool writes its skill files into
  // every IDE, and the store holds no rizzplay.
  assert.deepEqual(report.ides.map((ide) => ide.delivered), [false, false])
  assert.equal(skillFiles("opencode", env).length, 2)
  assert.equal(skillFiles("claude-code", env).length, 2)
  assert.deepEqual(listRizzplayFiles(env), [])
})
