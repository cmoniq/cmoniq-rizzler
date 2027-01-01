/**
 * Stopping the service of a Cmoniq tool when the operator runs `<tool> uninstall` (SRQ-RZL-011).
 *
 * Covers both a running background service (stopped so its health address no longer answers) and
 * the case where no service is running (uninstall finishes without an error), as well as dry-run
 * preservation and supervisor-owned (`systemd-user`) services (SRQ-RZL-015).
 */
import { strict as assert } from "node:assert"
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { isolatedIdeEnv } from "@cmoniq/cmoniq-ide-adapter"
import { runRizzler } from "../src/cli.js"
import { stopToolService } from "../src/stop-tool-service.js"
import { removeToolSkills } from "../src/tool-install.js"
import { collector } from "./cli-fixture.js"

/** A running loopback health service spawned in a child process for isolation. */
interface RunningService {
  readonly healthUrl: string
  readonly child: ChildProcessWithoutNullStreams
  close(): void
}

/** Run a test on an isolated machine environment so the host registry is never touched. */
async function withTestMachine(run: (folder: string, env: NodeJS.ProcessEnv) => Promise<void>): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-uninstall-svc-"))
  const ideEnv = isolatedIdeEnv(folder)
  const keys = [...Object.keys(ideEnv), "CMONIQ_TOOLS_FILE", "RIZZSTRUCTIONS_CONFIG_DIR"]
  const before = new Map(keys.map((key) => [key, process.env[key]]))
  Object.assign(process.env, ideEnv)
  process.env["CMONIQ_TOOLS_FILE"] = join(ideEnv.XDG_CONFIG_HOME, "cmoniq-tools.json")
  process.env["RIZZSTRUCTIONS_CONFIG_DIR"] = join(folder, "playbook")
  mkdirSync(ideEnv.HOME, { recursive: true })
  mkdirSync(ideEnv.XDG_CONFIG_HOME, { recursive: true })
  mkdirSync(join(ideEnv.XDG_CONFIG_HOME, "opencode", "plugins"), { recursive: true })
  mkdirSync(process.env["RIZZSTRUCTIONS_CONFIG_DIR"], { recursive: true })
  try {
    await run(folder, process.env)
  } finally {
    for (const [key, value] of before) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    rmSync(folder, { recursive: true, force: true })
  }
}

/** Spawn a minimal HTTP health service on an ephemeral loopback port. */
async function startHealthService(folder: string): Promise<RunningService> {
  const script = join(folder, "health-service.mjs")
  writeFileSync(
    script,
    [
      'import { createServer } from "node:http"',
      "const server = createServer((req, res) => {",
      '  if (req.url !== "/healthz") { res.writeHead(404).end(); return }',
      '  res.writeHead(200, { "content-type": "application/json" })',
      '  res.end(JSON.stringify({ ok: true }))',
      "})",
      'process.on("SIGTERM", () => server.close(() => process.exit(0)))',
      'server.listen(0, "127.0.0.1", () => {',
      "  process.stdout.write(`port=${server.address().port}\\n`)",
      "})",
      "",
    ].join("\n"),
    "utf8",
  )
  const child = spawn(process.execPath, [script], { stdio: "pipe" })
  const port = await new Promise<string>((resolve, reject) => {
    child.once("error", reject)
    child.stdout.setEncoding("utf8")
    child.stdout.on("data", (chunk: string) => {
      const match = /port=(\d+)/.exec(chunk)
      if (match !== null) resolve(match[1]!)
    })
  })
  return {
    healthUrl: `http://127.0.0.1:${port}/healthz`,
    child,
    close: () => {
      try {
        child.kill("SIGKILL")
      } catch {
        // Already exited.
      }
    },
  }
}

/** Probe whether a health URL currently answers with HTTP 200. */
async function healthAnswers(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(500) })
    return res.ok
  } catch {
    return false
  }
}

/** Record a service entry on a tool in the isolated `cmoniq-tools.json`. */
function attachServiceToTool(env: NodeJS.ProcessEnv, tool: string, healthUrl: string): void {
  const path = env["CMONIQ_TOOLS_FILE"]!
  const registry = JSON.parse(readFileSync(path, "utf8")) as {
    version: number
    tools: Record<string, Record<string, unknown>>
  }
  registry.tools[tool] = {
    ...(registry.tools[tool] ?? {}),
    service: { command: [tool, "serve"], healthUrl, needsConfig: false },
  }
  writeFileSync(path, `${JSON.stringify(registry, null, 2)}\n`, "utf8")
}

