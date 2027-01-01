import assert from "node:assert/strict"
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { test } from "node:test"
import { skillAreaDir } from "@cmoniq/cmoniq-ide-adapter"
import {
  checkToolSkills,
  formatToolSkillDrift,
  formatToolSkillDriftSummary,
  installToolSkills,
  isRizzdeckGeneratedSkillFile,
  loadRizzdeck,
  rizzplayPath,
  skillDriftRemediation,
  syncToolSkills,
} from "../src/index.js"
import { installIdes, installPlugin, machine, readRegistry, writeDeck, writeRegistry } from "./tool-fixture.js"

test("isRizzdeckGeneratedSkillFile distinguishes rizzler-compiled skills from developer-authored skills", () => {
  const { dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  const skill = loadRizzdeck(deckFolder).skills[0]!

  const generated = [
    "---",
    `name: ${JSON.stringify(skill.id)}`,
    'description: "Earlier compiled version of use-demo."',
    'license: "FSL-1.1-ALv2"',
    "---",
    "",
    "# Using demo",
    "",
    "Body text.",
    "",
  ].join("\n")
  assert.equal(isRizzdeckGeneratedSkillFile(generated, skill), true)

  const developerUnquoted = "---\nname: use-demo\ndescription: Hand-written.\n---\n\nMine.\n"
  assert.equal(isRizzdeckGeneratedSkillFile(developerUnquoted, skill), false)

  const developerExtraKey = [
    "---",
    `name: ${JSON.stringify(skill.id)}`,
    'description: "Custom"',
    'author: "the developer"',
    "---",
    "",
    "# Custom",
  ].join("\n")
  assert.equal(isRizzdeckGeneratedSkillFile(developerExtraKey, skill), false)

  const wrongId = generated.replace(`name: ${JSON.stringify(skill.id)}`, 'name: "other-skill"')
  assert.equal(isRizzdeckGeneratedSkillFile(wrongId, skill), false)
})

test("installToolSkills and syncToolSkills clean untracked rizzdeck leftovers and missing nativeSkills while preserving developer files", () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  const ghostSkill = join(dir, "gone-ide", "skills", "use-demo", "SKILL.md")
  writeRegistry(env, {
    rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
    demo: { governedBy: "rizzstructions", rizzdeck: deckFolder, nativeSkills: [ghostSkill] },
  })
  installIdes(env)
  installPlugin("opencode", env)

  const opencodeSkills = skillAreaDir("opencode", env)
  const generatedLeftOver = join(opencodeSkills, "use-demo", "SKILL.md")
  const developerLeftOver = join(opencodeSkills, "use-demo-notes", "SKILL.md")
  mkdirSync(dirname(generatedLeftOver), { recursive: true })
  mkdirSync(dirname(developerLeftOver), { recursive: true })
  writeFileSync(
    generatedLeftOver,
    '---\nname: "use-demo"\ndescription: "Older generated skill."\nlicense: "FSL-1.1-ALv2"\n---\n\n# Using demo\n',
    "utf8",
  )
  const devContent = "---\nname: use-demo-notes\ndescription: Developer notes.\n---\n\nKeep me.\n"
  writeFileSync(developerLeftOver, devContent, "utf8")

  const before = checkToolSkills({ tool: "demo", env })
  assert.equal(before.upToDate, false)
  assert.deepEqual(before.leftOver, [generatedLeftOver, developerLeftOver])
  assert.deepEqual(before.manualLeftOver, [developerLeftOver])
  assert.deepEqual(before.recordedMissing, [ghostSkill])
  assert.ok(formatToolSkillDrift(before).some((d) => d.startsWith("left over ")))
  assert.ok(formatToolSkillDrift(before).some((d) => d.startsWith("recorded, missing ")))
  assert.ok(formatToolSkillDriftSummary(before).includes("2 left over"))
  assert.match(skillDriftRemediation(before, "demo init --yes"), /demo init --yes and remove or rename untracked skill file\(s\):/)

  const installed = installToolSkills({ tool: "demo", env })
  assert.ok(installed.removed.includes(generatedLeftOver))
  assert.ok(installed.kept.includes(developerLeftOver))
  assert.equal(existsSync(generatedLeftOver), false)
  assert.equal(readFileSync(developerLeftOver, "utf8"), devContent)
  assert.ok(!(readRegistry(env).tools["demo"]?.["nativeSkills"] as string[]).includes(ghostSkill))

  // After install, only the developer's manual file remains -> remediation must not loop on init --yes.
  const afterInstall = checkToolSkills({ tool: "demo", env })
  assert.equal(afterInstall.upToDate, false)
  assert.deepEqual(afterInstall.manualLeftOver, [developerLeftOver])
  const manualRemediation = skillDriftRemediation(afterInstall, "demo init --yes")
  assert.doesNotMatch(manualRemediation, /demo init --yes/)
  assert.match(manualRemediation, /use-demo-notes\/SKILL\.md/)

  // Once the developer removes their conflicting file, sync also cleans any new generated leftover cleanly.
  rmSync(developerLeftOver, { force: true })
  mkdirSync(dirname(generatedLeftOver), { recursive: true })
  writeFileSync(
    generatedLeftOver,
    '---\nname: "use-demo"\ndescription: "Older generated skill."\n---\n\n# Using demo\n',
    "utf8",
  )
  rmSync(rizzplayPath(env, "demo", "tools+cli"), { force: true })
  const synced = syncToolSkills({ tool: "demo", env })
  assert.ok(synced.removed.includes(generatedLeftOver))
  assert.equal(existsSync(generatedLeftOver), false)
  assert.equal(checkToolSkills({ tool: "demo", env }).upToDate, true)
})
