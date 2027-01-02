/**
 * Markdown parsing for explicitly declared `WORKFLOWS.md` files (SRQ-RZL-019, SRQ-RZL-002).
 *
 * Independent of `@cmoniq/cmoniq-reqcoon`: parses `WF-*` headings, step tables, `Step commands`,
 * step pointers, and recovery branches from a declared workflow specification file.
 */
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import type {
  Rizzdeck,
  RizzdeckConditionalInstruction,
  RizzdeckSlice,
  RizzdeckWorkflowConditionalInstruction,
  RizzdeckWorkflowSlice,
} from "./types.js"
import { resolveDeclaredWorkflowPath } from "./workflow-path.js"

export { resolveDeclaredWorkflowPath } from "./workflow-path.js"

const WORKFLOW_ID_PATTERN = /^WF-([A-Z0-9]+)-([0-9]{2,3})$/
const ANY_H2_RE = /^##\s+(.+)$/
const WF_HEADING_RE = /^##\s+`?([^`\s]+)`?\s*(?:—|--|-|:)\s*(.+)$/
const META_FIELD_RE = /^\s*-\s+\*\*([^*]+?):\*\*\s*(.*)$/
const SEPARATOR_ROW_RE = /^\|(?:\s*:?-{3,}:?\s*\|)+\s*$/

const UI_BREADBOARD_HEADER_PREFIXES = ["step", "place", "affordance", "ui state", "moment", "next place"] as const
const GENERAL_FLOW_HEADER_PREFIXES = ["step", "surface", "action", "state & output", "next"] as const

/** Metadata key for step commands inside a workflow section. */
export const STEP_COMMANDS_FIELD = "Step commands"

const STEP_COMMAND_ENTRY_RE = /^((?:`[^`]+`)(?:\s*,\s*`[^`]+`)*)\s*(?:->|→)\s*steps?\s+(\d+)(?:\s*[-–]\s*(\d+))?$/i
const STEP_REFERENCE_RE = /\bsteps?\s+(\d+)(?:\s*[-–]\s*(\d+))?\s+of\s+`?(WF-[A-Z0-9]+-[0-9]{2,3})\b`?/gi
const WORKFLOW_MENTION_RE = /\bWF-[A-Z0-9]+-[0-9]{2,3}\b/g

/** One parsed step row of a workflow table. */
export interface ParsedWorkflowStep {
  readonly step: string
  readonly cells: readonly string[]
}

/** One parsed semicolon-delimited group from `- **Step commands:**`. */
export interface ParsedStepCommandGroup {
  readonly commands: readonly string[]
  readonly steps: readonly string[]
}

/** One parsed `WF-*` section from a workflow Markdown file. */
export interface ParsedWorkflow {
  readonly id: string
  readonly title: string
  readonly kind: string
  readonly headers: readonly string[]
  readonly steps: readonly ParsedWorkflowStep[]
  readonly recoveryBranches: readonly string[]
  readonly stepCommandsRaw?: string
  readonly stepCommands: readonly ParsedStepCommandGroup[]
  readonly stepCommandErrors: readonly string[]
  readonly missingStepTable: boolean
}

/** All workflows parsed from one declared workflow Markdown file. */
export interface ParsedWorkflowFile {
  readonly workflows: ReadonlyMap<string, ParsedWorkflow>
  readonly order: readonly string[]
  readonly duplicateIds: readonly string[]
}

/** Step-range reference inside a workflow step or recovery branch. */
export interface WorkflowStepReference {
  readonly workflow: string
  readonly steps: readonly string[]
}

/** Type guard for a workflow-backed skill slice. */
export function isWorkflowSlice(slice: RizzdeckSlice): slice is RizzdeckWorkflowSlice {
  return "workflow" in slice && typeof slice.workflow === "string"
}

/** Type guard for a workflow-backed conditional instruction entry. */
export function isWorkflowConditionalInstruction(
  instruction: RizzdeckConditionalInstruction,
): instruction is RizzdeckWorkflowConditionalInstruction {
  return "workflow" in instruction && typeof instruction.workflow === "string"
}

