/**
 * The doctor of the rizzler asks the machine about the services and the IDE hooks of the Cmoniq
 * tools (SRQ-RZL-012).
 *
 * Every test runs on a machine of its own: the registry of the tools, the package of a fixture
 * tool, the service that answers on the loopback address and the IDE hook that answers or does
 * not are all of the test.
 */
import { strict as assert } from "node:assert"
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { isolatedIdeEnv } from "@cmoniq/cmoniq-ide-adapter"
import { runRizzler } from "../src/cli.js"
import type { RizzlerDoctorReport } from "../src/lifecycle/doctor.js"
import { collector } from "./cli-fixture.js"

/** The report of the doctor, as the JSON of the command line holds it. */
type DoctorReport = RizzlerDoctorReport & { readonly command: string }

/** The name of the fixture tool of the machine of the test. */
const TOOL = "tool-of-the-machine"

/** The version that the package of the fixture tool carries. */
const INSTALLED_VERSION = "1.2.3"

/** The version that a service of another build carries. */
const OTHER_VERSION = "0.9.0"

/**
 * A machine of its own for the run of a test.
 *
 * The doctor reads the machine it runs on: the home, the config folder and the registry of the
 * tools. The machine of the test lives in a folder of its own, so that the test never touches the
 * machine of the developer.
 */
async function withTestMachine(run: (folder: string) => Promise<void>): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-doctor-"))
  const ideEnv = isolatedIdeEnv(folder)
  const keys = [...Object.keys(ideEnv), "CMONIQ_TOOLS_FILE", "RIZZSTRUCTIONS_CONFIG_DIR"]
  const before = new Map(keys.map((key) => [key, process.env[key]]))
  Object.assign(process.env, ideEnv)
  process.env["CMONIQ_TOOLS_FILE"] = join(ideEnv.XDG_CONFIG_HOME, "cmoniq-tools.json")
  process.env["RIZZSTRUCTIONS_CONFIG_DIR"] = join(folder, "playbook")
  mkdirSync(ideEnv.HOME, { recursive: true })
  mkdirSync(ideEnv.XDG_CONFIG_HOME, { recursive: true })
  mkdirSync(process.env["RIZZSTRUCTIONS_CONFIG_DIR"], { recursive: true })
  try {
    await run(folder)
  } finally {
    for (const [key, value] of before) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    rmSync(folder, { recursive: true, force: true })
  }
}

/** A service of the machine of the test that answers with a version. */
interface FakeService {
  readonly url: string
  close(): void
}

/**
 * Starts a service of the machine of the test that answers with a version.
 *
 * The service runs in a process of its own: the doctor asks the service while it waits, and a
 * service that shares the process of the doctor could not answer while the doctor waits for it.
 */
async function startService(folder: string, version: string): Promise<FakeService> {
  const script = join(folder, "service.mjs")
  writeFileSync(
    script,
    [
      'import { createServer } from "node:http"',
      "const server = createServer((request, response) => {",
      '  if (request.url !== "/healthz") {',
      "    response.writeHead(404).end()",
      "    return",
      "  }",
      '  response.writeHead(200, { "content-type": "application/json" })',
      `  response.end(JSON.stringify({ ok: true, version: ${JSON.stringify(version)} }))`,
      "})",
      'server.listen(0, "127.0.0.1", () => {',
      "  process.stdout.write(`port=${server.address().port}\n`)",
      "})",
      "",
    ].join("\n"),
    "utf8",
  )
  const service: ChildProcessWithoutNullStreams = spawn(process.execPath, [script], { stdio: "pipe" })
  const port = await new Promise<string>((resolve) => {
    service.stdout.setEncoding("utf8")
    service.stdout.on("data", (chunk: string) => {
      const match = /port=(\d+)/.exec(chunk)
      if (match !== null) resolve(match[1]!)
    })
  })
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => service.kill(),
  }
}

/** The folder of the package of the fixture tool, with its rizzdeck and its manifest. */
function writeToolPackage(folder: string): string {
  const packageFolder = join(folder, "tool-package")
  mkdirSync(join(packageFolder, "rizzdeck"), { recursive: true })
  writeFileSync(
    join(packageFolder, "package.json"),
    `${JSON.stringify({ name: "@example/tool-of-the-machine", version: INSTALLED_VERSION }, null, 2)}\n`,
    "utf8",
  )
  return join(packageFolder, "rizzdeck")
}

/** An IDE hook module that answers, and the path of it. */
function writeAnsweringHook(folder: string): string {
  const path = join(folder, "answering-hook.mjs")
  writeFileSync(
    path,
    [
      'export function createTool() {',
      '  return { id: "tool-of-the-machine", handle: () => ({ actions: [] }) }',
      "}",
      "",
    ].join("\n"),
    "utf8",
  )
  return path
}

