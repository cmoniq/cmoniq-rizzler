/**
 * Identification and partitioning of leftover skill files in IDEs served by rizzstructions.
 *
 * When rizzstructions delivers a tool's skills to an IDE, stale skill files compiled by an earlier
 * rizzdeck installation may remain on disk even when `nativeSkills` in `cmoniq-tools.json` does
 * not list them (e.g. upgrades from pre-registry installs). Rizzler removes recorded files and
 * untracked rizzdeck-generated copies while preserving developer-authored skills with the same
 * folder name.
 */
import { existsSync } from "node:fs"
import { join } from "node:path"
import { canonicalizePath, readText } from "./skill-files.js"
import type { Rizzdeck, RizzdeckSkill } from "./types.js"

/** Frontmatter keys emitted by `compile-standalone-skills.ts` (`renderFrontMatter`). */
const GENERATED_FRONTMATTER_KEYS = new Set(["name", "description", "license"])

/** Parse a JSON-quoted YAML scalar value (e.g. `"use-rattorney"`). */
function parseJsonStringValue(raw: string): string | undefined {
  const trimmed = raw.trim()
  if (!trimmed.startsWith('"') || !trimmed.endsWith('"')) return undefined
  try {
    const parsed: unknown = JSON.parse(trimmed)
    return typeof parsed === "string" ? parsed : undefined
  } catch {
    return undefined
  }
}

/**
 * Whether `content` has the exact structure emitted by rizzler's standalone skill compiler
 * for `skill`: YAML frontmatter with JSON-quoted `name: "<skill.id>"` and `description: "..."`
 * (plus optional JSON-quoted `license: "..."`, and no other frontmatter keys) followed by a
 * Markdown H1 heading (`# ...`).
 */
export function isRizzdeckGeneratedSkillFile(content: string, skill: RizzdeckSkill): boolean {
  const normalized = content.replace(/\r\n/g, "\n")
  if (!normalized.startsWith("---\n")) return false
  const endMarker = normalized.indexOf("\n---\n", 4)
  if (endMarker < 0) return false
  const frontmatter = normalized.slice(4, endMarker).split("\n")
  const fields = new Map<string, string>()
  for (const line of frontmatter) {
    if (line.trim().length === 0) continue
    const sep = line.indexOf(":")
    if (sep <= 0) return false
    const key = line.slice(0, sep).trim()
    if (!GENERATED_FRONTMATTER_KEYS.has(key) || fields.has(key)) return false
    const value = parseJsonStringValue(line.slice(sep + 1))
    if (value === undefined) return false
    fields.set(key, value)
  }
  if (fields.get("name") !== skill.id) return false
  if ((fields.get("description") ?? "").trim().length === 0) return false
  const body = normalized.slice(endMarker + "\n---\n".length).trimStart()
  return body.startsWith("# ")
}

/** Partition existing skill files in a rizzstructions-served IDE into auto-removable vs manual. */
export interface DeliveredLeftOverPartition {
  /** Existing files that `init`/`update` may safely remove (recorded or rizzdeck-generated). */
  readonly removable: readonly string[]
  /** Existing untracked rizzdeck-generated files not listed in `recordedHere`. */
  readonly untrackedRemovable: readonly string[]
  /** Existing untracked non-generated files preserved for the developer. */
  readonly manual: readonly string[]
  /** All existing leftover paths in stable deck-first then recorded order, canonical-deduped. */
  readonly all: readonly string[]
}

/**
 * Inspect a rizzstructions-served IDE's skill folder for leftover skill files of `deck`.
 *
 * Files listed in `recordedHere` are always removable. Untracked files matching a skill ID of
 * `deck` are removable only when `isRizzdeckGeneratedSkillFile` holds; any other file is kept
 * in `manual` so developer-authored skills are never deleted.
 */
export function partitionDeliveredLeftOver(
  deck: Rizzdeck,
  skillsDir: string,
  recordedHere: readonly string[],
): DeliveredLeftOverPartition {
  const recordedCanonical = new Set(recordedHere.map((path) => canonicalizePath(path)))
  const seen = new Set<string>()
  const all: string[] = []
  const removable: string[] = []
  const untrackedRemovable: string[] = []
  const manual: string[] = []

  const addCandidate = (path: string, skill?: RizzdeckSkill): void => {
    if (!existsSync(path)) return
    const canon = canonicalizePath(path)
    if (seen.has(canon)) return
    seen.add(canon)
    all.push(path)
    if (recordedCanonical.has(canon)) {
      removable.push(path)
      return
    }
    const content = skill === undefined ? undefined : readText(path)
    if (skill !== undefined && content !== undefined && isRizzdeckGeneratedSkillFile(content, skill)) {
      removable.push(path)
      untrackedRemovable.push(path)
    } else {
      manual.push(path)
    }
  }

  for (const skill of deck.skills) {
    addCandidate(join(skillsDir, skill.id, "SKILL.md"), skill)
  }
  for (const path of recordedHere) {
    addCandidate(path)
  }
  return { removable, untrackedRemovable, manual, all }
}
