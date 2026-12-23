/**
 * The installation of the skills of a rizzdeck: the API every cmoniq tool shares.
 *
 * A tool that delivers its own skills compiles its rizzdeck and writes one `SKILL.md` per skill
 * into the skill folder of every IDE of the machine. The library knows nothing of an IDE: the
 * caller names the folders it writes into, and this API installs the skills of the deck there,
 * checks them against the deck and removes them again.
 *
 * The API touches the files of the tool and nothing else: the files it recorded and the files
 * that are not there yet. A skill of the developer that has the same folder name as a skill of
 * the tool is never written, never checked and never removed.
 */
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { compileStandaloneSkills } from "./compile-standalone-skills.js"
import type { RizzdeckContext } from "./context.js"
import { canonicalizePath, isInside, readText } from "./skill-files.js"
import type { Rizzdeck } from "./types.js"

/** One place where the skills of a deck are installed: the skill folder of an IDE. */
export interface SkillTarget {
  /** The name of the place: the IDE of the machine, or whatever the caller calls it. */
  readonly id: string
  /** The folder that holds one folder per skill. */
  readonly dir: string
}

/** One file of a skill, with the place it belongs in. */
export interface PlannedSkillFile {
  /** The name of the target the file belongs in. */
  readonly target: string
  /** The id of the skill the file carries. */
  readonly skillId: string
  /** The path of the file on the machine. */
  readonly path: string
  /** The text of the file: the front matter and the body. */
  readonly content: string
}

/** Everything an installation of the skills of a deck reads. */
export interface SkillInstallInput {
  /** The deck the skills are compiled from. */
  readonly deck: Rizzdeck
  /** The context the deck is compiled against; without one the deck is compiled alone. */
  readonly context?: RizzdeckContext
  /** The folders the skills are written into. */
  readonly targets: readonly SkillTarget[]
  /** The files rizzler wrote for the tool before: the record of the tool. */
  readonly recorded?: readonly string[]
  /** Write nothing; the report still says what would happen. */
  readonly dryRun?: boolean
}

/** What an installation of the skills of a deck did. */
export interface SkillInstallReport {
  /** The ids of the skills the deck compiles into files. */
  readonly skills: readonly string[]
  /** The files that were written. */
  readonly written: readonly string[]
  /** The files that were already there with the same text. */
  readonly unchanged: readonly string[]
  /** The files that were there and that rizzler did not touch: they are not the files of rizzler. */
  readonly kept: readonly string[]
  /** The files of the skills the deck no longer compiles that were removed. */
  readonly removed: readonly string[]
}

/** What a check of the installed skills of a deck found. */
export interface SkillCheckReport {
  /** Whether the skill folders hold the skills of the deck, with the text the deck compiles. */
  readonly upToDate: boolean
  /** The ids of the skills the deck compiles into files. */
  readonly skills: readonly string[]
  /** The files the deck compiles and the machine does not hold. */
  readonly missing: readonly string[]
  /** The files rizzler wrote with another text. */
  readonly outdated: readonly string[]
  /** The files of the skills the deck no longer compiles and the machine still holds. */
  readonly stale: readonly string[]
}

/** What a removal of the skills of a deck did. */
export interface SkillRemoveReport {
  /** The ids of the skills of the deck. */
  readonly skills: readonly string[]
  /** The files that were removed. */
  readonly removed: readonly string[]
  /** The files that were not there. */
  readonly absent: readonly string[]
}

/**
 * The files the deck compiles into the targets.
 *
 * The same deck and the same context always compile to the same files, so a caller can write
 * them and find out afterwards that nothing changed.
 */
export function planSkillFiles(
  deck: Rizzdeck,
  context: RizzdeckContext | undefined,
  targets: readonly SkillTarget[],
): PlannedSkillFile[] {
  const files = compileStandaloneSkills(deck, context)
  const planned: PlannedSkillFile[] = []
  for (const target of targets) {
    for (const file of files) {
      planned.push({
        target: target.id,
        skillId: file.skillId,
        path: join(target.dir, file.path),
        content: file.content,
      })
    }
  }
  return planned
}

/** The ids of the skills of the deck. */
function skillIdsOf(deck: Rizzdeck): string[] {
  return deck.skills.map((skill) => skill.id)
}

/**
 * The files that rizzler wrote and that the deck no longer compiles.
 *
 * A skill whose condition does not hold on this machine is not compiled, so the file of a
 * former compilation is stale: it belongs to the deck and it says something that is not true
 * any more. Only the files of the record are stale: a file that rizzler never wrote is not
 * rizzler's file.
 */
