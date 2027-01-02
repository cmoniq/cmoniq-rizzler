/**
 * Run adherence check scripts declared by Git-tracked rizzdecks and log each result via cmon-logging
 * (SRQ-RZL-017, SRQ-RZL-018).
 */
import { spawnSync } from "node:child_process"
import { dirname, join, resolve } from "node:path"
import type { Logger } from "@cmoniq/cmoniq-logging"
import { EXIT_FAILED, EXIT_OK, EXIT_USAGE, type ParsedArgs, type RizzlerIo } from "./commands.js"
import { loadRizzdeck } from "./load-rizzdeck.js"
import { createRizzlerLogger } from "./logger.js"
import {
  RIZZDECK_ADHERENCE_PLACEMENTS,
  type Rizzdeck,
  type RizzdeckAdherencePlacement,
} from "./types.js"
import { refuse } from "./usage.js"
import { validateRizzdeck } from "./validate-rizzdeck.js"

/** Canonical cmon-logging event name emitted once per finished adherence check script (SRQ-RZL-018). */
export const ADHERENCE_CHECK_EVENT = "rizzler.adherence_check.finished"

/** Outcome of running one adherence check script. */
export type AdherenceCheckOutcome = "passed" | "failed" | "not-applicable" | "error"

/** Result of one adherence check script execution. */
export interface AdherenceCheckResult {
  readonly check: string
  readonly rizzId: string
  readonly where: RizzdeckAdherencePlacement
  readonly result: AdherenceCheckOutcome
  readonly findings: string
  readonly deck: string
  readonly script: string
  readonly exitCode: number | null
  readonly authorSession?: string
}

/** Report returned by `runAdherenceChecks`. */
export interface RunChecksReport {
  readonly repoRoot: string
  readonly where: RizzdeckAdherencePlacement
  readonly base: string
  readonly head?: string
  readonly authorSession?: string
  readonly ok: boolean
  readonly results: readonly AdherenceCheckResult[]
}

/** Options for `runAdherenceChecks`. */
export interface RunChecksOptions {
  readonly repoDir?: string
  readonly where: RizzdeckAdherencePlacement
  readonly base: string
  readonly head?: string
  readonly env?: NodeJS.ProcessEnv
}

interface DiscoveredCheck {
  readonly id: string
  readonly rizzId: string
  readonly where: RizzdeckAdherencePlacement
  readonly deck: string
  readonly script: string
}

const SESSION_BRANCH_PREFIX = "session/"

/** Run git without a shell and return stdout/status. */
function runGit(cwd: string, args: readonly string[]): { readonly status: number | null; readonly stdout: string; readonly stderr: string } {
  const child = spawnSync("git", args, { cwd, encoding: "utf8", shell: false })
  return {
    status: child.error ? null : child.status,
    stdout: child.stdout ?? "",
    stderr: child.stderr ?? (child.error?.message ?? ""),
  }
}

/** Resolve the top-level Git repository root containing `dir`. */
function resolveRepoRoot(dir: string): string {
  const res = runGit(dir, ["rev-parse", "--show-toplevel"])
  if (res.status !== 0 || res.stdout.trim() === "") {
    throw new Error(
      `REFUSED: "${dir}" is not inside a Git repository (${res.stderr.trim() || "git rev-parse failed"}).\n  Run rizzler run-checks inside a Git repository or pass --repo <dir>.`,
    )
  }
  return res.stdout.trim()
}

/** Discover every `rizzdeck.json` tracked by the Git index of `repoRoot`. */
function discoverTrackedRizzdecks(repoRoot: string): string[] {
  const res = runGit(repoRoot, ["ls-files", "-z"])
  if (res.status !== 0) {
    throw new Error(`ERROR: could not list Git-tracked files in ${repoRoot}: ${res.stderr.trim()}`)
  }
  return res.stdout
    .split("\0")
    .filter((rel) => rel === "rizzdeck.json" || rel.endsWith("/rizzdeck.json"))
    .sort()
    .map((rel) => join(repoRoot, rel))
}

/** Extract `<id>` from a branch named `session/<id>`, or undefined for any other branch name. */
function sessionIdFromBranch(branch: string | undefined): string | undefined {
  if (!branch || !branch.startsWith(SESSION_BRANCH_PREFIX)) return undefined
  const id = branch.slice(SESSION_BRANCH_PREFIX.length)
  return id.length > 0 ? id : undefined
}

/** Read the currently checked-out branch name of `repoRoot`, or undefined on detached HEAD. */
function currentHeadBranch(repoRoot: string): string | undefined {
  const res = runGit(repoRoot, ["symbolic-ref", "--short", "HEAD"])
  if (res.status !== 0) return undefined
  const name = res.stdout.trim()
  return name.length > 0 ? name : undefined
}

/**
 * Derive `author_session` from the checked branch (`session/<id>`), never from the caller's own session.
 *
 * When `--head` names a branch ref (e.g. `session/A` or `feature/x`), that branch decides.
 * When `--head` is omitted, `"HEAD"`, or a commit SHA matching `HEAD`, the checked-out branch decides.
 */
