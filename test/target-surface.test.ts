import { strict as assert } from "node:assert"
import { join } from "node:path"
import { test } from "node:test"
import { rizzdeckUsesTargetSurface } from "../src/target-surface.js"
import { loadRizzdeck } from "../src/load-rizzdeck.js"
import type { Rizzdeck } from "../src/types.js"
import { fixtureFolder } from "./fixture-path.js"

test("a deck that names no target is the same on every surface", () => {
  assert.equal(rizzdeckUsesTargetSurface(loadRizzdeck(fixtureFolder("tracehound-deck"))), false)
})

test("a deck that names the surface or the IDE is compiled for every surface", () => {
  assert.equal(rizzdeckUsesTargetSurface(loadRizzdeck(fixtureFolder("rattorney-deck"))), true)
})

test("a deck that names the target in a condition of a skill is one of them", () => {
  const deck: Rizzdeck = {
    schemaVersion: 1,
    tool: "nothing",
    version: "1.0.0",
    files: {},
    source: "",
    skills: [
      {
        id: "a",
        title: "A",
        description: { base: "A." },
        rizzplay: { priority: "normal", forms: { brief: "A.", nudge: "A." } },
        when: { eq: { path: "target.ide", value: "opencode" } },
        sections: [],
      },
    ],
  }

  assert.equal(rizzdeckUsesTargetSurface(deck), true)
})

test("a deck that names the target in a slice is one of them", () => {
  const deck: Rizzdeck = {
    schemaVersion: 1,
    tool: "nothing",
    version: "1.0.0",
    files: {},
    source: "",
    skills: [
      {
        id: "a",
        title: "A",
        description: { base: "A." },
        rizzplay: { priority: "normal", forms: { brief: "A.", nudge: "A." } },
        sections: [
          {
            id: "s",
            slices: [{ file: "slices/a.md", when: { exists: { path: "target.surface" } } }],
          },
        ],
      },
    ],
  }

  assert.equal(rizzdeckUsesTargetSurface(deck), true)
})
