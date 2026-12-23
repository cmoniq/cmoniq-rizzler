/**
 * Symlinked IDE skill directories: canonical path matching across install, sync, check, and deck APIs.
 *
 * Mirrors real workstation setups where `~/.config/opencode` is a symlink into a repository checkout
 * and `cmoniq-tools.json` recorded earlier `nativeSkills` entries through the symlink path while
 * `skillAreaDir("opencode", env)` returns the resolved realpath.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { test } from "node:test"
import assert from "node:assert/strict"
import { skillAreaDir } from "@cmoniq/cmoniq-ide-adapter"
import { checkDeckSkills, installDeckSkills, removeDeckSkills } from "../src/skill-install.js"
import { canonicalizePath, ideOfSkillFile, isInside } from "../src/skill-files.js"
import { checkToolSkills } from "../src/tool-check.js"
import { installToolSkills } from "../src/tool-install.js"
import { syncToolSkills } from "../src/tool-sync.js"
import { loadRizzdeck } from "../src/load-rizzdeck.js"
import {
  installPlugin,
  machine,
  readRegistry,
  skillFiles,
  writeDeck,
  writeRegistry,
} from "./tool-fixture.js"

/**
 * Set up OpenCode behind a symlink: `$XDG_CONFIG_HOME/opencode -> <dir>/repo-opencode`.
 *
 * Returns both the symlinked skills path (as an older registry entry might record) and the
 * realpath that `skillAreaDir("opencode", env)` resolves to.
 */
function setupSymlinkedOpenCode(dir: string, env: NodeJS.ProcessEnv): {
  readonly symlinkSkillsDir: string
  readonly realSkillsDir: string
  readonly env: NodeJS.ProcessEnv
} {
  const realOpenCode = join(dir, "repo-opencode")
  mkdirSync(join(realOpenCode, "plugins"), { recursive: true })
  mkdirSync(join(realOpenCode, "skills"), { recursive: true })
  const linkOpenCode = join(env["XDG_CONFIG_HOME"]!, "opencode")
  symlinkSync(realOpenCode, linkOpenCode, "dir")
  const envWithRealOpenCode: NodeJS.ProcessEnv = { ...env, OPENCODE_CONFIG_DIR: realOpenCode }
  const symlinkSkillsDir = join(linkOpenCode, "skills")
  const realSkillsDir = skillAreaDir("opencode", envWithRealOpenCode)
  assert.notEqual(symlinkSkillsDir, realSkillsDir, "fixture must exercise distinct symlink and real paths")
  return {
    symlinkSkillsDir,
    realSkillsDir,
    env: envWithRealOpenCode,
  }
}

