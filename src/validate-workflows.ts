/**
 * Validation of declared workflow files and explicit workflow references in slices and
 * conditional instructions (SRQ-RZL-002).
 */
import { readFileSync } from "node:fs"
import type { RizzdeckProblem } from "./errors.js"
import type { Rizzdeck } from "./types.js"
import {
  parseWorkflowMarkdown,
  readStepReferences,
  resolveDeclaredWorkflowPath,
  STEP_COMMANDS_FIELD,
  type ParsedWorkflow,
  type ParsedWorkflowFile,
} from "./workflow-parse.js"

/** Validate the optional top-level `workflows` field and return parsed workflows when valid. */
export function validateDeclaredWorkflows(
  deck: Rizzdeck,
  deckFolder: string,
  problems: RizzdeckProblem[],
): ParsedWorkflowFile | undefined {
  if (deck.workflows === undefined) return undefined
  const resolved = resolveDeclaredWorkflowPath(deckFolder, deck.workflows)
  if (!resolved.ok) {
    problems.push(resolved.problem)
    return undefined
  }
  const text = deck.workflowContent ?? readFileSync(resolved.realPath, "utf8")
  const parsed = parseWorkflowMarkdown(text)
  for (const duplicateId of parsed.duplicateIds) {
    problems.push({
      cause: `the declared workflow file "${deck.workflows}" defines the workflow "${duplicateId}" more than once.`,
      nearest: `Every workflow identifier in "${deck.workflows}" must be unique.`,
      wayOut: `Remove or rename the duplicate "${duplicateId}" section in ${deck.workflows}.`,
    })
  }
  return parsed
}

/** Validate a skill section slice that explicitly references a workflow ID. */
export function checkWorkflowSliceReference(
  workflowId: unknown,
  place: string,
  deck: Rizzdeck,
  parsedWorkflows: ParsedWorkflowFile | undefined,
  problems: RizzdeckProblem[],
): void {
  if (typeof workflowId !== "string" || workflowId.trim().length === 0) {
    problems.push({
      cause: `the slice at ${place} names no workflow identifier.`,
      nearest: 'A workflow slice names a workflow id from the declared workflow file, e.g. "WF-DEMO-01".',
      wayOut: `Give the slice at ${place} a non-empty "workflow" id.`,
    })
    return
  }
  if (deck.workflows === undefined) {
    problems.push({
      cause: `the slice at ${place} references workflow "${workflowId}", and the rizzdeck declares no top-level "workflows" file.`,
      nearest: 'Declare top-level "workflows" (e.g. "../WORKFLOWS.md") before referencing workflows in slices.',
      wayOut: `Add a top-level "workflows" path to the rizzdeck, or replace "workflow" at ${place} with a slice "file".`,
    })
    return
  }
  if (parsedWorkflows === undefined) return
  const workflow = parsedWorkflows.workflows.get(workflowId)
  if (workflow === undefined) {
    problems.push({
      cause: `the slice at ${place} names workflow "${workflowId}", which "${deck.workflows}" does not define.`,
      nearest:
        parsedWorkflows.order.length > 0
          ? `Workflows defined in "${deck.workflows}": ${parsedWorkflows.order.join(", ")}.`
          : `"${deck.workflows}" defines no workflow sections.`,
      wayOut: `Name a workflow defined in ${deck.workflows} at ${place}, or add "${workflowId}" to ${deck.workflows}.`,
    })
    return
  }
  if (workflow.missingStepTable) {
    problems.push({
      cause: `the slice at ${place} names workflow "${workflowId}", which has no valid step table in "${deck.workflows}".`,
      nearest: "A compiled workflow slice needs a valid 5-column operational or 6-column UI step table.",
      wayOut: `Add a valid step table to "${workflowId}" in ${deck.workflows}.`,
    })
  }
}

/** Validate a conditional instruction entry that explicitly references a workflow ID. */
export function checkWorkflowInstructionReference(
  workflowId: unknown,
  place: string,
  deck: Rizzdeck,
  parsedWorkflows: ParsedWorkflowFile | undefined,
  problems: RizzdeckProblem[],
): void {
  if (typeof workflowId !== "string" || workflowId.trim().length === 0) {
    problems.push({
      cause: `${place} names no workflow identifier.`,
      nearest: 'A workflow conditional instruction names a workflow id from the declared workflow file, e.g. "WF-DEMO-01".',
      wayOut: `Give ${place} a non-empty "workflow" id.`,
    })
    return
  }
  if (deck.workflows === undefined) {
    problems.push({
      cause: `${place} references workflow "${workflowId}", and the rizzdeck declares no top-level "workflows" file.`,
      nearest: 'Declare top-level "workflows" (e.g. "../WORKFLOWS.md") before referencing workflows in conditionalInstructions.',
      wayOut: `Add a top-level "workflows" path to the rizzdeck, or remove the workflow entry at ${place}.`,
    })
    return
  }
  if (parsedWorkflows === undefined) return
  const workflow = parsedWorkflows.workflows.get(workflowId)
  if (workflow === undefined) {
    problems.push({
      cause: `${place} names workflow "${workflowId}", which "${deck.workflows}" does not define.`,
      nearest:
        parsedWorkflows.order.length > 0
          ? `Workflows defined in "${deck.workflows}": ${parsedWorkflows.order.join(", ")}.`
          : `"${deck.workflows}" defines no workflow sections.`,
      wayOut: `Name a workflow defined in ${deck.workflows} at ${place}, or add "${workflowId}" to ${deck.workflows}.`,
    })
    return
  }

  validateWorkflowForInstruction(workflow, place, deck.workflows, parsedWorkflows, problems)
}

