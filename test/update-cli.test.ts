/**
 * The update of the installation of the rizzler by the command line.
 *
 * The update writes on the machine, so every test runs on a machine of its own and never on the
 * machine of the developer.
 */
import { strict as assert } from "node:assert"
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs"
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

test("WF-RZL-02: the command line updates the installation of the rizzler on the machine", () => {
  withIdes((env) => {
    const io = collector()
    assert.equal(runRizzler(["update"], io.io), 0)
    assert.ok(existsSync(skillFile(env)), io.out.join("\n"))
    assert.match(io.out.join("\n"), /the skills of the rizzler: 2 written, 0 in step, 0 kept, 0 removed\./)
  })
})

test("the command line writes nothing when the machine is in step", () => {
  withIdes((env) => {
    const init = collector()
    assert.equal(runRizzler(["init", "--yes"], init.io), 0)
    const before = statSync(skillFile(env)).mtimeMs
    const text = readFileSync(skillFile(env), "utf8")

    const io = collector()
    assert.equal(runRizzler(["update", "--json"], io.io), 0)
    const report = JSON.parse(io.out.join("")) as {
      command: string
      ok: boolean
      written: string[]
      unchanged: string[]
    }
    assert.equal(report.command, "update")
    assert.equal(report.ok, true)
    assert.deepEqual(report.written, [])
    assert.equal(report.unchanged.length, 2)
    assert.equal(readFileSync(skillFile(env), "utf8"), text)
    assert.equal(statSync(skillFile(env)).mtimeMs, before)
  })
})

test("the command line writes nothing when the update is a dry run", () => {
  withIdes((env) => {
    const init = collector()
    assert.equal(runRizzler(["init", "--yes"], init.io), 0)
    const before = statSync(skillFile(env)).mtimeMs

    const io = collector()
    assert.equal(runRizzler(["update", "--dry-run", "--json"], io.io), 0)
    const report = JSON.parse(io.out.join("")) as { dryRun: boolean; written: string[] }
    assert.equal(report.dryRun, true)
    assert.deepEqual(report.written, [])
    assert.equal(statSync(skillFile(env)).mtimeMs, before)
  })
})

test("the update as a dry run says what it would write and not what it wrote", () => {
  withIdes(() => {
    const io = collector()
    assert.equal(runRizzler(["update", "--dry-run"], io.io), 0)
    const report = io.out.join("\n")
    assert.match(report, /the skills of the rizzler: 2 to write, 0 in step, 0 kept, 0 to remove\./)
    assert.match(report, /would write: .*write-rizzdeck\/SKILL\.md/)
    assert.doesNotMatch(report, /^\s*written: /m)
  })
})

test("the command line refuses a path of a rizzdeck that the update does not take", () => {
  const io = collector()
  assert.equal(runRizzler(["update", "some/deck"], io.io), 2)
  const refusal = io.err.join("\n")
  assert.match(refusal, /REFUSED: the command "update" takes no path of a rizzdeck/)
  assert.match(refusal, /The command that installs a named deck is "init"/)
  assert.match(refusal, /rizzler update/)
})

test("the command line refuses an option that the update does not know", () => {
  const io = collector()
  assert.equal(runRizzler(["update", "--nope"], io.io), 2)
  const refusal = io.err.join("\n")
  assert.match(refusal, /the option --nope is not one of the options of "update"/)
  assert.match(refusal, /The options of "update": --dry-run, --json, --help, -h\./)
})
