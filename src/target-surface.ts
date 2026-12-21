/**
 * The surface of a rizzdeck: does it depend on the target the session runs in?
 *
 * A deck that names the surface or the IDE has to be compiled for every surface of the
 * machine, because the text of its skills differs from one surface to the next. A deck that
 * names neither is the same everywhere and is compiled once.
 */
import { collectPredicatePaths } from "./predicates.js"
import type { Rizzdeck, RizzdeckPredicate } from "./types.js"

/** The paths of the target that a deck may name: the surface and the IDE. */
const TARGET_PATHS = ["target.surface", "target.ide"]

/** Every predicate of a deck, the conditions of the deck included. */
function deckPredicates(deck: Rizzdeck): RizzdeckPredicate[] {
  const predicates: RizzdeckPredicate[] = []

  const add = (predicate: RizzdeckPredicate | undefined): void => {
    if (predicate !== undefined) predicates.push(predicate)
  }
  const addParts = (parts: readonly { readonly when?: RizzdeckPredicate }[] | undefined): void => {
    for (const part of parts ?? []) add(part.when)
  }

  for (const condition of Object.values(deck.conditions ?? {})) add(condition)
  for (const skill of deck.skills) {
    add(skill.when)
    addParts(skill.description.activeParts)
    add(skill.rizzplay?.priorityWhen?.when)
    addParts(skill.rizzplay?.briefParts)
    for (const section of skill.sections) {
      add(section.when)
      for (const slice of section.slices) {
        add(slice.when)
        addParts(slice.emphasis)
      }
    }
  }
  for (const reminder of deck.reminders ?? []) {
    add(reminder.when)
    add(reminder.priorityWhen?.when)
  }
  for (const instruction of deck.conditionalInstructions ?? []) {
    add(instruction.when)
    add(instruction.priorityWhen?.when)
  }
  return predicates
}

/**
 * Tell whether a rizzdeck depends on the target of the session.
 *
 * The deck depends on the target when one of its conditions reads the surface or the IDE of
 * the session: such a deck is compiled for every surface, because its text differs from one
 * surface to the next.
 */
export function rizzdeckUsesTargetSurface(deck: Rizzdeck): boolean {
  for (const predicate of deckPredicates(deck)) {
    for (const path of collectPredicatePaths(predicate)) {
      if (TARGET_PATHS.some((target) => path === target || path.startsWith(`${target}.`))) return true
    }
  }
  return false
}
