import { strict as assert } from "node:assert"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { resolveContextPath, resolveRizzdeckConfig, resolveRizzdeckContext, type RizzdeckContext } from "../src/context.js"
import { evaluateRizzdeckPredicate } from "../src/predicates.js"
import type { Rizzdeck } from "../src/types.js"

/** A deck with one config default, for the merge of the config. */
const DECK: Rizzdeck = {
  schemaVersion: 1,
  tool: "nothing",
  version: "1.0.0",
  configDefaults: { storage: { backend: "sqlite", path: "~/.local/state" }, limit: 50 },
  files: {},
  source: "",
  skills: [],
}

test("the defaults of the deck lie under the config files of the tool", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-config-"))
  writeFileSync(join(folder, "config.json"), JSON.stringify({ storage: { backend: "remote" } }), "utf8")

  const config = resolveRizzdeckConfig(DECK, [join(folder, "config.json")])

  assert.deepEqual(config, { storage: { backend: "remote", path: "~/.local/state" }, limit: 50 })
})

test("a partial nested section in a config file keeps sibling defaults of the deck", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-features-"))
  const featureDeck: Rizzdeck = {
    ...DECK,
    configDefaults: {
      features: { requests: true, tasks: true, incidents: true, memories: true, worktrees: false },
    },
  }
  writeFileSync(join(folder, "config.json"), JSON.stringify({ features: { worktrees: true } }), "utf8")

  const config = resolveRizzdeckConfig(featureDeck, [join(folder, "config.json")])

  assert.deepEqual(config, {
    features: { requests: true, tasks: true, incidents: true, memories: true, worktrees: true },
  })
})

test("a deck without config files keeps its defaults", () => {
  assert.deepEqual(resolveRizzdeckConfig(DECK, []), {
    storage: { backend: "sqlite", path: "~/.local/state" },
    limit: 50,
  })
})

test("the context of a compilation carries the config, the tools and the target", () => {
  const context = resolveRizzdeckContext(DECK, {
    tools: { reqcoon: { enabled: true } },
    target: { surface: "cli", ide: "opencode" },
  })

  assert.deepEqual(context.config, DECK.configDefaults)
  assert.deepEqual(context.tools, { reqcoon: { enabled: true } })
  assert.deepEqual(context.target, { surface: "cli", ide: "opencode" })
})

test("a path of the context leads to the value of the config, the tools or the target", () => {
  const context: RizzdeckContext = {
    config: { storage: { backend: "sqlite" } },
    tools: { reqcoon: { enabled: true } },
    target: { surface: "cli" },
  }

  assert.equal(resolveContextPath(context, "config.storage.backend"), "sqlite")
  assert.equal(resolveContextPath(context, "tools.reqcoon.enabled"), true)
  assert.equal(resolveContextPath(context, "target.surface"), "cli")
  assert.equal(resolveContextPath(context, "config.storage.missing"), undefined)
})

test("a path that names a root the context does not hold is refused by name", () => {
  const context: RizzdeckContext = { config: { storage: { backend: "sqlite" } } }

  assert.throws(() => resolveContextPath(context, "nowhere.at.all"), /the unknown root "nowhere"/)
  assert.throws(() => resolveContextPath(context, ""), /names no root/)
})

test("every kind of condition answers with the truth of the context", () => {
  const context: RizzdeckContext = {
    config: { storage: { backend: "sqlite" } },
    tools: {},
    target: { surface: "cli" },
  }

  assert.equal(evaluateRizzdeckPredicate({ eq: { path: "config.storage.backend", value: "sqlite" } }, context), true)
  assert.equal(evaluateRizzdeckPredicate({ eq: { path: "config.storage.backend", value: "remote" } }, context), false)
  assert.equal(evaluateRizzdeckPredicate({ neq: { path: "config.storage.backend", value: "remote" } }, context), true)
  assert.equal(evaluateRizzdeckPredicate({ in: { path: "config.storage.backend", values: ["sqlite", "remote"] } }, context), true)
  assert.equal(evaluateRizzdeckPredicate({ in: { path: "config.storage.backend", values: ["remote"] } }, context), false)
  assert.equal(evaluateRizzdeckPredicate({ exists: { path: "config.storage.backend" } }, context), true)
  assert.equal(evaluateRizzdeckPredicate({ exists: { path: "config.storage.missing" } }, context), false)
  assert.equal(evaluateRizzdeckPredicate({ not: { eq: { path: "config.storage.backend", value: "remote" } } }, context), true)
  assert.equal(
    evaluateRizzdeckPredicate(
      {
        all: [
          { eq: { path: "config.storage.backend", value: "sqlite" } },
          { any: [{ eq: { path: "target.surface", value: "cli" } }, { eq: { path: "target.surface", value: "tools+cli" } }] },
        ],
      },
      context,
    ),
    true,
  )
})

test("a named condition of the deck answers like the condition it names", () => {
  const conditions = { local: { eq: { path: "config.storage.backend", value: "sqlite" } } }
  const context = { config: { storage: { backend: "sqlite" } } }

  assert.equal(evaluateRizzdeckPredicate({ condition: { name: "local" } }, context, conditions), true)
  assert.equal(evaluateRizzdeckPredicate({ condition: { name: "nowhere" } }, context, conditions), false)
})

test("a path that leads nowhere never equals a value", () => {
  const context = { config: {} }

  assert.equal(evaluateRizzdeckPredicate({ eq: { path: "config.missing", value: "x" } }, context), false)
  assert.equal(evaluateRizzdeckPredicate({ neq: { path: "config.missing", value: "x" } }, context), true)
})
