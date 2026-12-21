/**
 * The hash of the inputs of a compilation.
 *
 * The hash tells whether the rizzplay of a tool is still in step with its deck and with the
 * config of the machine: a file whose hash still holds is not compiled again.
 */
import { createHash } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import { join, relative, sep } from "node:path"
import { canonicalJson } from "./canonical-json.js"

/** The null byte that separates the parts of the hash input: a path cannot hold one. */
const NULL_BYTE_DELIMITER = "\0"

/**
 * Every file of a deck folder, by its path relative to the folder.
 *
 * The paths are sorted, so that the hash of a deck does not depend on the order the file system
 * hands the files in.
 */
function deckFiles(folder: string): Array<{ readonly name: string; readonly bytes: Buffer }> {
  const files: Array<{ name: string; bytes: Buffer }> = []
  /** Collects the files of the folder and of every folder under it into the list of the files. */
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(path)
        continue
      }
      if (!entry.isFile()) continue
      files.push({ name: relative(folder, path).split(sep).join("/"), bytes: readFileSync(path) })
    }
  }
  walk(folder)
  files.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  return files
}

/**
 * The hash of the inputs of a compilation: the files of the deck folder, the config files, the
 * tools of the machine with their enabled flag only and the config that the tool brings.
 *
 * The flag is the only part of the registry a prompt may read, so a tool that changes its
 * version does not recompile the prompts of every other tool, and the config that the tool
 * brings is an input of the compilation that no file of the machine holds, so a compilation
 * that does not see it would go stale unnoticed.
 */
export function inputHashOf(
  deckFolder: string,
  configFiles: readonly string[],
  tools: Record<string, unknown>,
  config?: Record<string, unknown>,
): string {
  const hash = createHash("sha256")
  for (const file of deckFiles(deckFolder)) {
    hash.update(file.name)
    hash.update(NULL_BYTE_DELIMITER)
    hash.update(file.bytes)
    hash.update(NULL_BYTE_DELIMITER)
  }
  for (const path of configFiles) {
    hash.update(path)
    hash.update(NULL_BYTE_DELIMITER)
    hash.update(readFileSync(path))
    hash.update(NULL_BYTE_DELIMITER)
  }
  hash.update(JSON.stringify(tools))
  if (config !== undefined) {
    hash.update(NULL_BYTE_DELIMITER)
    hash.update(canonicalJson(config))
  }
  return hash.digest("hex")
}