test("isInside and ideOfSkillFile match symlinked paths in both directions and after deletion, rejecting sibling prefixes", () => {
  const { env: baseEnv, dir } = machine()
  try {
    const { symlinkSkillsDir, realSkillsDir, env } = setupSymlinkedOpenCode(dir, baseEnv)
    const viaSymlink = join(symlinkSkillsDir, "use-demo", "SKILL.md")
    const viaReal = join(realSkillsDir, "use-demo", "SKILL.md")
    mkdirSync(dirname(viaSymlink), { recursive: true })
    writeFileSync(viaSymlink, "# demo\n", "utf8")

    assert.equal(isInside(viaSymlink, realSkillsDir), true, "existing symlink path is inside realpath skillsDir")
    assert.equal(isInside(viaReal, symlinkSkillsDir), true, "existing realpath is inside symlink skillsDir")
    assert.equal(ideOfSkillFile(viaSymlink, env), "opencode")
    assert.equal(ideOfSkillFile(viaReal, baseEnv), "opencode")

    // After the file and its folder are already deleted, the symlinked parent still resolves inside realSkillsDir.
    rmSync(dirname(viaSymlink), { recursive: true, force: true })
    assert.equal(isInside(viaSymlink, realSkillsDir), true, "missing file under symlinked parent is still inside realpath skillsDir")
    assert.equal(isInside(viaReal, symlinkSkillsDir), true, "missing file under real parent is still inside symlink skillsDir")
    assert.equal(ideOfSkillFile(viaSymlink, env), "opencode")

    // Sibling prefix must never match.
    const sibling = join(dirname(realSkillsDir), "skills-other", "use-demo", "SKILL.md")
    assert.equal(isInside(sibling, realSkillsDir), false, "sibling directory sharing prefix is outside skillsDir")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("installToolSkills cleans symlink-recorded nativeSkills when rizzstructions delivers and leaves developer skills untouched", () => {
  const { env: baseEnv, dir } = machine()
  try {
    const deckFolder = join(dir, "demo-deck")
    writeDeck(deckFolder, "demo")
    const { symlinkSkillsDir, realSkillsDir, env } = setupSymlinkedOpenCode(dir, baseEnv)
    installPlugin("opencode", env)

    // Two previously generated skills recorded via symlink paths.
    const recA = join(symlinkSkillsDir, "use-demo", "SKILL.md")
    const recB = join(symlinkSkillsDir, "use-demo-notes", "SKILL.md")
    mkdirSync(dirname(recA), { recursive: true })
    mkdirSync(dirname(recB), { recursive: true })
    writeFileSync(recA, "# old generated skill A\n", "utf8")
    writeFileSync(recB, "# old generated skill B\n", "utf8")

    // An unrecorded developer skill in the same symlinked skills folder.
    const devSkill = join(realSkillsDir, "my-custom-skill", "SKILL.md")
    mkdirSync(dirname(devSkill), { recursive: true })
    const devContent = "# My custom skill\n"
    writeFileSync(devSkill, devContent, "utf8")

    writeRegistry(env, {
      rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
      demo: {
        governedBy: "rizzstructions",
        rizzdeck: deckFolder,
        nativeSkills: [recA, recB],
      },
    })

    const report = installToolSkills({ tool: "demo", env })

    assert.equal(existsSync(recA), false, "symlink-recorded skill A removed from disk")
    assert.equal(existsSync(recB), false, "symlink-recorded skill B removed from disk")
    assert.equal(report.removed.length, 2)
    assert.equal(readFileSync(devSkill, "utf8"), devContent, "unrecorded developer skill stays untouched")

    const entry = readRegistry(env).tools["demo"]!
    assert.deepEqual(entry["nativeSkills"], [], "stale symlink nativeSkills cleared from registry")

    const check = checkToolSkills({ tool: "demo", env })
    assert.equal(check.upToDate, true)
    assert.deepEqual(check.leftOver, [])
    assert.deepEqual(check.recordedMissing, [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("installToolSkills clears already-deleted symlink-recorded nativeSkills when rizzstructions delivers", () => {
  const { env: baseEnv, dir } = machine()
  try {
    const deckFolder = join(dir, "demo-deck")
    writeDeck(deckFolder, "demo")
    const { symlinkSkillsDir, env } = setupSymlinkedOpenCode(dir, baseEnv)
    installPlugin("opencode", env)

    // File was already deleted on disk, leaving only the symlink path in cmoniq-tools.json.
    const goneViaSymlink = join(symlinkSkillsDir, "use-demo", "SKILL.md")
    writeRegistry(env, {
      rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
      demo: {
        governedBy: "rizzstructions",
        rizzdeck: deckFolder,
        nativeSkills: [goneViaSymlink],
      },
    })

    installToolSkills({ tool: "demo", env })

    const entry = readRegistry(env).tools["demo"]!
    assert.deepEqual(entry["nativeSkills"], [], "missing symlink nativeSkills entry cleared from registry")
    const check = checkToolSkills({ tool: "demo", env })
    assert.equal(check.upToDate, true)
    assert.deepEqual(check.recordedMissing, [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("standalone installToolSkills updates symlink-recorded active skills, removes stale ones, and preserves unrecorded developer skills", () => {
  const { env: baseEnv, dir } = machine()
  try {
    const deckFolder = join(dir, "demo-deck")
    writeDeck(deckFolder, "demo")
    const { symlinkSkillsDir, realSkillsDir, env } = setupSymlinkedOpenCode(dir, baseEnv)

    // Active skill recorded via symlink (with older content to prove it gets updated, not deleted as stale).
    const activeViaSymlink = join(symlinkSkillsDir, "use-demo", "SKILL.md")
    mkdirSync(dirname(activeViaSymlink), { recursive: true })
    writeFileSync(activeViaSymlink, "# outdated generated skill\n", "utf8")

    // Retired skill recorded via symlink (no longer in the deck).
    const staleViaSymlink = join(symlinkSkillsDir, "retired-skill", "SKILL.md")
    mkdirSync(dirname(staleViaSymlink), { recursive: true })
    writeFileSync(staleViaSymlink, "# retired generated skill\n", "utf8")

    // Unrecorded developer skill sharing a deck skill folder name (`use-demo-notes`).
    const devCollision = join(realSkillsDir, "use-demo-notes", "SKILL.md")
    mkdirSync(dirname(devCollision), { recursive: true })
    const devText = "# Developer-owned use-demo-notes\n"
    writeFileSync(devCollision, devText, "utf8")

    writeRegistry(env, {
      demo: {
        governedBy: "self",
        rizzdeck: deckFolder,
        nativeSkills: [activeViaSymlink, staleViaSymlink],
      },
    })

    const report = installToolSkills({ tool: "demo", env })

    assert.equal(existsSync(join(realSkillsDir, "use-demo", "SKILL.md")), true, "active skill must remain on disk")
    assert.ok(readFileSync(join(realSkillsDir, "use-demo", "SKILL.md"), "utf8").includes("The demo tool."))
    assert.equal(existsSync(staleViaSymlink), false, "retired symlink-recorded skill must be removed")
    assert.equal(readFileSync(devCollision, "utf8"), devText, "unrecorded developer skill with colliding name stays untouched")
    assert.ok(report.kept.includes(devCollision))

    // Registry converges to the canonical path for the active skill only (no stale or duplicate symlink alias).
    const entry = readRegistry(env).tools["demo"]!
    assert.deepEqual(entry["nativeSkills"], [join(realSkillsDir, "use-demo", "SKILL.md")])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("syncToolSkills removes symlink-recorded skills when rizzstructions plugin is installed and keeps developer skills", () => {
  const { env: baseEnv, dir } = machine()
  try {
    const deckFolder = join(dir, "demo-deck")
    writeDeck(deckFolder, "demo")
    const { symlinkSkillsDir, realSkillsDir, env } = setupSymlinkedOpenCode(dir, baseEnv)
    installPlugin("opencode", env)

    const rec = join(symlinkSkillsDir, "use-demo", "SKILL.md")
    mkdirSync(dirname(rec), { recursive: true })
    writeFileSync(rec, "# old generated skill\n", "utf8")

    const devSkill = join(realSkillsDir, "my-dev-skill", "SKILL.md")
    mkdirSync(dirname(devSkill), { recursive: true })
    writeFileSync(devSkill, "# Mine\n", "utf8")

    writeRegistry(env, {
      rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
      demo: {
        governedBy: "rizzstructions",
        rizzdeck: deckFolder,
        nativeSkills: [rec],
      },
    })

    const report = syncToolSkills({ tool: "demo", env })

    assert.equal(existsSync(rec), false)
    assert.equal(report.removed.length, 1)
    assert.equal(readFileSync(devSkill, "utf8"), "# Mine\n")
    assert.deepEqual(readRegistry(env).tools["demo"]!["nativeSkills"], [])
    assert.equal(checkToolSkills({ tool: "demo", env }).upToDate, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("checkToolSkills deduplicates symlinked leftOver files and does not flag symlink-recorded active skills as stale", () => {
  const { env: baseEnv, dir } = machine()
  try {
    const deckFolder = join(dir, "demo-deck")
    writeDeck(deckFolder, "demo")
    const { symlinkSkillsDir, realSkillsDir, env } = setupSymlinkedOpenCode(dir, baseEnv)

    // Case 1: delivered mode — file recorded via symlink must appear once in leftOver, not twice.
    installPlugin("opencode", env)
    const recA = join(symlinkSkillsDir, "use-demo", "SKILL.md")
    mkdirSync(dirname(recA), { recursive: true })
    writeFileSync(recA, "# leftover\n", "utf8")
    writeRegistry(env, {
      rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
      demo: {
        governedBy: "rizzstructions",
        rizzdeck: deckFolder,
        nativeSkills: [recA],
      },
    })

    const deliveredCheck = checkToolSkills({ tool: "demo", env })
    assert.equal(deliveredCheck.leftOver.length, 1, "leftOver must not list the same physical file twice")
    assert.equal(deliveredCheck.leftOver[0], join(realSkillsDir, "use-demo", "SKILL.md"))

    // Case 2: standalone mode — active skill recorded via symlink is not stale; retired skill recorded via symlink is stale.
    const recB = join(symlinkSkillsDir, "use-demo-notes", "SKILL.md")
    const retired = join(symlinkSkillsDir, "retired-skill", "SKILL.md")
    mkdirSync(dirname(recB), { recursive: true })
    mkdirSync(dirname(retired), { recursive: true })
    writeFileSync(recB, "# old\n", "utf8")
    writeFileSync(retired, "# retired\n", "utf8")
    writeRegistry(env, {
      demo: {
        governedBy: "self",
        rizzdeck: deckFolder,
        nativeSkills: [recA, recB, retired],
      },
    })

    const standaloneCheck = checkToolSkills({ tool: "demo", env })
    assert.deepEqual(standaloneCheck.stale, [retired])
    assert.equal(skillFiles("opencode", env).length, 3)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("deck-level skill-install APIs match symlink-recorded paths against realpath target directories", () => {
  const { env: baseEnv, dir } = machine()
  try {
    const deckFolder = join(dir, "demo-deck")
    writeDeck(deckFolder, "demo")
    const deck = loadRizzdeck(deckFolder)
    const { symlinkSkillsDir, realSkillsDir } = setupSymlinkedOpenCode(dir, baseEnv)

    const activeViaSymlink = join(symlinkSkillsDir, "use-demo", "SKILL.md")
    const retiredViaSymlink = join(symlinkSkillsDir, "retired-skill", "SKILL.md")
    mkdirSync(dirname(activeViaSymlink), { recursive: true })
    mkdirSync(dirname(retiredViaSymlink), { recursive: true })
    writeFileSync(activeViaSymlink, "# outdated\n", "utf8")
    writeFileSync(retiredViaSymlink, "# retired\n", "utf8")

    const target = { id: "opencode", dir: realSkillsDir }
    const checkBefore = checkDeckSkills({
      deck,
      targets: [target],
      recorded: [activeViaSymlink, retiredViaSymlink],
    })
    assert.deepEqual(checkBefore.outdated, [join(realSkillsDir, "use-demo", "SKILL.md")])
    assert.deepEqual(checkBefore.stale, [retiredViaSymlink])

    const install = installDeckSkills({
      deck,
      targets: [target],
      recorded: [activeViaSymlink, retiredViaSymlink],
    })
    assert.equal(existsSync(join(realSkillsDir, "use-demo", "SKILL.md")), true)
    assert.equal(existsSync(retiredViaSymlink), false)
    assert.deepEqual(install.removed, [retiredViaSymlink])

    const removal = removeDeckSkills({
      deck,
      targets: [target],
      recorded: [activeViaSymlink],
    })
    assert.deepEqual(removal.removed, [activeViaSymlink])
    assert.equal(existsSync(join(realSkillsDir, "use-demo", "SKILL.md")), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("reverse direction (realpath recorded, symlink skillsDir), dryRun immutability, empty paths, and broken symlinks", () => {
  const { env: baseEnv, dir } = machine()
  try {
    const deckFolder = join(dir, "demo-deck")
    writeDeck(deckFolder, "demo")
    const { symlinkSkillsDir, realSkillsDir } = setupSymlinkedOpenCode(dir, baseEnv)
    // baseEnv keeps OPENCODE_CONFIG_DIR pointing at the symlink path ($XDG_CONFIG_HOME/opencode).
    assert.equal(skillAreaDir("opencode", baseEnv), symlinkSkillsDir)
    installPlugin("opencode", baseEnv)

    // Registry holds the realpath while this shell resolves OpenCode via the symlink path.
    const recordedReal = join(realSkillsDir, "use-demo", "SKILL.md")
    mkdirSync(dirname(recordedReal), { recursive: true })
    writeFileSync(recordedReal, "# old generated skill\n", "utf8")
    writeRegistry(baseEnv, {
      rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" },
      demo: {
        governedBy: "rizzstructions",
        rizzdeck: deckFolder,
        nativeSkills: [recordedReal],
      },
    })

    // dryRun must report the removal without touching disk or the registry.
    const dryReport = installToolSkills({ tool: "demo", env: baseEnv, dryRun: true })
    assert.deepEqual(dryReport.removed, [recordedReal])
    assert.equal(existsSync(recordedReal), true, "dryRun must not delete files")
    assert.deepEqual(readRegistry(baseEnv).tools["demo"]!["nativeSkills"], [recordedReal], "dryRun must not mutate registry")

    // Live run removes the file and clears the realpath entry from nativeSkills.
    const liveReport = installToolSkills({ tool: "demo", env: baseEnv })
    assert.deepEqual(liveReport.removed, [recordedReal])
    assert.equal(existsSync(recordedReal), false)
    assert.deepEqual(readRegistry(baseEnv).tools["demo"]!["nativeSkills"], [])
    assert.equal(checkToolSkills({ tool: "demo", env: baseEnv }).upToDate, true)

    // Empty paths and broken symlinks must never throw or falsely match skillsDir.
    assert.equal(canonicalizePath(""), "")
    assert.equal(isInside("", realSkillsDir), false)
    const brokenLink = join(dir, "broken-link")
    symlinkSync(join(dir, "does-not-exist"), brokenLink, "dir")
    assert.equal(isInside(join(brokenLink, "use-demo", "SKILL.md"), realSkillsDir), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
