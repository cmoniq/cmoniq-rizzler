/**
 * The compilation of a rizzdeck into native skills of an IDE.
 *
 * The result is the payload of the `SKILL.md` files: the front matter of the skill and the
 * body that carries its sections. The same deck and the same context always compile to the
 * same payload, so that a caller can write the payload and find out that nothing changed.
 */
import type { RizzdeckContext } from "./context.js"
import { compileFallbacks, compileSkill, renderSkillBody } from "./compile-skill.js"
import { evaluateRizzdeckPredicate } from "./predicates.js"
import { validateRizzdeck } from "./validate-rizzdeck.js"
import type { Rizzdeck, RizzdeckSkill } from "./types.js"

/** One compiled skill: the file it belongs in and the text of the file. */
export interface RizzdeckSkillFile {
  readonly skillId: string
  /** The path of the file, relative to the folder of the skills. */
  readonly path: string
  /** The text of the file: the front matter and the body. */
  readonly content: string
}

/** The front matter of a skill: the name, the description and the license. */
function renderFrontMatter(skill: RizzdeckSkill, description: string): string {
  const lines = ["---", `name: ${JSON.stringify(skill.id)}`, `description: ${JSON.stringify(description)}`]
  if (skill.license !== undefined && skill.license.length > 0) lines.push(`license: ${JSON.stringify(skill.license)}`)
  lines.push("---")
  return lines.join("\n")
}

/**
 * Compile the skills of a deck into the payloads of native `SKILL.md` files.
 *
 * A skill whose condition does not hold is not compiled: it is not part of this machine.
 * The deck is validated first, so a deck that does not hold together is a refusal and not a
 * half-written skill.
 */
export function compileStandaloneSkills(deck: Rizzdeck, context: RizzdeckContext = {}): RizzdeckSkillFile[] {
  validateRizzdeck(deck)
  const conditions = deck.conditions ?? {}
  const fallbacks = compileFallbacks(deck, context)
  const files: RizzdeckSkillFile[] = []

  for (const skill of deck.skills) {
    if (skill.when !== undefined && !evaluateRizzdeckPredicate(skill.when, context, conditions)) continue
    const compiled = compileSkill(deck, skill, context, fallbacks)
    const content = `${renderFrontMatter(skill, compiled.description)}\n\n${renderSkillBody(compiled)}`
    files.push({ skillId: skill.id, path: `${skill.id}/SKILL.md`, content })
  }

  return files
}
