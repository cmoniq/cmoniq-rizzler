/**
 * The files a deck compiles into: the skill files and the rizzplay.
 *
 * Every file carries the command that writes it again, so that the report of a check can name
 * the command that repairs the file it names - the report tells the reader what to run, not only
 * what is wrong.
 */
import { basename, dirname, join, relative } from "node:path"
import { compileRizzplay, type Rizzplay } from "./compile-rizzplay.js"
import type { RizzdeckSkillFile } from "./compile-standalone-skills.js"
import type { RizzdeckContext } from "./context.js"
import type { Rizzdeck } from "./types.js"

/** One file of the compilation: where it goes, what it holds and the command that writes it. */
export interface CompiledFile {
  /** The path of the file. */
  readonly path: string
  /** The text of the file. */
  readonly content: string
  /** The command that writes this file again. */
  readonly write: string
}

/** Where the compilation writes: the deck as it was named and the places of the files. */
export interface CompileTargets {
  /** The deck as it was named on the command line. */
  readonly deck: string
  /** The folder of the skill files; without one the folder `skills` of the family. */
  readonly skillsDir?: string
  /** One skill of that folder, when the command names one. */
  readonly skillId?: string
  /** The file of the rizzplay; without one the file `rizzplay/<tool>.json` of the family. */
  readonly rizzplayFile?: string
}

/** An argument of a command, quoted when it holds a space. */
export function argumentOf(value: string): string {
  return /\s/.test(value) ? `"${value}"` : value
}

/** The command that writes a skill file again. */
function skillWriteCommand(deck: string, skillsDir: string, skillId: string): string {
  return `rizzler compile ${argumentOf(deck)} --skills ${argumentOf(skillsDir)} --skill ${argumentOf(skillId)}`
}

/** The command that writes the rizzplay again. */
function rizzplayWriteCommand(deck: string, rizzplayFile: string): string {
  return `rizzler compile ${argumentOf(deck)} --rizzplay ${argumentOf(rizzplayFile)}`
}

/** The source of a compiled rizzplay: the path of the deck inside the package of the tool. */
function portableSourceOf(deckSource: string): string {
  const path = relative(dirname(dirname(deckSource)), deckSource)
  return path.startsWith("..") ? basename(deckSource) : path.split(/[\\/]/).join("/")
}

/** The text of a compiled rizzplay as it is written to a file. */
export function rizzplayText(rizzplay: Rizzplay, deckSource: string): string {
  const portable = { ...rizzplay, sourceRizzdeck: portableSourceOf(deckSource) }
  return `${JSON.stringify(portable, null, 2)}\n`
}

/**
 * The files the deck compiles into: the skills and the rizzplay.
 *
 * The flags name what is written: the folder of the skill files, the one skill of that folder and
 * the file of the rizzplay. Without a flag the layout of the family is written: the folder
 * `skills` and the file `rizzplay/<tool>.json`.
 */
export function compiledFiles(
  deck: Rizzdeck,
  context: RizzdeckContext,
  skills: readonly RizzdeckSkillFile[],
  targets: CompileTargets,
): CompiledFile[] {
  const files: CompiledFile[] = []
  const skillsDir = targets.skillsDir ?? "skills"
  const writesSkills = targets.skillsDir !== undefined || targets.skillId !== undefined || targets.rizzplayFile === undefined
  const writesRizzplay = targets.rizzplayFile !== undefined || (targets.skillsDir === undefined && targets.skillId === undefined)

  if (writesSkills) {
    for (const skill of skills) {
      if (targets.skillId !== undefined && skill.skillId !== targets.skillId) continue
      files.push({
        path: join(skillsDir, skill.path),
        content: skill.content,
        write: skillWriteCommand(targets.deck, skillsDir, skill.skillId),
      })
    }
  }
  if (writesRizzplay) {
    const rizzplayFile = targets.rizzplayFile ?? join("rizzplay", `${deck.tool}.json`)
    files.push({
      path: rizzplayFile,
      content: rizzplayText(compileRizzplay(deck, context), deck.source),
      write: rizzplayWriteCommand(targets.deck, rizzplayFile),
    })
  }
  return files
}