function validateWorkflowForInstruction(
  workflow: ParsedWorkflow,
  place: string,
  workflowsPath: string,
  parsedWorkflows: ParsedWorkflowFile,
  problems: RizzdeckProblem[],
): void {
  if (workflow.missingStepTable) {
    problems.push({
      cause: `${place} names workflow "${workflow.id}", which has no valid step table in "${workflowsPath}".`,
      nearest: "A workflow compiled into conditional instructions needs a valid step table.",
      wayOut: `Add a valid step table to "${workflow.id}" in ${workflowsPath}.`,
    })
  }

  for (const error of workflow.stepCommandErrors) {
    problems.push({
      cause: `${place} names workflow "${workflow.id}", which carries ${error} in "${workflowsPath}".`,
      nearest: 'Write `- **Step commands:** `<command>` -> steps <n>-<m>` with valid 1-based step ranges.',
      wayOut: `Fix the "${STEP_COMMANDS_FIELD}" line of "${workflow.id}" in ${workflowsPath}.`,
    })
  }

  if (workflow.stepCommands.length === 0 && workflow.stepCommandErrors.length === 0) {
    problems.push({
      cause: `${place} names workflow "${workflow.id}", which declares no "${STEP_COMMANDS_FIELD}" in "${workflowsPath}".`,
      nearest:
        'Only workflows declaring `- **Step commands:** `<command>` -> steps <n>-<m>` can compile into tool.before conditional instructions.',
      wayOut: `Add "- **${STEP_COMMANDS_FIELD}:**" to "${workflow.id}" in ${workflowsPath}, or remove ${place} from conditionalInstructions.`,
    })
    return
  }

  const ownStepIds = new Set(workflow.steps.map((row) => row.step))
  for (const group of workflow.stepCommands) {
    const missingSteps = group.steps.filter((step) => !ownStepIds.has(step))
    if (missingSteps.length > 0) {
      problems.push({
        cause: `${place} names workflow "${workflow.id}", whose "${STEP_COMMANDS_FIELD}" ("${group.commands.join(", ")}") names step ${missingSteps.join(", ")}, which "${workflow.id}" does not have.`,
        nearest:
          ownStepIds.size > 0
            ? `Steps defined by "${workflow.id}": ${[...ownStepIds].join(", ")}.`
            : `"${workflow.id}" defines no steps.`,
        wayOut: `Update "${STEP_COMMANDS_FIELD}" of "${workflow.id}" in ${workflowsPath} to reference existing steps.`,
      })
    }
  }

  const referencedSteps = new Set(workflow.stepCommands.flatMap((group) => group.steps))
  for (const row of workflow.steps) {
    if (!referencedSteps.has(row.step)) continue
    checkLocalStepPointers(
      row.cells.slice(1).join(" | "),
      `step ${row.step} of "${workflow.id}"`,
      place,
      workflowsPath,
      parsedWorkflows,
      problems,
    )
  }
  for (const branch of workflow.recoveryBranches) {
    checkLocalStepPointers(
      branch,
      `a recovery branch of "${workflow.id}"`,
      place,
      workflowsPath,
      parsedWorkflows,
      problems,
    )
  }
}

function checkLocalStepPointers(
  text: string,
  origin: string,
  place: string,
  workflowsPath: string,
  parsedWorkflows: ParsedWorkflowFile,
  problems: RizzdeckProblem[],
): void {
  for (const ref of readStepReferences(text)) {
    const target = parsedWorkflows.workflows.get(ref.workflow)
    if (target === undefined) continue
    const targetSteps = new Set(target.steps.map((row) => row.step))
    const missing = ref.steps.filter((step) => !targetSteps.has(step))
    if (missing.length > 0) {
      problems.push({
        cause: `${place}: ${origin} points to step ${missing.join(", ")} of "${target.id}", which "${target.id}" does not have in "${workflowsPath}".`,
        nearest:
          targetSteps.size > 0
            ? `Steps defined by "${target.id}": ${[...targetSteps].join(", ")}.`
            : `"${target.id}" defines no steps.`,
        wayOut: `Update the step reference in "${workflowsPath}" to point to steps that "${target.id}" defines.`,
      })
    }
  }
}
