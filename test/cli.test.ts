/**
 * The command line: the commands it has, the arguments it reads and the commands it runs.
 *
 * The check of the installed skills of a tool has its own file, the check of the machine is the
 * subject of `test/check-tool-cli.test.ts`.
 */
import { strict as assert } from "node:assert"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { test } from "node:test"
import { parseRizzlerArgs, runRizzler } from "../src/cli.js"
import { collector, DECK, withRegistry } from "./cli-fixture.js"
import { packageFolder } from "./fixture-path.js"

/**
 * The arguments of a command of a report.
 *
 * The report names the command that writes a file again; a test that runs that command has to
 * take it out of the report, so that a command that names the wrong file is caught.
 */
function argvOf(command: string): string[] {
  const args: string[] = []
  let word = ""
  let quoted = false
  for (const letter of command) {
    if (letter === '"') {
      quoted = !quoted
      continue
    }
    if (letter === " " && !quoted) {
      if (word !== "") {
        args.push(word)
        word = ""
      }
      continue
    }
    word += letter
  }
  if (word !== "") args.push(word)
  // The first word is the program itself.
  return args.slice(1)
}

test("the command line prints the package version on --version and -V and exits 0", () => {
  for (const flag of ["--version", "-V"]) {
    const io = collector()
    assert.equal(runRizzler([flag], io.io), 0)
    assert.match(io.out.join("").trim(), /^\d+\.\d+\.\d+/)
    assert.deepEqual(io.err, [])
  }
})

test("the command line refuses a command it does not have, by its name", () => {
  const io = collector()
  assert.equal(runRizzler(["nope"], io.io), 2)
  assert.match(io.err.join("\n"), /the command "nope" is not one of the commands of rizzler/)
})

test("the command line refuses an option it does not have, by its name", () => {
  const io = collector()
  assert.equal(runRizzler(["compile", DECK, "--nope"], io.io), 2)
  assert.match(io.err.join("\n"), /the option --nope is not one of the options of "compile"/)
})

test("the command line refuses an option that needs a value and has none", () => {
  const io = collector()
  assert.equal(runRizzler(["compile", DECK, "--skills"], io.io), 2)
  assert.match(io.err.join("\n"), /the option --skills of "compile" needs a value/)
})

test("the usage is printed when no command is given", () => {
  const io = collector()
  assert.equal(runRizzler([], io.io), 0)
  assert.match(io.out.join("\n"), /Usage: rizzler <command> \[options\]/)
})

test("the usage names the ways to ask for help and the ways to ask for the version", () => {
  for (const form of ["--help", "-h", "help"]) {
    const io = collector()
    assert.equal(runRizzler([form], io.io), 0)
    const usage = io.out.join("\n")
    assert.match(usage, /rizzler --help \| -h \| help/)
    assert.match(usage, /rizzler --version \| -V/)
    assert.match(usage, /--help, -h +Print the usage of rizzler/)
  }
})

test("every command takes --help and -h and prints the usage", () => {
  for (const form of ["--help", "-h"]) {
    const io = collector()
    assert.equal(runRizzler(["compile", DECK, form], io.io), 0)
    assert.match(io.out.join("\n"), /Usage: rizzler <command> \[options\]/)
  }
})

test("the synopsis of the README names the ways to ask for help and the version", () => {
  const readme = readFileSync(join(packageFolder(), "README.md"), "utf8")
  assert.match(readme, /rizzler --help \| -h \| help/)
  assert.match(readme, /rizzler --version \| -V/)
})

