/**
 * Compilation of explicitly referenced workflows into skill slices and `tool.before` conditional
 * instructions (SRQ-RZL-019).
 */
import type {
  RizzdeckPriority,
  RizzdeckTriggerWindow,
  RizzdeckWorkCondition,
  RizzdeckWorkflowConditionalInstruction,
} from "./types.js"
import {
  readStepReferences,
  readWorkflowMentions,
  type ParsedWorkflow,
  type ParsedWorkflowFile,
  type ParsedWorkflowStep,
} from "./workflow-parse.js"

/** Prefix identifying an MCP tool name in `Step commands`. */
const MCP_TOOL_PREFIX = "mcp__"

/** One compiled `tool.before` conditional instruction derived from a workflow step-command group. */
export interface CompiledWorkflowInstruction {
  readonly id: string
  readonly title: string
  readonly on: readonly ["tool.before"]
  readonly priority: RizzdeckPriority
  readonly trigger: RizzdeckTriggerWindow
  readonly until: "step-end"
  readonly forms: {
    readonly full: string
    readonly brief: string
    readonly nudge: string
  }
}

/** Render a workflow section as a Markdown skill slice (title, step table, recovery branches). */
export function renderWorkflowSlice(workflow: ParsedWorkflow): string {
  const parts: string[] = [`### \`${workflow.id}\` — ${workflow.title}`]
  if (workflow.headers.length > 0 && workflow.steps.length > 0) {
    const headerRow = `| ${workflow.headers.join(" | ")} |`
    const sepRow = `| ${workflow.headers.map(() => "---").join(" | ")} |`
    const bodyRows = workflow.steps.map((row) => `| ${row.cells.join(" | ")} |`)
    parts.push([headerRow, sepRow, ...bodyRows].join("\n"))
  }
  if (workflow.recoveryBranches.length > 0) {
    const bullets = workflow.recoveryBranches.map((branch) => `  - ${branch}`).join("\n")
    parts.push(`- **Recovery & edge branches:**\n${bullets}`)
  }
  return parts.join("\n\n")
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/** Format a list of step numbers as `step 1`, `steps 1-3`, or `steps 1, 3`. */
function formatStepRange(steps: readonly string[]): string {
  if (steps.length === 1) return `step ${steps[0]}`
  const nums = steps.map((s) => Number(s))
  const contiguous = nums.every((n, i) => Number.isInteger(n) && (i === 0 || n === nums[i - 1]! + 1))
  if (contiguous && steps.length > 1) return `steps ${steps[0]}-${steps[steps.length - 1]}`
  return `steps ${steps.join(", ")}`
}

/**
 * Compile one CLI step command (e.g. `quotapus sync-quota`) into a `commandMatches` regex.
 *
 * When the same workflow also declares a more specific subcommand (e.g. `quotapus sync-quota install`),
 * adds a negative lookahead for that suffix so only the most specific group fires at runtime.
 */
export function commandPatternForStepCommand(
  command: string,
  siblingCliCommands: readonly string[] = [],
): string {
  const normalized = command.trim().replace(/\s+/g, " ")
  const basePattern = normalized.split(" ").map(escapeRegExp).join("\\s+")
  const lowerPrefix = `${normalized.toLowerCase()} `
  const excludedSuffixes: string[] = []
  const seenSuffixes = new Set<string>()

  for (const sibling of siblingCliCommands) {
    const normSibling = sibling.trim().replace(/\s+/g, " ")
    if (!normSibling.toLowerCase().startsWith(lowerPrefix)) continue
    const suffix = normSibling.slice(lowerPrefix.length).trim()
    if (suffix.length === 0) continue
    const suffixKey = suffix.toLowerCase()
    if (seenSuffixes.has(suffixKey)) continue
    seenSuffixes.add(suffixKey)
    excludedSuffixes.push(suffix.split(" ").map(escapeRegExp).join("\\s+"))
  }

  const exclusion =
    excludedSuffixes.length > 0 ? `(?!\\s+(?:${excludedSuffixes.join("|")})(?!\\S))` : ""
  return `(?<![\\w-])${basePattern}${exclusion}(?!\\S)`
}

/** Partition commands in a step-command group into CLI commands and MCP tools. */
export function partitionStepCommands(commands: readonly string[]): {
  readonly cliCommands: readonly string[]
  readonly mcpTools: readonly string[]
} {
  const cliCommands: string[] = []
  const mcpTools: string[] = []
  for (const command of commands) {
    if (command.startsWith(MCP_TOOL_PREFIX)) mcpTools.push(command)
    else cliCommands.push(command)
  }
  return { cliCommands, mcpTools }
}

function stepBodyCells(row: ParsedWorkflowStep): readonly string[] {
  return row.cells.length >= 4 ? row.cells.slice(1, 4) : row.cells.slice(1)
}

function formatStepLine(row: ParsedWorkflowStep): string {
  return `${row.step}. ${stepBodyCells(row).join(" | ")}`
}

/**
 * Compile one workflow conditional instruction entry into one `tool.before` instruction per
 * step-command group of the named workflow (SRQ-RZL-019).
 */
export function compileWorkflowInstructionEntries(
  entry: RizzdeckWorkflowConditionalInstruction,
  parsed: ParsedWorkflowFile,
  resolvedPriority: RizzdeckPriority,
): CompiledWorkflowInstruction[] {
  const workflow = parsed.workflows.get(entry.workflow)
  if (workflow === undefined) return []

  const allWorkflowCliCommands = workflow.stepCommands.flatMap((group) =>
    partitionStepCommands(group.commands).cliCommands,
  )

  return workflow.stepCommands.map((group, groupIndex) => {
    const { cliCommands, mcpTools } = partitionStepCommands(group.commands)
    const stepSet = new Set(group.steps)
    const ownSteps = workflow.steps.filter((row) => stepSet.has(row.step))
    const stepsLabel = formatStepRange(group.steps)

    const inlinedSteps = new Map<string, Set<string>>()
    const inlinedRecoveries = new Set<string>()
    const visitedRecovery = new Set<string>([workflow.id])
    const stepQueue: Array<{ readonly workflowId: string; readonly stepIds: readonly string[] }> = [
      { workflowId: workflow.id, stepIds: ownSteps.map((row) => row.step) },
    ]
    const visitedStepPairs = new Set<string>()

    const recordInlinedSteps = (targetId: string, stepIds: readonly string[]): void => {
      if (targetId === workflow.id) return
      const target = parsed.workflows.get(targetId)
      if (target === undefined) return
      const existing = inlinedSteps.get(targetId) ?? new Set<string>()
      const added: string[] = []
      for (const id of stepIds) {
        if (!existing.has(id)) {
          existing.add(id)
          added.push(id)
        }
      }
      if (existing.size > 0) inlinedSteps.set(targetId, existing)
      inlinedRecoveries.add(targetId)
      if (added.length > 0) stepQueue.push({ workflowId: targetId, stepIds: added })
    }

    const scanRecoveryOf = (source: ParsedWorkflow): void => {
      for (const branch of source.recoveryBranches) {
        for (const ref of readStepReferences(branch)) {
          recordInlinedSteps(ref.workflow, ref.steps)
        }
        for (const mentioned of readWorkflowMentions(branch)) {
          if (mentioned === workflow.id || !parsed.workflows.has(mentioned)) continue
          inlinedRecoveries.add(mentioned)
          if (!visitedRecovery.has(mentioned)) {
            visitedRecovery.add(mentioned)
            scanRecoveryOf(parsed.workflows.get(mentioned)!)
          }
        }
      }
    }

    while (stepQueue.length > 0) {
      const current = stepQueue.shift()!
      const source = parsed.workflows.get(current.workflowId)
      if (source === undefined) continue
      const currentSet = new Set(current.stepIds)
      for (const row of source.steps) {
        if (!currentSet.has(row.step)) continue
        const pairKey = `${source.id}:${row.step}`
        if (visitedStepPairs.has(pairKey)) continue
        visitedStepPairs.add(pairKey)

        const text = row.cells.slice(1).join(" | ")
        const explicitRefs = readStepReferences(text)
        const explicitTargets = new Set<string>()
        for (const ref of explicitRefs) {
          explicitTargets.add(ref.workflow)
          recordInlinedSteps(ref.workflow, ref.steps)
        }
        for (const mentioned of readWorkflowMentions(text)) {
          if (mentioned === source.id || mentioned === workflow.id || explicitTargets.has(mentioned)) continue
          const target = parsed.workflows.get(mentioned)
          if (target === undefined) continue
          recordInlinedSteps(
            mentioned,
            target.steps.map((targetRow) => targetRow.step),
          )
        }
      }
    }

    scanRecoveryOf(workflow)
    for (const targetId of [...inlinedRecoveries]) {
      if (!visitedRecovery.has(targetId)) {
        visitedRecovery.add(targetId)
        const target = parsed.workflows.get(targetId)
        if (target !== undefined) scanRecoveryOf(target)
      }
    }

    const fullParts: string[] = [
      `${workflow.id} — ${workflow.title}`,
      ownSteps.map(formatStepLine).join("\n"),
    ]
    for (const [targetId, targetStepIds] of inlinedSteps) {
      const target = parsed.workflows.get(targetId)!
      const targetRows = target.steps.filter((row) => targetStepIds.has(row.step))
      if (targetRows.length > 0) {
        fullParts.push(`${target.id} — ${target.title}\n${targetRows.map(formatStepLine).join("\n")}`)
      }
    }
    if (workflow.recoveryBranches.length > 0) {
      fullParts.push(
        `Recovery & edge branches (${workflow.id}):\n${workflow.recoveryBranches.map((branch) => `- ${branch}`).join("\n")}`,
      )
    }
    for (const targetId of inlinedRecoveries) {
      const target = parsed.workflows.get(targetId)!
      if (target.recoveryBranches.length > 0) {
        fullParts.push(
          `Recovery & edge branches (${target.id}):\n${target.recoveryBranches.map((branch) => `- ${branch}`).join("\n")}`,
        )
      }
    }

    const conditions: RizzdeckWorkCondition[] = cliCommands.map((cmd) => ({
      commandMatches: commandPatternForStepCommand(cmd, allWorkflowCliCommands),
    }))
    if (mcpTools.length > 0) {
      conditions.push({ tools: [...mcpTools] })
    }
    const [firstCondition, ...restConditions] = conditions
    const trigger: RizzdeckTriggerWindow = {
      when: firstCondition!,
      ...(restConditions.length > 0 ? { any: restConditions } : {}),
      followUpAction: `Follow ${workflow.id} (${stepsLabel}) and check its recovery branches if any step fails.`,
    }

    const title =
      workflow.stepCommands.length === 1
        ? `${workflow.id} — ${workflow.title}`
        : `${workflow.id} — ${workflow.title} (${stepsLabel})`

    const commandSummary = group.commands.map((cmd) => `\`${cmd}\``).join(", ")
    const actionSummary = ownSteps
      .map((row) => (row.cells[2] ?? row.cells[1] ?? "").trim())
      .filter((text) => text.length > 0)
      .join(" Then: ")
    const brief =
      actionSummary.length > 0
        ? `Before running ${commandSummary} (${workflow.id}, ${stepsLabel}): ${actionSummary}. Check recovery branches on error.`
        : `Follow ${workflow.id} (${stepsLabel}) for ${commandSummary}: ${workflow.title}.`
    const nudge = `Follow ${workflow.id} (${stepsLabel}): ${workflow.title}.`

    return {
      id: `workflow-${workflow.id.toLowerCase()}-${groupIndex + 1}`,
      title,
      on: ["tool.before"] as const,
      priority: resolvedPriority,
      trigger,
      until: "step-end" as const,
      forms: {
        full: fullParts.filter((part) => part.trim().length > 0).join("\n\n"),
        brief,
        nudge,
      },
    }
  })
}