/** An IDE hook module that gives no answer, and the path of it. */
function writeSilentHook(folder: string): string {
  const path = join(folder, "silent-hook.mjs")
  writeFileSync(
    path,
    [
      'export function createTool() {',
      '  throw new Error("the hook of the tool gives no answer")',
      "}",
      "",
    ].join("\n"),
    "utf8",
  )
  return path
}

/** Records the fixture tool in the registry of the tools of the machine of the test. */
function registerTool(deckFolder: string, serviceUrl: string, hookEntry: string): void {
  const path = process.env["CMONIQ_TOOLS_FILE"]
  assert.ok(path !== undefined)
  const registry = JSON.parse(readFileSync(path, "utf8")) as {
    version: number
    tools: Record<string, unknown>
  }
  registry.tools[TOOL] = {
    package: "@example/tool-of-the-machine",
    rizzdeck: deckFolder,
    service: { command: ["tool-of-the-machine", "serve"], healthUrl: `${serviceUrl}/healthz`, needsConfig: false },
    ideHooks: [{ id: TOOL, entry: hookEntry, create: "createTool" }],
  }
  writeFileSync(path, `${JSON.stringify(registry, null, 2)}\n`, "utf8")
}

/** Installs the rizzler on the machine of the test, so that only the new checks can fail. */
function installRizzler(): void {
  const init = collector()
  assert.equal(runRizzler(["init", "--yes"], init.io), 0)
}

test("the doctor names both versions when the running service carries another one", async () => {
  await withTestMachine(async (folder) => {
    const service = await startService(folder, OTHER_VERSION)
    try {
      installRizzler()
      registerTool(writeToolPackage(folder), service.url, writeAnsweringHook(folder))

      const io = collector()
      assert.equal(runRizzler(["doctor", "--json"], io.io), 1)
      const report = JSON.parse(io.out.join("")) as DoctorReport
      const serviceCheck = report.checks.find((check) => check.name === `service:${TOOL}`)
      assert.ok(serviceCheck !== undefined)
      assert.equal(serviceCheck.ok, false)
      assert.match(serviceCheck.detail, new RegExp(OTHER_VERSION))
      assert.match(serviceCheck.detail, new RegExp(INSTALLED_VERSION))
    } finally {
      service.close()
    }
  })
})

test("the doctor names the hook that gives no answer", async () => {
  await withTestMachine(async (folder) => {
    const service = await startService(folder, INSTALLED_VERSION)
    try {
      installRizzler()
      registerTool(writeToolPackage(folder), service.url, writeSilentHook(folder))

      const io = collector()
      assert.equal(runRizzler(["doctor", "--json"], io.io), 1)
      const report = JSON.parse(io.out.join("")) as DoctorReport
      const hookCheck = report.checks.find((check) => check.name === `ide hook:${TOOL}`)
      assert.ok(hookCheck !== undefined)
      assert.equal(hookCheck.ok, false)
      assert.match(hookCheck.detail, new RegExp(TOOL))
      assert.match(hookCheck.detail, /gives no answer/)
    } finally {
      service.close()
    }
  })
})

test("the doctor does not fail a service that runs no version at all", async () => {
  await withTestMachine(async (folder) => {
    const service = await startService(folder, INSTALLED_VERSION)
    const stoppedUrl = service.url
    service.close()
    try {
      installRizzler()
      registerTool(writeToolPackage(folder), stoppedUrl, writeAnsweringHook(folder))

      const io = collector()
      assert.equal(runRizzler(["doctor", "--json"], io.io), 0)
      const report = JSON.parse(io.out.join("")) as DoctorReport
      const serviceCheck = report.checks.find((check) => check.name === `service:${TOOL}`)
      assert.ok(serviceCheck !== undefined)
      assert.equal(serviceCheck.ok, true)
      assert.match(serviceCheck.detail, /no version/)
    } finally {
      service.close()
    }
  })
})

test("the doctor passes every check on a machine in step", async () => {
  await withTestMachine(async (folder) => {
    const service = await startService(folder, INSTALLED_VERSION)
    try {
      installRizzler()
      registerTool(writeToolPackage(folder), service.url, writeAnsweringHook(folder))

      const io = collector()
      assert.equal(runRizzler(["doctor", "--json"], io.io), 0)
      const report = JSON.parse(io.out.join("")) as DoctorReport
      assert.equal(report.ok, true)
      for (const check of report.checks) assert.equal(check.ok, true, check.detail)
    } finally {
      service.close()
    }
  })
})