function staleFiles(
  recorded: readonly string[],
  targets: readonly SkillTarget[],
  planned: readonly PlannedSkillFile[],
): string[] {
  const compiledCanonical = new Set(planned.map((file) => canonicalizePath(file.path)))
  const stale: string[] = []
  for (const target of targets) {
    for (const path of recorded) {
      if (!isInside(path, target.dir)) continue
      if (compiledCanonical.has(canonicalizePath(path))) continue
      if (existsSync(path)) stale.push(path)
    }
  }
  return stale
}

/**
 * Install the skills of a deck into the skill folders.
 *
 * A file that rizzler wrote before is kept in step with the deck; a file that is not there yet
 * is written; a file that rizzler never wrote is left alone, so that a skill of the developer
 * with the same folder name stays as it is. The files of the record that the deck no longer
 * compiles are removed. A dry run writes nothing and still says what would happen.
 */
export function installDeckSkills(input: SkillInstallInput): SkillInstallReport {
  const planned = planSkillFiles(input.deck, input.context, input.targets)
  const recorded = input.recorded ?? []
  const recordedCanonical = new Set(recorded.map(canonicalizePath))
  const written: string[] = []
  const unchanged: string[] = []
  const kept: string[] = []

  for (const file of planned) {
    const current = readText(file.path)
    const isRecorded = recordedCanonical.has(canonicalizePath(file.path))
    if (current === file.content) {
      if (isRecorded) unchanged.push(file.path)
      else kept.push(file.path)
      continue
    }
    if (current !== undefined && !isRecorded) {
      // The file is there and rizzler did not write it: it belongs to the developer.
      kept.push(file.path)
      continue
    }
    if (input.dryRun !== true) {
      mkdirSync(dirname(file.path), { recursive: true })
      writeFileSync(file.path, file.content, "utf8")
    }
    written.push(file.path)
  }

  const removed = removeFiles(staleFiles(recorded, input.targets, planned), input.dryRun === true)
  return {
    skills: [...new Set(planned.map((file) => file.skillId))],
    written,
    unchanged,
    kept,
    removed,
  }
}

/**
 * Check the installed skills of a deck against the deck.
 *
 * A skill is missing when the deck compiles it and the folder does not hold it, outdated when
 * rizzler wrote it with another text, and stale when rizzler wrote a skill of the deck that the
 * deck no longer compiles. A file that rizzler never wrote is not the file of the tool.
 */
export function checkDeckSkills(input: SkillInstallInput): SkillCheckReport {
  const planned = planSkillFiles(input.deck, input.context, input.targets)
  const recorded = input.recorded ?? []
  const recordedCanonical = new Set(recorded.map(canonicalizePath))
  const missing: string[] = []
  const outdated: string[] = []
  for (const file of planned) {
    const text = readText(file.path)
    if (text === undefined) missing.push(file.path)
    else if (text !== file.content && recordedCanonical.has(canonicalizePath(file.path))) outdated.push(file.path)
  }
  const stale = staleFiles(recorded, input.targets, planned)
  return {
    upToDate: missing.length === 0 && outdated.length === 0 && stale.length === 0,
    skills: [...new Set(planned.map((file) => file.skillId))],
    missing,
    outdated,
    stale,
  }
}

/**
 * Remove the installed skills of a deck from the skill folders.
 *
 * Only the files of the record are removed, and the folder of the skill is taken away when it
 * holds nothing else. A file that rizzler never wrote stays as it is. A dry run removes nothing
 * and still says what would go.
 */
export function removeDeckSkills(input: SkillInstallInput): SkillRemoveReport {
  const recorded = input.recorded ?? []
  const removed: string[] = []
  const absent: string[] = []
  for (const target of input.targets) {
    for (const path of recorded) {
      if (!isInside(path, target.dir)) continue
      if (!existsSync(path)) {
        absent.push(path)
        continue
      }
      if (input.dryRun !== true) removeFiles([path], false)
      removed.push(path)
    }
  }
  return { skills: skillIdsOf(input.deck), removed, absent }
}

/** Remove the files and the folders of the skills that hold nothing else. */
function removeFiles(paths: readonly string[], dryRun: boolean): string[] {
  if (dryRun) return [...paths]
  for (const path of paths) {
    rmSync(path, { force: true })
    const folder = dirname(path)
    // The folder of the skill is taken away when it holds nothing else: a skill of another tool
    // that lives in the same folder keeps it alive.
    if (existsSync(folder) && readdirSync(folder).length === 0) rmSync(folder, { recursive: true })
  }
  return [...paths]
}