export function resolveAuthorSession(repoRoot: string, headRef?: string): string | undefined {
  if (headRef === undefined || headRef === "HEAD") {
    return sessionIdFromBranch(currentHeadBranch(repoRoot))
  }
  const sym = runGit(repoRoot, ["rev-parse", "--symbolic-full-name", "--verify", headRef])
  if (sym.status === 0 && sym.stdout.trim() !== "") {
    const full = sym.stdout.trim()
    if (full.startsWith("refs/heads/")) {
      return sessionIdFromBranch(full.slice("refs/heads/".length))
    }
    return undefined
  }
  const headCommit = runGit(repoRoot, ["rev-parse", "--verify", "HEAD^{commit}"])
  const targetCommit = runGit(repoRoot, ["rev-parse", "--verify", `${headRef}^{commit}`])
  if (
    headCommit.status === 0 &&
    targetCommit.status === 0 &&
    headCommit.stdout.trim() !== "" &&
    headCommit.stdout.trim() === targetCommit.stdout.trim()
  ) {
    return sessionIdFromBranch(currentHeadBranch(repoRoot))
  }
  return undefined
}

/** Collect all adherence checks matching `where` across already-validated decks. */
function collectMatchingChecks(decks: readonly Rizzdeck[], where: RizzdeckAdherencePlacement): DiscoveredCheck[] {
  const checks: DiscoveredCheck[] = []
  for (const deck of decks) {
    const deckFolder = dirname(deck.source)
    for (const skill of deck.skills) {
      for (const entry of skill.adherenceChecks ?? []) {
        if (entry.where !== where) continue
        checks.push({
          id: entry.id,
          rizzId: `rizzplay:${deck.tool}:skill:${skill.id}`,
          where,
          deck: deck.source,
          script: resolve(deckFolder, entry.run),
        })
      }
    }
    for (const reminder of deck.reminders ?? []) {
      for (const entry of reminder.adherenceChecks ?? []) {
        if (entry.where !== where) continue
        checks.push({
          id: entry.id,
          rizzId: `rizzplay:${deck.tool}:reminder:${reminder.id}`,
          where,
          deck: deck.source,
          script: resolve(deckFolder, entry.run),
        })
      }
    }
    for (const instruction of deck.conditionalInstructions ?? []) {
      const instructionId =
        "workflow" in instruction && typeof instruction.workflow === "string"
          ? `workflow-${instruction.workflow.toLowerCase()}`
          : instruction.id
      for (const entry of instruction.adherenceChecks ?? []) {
        if (entry.where !== where) continue
        checks.push({
          id: entry.id,
          rizzId: `rizzplay:${deck.tool}:instruction:${instructionId}`,
          where,
          deck: deck.source,
          script: resolve(deckFolder, entry.run),
        })
      }
    }
    for (const contribution of deck.contributions ?? []) {
      for (const entry of contribution.adherenceChecks ?? []) {
        if (entry.where !== where) continue
        checks.push({
          id: entry.id,
          rizzId: contribution.wireId ?? `${deck.tool}/${contribution.id}`,
          where,
          deck: deck.source,
          script: resolve(deckFolder, entry.run),
        })
      }
    }
  }
  return checks
}

/** Execute one check script without a shell and map its exit status to the canonical outcome. */
function executeCheckScript(
  item: DiscoveredCheck,
  repoRoot: string,
  base: string,
  head: string | undefined,
  authorSession: string | undefined,
): AdherenceCheckResult {
  const args = ["--repo", repoRoot, "--base", base, ...(head !== undefined ? ["--head", head] : [])]
  // connection: outside — a check script of a rizzdeck
  const child = spawnSync(item.script, args, {
    cwd: repoRoot,
    encoding: "utf8",
    shell: false,
  })
  let result: AdherenceCheckOutcome
  if (child.error || child.signal !== null) {
    result = "error"
  } else if (child.status === 0) {
    result = "passed"
  } else if (child.status === 10) {
    result = "failed"
  } else if (child.status === 11) {
    result = "not-applicable"
  } else {
    result = "error"
  }
  const parts: string[] = []
  if (child.stdout && child.stdout.trim().length > 0) parts.push(child.stdout.trim())
  if (child.stderr && child.stderr.trim().length > 0) parts.push(child.stderr.trim())
  if (child.error) parts.push(child.error.message)
  if (child.signal !== null) parts.push(`terminated by signal ${child.signal}`)
  return {
    check: item.id,
    rizzId: item.rizzId,
    where: item.where,
    result,
    findings: parts.join("\n"),
    deck: item.deck,
    script: item.script,
    exitCode: child.error ? null : child.status,
    ...(authorSession !== undefined ? { authorSession } : {}),
  }
}

/** Write one check result line through cmon-logging; failures are swallowed so logging never alters results. */
function logCheckResult(logger: Logger | undefined, entry: AdherenceCheckResult): void {
  if (!logger) return
  try {
    const level = entry.result === "error" ? "ERROR" : entry.result === "failed" ? "WARN" : "INFO"
    logger.clog(level, `adherence check ${entry.check} (${entry.rizzId}): ${entry.result}`, {
      event: ADHERENCE_CHECK_EVENT,
      check: entry.check,
      rizz_id: entry.rizzId,
      where: entry.where,
      result: entry.result,
      ...(entry.authorSession !== undefined ? { author_session: entry.authorSession } : {}),
    })
  } catch {
    // Logging is strictly fail-open: a log failure changes neither result nor exit code (SRQ-RZL-018).
  }
}