function visibleLinesOutsideFences(lines: readonly string[]): string[] {
  const out: string[] = []
  let inFence = false
  for (const line of lines) {
    if (line.trimStart().startsWith("```")) {
      inFence = !inFence
      continue
    }
    if (!inFence) out.push(line)
  }
  return out
}

function parseMarkdownRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim())
}

function expandStepRange(first: string, last: string | undefined): string[] {
  const from = Number(first)
  const to = last === undefined ? from : Number(last)
  if (!Number.isInteger(from) || !Number.isInteger(to) || from <= 0 || to < from) return []
  return Array.from({ length: to - from + 1 }, (_, offset) => String(from + offset))
}

function parseStepCommands(raw: string): { readonly groups: ParsedStepCommandGroup[]; readonly errors: string[] } {
  const groups: ParsedStepCommandGroup[] = []
  const errors: string[] = []
  const parts = raw
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
  for (const entry of parts) {
    const match = STEP_COMMAND_ENTRY_RE.exec(entry)
    const steps = match ? expandStepRange(match[2]!, match[3]) : []
    if (!match || steps.length === 0) {
      errors.push(`malformed ${STEP_COMMANDS_FIELD} entry "${entry}" (expected "\`<command>\` -> steps <n>-<m>")`)
      continue
    }
    const commands = [...match[1]!.matchAll(/`([^`]+)`/g)].map((token) => token[1]!.trim().replace(/\s+/g, " "))
    if (commands.length === 0 || commands.some((command) => command.length === 0)) {
      errors.push(`malformed ${STEP_COMMANDS_FIELD} entry "${entry}" (contains an empty command)`)
      continue
    }
    groups.push({ commands, steps })
  }
  return { groups, errors }
}

function parseStepTable(
  bodyLines: readonly string[],
  kind: string,
): { readonly headers: readonly string[]; readonly steps: readonly ParsedWorkflowStep[]; readonly missing: boolean } {
  const candidateHeaderSets =
    kind === "ui"
      ? [UI_BREADBOARD_HEADER_PREFIXES]
      : kind === ""
        ? [GENERAL_FLOW_HEADER_PREFIXES, UI_BREADBOARD_HEADER_PREFIXES]
        : [GENERAL_FLOW_HEADER_PREFIXES]

  for (let idx = 0; idx < bodyLines.length; idx += 1) {
    const line = bodyLines[idx] ?? ""
    const next = bodyLines[idx + 1] ?? ""
    if (!line.trimStart().startsWith("|") || idx + 1 >= bodyLines.length || !SEPARATOR_ROW_RE.test(next.trim())) {
      continue
    }
    const rawHeaders = parseMarkdownRow(line)
    const lowerHeaders = rawHeaders.map((cell) => cell.toLowerCase())
    const matchedPrefixes = candidateHeaderSets.find(
      (prefixes) =>
        lowerHeaders.length === prefixes.length && prefixes.every((prefix, col) => (lowerHeaders[col] ?? "").startsWith(prefix)),
    )
    if (matchedPrefixes === undefined) continue

    const steps: ParsedWorkflowStep[] = []
    idx += 2
    while (idx < bodyLines.length && (bodyLines[idx] ?? "").trimStart().startsWith("|")) {
      const cells = parseMarkdownRow(bodyLines[idx]!)
      if (cells.length === matchedPrefixes.length) {
        steps.push({ step: cells[0] ?? "", cells })
      }
      idx += 1
    }
    return { headers: rawHeaders, steps, missing: steps.length === 0 }
  }
  return { headers: [], steps: [], missing: true }
}

/** Parse all `WF-<PREFIX>-NN` sections from a workflow Markdown string. */
export function parseWorkflowMarkdown(rawText: string): ParsedWorkflowFile {
  const visible = visibleLinesOutsideFences(rawText.replace(/\r\n/g, "\n").split("\n"))
  const h2Indices: number[] = []
  visible.forEach((line, idx) => {
    if (ANY_H2_RE.test(line)) h2Indices.push(idx)
  })

  const workflows = new Map<string, ParsedWorkflow>()
  const order: string[] = []
  const duplicateIds: string[] = []

  for (let i = 0; i < h2Indices.length; i += 1) {
    const startIdx = h2Indices[i]!
    const endIdx = h2Indices[i + 1] ?? visible.length
    const wfMatch = WF_HEADING_RE.exec(visible[startIdx]!)
    if (!wfMatch) continue
    const id = wfMatch[1]!.trim()
    const title = wfMatch[2]!.trim()
    if (!WORKFLOW_ID_PATTERN.test(id)) continue
    if (workflows.has(id)) {
      duplicateIds.push(id)
      continue
    }

    const bodyLines = visible.slice(startIdx + 1, endIdx)
    const meta = new Map<string, string>()
    let recoveryIdx: number | undefined
    for (let b = 0; b < bodyLines.length; b += 1) {
      const match = META_FIELD_RE.exec(bodyLines[b]!)
      if (!match) continue
      const key = match[1]!.trim()
      if (key === "Recovery & edge branches") recoveryIdx = b
      else if (!meta.has(key)) meta.set(key, match[2]!.trim())
    }

    const kind = (meta.get("Kind") ?? "").replace(/^`|`$/g, "").trim().toLowerCase()
    const recoveryBranches: string[] = []
    if (recoveryIdx !== undefined) {
      const inline = META_FIELD_RE.exec(bodyLines[recoveryIdx]!)?.[2]?.trim() ?? ""
      if (inline.length > 0) recoveryBranches.push(inline)
      for (const line of bodyLines.slice(recoveryIdx + 1)) {
        if (/^-\s+\*\*[^*]+:\*\*/.test(line)) break
        const trimmed = line.trim()
        if (trimmed.length > 0 && !trimmed.startsWith("|") && trimmed.startsWith("- ")) {
          recoveryBranches.push(trimmed.slice(2).trim())
        }
      }
    }

    const stepCommandsRaw = meta.get(STEP_COMMANDS_FIELD)
    const parsedCommands = stepCommandsRaw !== undefined ? parseStepCommands(stepCommandsRaw) : { groups: [], errors: [] }
    const { headers, steps, missing } = parseStepTable(bodyLines, kind)

    workflows.set(id, {
      id,
      title,
      kind,
      headers,
      steps,
      recoveryBranches,
      ...(stepCommandsRaw !== undefined ? { stepCommandsRaw } : {}),
      stepCommands: parsedCommands.groups,
      stepCommandErrors: parsedCommands.errors,
      missingStepTable: missing,
    })
    order.push(id)
  }

  return { workflows, order, duplicateIds }
}

/** Read and parse the declared workflow file of a loaded deck (or `undefined` when none is declared). */
export function parseDeclaredWorkflows(deck: Rizzdeck): ParsedWorkflowFile | undefined {
  if (deck.workflows === undefined) return undefined
  if (deck.workflowContent !== undefined) return parseWorkflowMarkdown(deck.workflowContent)
  const resolved = resolveDeclaredWorkflowPath(dirname(resolve(deck.source)), deck.workflows)
  if (!resolved.ok) return undefined
  return parseWorkflowMarkdown(readFileSync(resolved.realPath, "utf8"))
}

/** Read the raw text of a deck's declared workflow file for content hashing. */
export function readDeclaredWorkflowContent(deck: Rizzdeck): string {
  if (deck.workflowContent !== undefined) return deck.workflowContent
  if (deck.workflows === undefined) return ""
  const resolved = resolveDeclaredWorkflowPath(dirname(resolve(deck.source)), deck.workflows)
  return resolved.ok ? readFileSync(resolved.realPath, "utf8") : ""
}

/** Extract explicit `Step(s) N(-M) of WF-XXX-NN` pointers from a text. */
export function readStepReferences(text: string): WorkflowStepReference[] {
  const out: WorkflowStepReference[] = []
  for (const match of text.matchAll(STEP_REFERENCE_RE)) {
    const steps = expandStepRange(match[1]!, match[2])
    if (steps.length > 0) out.push({ workflow: match[3]!.toUpperCase(), steps })
  }
  return out
}

/** Extract every unique `WF-<PREFIX>-NN` identifier mentioned in a text. */
export function readWorkflowMentions(text: string): string[] {
  return [...new Set((text.match(WORKFLOW_MENTION_RE) ?? []).map((id) => id.toUpperCase()))]
}
