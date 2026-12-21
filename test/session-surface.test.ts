import assert from "node:assert/strict"
import test from "node:test"

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { sessionSurface } from "../src/session-surface.js"

/**
 * The surface of a session of Codex.
 *
 * Codex runs no plugin hooks: a session of Codex reaches a tool through the MCP server of the tool,
 * when the wiring of Codex names that server.
 */
test("a session of Codex reaches a tool through the MCP server of the tool", () => {
  const home = mkdtempSync(join(tmpdir(), "rizzler-codex-surface-"))
  try {
    mkdirSync(join(home, ".codex"), { recursive: true })
    writeFileSync(
      join(home, ".codex", "config.toml"),
      '[mcp_servers.rattorney]\ncommand = "rattorney"\nargs = ["mcp"]\n',
      "utf8",
    )
    const env: NodeJS.ProcessEnv = { HOME: home }

    assert.equal(sessionSurface("codex", "rattorney", env), "tools+cli")
    assert.equal(sessionSurface("codex", "another", env), "cli")
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test("a session of OpenCode reaches every tool", () => {
  assert.equal(sessionSurface("opencode", "rattorney", {}), "tools+cli")
})
