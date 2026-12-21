/**
 * The Markdown of a compiled skill.
 *
 * The emphasis of a slice is a block: a prefix and a callout frame the whole block, never a
 * word inside a sentence, and the callout is the Markdown callout every IDE reads the same
 * way.
 */
import type { RizzdeckCallout, RizzdeckEmphasis } from "./types.js"

/** The names of the callouts in Markdown. */
const CALLOUT_NAMES: Record<RizzdeckCallout, string> = {
  important: "IMPORTANT",
  warning: "WARNING",
  note: "NOTE",
}

/**
 * Render a block of text as a callout.
 *
 * The callout keeps the paragraphs of the text: a blank line inside the text stays a blank
 * line inside the callout.
 */
export function renderCallout(kind: RizzdeckCallout, text: string): string {
  const body = text
    .split("\n")
    .map((line) => (line.length === 0 ? ">" : `> ${line}`))
    .join("\n")
  return `> [!${CALLOUT_NAMES[kind]}]\n>\n${body}`
}

/**
 * Apply the emphasis of a slice to its text.
 *
 * The prefix is a block of its own so that the text of the slice keeps its sentences whole,
 * and the callout frames that block, the prefix included, because the callout says what the
 * block is about.
 */
export function applyEmphasis(text: string, emphasis: RizzdeckEmphasis | undefined): string {
  if (emphasis === undefined) return text
  const prefix = emphasis.prefix
  const body = prefix !== undefined && prefix.length > 0 ? `${prefix}\n\n${text}` : text
  if (emphasis.callout === undefined) return body
  return renderCallout(emphasis.callout, body)
}

/** The heading of a section that names none: the id of the section, written as a heading. */
export function headingOfSection(id: string, heading: string | undefined): string {
  if (heading !== undefined && heading.length > 0) return heading
  const words = id.replace(/[-_]+/g, " ").trim()
  return words.length === 0 ? id : `${words.charAt(0).toUpperCase()}${words.slice(1)}`
}