test("WF-RZL-01: the command line compiles the deck into the files of the tool", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-cli-"))
  try {
    const skills = join(folder, "skills")
    const rizzplay = join(folder, "tracehound.json")
    const io = collector()
    assert.equal(runRizzler(["compile", DECK, "--skills", skills, "--rizzplay", rizzplay], io.io), 0)
    assert.equal(existsSync(join(skills, "use-tracehound", "SKILL.md")), true)
    assert.equal(existsSync(rizzplay), true)

    const compiled = JSON.parse(readFileSync(rizzplay, "utf8")) as { sourceRizzdeck: string; tool: string }
    assert.equal(compiled.tool, "tracehound")
    assert.equal(compiled.sourceRizzdeck.startsWith("/"), false)
    assert.equal(compiled.sourceRizzdeck.includes("/home/"), false)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the compile --check of the command line names the drift and leaves with 1", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-cli-"))
  try {
    const skills = join(folder, "skills")
    const io = collector()
    assert.equal(runRizzler(["compile", DECK, "--skills", skills, "--check"], io.io), 1)
    assert.match(io.err.join("\n"), /missing/)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("WF-RZL-01: the compile --check of the command line passes when the files are the files of the deck", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-cli-"))
  try {
    const skills = join(folder, "skills")
    const rizzplay = join(folder, "tracehound.json")
    runRizzler(["compile", DECK, "--skills", skills, "--rizzplay", rizzplay], collector().io)
    const io = collector()
    assert.equal(runRizzler(["compile", DECK, "--skills", skills, "--rizzplay", rizzplay, "--check"], io.io), 0)
    assert.match(io.out.join("\n"), /every file is in step/)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("WF-RZL-01: the compile --check of the command line names the command that writes every differing file again", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-cli-"))
  try {
    const skills = join(folder, "skills")
    const rizzplay = join(folder, "tracehound.json")
    const io = collector()
    assert.equal(runRizzler(["compile", DECK, "--skills", skills, "--rizzplay", rizzplay, "--check"], io.io), 1)
    const report = io.err.join("\n")
    assert.match(report, /missing: .*use-tracehound\/SKILL\.md/)
    assert.match(report, /write it again with: rizzler compile .* --skills .* --skill use-tracehound/)
    assert.match(report, /write it again with: rizzler compile .* --rizzplay .*tracehound\.json/)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the report of the compile --check as JSON names the file and the command that writes it", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-cli-"))
  try {
    const skills = join(folder, "skills")
    const rizzplay = join(folder, "tracehound.json")
    const io = collector()
    assert.equal(runRizzler(["compile", DECK, "--skills", skills, "--rizzplay", rizzplay, "--check", "--json"], io.io), 1)
    const report = JSON.parse(io.out.join("\n")) as {
      upToDate: boolean
      drift: { path: string; state: string; write: string }[]
    }
    assert.equal(report.upToDate, false)
    assert.equal(report.drift.length, 2)
    const skill = report.drift.find((entry) => entry.path.endsWith("use-tracehound/SKILL.md"))
    assert.ok(skill)
    assert.equal(skill.state, "missing")
    assert.equal(skill.write, `rizzler compile ${DECK} --skills ${skills} --skill use-tracehound`)
    const rizzplayDrift = report.drift.find((entry) => entry.path === rizzplay)
    assert.ok(rizzplayDrift)
    assert.equal(rizzplayDrift.write, `rizzler compile ${DECK} --rizzplay ${rizzplay}`)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the command that the report names writes the file again", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-cli-"))
  try {
    const skills = join(folder, "skills")
    const rizzplay = join(folder, "tracehound.json")
    runRizzler(["compile", DECK, "--skills", skills, "--rizzplay", rizzplay], collector().io)
    const skillFile = join(skills, "use-tracehound", "SKILL.md")
    writeFileSync(skillFile, "# Another text\n", "utf8")
    writeFileSync(rizzplay, "{}\n", "utf8")

    const io = collector()
    assert.equal(runRizzler(["compile", DECK, "--skills", skills, "--rizzplay", rizzplay, "--check", "--json"], io.io), 1)
    const report = JSON.parse(io.out.join("\n")) as { drift: { path: string; write: string }[] }
    assert.equal(report.drift.length, 2)

    // The command of the report, copied and run, writes the file that it names again.
    for (const entry of report.drift) {
      assert.equal(runRizzler(argvOf(entry.write), collector().io), 0)
    }
    assert.notEqual(readFileSync(skillFile, "utf8"), "# Another text\n")
    assert.equal(runRizzler(["compile", DECK, "--skills", skills, "--rizzplay", rizzplay, "--check"], collector().io), 0)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the compile of one skill writes that skill alone", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-cli-"))
  try {
    const skills = join(folder, "skills")
    const io = collector()
    assert.equal(runRizzler(["compile", DECK, "--skills", skills, "--skill", "use-tracehound"], io.io), 0)
    assert.equal(existsSync(join(skills, "use-tracehound", "SKILL.md")), true)
    assert.equal(existsSync(join(folder, "rizzplay")), false)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the command line refuses a skill that the deck does not compile", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-cli-"))
  try {
    const io = collector()
    assert.equal(runRizzler(["compile", DECK, "--skills", join(folder, "skills"), "--skill", "nope"], io.io), 2)
    assert.match(io.err.join("\n"), /the skill "nope" is not one of the skills that the deck/)
    assert.match(io.err.join("\n"), /use-tracehound/)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("WF-RZL-01: the command line validates the deck and names the problems of a broken one", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-cli-"))
  try {
    const deck = join(folder, "rizzdeck")
    mkdirSync(deck, { recursive: true })
    const io = collector()
    assert.equal(runRizzler(["validate", DECK], io.io), 0)
    assert.match(io.out.join("\n"), /holds together/)

    writeFileSync(join(deck, "rizzdeck.json"), JSON.stringify({ schemaVersion: 1, tool: "broken" }))
    const broken = collector()
    assert.equal(runRizzler(["validate", deck], broken.io), 1)
    assert.match(broken.err.join("\n"), /REFUSED/)
    assert.match(broken.err.join("\n"), /the version of the rizzdeck is not a text/)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the command line installs, checks and removes the skills of the deck", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-cli-"))
  try {
    withRegistry(() => {
      const target = join(folder, "skills")
      const installed = collector()
      assert.equal(runRizzler(["install", DECK, "--target", target], installed.io), 0)
      assert.equal(existsSync(join(target, "use-tracehound", "SKILL.md")), true)

      const checked = collector()
      assert.equal(runRizzler(["check", DECK, "--target", target], checked.io), 0)
      assert.match(checked.out.join("\n"), /in step/)

      const removed = collector()
      assert.equal(runRizzler(["remove", DECK, "--target", target], removed.io), 0)
      assert.equal(existsSync(join(target, "use-tracehound", "SKILL.md")), false)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the command line keeps the record of the files it wrote in the registry of the tools", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-cli-"))
  try {
    withRegistry(() => {
      const target = join(folder, "skills")
      const file = join(target, "use-tracehound", "SKILL.md")
      runRizzler(["install", DECK, "--target", target], collector().io)

      const registry = JSON.parse(
        readFileSync(process.env["CMONIQ_TOOLS_FILE"]!, "utf8"),
      ) as { tools: Record<string, { nativeSkills: string[] }> }
      assert.deepEqual(registry.tools["tracehound"]?.nativeSkills, [file])

      runRizzler(["remove", DECK, "--target", target], collector().io)
      const after = JSON.parse(
        readFileSync(process.env["CMONIQ_TOOLS_FILE"]!, "utf8"),
      ) as { tools: Record<string, { nativeSkills: string[] }> }
      assert.deepEqual(after.tools["tracehound"]?.nativeSkills, [])
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the command line writes nothing when the install is a dry run and says what it would write", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-cli-"))
  try {
    withRegistry(() => {
      const target = join(folder, "skills")
      const io = collector()
      assert.equal(runRizzler(["install", DECK, "--target", target, "--dry-run"], io.io), 0)
      const report = io.out.join("\n")
      assert.match(report, /the skills of the deck .*: 1 to write, 0 in step, 0 kept, 0 to remove\./)
      assert.match(report, /would write: .*use-tracehound\/SKILL\.md/)
      assert.doesNotMatch(report, /^\s*written: /m)
      assert.equal(existsSync(join(target, "use-tracehound", "SKILL.md")), false)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the command line refuses the install without a target", () => {
  const io = collector()
  assert.equal(runRizzler(["install", DECK], io.io), 2)
  assert.match(io.err.join("\n"), /needs at least one --target/)
})

test("the compile of the command line writes into the layout of the family", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-cli-"))
  const before = process.cwd()
  try {
    process.chdir(folder)
    const io = collector()
    assert.equal(runRizzler(["compile", DECK], io.io), 0)
    assert.equal(existsSync(join(folder, "skills", "use-tracehound", "SKILL.md")), true)
    assert.equal(existsSync(join(folder, "rizzplay", "tracehound.json")), true)
  } finally {
    process.chdir(before)
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the parsing of the command line names the command, the words and the options", () => {
  const parsed = parseRizzlerArgs(["compile", DECK, "--skills", "skills", "--check"])
  assert.ok("command" in parsed)
  assert.equal(parsed.command, "compile")
  assert.deepEqual(parsed.positional, [DECK])
  assert.deepEqual(parsed.values["skills"], ["skills"])
  assert.equal(parsed.switches.has("check"), true)
})

test("the result of the command line as JSON holds the report", () => {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-cli-"))
  try {
    withRegistry(() => {
      const target = join(folder, "skills")
      const io = collector()
      assert.equal(runRizzler(["check", DECK, "--target", target, "--json"], io.io), 1)
      const report = JSON.parse(io.out.join("\n")) as { upToDate: boolean; missing: string[] }
      assert.equal(report.upToDate, false)
      assert.equal(report.missing.length, 1)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the command of the package runs the command line of the compiler", () => {
  const result = spawnSync(process.execPath, [resolve(dirname(fileURLToPath(import.meta.url)), "..", "src", "cli.js"), "--help"], {
    encoding: "utf8",
  })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /Usage: rizzler <command> \[options\]/)
})