test("TST-RZL-011: rizzler uninstall stops a running service so its health address gives no answer", async () => {
  await withTestMachine(async (folder, env) => {
    const service = await startHealthService(folder)
    try {
      assert.equal(await healthAnswers(service.healthUrl), true)
      const init = collector()
      assert.equal(runRizzler(["init", "--yes"], init.io), 0)
      attachServiceToTool(env, "rizzler", service.healthUrl)

      const io = collector()
      assert.equal(runRizzler(["uninstall", "--json"], io.io), 0)
      const report = JSON.parse(io.out.join("")) as {
        ok: boolean
        serviceStopped: boolean
        registryRemoved: boolean
      }
      assert.equal(report.ok, true)
      assert.equal(report.serviceStopped, true)
      assert.equal(report.registryRemoved, true)
      assert.equal(await healthAnswers(service.healthUrl), false)
    } finally {
      service.close()
    }
  })
})

test("TST-RZL-011: rizzler uninstall finishes without an error when no service is running", async () => {
  await withTestMachine(async (folder, env) => {
    const service = await startHealthService(folder)
    const stoppedUrl = service.healthUrl
    service.close()
    await new Promise<void>((resolve) => service.child.once("exit", () => resolve()))
    assert.equal(await healthAnswers(stoppedUrl), false)

    const init = collector()
    assert.equal(runRizzler(["init", "--yes"], init.io), 0)
    attachServiceToTool(env, "rizzler", stoppedUrl)

    const io = collector()
    assert.equal(runRizzler(["uninstall", "--json"], io.io), 0)
    const report = JSON.parse(io.out.join("")) as {
      ok: boolean
      serviceStopped: boolean
      registryRemoved: boolean
    }
    assert.equal(report.ok, true)
    assert.equal(report.serviceStopped, false)
    assert.equal(report.registryRemoved, true)
  })
})

test("TST-RZL-011: rizzler uninstall --dry-run leaves a running service running", async () => {
  await withTestMachine(async (folder, env) => {
    const service = await startHealthService(folder)
    try {
      const init = collector()
      assert.equal(runRizzler(["init", "--yes"], init.io), 0)
      attachServiceToTool(env, "rizzler", service.healthUrl)

      const io = collector()
      assert.equal(runRizzler(["uninstall", "--dry-run", "--json"], io.io), 0)
      const report = JSON.parse(io.out.join("")) as { ok: boolean; serviceStopped: boolean }
      assert.equal(report.ok, true)
      assert.equal(report.serviceStopped, false)
      assert.equal(await healthAnswers(service.healthUrl), true)
    } finally {
      service.close()
    }
  })
})

test("TST-RZL-011: removeToolSkills stops the service of any Cmoniq tool during uninstall and succeeds when none is running", async () => {
  await withTestMachine(async (folder, env) => {
    const service = await startHealthService(folder)
    try {
      writeFileSync(
        env["CMONIQ_TOOLS_FILE"]!,
        JSON.stringify({
          version: 1,
          tools: {
            "demo-tool": {
              service: { command: ["demo-tool", "serve"], healthUrl: service.healthUrl, needsConfig: false },
            },
          },
        }),
        "utf8",
      )
      assert.equal(await healthAnswers(service.healthUrl), true)

      const first = removeToolSkills({ tool: "demo-tool", env })
      assert.equal(first.serviceStopped, true)
      assert.equal(await healthAnswers(service.healthUrl), false)

      // Calling again with no service running succeeds without error.
      const second = removeToolSkills({ tool: "demo-tool", env })
      assert.equal(second.serviceStopped, false)
    } finally {
      service.close()
    }
  })
})

test("TST-RZL-015: stopToolService stops a systemd-user owned service through systemctl --user stop", () => {
  const calls: (readonly string[])[] = []
  const report = stopToolService({
    tool: "demo-tool",
    entry: {
      service: { command: ["demo-tool", "serve"], healthUrl: "http://127.0.0.1:45123/healthz", needsConfig: false },
      serviceOwner: { kind: "systemd-user", unit: "demo-tool.service" },
    },
    runSupervisor: (command) => {
      calls.push(command)
      return 0
    },
  })
  assert.deepEqual(report, { stopped: true, method: "supervisor" })
  assert.deepEqual(calls, [["systemctl", "--user", "stop", "demo-tool.service"]])
})
