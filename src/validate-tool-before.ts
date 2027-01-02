/**
 * Duplicate `tool.before` command and MCP tool trigger detection across a rizzdeck (SRQ-RZL-002).
 *
 * Refuses any rizzdeck where two `tool.before` conditional instructions (hand-authored or
 * compiled from declared workflows) map to the same command or MCP tool.
 */
import { isPlainObject } from "@cmoniq/cmoniq-config"
import type { RizzdeckProblem } from "./errors.js"
import type { Rizzdeck } from "./types.js"
import { commandPatternForStepCommand, partitionStepCommands } from "./compile-workflows.js"
import { dedupeWitnesses, sampleRegexWitnesses } from "./regex-witness.js"
import { isWorkflowConditionalInstruction, type ParsedWorkflow, type ParsedWorkflowFile } from "./workflow-parse.js"

interface ToolBeforeEntry {
  readonly label: string
  readonly tools: readonly string[]
  readonly explicitCommands: readonly string[]
  readonly commandPatterns: readonly { readonly source: string; readonly regex: RegExp }[]
}

function isToolBeforeOn(on: unknown): boolean {
  if (on === "tool.before") return true
  return Array.isArray(on) && on.includes("tool.before")
}

function compileRegexSafe(pattern: string): RegExp | undefined {
  try {
    return new RegExp(pattern, "i")
  } catch {
    return undefined
  }
}

function extractManualToolBeforeEntry(
  prompt: Readonly<Record<string, unknown>>,
  index: number,
): ToolBeforeEntry | undefined {
  if (!isToolBeforeOn(prompt["on"])) return undefined
  const trigger = prompt["trigger"]
  if (!isPlainObject(trigger)) return undefined
  const rawConditions: unknown[] = [trigger["when"], ...(Array.isArray(trigger["any"]) ? trigger["any"] : [])]
  const tools = new Set<string>()
  const commandPatterns: { source: string; regex: RegExp }[] = []

  for (const cond of rawConditions) {
    if (!isPlainObject(cond)) continue
    const rawTools = cond["tools"]
    if (Array.isArray(rawTools)) {
      for (const tool of rawTools) {
        if (typeof tool === "string" && tool.trim().length > 0) tools.add(tool.trim().toLowerCase())
      }
    }
    const rawCmd = cond["commandMatches"]
    if (typeof rawCmd === "string" && rawCmd.length > 0) {
      const regex = compileRegexSafe(rawCmd)
      if (regex !== undefined) commandPatterns.push({ source: rawCmd, regex })
    }
  }

  if (tools.size === 0 && commandPatterns.length === 0) return undefined
  const id =
    typeof prompt["id"] === "string" && prompt["id"].length > 0 ? prompt["id"] : `conditionalInstructions[${index}]`
  return {
    label: `conditional instruction "${id}"`,
    tools: [...tools],
    explicitCommands: [],
    commandPatterns,
  }
}

function extractWorkflowToolBeforeEntries(workflow: ParsedWorkflow): ToolBeforeEntry[] {
  const allCliCommands = workflow.stepCommands.flatMap((group) => partitionStepCommands(group.commands).cliCommands)
  return workflow.stepCommands.map((group, groupIndex) => {
    const { cliCommands, mcpTools } = partitionStepCommands(group.commands)
    const commandPatterns: { source: string; regex: RegExp }[] = []
    for (const cmd of cliCommands) {
      const source = commandPatternForStepCommand(cmd, allCliCommands)
      const regex = compileRegexSafe(source)
      if (regex !== undefined) commandPatterns.push({ source, regex })
    }
    return {
      label: `workflow "${workflow.id}" (step-command group ${groupIndex + 1})`,
      tools: [...new Set(mcpTools.map((tool) => tool.toLowerCase()))],
      explicitCommands: cliCommands.map((cmd) => cmd.trim().replace(/\s+/g, " ").toLowerCase()),
      commandPatterns,
    }
  })
}

function findOverlappingCommand(a: ToolBeforeEntry, b: ToolBeforeEntry): string | undefined {
  for (const cmd of a.explicitCommands) {
    if (b.explicitCommands.includes(cmd)) return cmd
  }
  for (const patA of a.commandPatterns) {
    for (const patB of b.commandPatterns) {
      if (patA.source === patB.source) return patA.source
    }
  }
  const witnessesA = dedupeWitnesses([
    ...a.explicitCommands,
    ...a.commandPatterns.flatMap((pat) => sampleRegexWitnesses(pat.source, pat.regex)),
  ])
  for (const witness of witnessesA) {
    if (b.commandPatterns.some((pat) => pat.regex.test(witness))) return witness
  }
  const witnessesB = dedupeWitnesses([
    ...b.explicitCommands,
    ...b.commandPatterns.flatMap((pat) => sampleRegexWitnesses(pat.source, pat.regex)),
  ])
  for (const witness of witnessesB) {
    if (a.commandPatterns.some((pat) => pat.regex.test(witness))) return witness
  }
  return undefined
}

/**
 * Refuse any rizzdeck that maps two `tool.before` conditional instructions (manual or compiled
 * from workflows) to the same command or MCP tool (SRQ-RZL-002).
 */
export function checkDuplicateToolBeforeTriggers(
  deck: Rizzdeck,
  parsedWorkflows: ParsedWorkflowFile | undefined,
  problems: RizzdeckProblem[],
): void {
  const list = deck.conditionalInstructions
  if (!Array.isArray(list)) return

  const entries: ToolBeforeEntry[] = []
  list.forEach((rawInstruction, index) => {
    if (!isPlainObject(rawInstruction)) return
    const instruction = rawInstruction as unknown as NonNullable<Rizzdeck["conditionalInstructions"]>[number]
    if (isWorkflowConditionalInstruction(instruction)) {
      const workflow = parsedWorkflows?.workflows.get(instruction.workflow)
      if (workflow !== undefined && workflow.stepCommands.length > 0) {
        entries.push(...extractWorkflowToolBeforeEntries(workflow))
      }
      return
    }
    const manual = extractManualToolBeforeEntry(rawInstruction, index)
    if (manual !== undefined) entries.push(manual)
  })

  for (let i = 0; i < entries.length; i += 1) {
    const a = entries[i]!
    for (let j = i + 1; j < entries.length; j += 1) {
      const b = entries[j]!

      for (const tool of a.tools) {
        if (b.tools.includes(tool)) {
          problems.push({
            cause: `two tool.before conditional instructions of the rizzdeck map to the same MCP tool "${tool}": ${a.label} and ${b.label}.`,
            nearest: "Each command or MCP tool may be owned by at most one tool.before conditional instruction in a rizzdeck.",
            wayOut: `Reconcile ${a.label} and ${b.label} so only one tool.before instruction triggers on "${tool}".`,
          })
        }
      }

      const overlap = findOverlappingCommand(a, b)
      if (overlap !== undefined) {
        problems.push({
          cause: `two tool.before conditional instructions of the rizzdeck map to the same command "${overlap}": ${a.label} and ${b.label}.`,
          nearest: "Each command or MCP tool may be owned by at most one tool.before conditional instruction in a rizzdeck.",
          wayOut: `Reconcile ${a.label} and ${b.label} so only one tool.before instruction triggers on "${overlap}".`,
        })
      }
    }
  }
}
