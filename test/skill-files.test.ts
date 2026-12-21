/**
 * The skill files of a tool on the machine.
 *
 * The tests run on a machine of its own: a temp home and a temp config.
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { test } from "node:test"
import assert from "node:assert/strict"
import { isolatedIdeEnv, skillAreaDir } from "@cmoniq/cmoniq-ide-adapter"
import { removeSkillFilesOfIdes } from "../src/skill-files.js"

/** A machine of its own: the env that names its folders. */
function machine(): { readonly env: NodeJS.ProcessEnv; readonly dir: string } {
  const dir = mkdtempSync(join(tmpdir(), "rizz-skill-files-"))
  // Every IDE of the machine lives in the folder of the test, whatever the shell pins.
  const ideEnv = isolatedIdeEnv(dir)
  const configDir = ideEnv.XDG_CONFIG_HOME
  const home = ideEnv.HOME
  mkdirSync(configDir, { recursive: true })
  mkdirSync(home, { recursive: true })
  return {
    dir,
    env: { ...process.env, ...ideEnv },
  }
}

test("the removal of the skill files of a tool takes the file of an ide and keeps the rest", () => {
  const { env, dir } = machine()
  try {
    const skillFile = join(skillAreaDir("claude-code", env), "use-demo", "SKILL.md")
    mkdirSync(dirname(skillFile), { recursive: true })
    writeFileSync(skillFile, "the skill of the tool\n", "utf8")
    const elsewhere = join(dir, "elsewhere", "SKILL.md")
    mkdirSync(dirname(elsewhere), { recursive: true })
    writeFileSync(elsewhere, "a file of the developer\n", "utf8")

    const removal = removeSkillFilesOfIdes([skillFile, elsewhere], env)

    assert.deepEqual(removal.removed, [skillFile])
    assert.deepEqual(removal.kept, [elsewhere])
    assert.equal(existsSync(skillFile), false, "the skill file of the tool is gone")
    assert.equal(existsSync(elsewhere), true, "the file of the developer stays")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
