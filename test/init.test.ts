import { strict as assert } from "node:assert"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { test } from "node:test"
import { pathToFileURL } from "node:url"
import { idePluginSlot, isolatedIdeEnv, resolveInterfaceModulePath } from "@cmoniq/cmoniq-ide-adapter"
import { fixtureFolder, packageFolder } from "./fixture-path.js"

/** The folder of the package: the command line of the rizzler and its deck live there. */
const PACKAGE = packageFolder()

/** The deck of another tool, as a fixture of the rizzler. */
const OTHER_DECK = fixtureFolder("tracehound-deck")

/** The command line of the rizzler, as it is built. */
const CLI = join(PACKAGE, "dist", "src", "cli.js")

/**
 * A machine of its own: a home, a config folder and the IDEs that are installed on it.
 *
 * The environment of the machine is the environment of the test with the folders of the machine
 * of the test: the test never touches the machine of the developer.
 */
function machine(): { readonly env: NodeJS.ProcessEnv; readonly home: string; readonly config: string } {
  // Every IDE of the machine lives in the folder of the test, whatever the shell pins.
  const ideEnv = isolatedIdeEnv(mkdtempSync(join(tmpdir(), "rizzler-init-")))
  const home = ideEnv.HOME
  const config = ideEnv.XDG_CONFIG_HOME
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...ideEnv,
    CMONIQ_TOOLS_FILE: join(config, "cmoniq", "cmoniq-tools.json"),
    RIZZSTRUCTIONS_CONFIG_DIR: join(config, "rizzstructions"),
  }
  // The IDEs that are installed on the machine: the folder of the plugins of each of them is there.
  mkdirSync(join(config, "opencode", "plugins"), { recursive: true })
  mkdirSync(join(home, ".claude", "plugins"), { recursive: true })
  return { env, home, config }
}

/** The registry of the tools of the machine, as it is read from its file. */
function registryOf(env: NodeJS.ProcessEnv): { readonly tools: Record<string, Record<string, unknown>> } {
  const path = env["CMONIQ_TOOLS_FILE"]
  assert.ok(path !== undefined, "the machine has no registry")
  if (!existsSync(path)) return { tools: {} }
  return JSON.parse(readFileSync(path, "utf8")) as { tools: Record<string, Record<string, unknown>> }
}

/** The skill file of the rizzler in the skill folder of OpenCode. */
function openCodeSkill(env: NodeJS.ProcessEnv): string {
  const config = env["XDG_CONFIG_HOME"]
  assert.ok(config !== undefined, "the machine has no config folder")
  return join(config, "opencode", "skills", "write-rizzdeck", "SKILL.md")
}

/** The skill file of the rizzler in the skill folder of Claude Code. */
function claudeSkill(env: NodeJS.ProcessEnv): string {
  const home = env["HOME"]
  assert.ok(home !== undefined, "the machine has no home")
  return join(home, ".claude", "skills", "write-rizzdeck", "SKILL.md")
}

/** Run the command line of the rizzler on a machine. */
function run(env: NodeJS.ProcessEnv, ...args: readonly string[]): { readonly status: number | null; readonly out: string } {
  const result = spawnSync(process.execPath, [CLI, ...args], { env, encoding: "utf8" })
  return { status: result.status, out: `${result.stdout}${result.stderr}` }
}

test("rizzler init without --yes previews without writing skills or registry", () => {
  const { env } = machine()

  const result = run(env, "init")

  assert.equal(result.status, 1, result.out)
  assert.match(result.out, /rizzler init --yes/)
  assert.equal(existsSync(openCodeSkill(env)), false)
  assert.equal(existsSync(claudeSkill(env)), false)
  assert.equal(registryOf(env).tools["rizzler"], undefined)
})

test("rizzler init without --yes says what it would do and not what it wrote", () => {
  const { env } = machine()

  const result = run(env, "init")

  // The preview names the files it would write; a report that names them as written lies.
  assert.match(result.out, /the skills of the rizzler: 2 to write, 0 in step, 0 kept, 0 to remove\./)
  assert.match(result.out, /would write: .*write-rizzdeck\/SKILL\.md/)
  assert.doesNotMatch(result.out, /^\s*written: /m)
  assert.match(result.out, /preview only \(no files changed\) — run: rizzler init --yes/)
})

test("rizzler init without --yes names the way out in the report as JSON", () => {
  const { env } = machine()

  const result = run(env, "init", "--json")

  assert.equal(result.status, 1, result.out)
  const report = JSON.parse(result.out) as {
    command: string
    ok: boolean
    applied: boolean
    dryRun: boolean
    nextStep: string
  }
  assert.equal(report.command, "init")
  assert.equal(report.ok, false)
  assert.equal(report.applied, false)
  assert.equal(report.dryRun, true)
  assert.equal(report.nextStep, "rizzler init --yes")
})

