/**
 * The doctor of the rizzler by the command line.
 *
 * The doctor reads the machine it runs on, so every test runs on a machine of its own.
 */
import { strict as assert } from "node:assert"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { runRizzler } from "../src/cli.js"
import type { RizzlerDoctorReport } from "../src/lifecycle/doctor.js"
import { collector, withMachine } from "./cli-fixture.js"

/** The report of the doctor, as the JSON of the command line holds it. */
type DoctorReport = RizzlerDoctorReport & { readonly command: string }

/** A machine with the two IDEs of the fixture. */
function withIdes(run: (env: NodeJS.ProcessEnv) => void): void {
  withMachine((env) => {
    mkdirSync(join(env["XDG_CONFIG_HOME"]!, "opencode", "plugins"), { recursive: true })
    mkdirSync(join(env["HOME"]!, ".claude", "plugins"), { recursive: true })
    run(env)
  })
}

test("the command line finds the machine in step after the init of the rizzler", () => {
  withIdes(() => {
    const init = collector()
    assert.equal(runRizzler(["init", "--yes"], init.io), 0)

    const io = collector()
    assert.equal(runRizzler(["doctor", "--json"], io.io), 0)
    const report = JSON.parse(io.out.join("")) as DoctorReport
    assert.equal(report.command, "doctor")
    assert.equal(report.ok, true)
    assert.deepEqual(
      report.checks.map((check) => check.name),
      ["skills", "registry"],
    )
    for (const check of report.checks) assert.equal(check.ok, true, check.detail)
  })
})

test("the command line names what is missing when the rizzler is not installed", () => {
  withIdes(() => {
    const io = collector()
    assert.equal(runRizzler(["doctor", "--json"], io.io), 1)
    const report = JSON.parse(io.out.join("")) as DoctorReport
    assert.equal(report.ok, false)
    const skills = report.checks.find((check) => check.name === "skills")
    const registry = report.checks.find((check) => check.name === "registry")
    assert.ok(skills !== undefined)
    assert.ok(registry !== undefined)
    assert.equal(skills.ok, false)
    assert.equal(skills.remediation, "rizzler init --yes")
    assert.equal(registry.ok, false)
    assert.equal(registry.remediation, "rizzler init --yes")
    assert.match(registry.detail, /the rizzler is not installed/)
  })
})

test("the command line names the drift of the skills of the rizzler", () => {
  withIdes((env) => {
    const init = collector()
    assert.equal(runRizzler(["init", "--yes"], init.io), 0)
    const skill = join(env["XDG_CONFIG_HOME"]!, "opencode", "skills", "write-rizzdeck", "SKILL.md")
    writeFileSync(skill, "a deck that is not the deck of the rizzler\n", "utf8")

    const io = collector()
    assert.equal(runRizzler(["doctor", "--json"], io.io), 1)
    const report = JSON.parse(io.out.join("")) as DoctorReport
    const skills = report.checks.find((check) => check.name === "skills")
    assert.ok(skills !== undefined)
    assert.equal(skills.ok, false)
    assert.equal(skills.remediation, "rizzler update")
    assert.match(skills.detail, /outdated/)
  })
})

test("the command line writes the verdict of the doctor on the error output", () => {
  withIdes(() => {
    const io = collector()
    assert.equal(runRizzler(["doctor"], io.io), 1)
    const refusal = io.err.join("\n")
    assert.match(refusal, /REFUSED: the machine is not in step with the rizzler/)
    assert.match(refusal, /FAIL skills: /)
    assert.match(refusal, /run: rizzler init --yes/)
  })
})

test("the command line refuses a path of a rizzdeck that the doctor does not take", () => {
  const io = collector()
  assert.equal(runRizzler(["doctor", "some/deck"], io.io), 2)
  const refusal = io.err.join("\n")
  assert.match(refusal, /REFUSED: the command "doctor" takes no path of a rizzdeck/)
  assert.match(refusal, /rizzler doctor/)
})

test("the command line refuses an option that the doctor does not know", () => {
  const io = collector()
  assert.equal(runRizzler(["doctor", "--nope"], io.io), 2)
  const refusal = io.err.join("\n")
  assert.match(refusal, /the option --nope is not one of the options of "doctor"/)
  assert.match(refusal, /The options of "doctor": --json, --help, -h\./)
})
