/**
 * The files of the skills of a tool on the machine.
 *
 * A skill of a tool is a file in the skill folder of an IDE. The helpers here read such a file,
 * find it in a folder and take it away again: the installation of a tool and the self-fill of a
 * tool use them, so that both handle the files of a skill the same way.
 */
import { existsSync, readFileSync, readdirSync, realpathSync, rmSync } from "node:fs"
import { basename, dirname, join, resolve, sep } from "node:path"
import { AGENTIC_IDES, skillAreaDir, type AgenticIde } from "@cmoniq/cmoniq-ide-adapter"

/** The name of the file a skill lives in. */
const SKILL_FILE_NAME = "SKILL.md"

/**
 * Canonicalize a path by resolving symlinks through its nearest existing ancestor.
 *
 * Walking up to the nearest existing ancestor ensures a recorded skill path whose file or skill
 * folder was already deleted still canonicalizes through an existing symlinked IDE config folder.
 */
export function canonicalizePath(rawPath: string): string {
  if (!rawPath) return rawPath
  let current = resolve(rawPath)
  const missingSegments: string[] = []
  while (!existsSync(current)) {
    const parent = dirname(current)
    if (parent === current) break
    missingSegments.push(basename(current))
    current = parent
  }
  let base = current
  if (existsSync(current)) {
    try {
      base = realpathSync(current)
    } catch {
      base = current
    }
  }
  return missingSegments.length === 0 ? base : join(base, ...missingSegments.reverse())
}

/**
 * The IDE whose skill folder holds the file.
 *
 * A skill of an IDE lives in a folder of its own: `<area>/<skill>/SKILL.md`. A file that lies
 * elsewhere is not the file of an IDE, whatever its name is.
 */
export function ideOfSkillFile(path: string, env: NodeJS.ProcessEnv = process.env): AgenticIde | undefined {
  if (basename(path) !== SKILL_FILE_NAME) return undefined
  const folder = dirname(dirname(canonicalizePath(path)))
  return AGENTIC_IDES.find((ide) => canonicalizePath(skillAreaDir(ide, env)) === folder)
}

/** What the removal of the skill files of a tool did. */
export interface SkillFileRemoval {
  /** The files that were removed. */
  readonly removed: readonly string[]
  /** The files that were kept: they are not the skill file of an IDE. */
  readonly kept: readonly string[]
}

/**
 * Remove the skill files of a tool that lie in the skill folder of an IDE.
 *
 * A file of a skill of an IDE goes, and the folder of the skill goes with it when the folder
 * holds nothing else. A file that lies elsewhere is not the file of an IDE: it stays and is
 * reported, so that the caller knows that the machine holds something it did not write.
 */
export function removeSkillFilesOfIdes(
  paths: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
  dryRun = false,
): SkillFileRemoval {
  const removed: string[] = []
  const kept: string[] = []
  for (const path of paths) {
    if (ideOfSkillFile(path, env) === undefined) {
      kept.push(path)
      continue
    }
    removed.push(...removeSkillFiles([path], dryRun))
  }
  return { removed, kept }
}

/** The text of a file, or nothing when the file is not there. */
export function readText(path: string): string | undefined {
  return existsSync(path) ? readFileSync(path, "utf8") : undefined
}

/** Whether a path lies in a folder, resolving symlinks on both sides. */
export function isInside(path: string, folder: string): boolean {
  const canonPath = canonicalizePath(path)
  const canonFolder = canonicalizePath(folder)
  return (
    canonPath === canonFolder ||
    canonPath.startsWith(canonFolder.endsWith(sep) ? canonFolder : `${canonFolder}${sep}`)
  )
}

/**
 * Remove the skill files and the folders of the skills that hold nothing else.
 *
 * The folder of a skill is taken away when it holds nothing else: a skill of another tool that
 * lives in the same folder keeps it alive.
 */
export function removeSkillFiles(paths: readonly string[], dryRun: boolean): string[] {
  if (dryRun) return [...paths]
  for (const path of paths) {
    rmSync(path, { force: true })
    const folder = dirname(path)
    if (existsSync(folder) && readdirSync(folder).length === 0) rmSync(folder, { recursive: true })
  }
  return [...paths]
}
