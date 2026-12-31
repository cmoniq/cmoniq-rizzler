/**
 * The service of a tool in the tools registry — SRQ-RZL-013.
 *
 * The init of a tool and the update of a tool write the service of the tool into the entry of the
 * tool in the registry of the tools of the machine: the command that starts the service, the
 * address that answers whether the service is healthy and whether a configuration has to be there
 * before the service starts.
 */
import { test } from "node:test"
import assert from "node:assert/strict"
import { join } from "node:path"
import { installToolSkills } from "../src/tool-install.js"
import { syncToolSkills } from "../src/tool-sync.js"
import { machine, readRegistry, writeDeck, writeRegistry } from "./tool-fixture.js"

/** The service of the demo tool, as its deck names it. */
const SERVICE = {
  command: ["node", "dist/src/cli.js", "serve"],
  healthUrl: "http://127.0.0.1:8787/health",
  needsConfig: true,
}

test("TST-RZL-013: the init of a tool records the service of the tool in the tools registry", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo", SERVICE)
  writeRegistry(env, { demo: { rizzdeck: deckFolder } })

  installToolSkills({ tool: "demo", deckFolder, env })

  const entry = readRegistry(env).tools["demo"]!
  assert.deepEqual(entry["service"], {
    command: ["node", "dist/src/cli.js", "serve"],
    healthUrl: "http://127.0.0.1:8787/health",
    needsConfig: true,
  })
})

test("TST-RZL-013: a second init replaces the recorded service and leaves one entry for the tool", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo", SERVICE)
  writeRegistry(env, { demo: { rizzdeck: deckFolder } })

  installToolSkills({ tool: "demo", deckFolder, env })

  const changed = {
    command: ["node", "dist/src/cli.js", "serve", "--port", "9000"],
    healthUrl: "http://127.0.0.1:9000/health",
    needsConfig: false,
  }
  writeDeck(deckFolder, "demo", changed)
  installToolSkills({ tool: "demo", deckFolder, env })

  const registry = readRegistry(env)
  assert.deepEqual(Object.keys(registry.tools), ["demo"])
  assert.deepEqual(registry.tools["demo"]!["service"], changed)
})

test("TST-RZL-013: the update of a tool records the service of the tool and replaces it on the next update", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo", SERVICE)
  writeRegistry(env, { demo: { rizzdeck: deckFolder } })
  installToolSkills({ tool: "demo", deckFolder, env })

  syncToolSkills({ tool: "demo", deckFolder, env })

  const changed = {
    command: ["node", "dist/src/cli.js", "serve", "--port", "9000"],
    healthUrl: "http://127.0.0.1:9000/health",
    needsConfig: false,
  }
  writeDeck(deckFolder, "demo", changed)
  syncToolSkills({ tool: "demo", deckFolder, env })

  const registry = readRegistry(env)
  assert.deepEqual(Object.keys(registry.tools), ["demo"])
  assert.deepEqual(registry.tools["demo"]!["service"], changed)
})

test("TST-RZL-013: a deck that names no service leaves no service of a service that is gone", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo", SERVICE)
  writeRegistry(env, { demo: { rizzdeck: deckFolder } })
  installToolSkills({ tool: "demo", deckFolder, env })
  assert.notEqual(readRegistry(env).tools["demo"]!["service"], undefined)

  writeDeck(deckFolder, "demo")
  installToolSkills({ tool: "demo", deckFolder, env })

  assert.equal(readRegistry(env).tools["demo"]!["service"], undefined)
})