test("rizzler init --yes reports that it applied the change", () => {
  const { env } = machine()

  const result = run(env, "init", "--yes", "--json")

  assert.equal(result.status, 0, result.out)
  const report = JSON.parse(result.out) as {
    applied: boolean
    dryRun: boolean
    nextStep?: string
  }
  assert.equal(report.applied, true)
  assert.equal(report.dryRun, false)
  assert.equal(report.nextStep, undefined)
})

test("rizzler init --yes writes the skill of the rizzler into the skill folders of the IDEs", () => {
  const { env } = machine()

  const result = run(env, "init", "--yes")

  assert.equal(result.status, 0, result.out)
  assert.ok(existsSync(openCodeSkill(env)), `the skill of the rizzler is not in OpenCode: ${result.out}`)
  assert.ok(existsSync(claudeSkill(env)), `the skill of the rizzler is not in Claude Code: ${result.out}`)
  assert.match(readFileSync(openCodeSkill(env), "utf8"), /^---\nname: "write-rizzdeck"\n/)
})

test("rizzler init --yes adds rizzler to the list of the Cmoniq tools", () => {
  const { env } = machine()

  const result = run(env, "init", "--yes")

  assert.equal(result.status, 0, result.out)
  const entry = registryOf(env).tools["rizzler"]
  assert.ok(entry !== undefined, `rizzler is not in the registry: ${result.out}`)
  assert.equal(entry["rizzdeck"], join(PACKAGE, "rizzdeck"))
  assert.deepEqual(entry["pushFunction"], { entry: join(PACKAGE, "dist", "src", "init.js"), push: "pushRizzlerRizzplay" })
  assert.deepEqual(entry["nativeSkills"], [claudeSkill(env), openCodeSkill(env)].sort())
})

test("rizzler init --yes writes the rizzplay into the store of rizzstructions where rizzstructions delivers", () => {
  const { env, config } = machine()
  // The machine knows rizzstructions and rizzler, and the plugin of the interface - and with it
  // rizzstructions - is in OpenCode: rizzstructions delivers the skills of the tool.
  const registryPath = env["CMONIQ_TOOLS_FILE"]
  assert.ok(registryPath !== undefined, "the machine has no registry")
  mkdirSync(join(config, "cmoniq"), { recursive: true })
  writeFileSync(
    registryPath,
    `${JSON.stringify(
      {
        version: 1,
        tools: {
          rizzstructions: {},
          rizzler: { rizzdeck: join(PACKAGE, "rizzdeck") },
        },
      },
      null,
      2,
    )}\n`,
    "utf8",
  )
  // The slot of the plugin of the interface, where ide-adapter says it lives: the installer writes
  // every file of the slot, and the slot counts as installed only when every file of it is on disk.
  const slot = idePluginSlot("opencode", resolveInterfaceModulePath(), env)
  for (const file of slot.files) {
    mkdirSync(dirname(file.path), { recursive: true })
    writeFileSync(file.path, file.content, "utf8")
  }

  const result = run(env, "init", "--yes")

  assert.equal(result.status, 0, result.out)
  const store = join(config, "rizzstructions", ".generated", "rizzplays")
  const files = existsSync(store) ? readdirSync(store) : []
  assert.ok(files.some((file) => file.startsWith("rizzler")), `the rizzplay of the rizzler is not in the store: ${result.out}`)
  assert.ok(!existsSync(openCodeSkill(env)), `the skill file was written although rizzstructions delivers: ${result.out}`)
})

test("rizzler init --yes installs a named deck as the tool the deck names", () => {
  const { env } = machine()

  const result = run(env, "init", OTHER_DECK, "--yes")

  assert.equal(result.status, 0, result.out)
  const tools = registryOf(env).tools
  assert.equal(tools["rizzler"], undefined, `the deck was registered as the rizzler: ${result.out}`)
  const entry = tools["tracehound"]
  assert.ok(entry !== undefined, `tracehound is not in the registry: ${result.out}`)
  assert.equal(entry["rizzdeck"], OTHER_DECK)
})

test("the init of the rizzler refuses a package that holds no rizzdeck", async () => {
  // The compiled module of the rizzler is copied deep into the package: the search for the deck
  // of the package walks up five folders and finds no deck there.
  const deep = join(PACKAGE, "dist", "no-deck", "a", "b", "c", "d", "e", "src")
  cpSync(join(PACKAGE, "dist", "src"), deep, { recursive: true })
  try {
    const compiled = (await import(pathToFileURL(join(deep, "init.js")).href)) as {
      initRizzler: (input: {
        readonly deckFolder: string | undefined
        readonly env: NodeJS.ProcessEnv | undefined
        readonly dryRun: boolean
      }) => unknown
    }

    assert.throws(
      () => compiled.initRizzler({ deckFolder: undefined, env: process.env, dryRun: true }),
      (error: unknown) => {
        assert.ok(error instanceof Error, "the refusal is not an error")
        assert.match(error.message, /^ERROR: the package of the rizzler holds no rizzdeck:/)
        assert.match(error.message, /rizzler init <deck> --yes/)
        return true
      },
    )
  } finally {
    rmSync(join(PACKAGE, "dist", "no-deck"), { recursive: true, force: true })
  }
})
