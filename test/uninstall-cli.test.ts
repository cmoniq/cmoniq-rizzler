/**
 * The uninstall of the rizzler by the command line.
 *
 * The uninstall removes files from the machine, so every test runs on a machine of its own and
 * never on the machine of the developer.
 */
import { strict as assert } from "node:assert"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { runRizzler } from "../src/cli.js"
import { collector, withMachine } from "./cli-fixture.js"

/** The skill file of the rizzler in the skill folder of opencode. */
function skillFile(env: NodeJS.ProcessEnv): string {
  return join(env["XDG_CONFIG_HOME"]!, "opencode", "skills", "write-rizzdeck", "SKILL.md")
}

/** A machine with the two IDEs of the fixture. */
function withIdes(run: (env: NodeJS.ProcessEnv) => void): void {
  withMachine((env) => {
    mkdirSync(join(env["XDG_CONFIG_HOME"]!, "opencode", "plugins"), { recursive: true })
    mkdirSync(join(env["HOME"]!, ".claude", "plugins"), { recursive: true })
    run(env)
  })
}

test("the command line removes what the init of the rizzler installed", () => {
  withIdes((env) => {
    const init = collector()
    assert.equal(runRizzler(["init", "--yes"], init.io), 0)
    assert.ok(existsSync(skillFile(env)), init.out.join("\n"))

    const io = collector()
    assert.equal(runRizzler(["uninstall", "--json"], io.io), 0)
    const report = JSON.parse(io.out.join("")) as {
      command: string
      ok: boolean
      removed: string[]
      registryRemoved: boolean
    }
    assert.equal(report.command, "uninstall")
    assert.equal(report.ok, true)
    assert.equal(report.removed.length, 2)
    assert.equal(report.registryRemoved, true)
    assert.equal(existsSync(skillFile(env)), false)

    const registry = JSON.parse(readFileSync(env["CMONIQ_TOOLS_FILE"]!, "utf8")) as {
      tools: Record<string, unknown>
    }
    assert.equal(registry.tools["rizzler"], undefined)
  })
})

test("the command line keeps the files of another tool in the same skill folder", () => {
  withIdes((env) => {
    const init = collector()
    assert.equal(runRizzler(["init", "--yes"], init.io), 0)
    const other = join(env["XDG_CONFIG_HOME"]!, "opencode", "skills", "use-something", "SKILL.md")
    mkdirSync(join(env["XDG_CONFIG_HOME"]!, "opencode", "skills", "use-something"), { recursive: true })
    writeFileSync(other, "the skill of another tool\n", "utf8")

    const io = collector()
    assert.equal(runRizzler(["uninstall"], io.io), 0)
    assert.equal(existsSync(other), true)
  })
})

test("the command line says that there was nothing of the rizzler to remove", () => {
  withIdes(() => {
    const io = collector()
    assert.equal(runRizzler(["uninstall", "--json"], io.io), 0)
    const report = JSON.parse(io.out.join("")) as {
      ok: boolean
      removed: string[]
      absent: string[]
      registryRemoved: boolean
    }
    assert.equal(report.ok, true)
    assert.deepEqual(report.removed, [])
    assert.deepEqual(report.absent, [])
    assert.equal(report.registryRemoved, false)
  })
})

test("the command line writes nothing when the uninstall is a dry run", () => {
  withIdes((env) => {
    const init = collector()
    assert.equal(runRizzler(["init", "--yes"], init.io), 0)

    const io = collector()
    assert.equal(runRizzler(["uninstall", "--dry-run"], io.io), 0)
    assert.ok(existsSync(skillFile(env)), io.out.join("\n"))
    const registry = JSON.parse(readFileSync(env["CMONIQ_TOOLS_FILE"]!, "utf8")) as {
      tools: Record<string, unknown>
    }
    assert.ok(registry.tools["rizzler"] !== undefined)
  })
})

test("the uninstall as a dry run says what it would remove and not what it removed", () => {
  withIdes((env) => {
    const init = collector()
    assert.equal(runRizzler(["init", "--yes"], init.io), 0)

    const io = collector()
    assert.equal(runRizzler(["uninstall", "--dry-run"], io.io), 0)
    const report = io.out.join("\n")
    assert.match(report, /the uninstall of the rizzler: 2 to remove, 0 were not there\./)
    assert.match(report, /would remove: .*write-rizzdeck\/SKILL\.md/)
    assert.doesNotMatch(report, /^\s*removed: /m)
    assert.ok(existsSync(skillFile(env)), io.out.join("\n"))
  })
})

test("the command line refuses a path of a rizzdeck that the uninstall does not take", () => {
  const io = collector()
  assert.equal(runRizzler(["uninstall", "some/deck"], io.io), 2)
  const refusal = io.err.join("\n")
  assert.match(refusal, /REFUSED: the command "uninstall" takes no path of a rizzdeck/)
  assert.match(refusal, /rizzler uninstall/)
})

test("the command line refuses an option that the uninstall does not know", () => {
  const io = collector()
  assert.equal(runRizzler(["uninstall", "--nope"], io.io), 2)
  const refusal = io.err.join("\n")
  assert.match(refusal, /the option --nope is not one of the options of "uninstall"/)
  assert.match(refusal, /The options of "uninstall": --dry-run, --json, --help, -h\./)
})
