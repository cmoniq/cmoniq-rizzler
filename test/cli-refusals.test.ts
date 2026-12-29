import { strict as assert } from "node:assert"
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { runRizzler } from "../src/cli.js"
import { collector, DECK, withRegistry } from "./cli-fixture.js"

test("the refusal of a command that is not one names the commands that are", () => {
  const io = collector()
  assert.equal(runRizzler(["nope"], io.io), 2)
  const refusal = io.err.join("\n")
  assert.match(refusal, /^REFUSED: /)
  assert.match(refusal, /the command "nope" is not one of the commands of rizzler/)
  assert.match(refusal, /The commands of rizzler: compile, validate, run-checks, install, check, check-tool, remove, init, update, doctor, uninstall/)
  assert.match(refusal, /rizzler help/)
})

test("the refusal of an option that is not one names the options of the command", () => {
  const io = collector()
  assert.equal(runRizzler(["compile", DECK, "--nope"], io.io), 2)
  const refusal = io.err.join("\n")
  assert.match(refusal, /^REFUSED: /)
  assert.match(refusal, /the option --nope is not one of the options of "compile"/)
  assert.match(refusal, /The options of "compile": --skills, --skill, --rizzplay, --config, --check, --json, --help/)
})

test("the refusal of a short option that is not one names the options of the command", () => {
  const io = collector()
  assert.equal(runRizzler(["compile", DECK, "-z"], io.io), 2)
  const refusal = io.err.join("\n")
  assert.match(refusal, /^REFUSED: /)
  assert.match(refusal, /the option -z is not one of the options of "compile"/)
  assert.match(refusal, /The options of "compile": --skills, --skill, --rizzplay, --config, --check, --json, --help, -h/)
})

test("a short option is never the path of the deck", () => {
  const io = collector()
  assert.equal(runRizzler(["compile", "-z"], io.io), 2)
  const refusal = io.err.join("\n")
  assert.match(refusal, /^REFUSED: /)
  assert.match(refusal, /the option -z is not one of the options of "compile"/)
})

test("the refusal of a value that is an option names the option that needs a value", () => {
  const io = collector()
  assert.equal(runRizzler(["compile", DECK, "--skills", "-z"], io.io), 2)
  const refusal = io.err.join("\n")
  assert.match(refusal, /^REFUSED: /)
  assert.match(refusal, /the option --skills of "compile" needs a value/)
  assert.match(refusal, /rizzler compile --skills <value>/)
})

test("the form that asks for the usage refuses the words behind it", () => {
  for (const form of ["--help", "-h", "help"]) {
    const io = collector()
    assert.equal(runRizzler([form, "-z"], io.io), 2)
    const refusal = io.err.join("\n")
    assert.match(refusal, /^REFUSED: /)
    assert.match(refusal, new RegExp(`the form "rizzler ${form}" takes no word`))
    assert.match(refusal, /-z/)
  }
})

test("the form that asks for the version refuses the words behind it", () => {
  for (const form of ["--version", "-V"]) {
    const io = collector()
    assert.equal(runRizzler([form, "extra"], io.io), 2)
    const refusal = io.err.join("\n")
    assert.match(refusal, /^REFUSED: /)
    assert.match(refusal, new RegExp(`the form "rizzler ${form}" takes no word`))
    assert.match(refusal, /extra/)
  }
})

test("the refusal of an option without a value names the way out", () => {
  const io = collector()
  assert.equal(runRizzler(["compile", DECK, "--skills"], io.io), 2)
  const refusal = io.err.join("\n")
  assert.match(refusal, /^REFUSED: /)
  assert.match(refusal, /the option --skills of "compile" needs a value/)
  assert.match(refusal, /rizzler compile --skills <value>/)
})

test("the refusal of a second path names the paths and the way out", () => {
  const io = collector()
  assert.equal(runRizzler(["compile", DECK, DECK], io.io), 2)
  const refusal = io.err.join("\n")
  assert.match(refusal, /^REFUSED: /)
  assert.match(refusal, /the command "compile" takes one path of a rizzdeck, and it was given 2/)
  assert.match(refusal, /rizzler compile <deck>/)
})

test("the refusal of a second value of an option that takes one names the values", () => {
  const io = collector()
  assert.equal(runRizzler(["compile", DECK, "--skills", "one", "--skills", "two"], io.io), 2)
  const refusal = io.err.join("\n")
  assert.match(refusal, /^REFUSED: /)
  assert.match(refusal, /the option --skills of "compile" takes one value, and it was given 2: one two/)
  assert.match(refusal, /rizzler compile --skills <value>/)
})

test("an option that takes more than one value takes them all", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-refusal-"))
  try {
    withRegistry(() => {
      const io = collector()
      assert.equal(runRizzler(["install", DECK, "--target", join(folder, "one"), "--target", join(folder, "two")], io.io), 0)
      assert.equal(existsSync(join(folder, "one", "use-tracehound", "SKILL.md")), true)
      assert.equal(existsSync(join(folder, "two", "use-tracehound", "SKILL.md")), true)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the drift of the compile --check carries the verdict and the way out", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-refusal-"))
  try {
    const io = collector()
    assert.equal(runRizzler(["compile", DECK, "--skills", join(folder, "skills"), "--check"], io.io), 1)
    const refusal = io.err.join("\n")
    assert.match(refusal, /^REFUSED: /)
    assert.match(refusal, /missing/)
    assert.match(refusal, /rizzler compile /)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the drift of the check carries the verdict and the way out", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-refusal-"))
  try {
    withRegistry(() => {
      const target = join(folder, "skills")
      const io = collector()
      assert.equal(runRizzler(["check", DECK, "--target", target], io.io), 1)
      const refusal = io.err.join("\n")
      assert.match(refusal, /^REFUSED: /)
      assert.match(refusal, /missing/)
      assert.match(refusal, /rizzler install /)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the refusal of a broken deck names the command that validates it again", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-refusal-"))
  try {
    mkdirSync(join(folder, "rizzdeck"), { recursive: true })
    writeFileSync(join(folder, "rizzdeck", "rizzdeck.json"), JSON.stringify({ schemaVersion: 1, tool: "broken" }))
    const io = collector()
    assert.equal(runRizzler(["validate", join(folder, "rizzdeck")], io.io), 1)
    const refusal = io.err.join("\n")
    assert.match(refusal, /^REFUSED: /)
    assert.match(refusal, /rizzler validate /)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
