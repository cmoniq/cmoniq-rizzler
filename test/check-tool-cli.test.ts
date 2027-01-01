/**
 * The check of the installed skills of a tool by the command line.
 *
 * The check reads the machine it runs on, so every test runs on a machine of its own.
 */
import { strict as assert } from "node:assert"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { runRizzler } from "../src/cli.js"
import { collector, DECK, withMachine } from "./cli-fixture.js"

test("WF-RZL-02: the command line checks the installed skills of a tool against its deck", () => {
  withMachine((env, dir) => {
    mkdirSync(join(env["XDG_CONFIG_HOME"]!, "opencode", "plugins"), { recursive: true })
    mkdirSync(join(env["HOME"]!, ".claude", "plugins"), { recursive: true })
    writeFileSync(
      env["CMONIQ_TOOLS_FILE"]!,
      JSON.stringify({ version: 1, tools: { tracehound: { governedBy: "self", rizzdeck: DECK } } }, null, 2),
      "utf8",
    )

    const io = collector()
    assert.equal(runRizzler(["check-tool", "tracehound"], io.io), 1)
    const report = io.err.join("\n")
    assert.match(report, /opencode/)
    assert.match(report, /claude-code/)
    assert.match(report, /missing: .*use-tracehound\/SKILL\.md/)
    assert.equal(dir.length > 0, true)
  })
})

test("WF-RZL-02: the command line names the recorded skill files that are not on the machine and the way out", () => {
  withMachine((env, dir) => {
    const gone = join(dir, "gone", "use-tracehound", "SKILL.md")
    writeFileSync(
      env["CMONIQ_TOOLS_FILE"]!,
      JSON.stringify(
        { version: 1, tools: { tracehound: { governedBy: "self", rizzdeck: DECK, nativeSkills: [gone] } } },
        null,
        2,
      ),
      "utf8",
    )

    const io = collector()
    assert.equal(runRizzler(["check-tool", "tracehound"], io.io), 1)
    const report = io.err.join("\n")
    assert.match(report, /the registry records skill files of the tool that are not on the machine \(nativeSkills of "tracehound" in /)
    assert.ok(report.includes(`recorded, missing: ${gone}`), report)
    assert.match(report, /Remove these paths from the nativeSkills of the tool, or reinstall its skills/)
  })
})

test("the command line refuses the check of a tool without a name", () => {
  const io = collector()
  assert.equal(runRizzler(["check-tool"], io.io), 2)
  assert.match(io.err.join("\n"), /the command "check-tool" needs the name of the tool/)
})

test("WF-RZL-02: the check of a tool that is not registered names the registered tools and prints no usage", () => {
  withMachine((env) => {
    writeFileSync(
      env["CMONIQ_TOOLS_FILE"]!,
      JSON.stringify({ version: 1, tools: { tracehound: { governedBy: "self", rizzdeck: DECK }, bare: {} } }, null, 2),
      "utf8",
    )

    const unknown = collector()
    assert.equal(runRizzler(["check-tool", "nope"], unknown.io), 1)
    const refusal = unknown.err.join("\n")
    assert.match(refusal, /^REFUSED: .*"nope"/)
    assert.match(refusal, /is not registered in .*Registered tools: bare, tracehound\./)
    assert.doesNotMatch(refusal, /has no rizzdeck|Usage|USAGE/)

    const bare = collector()
    assert.equal(runRizzler(["check-tool", "bare"], bare.io), 1)
    assert.match(bare.err.join("\n"), /the tool "bare" has no rizzdeck/)
  })
})