/**
 * Discover all Git-tracked rizzdecks in `repoDir`, validate every deck before executing any script,
 * run all adherence checks matching `where`, and log each finished script via cmon-logging.
 */
export function runAdherenceChecks(options: RunChecksOptions): RunChecksReport {
  const env = options.env ?? process.env
  const repoRoot = resolveRepoRoot(resolve(options.repoDir ?? process.cwd()))
  const deckFiles = discoverTrackedRizzdecks(repoRoot)

  // Validate every tracked deck before running any check script (SRQ-RZL-002, SRQ-RZL-017).
  const decks = deckFiles.map((file) => loadRizzdeck(file))
  for (const deck of decks) validateRizzdeck(deck)

  const matching = collectMatchingChecks(decks, options.where)
  const authorSession = resolveAuthorSession(repoRoot, options.head)

  let logger: Logger | undefined
  if (matching.length > 0) {
    try {
      logger = createRizzlerLogger({ console: false, env, autoFinalize: false })
    } catch {
      logger = undefined
    }
  }

  const results: AdherenceCheckResult[] = []
  let ok = true
  try {
    for (const item of matching) {
      const outcome = executeCheckScript(item, repoRoot, options.base, options.head, authorSession)
      results.push(outcome)
      if (outcome.result === "failed" || outcome.result === "error") ok = false
      logCheckResult(logger, outcome)
    }
  } finally {
    try {
      logger?.close(ok ? EXIT_OK : EXIT_FAILED)
    } catch {
      // Fail-open on archive finalization.
    }
  }

  return {
    repoRoot,
    where: options.where,
    base: options.base,
    ...(options.head !== undefined ? { head: options.head } : {}),
    ...(authorSession !== undefined ? { authorSession } : {}),
    ok,
    results,
  }
}

/** CLI handler for `rizzler run-checks --where <placement> --base <ref> [--head <ref>] [--repo <dir>] [--json]`. */
export function runChecksCommand(parsed: ParsedArgs, io: RizzlerIo): number {
  if (parsed.positional.length > 0) {
    io.err(
      refuse(
        `the command "run-checks" takes no positional path, and it was given: ${parsed.positional.join(" ")}.`,
        "Pass --repo <dir> to run against a specific Git repository.",
        "  rizzler run-checks --where <pre-commit|land-gate> --base <ref> [--head <ref>]",
      ),
    )
    return EXIT_USAGE
  }
  const whereRaw = parsed.values["where"]?.[0]
  if (whereRaw === undefined) {
    io.err(
      refuse(
        'the command "run-checks" needs --where <placement>.',
        `Allowed placements: ${RIZZDECK_ADHERENCE_PLACEMENTS.join(", ")}.`,
        "  rizzler run-checks --where <pre-commit|land-gate> --base <ref> [--head <ref>]",
      ),
    )
    return EXIT_USAGE
  }
  if (!(RIZZDECK_ADHERENCE_PLACEMENTS as readonly string[]).includes(whereRaw)) {
    io.err(
      refuse(
        `the placement "${whereRaw}" is unknown.`,
        `Allowed placements: ${RIZZDECK_ADHERENCE_PLACEMENTS.join(", ")}.`,
        "  rizzler run-checks --where <pre-commit|land-gate> --base <ref> [--head <ref>]",
      ),
    )
    return EXIT_USAGE
  }
  const base = parsed.values["base"]?.[0]
  if (base === undefined) {
    io.err(
      refuse(
        'the command "run-checks" needs --base <ref>.',
        "Name the base Git ref to compare against (for example origin/main or HEAD).",
        "  rizzler run-checks --where <pre-commit|land-gate> --base <ref> [--head <ref>]",
      ),
    )
    return EXIT_USAGE
  }

  const report = runAdherenceChecks({
    where: whereRaw as RizzdeckAdherencePlacement,
    base,
    head: parsed.values["head"]?.[0],
    repoDir: parsed.values["repo"]?.[0],
  })

  if (parsed.switches.has("json")) {
    io.out(`${JSON.stringify({ command: "run-checks", ...report }, null, 2)}\n`)
    return report.ok ? EXIT_OK : EXIT_FAILED
  }

  if (report.ok) {
    io.out(`adherence checks (${report.where}): ${report.results.length} checked, 0 failed.\n`)
    return EXIT_OK
  }

  const failing = report.results.filter((entry) => entry.result === "failed" || entry.result === "error")
  io.err(`REFUSED: ${failing.length} adherence check(s) did not pass (${report.where}).\n`)
  for (const entry of failing) {
    io.err(`  [${entry.result}] ${entry.check} (${entry.rizzId})\n`)
    if (entry.findings.length > 0) {
      for (const line of entry.findings.split("\n")) {
        io.err(`    ${line}\n`)
      }
    }
  }
  return EXIT_FAILED
}
