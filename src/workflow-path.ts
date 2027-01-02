/**
 * Containment and path resolution for the optional top-level `workflows` field of a rizzdeck
 * (SRQ-RZL-019, SRQ-RZL-002).
 */
import { existsSync, realpathSync, statSync } from "node:fs"
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path"
import type { RizzdeckProblem } from "./errors.js"

/** Project root markers used to identify the project folder enclosing a rizzdeck. */
const PROJECT_ROOT_MARKERS = [
  "package.json",
  ".specify",
  ".git",
  "pyproject.toml",
  "Cargo.toml",
  "go.mod",
  "pom.xml",
] as const

/** Result of resolving and validating the containment of a declared `workflows` path. */
export type ResolvedWorkflowPath =
  | { readonly ok: true; readonly projectFolder: string; readonly realPath: string }
  | { readonly ok: false; readonly problem: RizzdeckProblem }

function isStrictlyInside(folder: string, target: string): boolean {
  const rel = relative(folder, target)
  return rel !== "" && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

/**
 * Find the project folder enclosing a rizzdeck folder.
 *
 * Walks upward from the parent directory of `deckFolder` until a directory carrying a standard
 * project root marker is found; falls back to the direct parent directory when none exists.
 */
export function findEnclosingProjectFolder(deckFolder: string): string {
  const parent = dirname(resolve(deckFolder))
  let current = parent
  while (true) {
    if (PROJECT_ROOT_MARKERS.some((marker) => existsSync(join(current, marker)))) {
      return current
    }
    const next = dirname(current)
    if (next === current) return parent
    current = next
  }
}

/**
 * Validate and resolve the top-level `workflows` path of a rizzdeck.
 *
 * Refuses empty values, absolute paths, path traversal outside the enclosing project folder,
 * missing files, symbolic links escaping the enclosing project folder, and non-file targets.
 */
export function resolveDeclaredWorkflowPath(deckFolder: string, workflowsPath: unknown): ResolvedWorkflowPath {
  const resolvedDeck = resolve(deckFolder)
  const projectFolder = findEnclosingProjectFolder(resolvedDeck)

  if (typeof workflowsPath !== "string" || workflowsPath.trim().length === 0) {
    return {
      ok: false,
      problem: {
        cause: "the workflows field of the rizzdeck is not a non-empty relative path.",
        nearest: 'The workflows field names one workflow file relative to the rizzdeck folder, e.g. "../WORKFLOWS.md".',
        wayOut: "Write the workflows field as a relative path to a workflow file inside the enclosing project folder.",
      },
    }
  }
  if (isAbsolute(workflowsPath) || workflowsPath.startsWith("/") || workflowsPath.startsWith("\\")) {
    return {
      ok: false,
      problem: {
        cause: `the workflows field names "${workflowsPath}", which is an absolute path outside the project folder enclosing the rizzdeck.`,
        nearest: `A workflow file path must be relative to ${resolvedDeck} and strictly inside ${projectFolder}.`,
        wayOut: `Reference the workflow file by a relative path inside ${projectFolder}, e.g. "../WORKFLOWS.md".`,
      },
    }
  }
  const candidate = resolve(resolvedDeck, workflowsPath)
  if (!isStrictlyInside(projectFolder, candidate)) {
    return {
      ok: false,
      problem: {
        cause: `the workflows field names "${workflowsPath}", which points outside the project folder enclosing the rizzdeck (${projectFolder}).`,
        nearest: `Every declared workflow file must live inside ${projectFolder}.`,
        wayOut: `Move the workflow file inside ${projectFolder} and point "workflows" at it with a relative path.`,
      },
    }
  }
  if (!existsSync(candidate)) {
    return {
      ok: false,
      problem: {
        cause: `the workflows field names "${workflowsPath}", and that workflow file does not exist.`,
        nearest: `Expected workflow file at ${candidate}.`,
        wayOut: `Create ${workflowsPath} inside ${projectFolder}, or update the "workflows" path in the rizzdeck.`,
      },
    }
  }
  let realProject: string
  let realCandidate: string
  try {
    realProject = realpathSync(projectFolder)
    realCandidate = realpathSync(candidate)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return {
      ok: false,
      problem: {
        cause: `the workflows field names "${workflowsPath}", and the workflow file could not be resolved (${detail}).`,
        nearest: `Expected a readable file inside ${projectFolder}.`,
        wayOut: `Fix the path or symbolic link for "${workflowsPath}" inside ${projectFolder}.`,
      },
    }
  }
  if (!isStrictlyInside(realProject, realCandidate)) {
    return {
      ok: false,
      problem: {
        cause: `the workflows field names "${workflowsPath}", which resolves through a symbolic link outside the project folder enclosing the rizzdeck (${realCandidate}).`,
        nearest: `Every declared workflow file must resolve inside ${realProject}.`,
        wayOut: `Replace the symbolic link "${workflowsPath}" with a real workflow file inside ${projectFolder}.`,
      },
    }
  }
  if (!statSync(realCandidate).isFile()) {
    return {
      ok: false,
      problem: {
        cause: `the workflows field names "${workflowsPath}", which is not a file.`,
        nearest: `The workflows field must point to a Markdown file inside ${projectFolder}.`,
        wayOut: `Point "workflows" at a workflow Markdown file inside ${projectFolder}.`,
      },
    }
  }
  return { ok: true, projectFolder: realProject, realPath: realCandidate }
}
