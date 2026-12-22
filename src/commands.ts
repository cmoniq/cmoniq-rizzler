/**
 * The commands of the command line of the rizzdeck compiler.
 *
 * Every command works on the deck of a tool: it compiles the deck into the files the tool ships,
 * it validates it, and it installs the skills of the deck into the skill folders it is given.
 * The command line knows no IDE: the paths are the ones of the caller. The record of the tool -
 * the files rizzler wrote - lives in the registry of the tools of the machine, so that the
 * installation changes and deletes nothing but the files of the tool.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { cmoniqToolsPath, readCmoniqToolsRegistry, upsertCmoniqToolEntry } from "@cmoniq/cmoniq-config"
import { compiledFiles, argumentOf } from "./compiled-files.js"
import { compileStandaloneSkills } from "./compile-standalone-skills.js"
import { resolveRizzdeckContext, type RizzdeckContextOptions } from "./context.js"
import { findDeckFolderOfPackage, initRizzler } from "./init.js"
import { DECK_FOLDER_NAME, loadRizzdeck } from "./load-rizzdeck.js"
import { checkDeckSkills, installDeckSkills, removeDeckSkills, type SkillTarget } from "./skill-install.js"
import { checkToolSkills, type ToolCheckReport } from "./tool-check.js"
import { nativeSkillsOf } from "./tool-record.js"
import { refuse } from "./usage.js"
import { validateRizzdeck } from "./validate-rizzdeck.js"

/** The exit code of a command that did what it was asked. */
export const EXIT_OK = 0
/** The exit code of a command that could not do what it was asked. */
export const EXIT_FAILED = 1
/** The exit code of a command line that was used wrongly. */
export const EXIT_USAGE = 2

/** The commands of the command line. */
export const COMMAND_NAMES = [
  "compile",
  "validate",
  "install",
  "check",
  "check-tool",
  "remove",
  "init",
  "update",
  "doctor",
  "uninstall",
] as const

/** One command of the command line. */
export type Command = (typeof COMMAND_NAMES)[number]

/** Where the command line writes. */
export interface RizzlerIo {
  readonly out: (text: string) => void
  readonly err: (text: string) => void
}

/** The command line after the parsing. */
export interface ParsedArgs {
  readonly command: Command
  readonly positional: readonly string[]
  readonly values: Readonly<Record<string, readonly string[]>>
  readonly switches: ReadonlySet<string>
}

/** The deck of a command: the folder that is given, or the folder of the working directory. */
function deckPathOf(parsed: ParsedArgs): string {
  const given = parsed.positional[0]
  return given === undefined ? DECK_FOLDER_NAME : given
}

/** The context a command compiles the deck against. */
function contextOptionsOf(parsed: ParsedArgs): RizzdeckContextOptions {
  return { configFiles: parsed.values["config"] ?? [], tools: {} }
}

/** The text of a file, or nothing when the file is not there. */
function readText(path: string): string | undefined {
  return existsSync(path) ? readFileSync(path, "utf8") : undefined
}

/** The skill folders a command writes into. */
function targetsOf(parsed: ParsedArgs): SkillTarget[] {
  return (parsed.values["target"] ?? []).map((dir, index) => ({ id: `target-${index + 1}`, dir: resolve(dir) }))
}

/** The record of the tool in the registry of the tools of the machine: the files rizzler wrote. */
function recordOf(tool: string): { readonly recorded: readonly string[]; readonly write: (skills: readonly string[]) => void } {
  const path = cmoniqToolsPath(process.env)
  const registry = readCmoniqToolsRegistry(path)
  const entry = registry.tools[tool] ?? {}
  return {
    recorded: nativeSkillsOf(entry),
    write: (skills) => {
      upsertCmoniqToolEntry(path, tool, { ...entry, nativeSkills: [...skills] })
    },
  }
}

/** Compile the deck of a tool into the files the tool ships. */
export function compileCommand(parsed: ParsedArgs, io: RizzlerIo): number {
  const deck = loadRizzdeck(deckPathOf(parsed))
  validateRizzdeck(deck)
  const context = resolveRizzdeckContext(deck, contextOptionsOf(parsed))
  const skills = compileStandaloneSkills(deck, context)
  const only = parsed.values["skill"]?.[0]
  if (only !== undefined && !skills.some((skill) => skill.skillId === only)) {
    const ids = skills.map((skill) => skill.skillId)
    io.err(
      refuse(
        `the skill "${only}" is not one of the skills that the deck ${deck.source} compiles.`,
        `The skills of the deck are: ${ids.length > 0 ? ids.join(", ") : "none"}.`,
        `  rizzler compile ${argumentOf(deckPathOf(parsed))}`,
      ),
    )
    return EXIT_USAGE
  }
  const files = compiledFiles(deck, context, skills, {
    deck: deckPathOf(parsed),
    skillsDir: parsed.values["skills"]?.[0],
    skillId: only,
    rizzplayFile: parsed.values["rizzplay"]?.[0],
  })
  const asJson = parsed.switches.has("json")

  if (parsed.switches.has("check")) {
    const drift: { path: string; state: "missing" | "outdated"; write: string }[] = []
    for (const file of files) {
      const text = readText(file.path)
      if (text === undefined) drift.push({ path: file.path, state: "missing", write: file.write })
      else if (text !== file.content) drift.push({ path: file.path, state: "outdated", write: file.write })
    }
    if (asJson) {
      io.out(`${JSON.stringify({ command: "compile", deck: deck.source, upToDate: drift.length === 0, drift }, null, 2)}\n`)
    } else if (drift.length === 0) {
      io.out(`the deck ${deck.source} compiles into ${files.length} files, and every file is in step with it.\n`)
    } else {
      io.err(`REFUSED: the deck ${deck.source} and the files of the machine differ: ${drift.length} file(s).\n`)
      for (const entry of drift) {
        io.err(`  ${entry.state}: ${entry.path}\n`)
        io.err(`    write it again with: ${entry.write}\n`)
      }
    }
    return drift.length === 0 ? EXIT_OK : EXIT_FAILED
  }

  for (const file of files) {
    mkdirSync(dirname(file.path), { recursive: true })
    writeFileSync(file.path, file.content, "utf8")
  }
  if (asJson) {
    io.out(`${JSON.stringify({ command: "compile", deck: deck.source, written: files.map((file) => file.path) }, null, 2)}\n`)
  } else {
    io.out(`the deck ${deck.source} compiled into ${files.length} files.\n`)
    for (const file of files) io.out(`  ${file.path}\n`)
  }
  return EXIT_OK
}

/** Validate the deck of a tool and name every problem it holds. */
export function validateCommand(parsed: ParsedArgs, io: RizzlerIo): number {
  const deck = loadRizzdeck(deckPathOf(parsed))
  validateRizzdeck(deck)
  if (parsed.switches.has("json")) {
    io.out(`${JSON.stringify({ command: "validate", deck: deck.source, ok: true }, null, 2)}\n`)
  } else {
    io.out(`the deck ${deck.source} holds together: ${deck.skills.length} skills, no problem.\n`)
  }
  return EXIT_OK
}

/** Install the skills of a deck into the skill folders. */
export function installCommand(parsed: ParsedArgs, io: RizzlerIo): number {
  const deck = loadRizzdeck(deckPathOf(parsed))
  validateRizzdeck(deck)
  const targets = targetsOf(parsed)
  if (targets.length === 0) {
    io.err(refuse('the command "install" needs at least one --target <dir>.\n  Name the folders the skills are written into:\n    rizzler install <deck> --target <dir>'))
    return EXIT_USAGE
  }
  const record = recordOf(deck.tool)
  const dryRun = parsed.switches.has("dry-run")
  const report = installDeckSkills({
    deck,
    context: resolveRizzdeckContext(deck, contextOptionsOf(parsed)),
    targets,
    recorded: record.recorded,
    dryRun,
  })
  if (!dryRun) {
    const skills = new Set([
      ...record.recorded.filter((path) => !report.removed.includes(path)),
      ...report.written,
      ...report.unchanged,
    ])
    record.write([...skills])
  }
  if (parsed.switches.has("json")) {
    io.out(`${JSON.stringify({ command: "install", ...report }, null, 2)}\n`)
  } else {
    io.out(`the skills of the deck ${deck.source}: ${report.written.length} written, ${report.unchanged.length} in step, ${report.kept.length} kept, ${report.removed.length} removed.\n`)
    for (const path of report.written) io.out(`  written: ${path}\n`)
    for (const path of report.removed) io.out(`  removed: ${path}\n`)
  }
  return EXIT_OK
}

/** Check the installed skills of a deck against the deck. */
export function checkCommand(parsed: ParsedArgs, io: RizzlerIo): number {
  const deck = loadRizzdeck(deckPathOf(parsed))
  validateRizzdeck(deck)
  const targets = targetsOf(parsed)
  if (targets.length === 0) {
    io.err(
      refuse(
        'the command "check" needs at least one --target <dir>.',
        "Name the folders the skills are checked in; the check of the skills of a tool on the IDEs of the machine is the command \"check-tool\".",
        "  rizzler check <deck> --target <dir>\n  rizzler check-tool <tool>",
      ),
    )
    return EXIT_USAGE
  }
  const record = recordOf(deck.tool)
  const report = checkDeckSkills({
    deck,
    context: resolveRizzdeckContext(deck, contextOptionsOf(parsed)),
    targets,
    recorded: record.recorded,
  })
  if (parsed.switches.has("json")) {
    io.out(`${JSON.stringify({ command: "check", ...report }, null, 2)}\n`)
  } else if (report.upToDate) {
    io.out(`the skills of the deck ${deck.source} are in step with the machine.\n`)
  } else {
    const count = report.missing.length + report.outdated.length + report.stale.length
    io.err(`REFUSED: the skills of the deck ${deck.source} and the skill folders of the machine differ: ${count} file(s).\n`)
    for (const path of report.missing) io.err(`  missing: ${path}\n`)
    for (const path of report.outdated) io.err(`  outdated: ${path}\n`)
    for (const path of report.stale) io.err(`  stale: ${path}\n`)
    io.err("  Install the skills of the deck again to write the files the deck holds:\n")
    io.err(`    rizzler install ${deck.source} --target ${targets.map((target) => target.dir).join(" --target ")}\n`)
  }
  return report.upToDate ? EXIT_OK : EXIT_FAILED
}

/**
 * Check the installed skills of a tool against its deck, for every IDE of the machine.
 *
 * The report names every kind of finding: the skill files an IDE lacks, the ones that hold
 * another text, the ones of the skills the deck no longer gives, the skill files that lie in an
 * IDE that rizzstructions serves, and the rizzplay that the store lacks or that holds another
 * text.
 */
export function checkToolCommand(parsed: ParsedArgs, io: RizzlerIo): number {
  const tool = parsed.positional[0]
  if (tool === undefined) {
    io.err(refuse('the command "check-tool" needs the name of the tool it checks.'))
    return EXIT_USAGE
  }
  let report: ToolCheckReport
  try {
    report = checkToolSkills({ tool })
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause)
    io.err(refuse(`the installed skills of the tool "${tool}" could not be checked.`, reason))
    return EXIT_FAILED
  }
  if (parsed.switches.has("json")) {
    io.out(`${JSON.stringify({ command: "check-tool", ...report }, null, 2)}\n`)
    return report.upToDate ? EXIT_OK : EXIT_FAILED
  }
  if (report.upToDate) {
    io.out(`the skills of the tool "${report.tool}" are in step with the machine.\n`)
    return EXIT_OK
  }
  io.err(`the skills of the tool "${report.tool}" and the machine differ:\n`)
  for (const ide of report.ides) {
    io.err(`  ${ide.ide} (${ide.delivered ? "served by rizzstructions" : "delivered by the tool"}):\n`)
    for (const path of ide.missing) io.err(`    missing: ${path}\n`)
    for (const path of ide.outdated) io.err(`    outdated: ${path}\n`)
    for (const path of ide.stale) io.err(`    stale: ${path}\n`)
    for (const path of ide.leftOver) io.err(`    left over: ${path}\n`)
    for (const drift of ide.rizzplays) io.err(`    rizzplay ${drift.state}: ${drift.path}\n`)
  }
  if (report.recordedMissing.length > 0) {
    io.err(`  the registry records skill files of the tool that are not on the machine (nativeSkills of "${report.tool}" in ${cmoniqToolsPath(process.env)}):\n`)
    for (const path of report.recordedMissing) io.err(`    recorded, missing: ${path}\n`)
    io.err(`  Remove these paths from the nativeSkills of the tool, or reinstall its skills so rizzler records them again.\n`)
  }
  return EXIT_FAILED
}

/** Remove the installed skills of a deck from the skill folders. */
export function removeCommand(parsed: ParsedArgs, io: RizzlerIo): number {
  const deck = loadRizzdeck(deckPathOf(parsed))
  validateRizzdeck(deck)
  const targets = targetsOf(parsed)
  if (targets.length === 0) {
    io.err(refuse('the command "remove" needs at least one --target <dir>.\n  Name the folders the skills are removed from:\n    rizzler remove <deck> --target <dir>'))
    return EXIT_USAGE
  }
  const record = recordOf(deck.tool)
  const dryRun = parsed.switches.has("dry-run")
  const report = removeDeckSkills({
    deck,
    context: resolveRizzdeckContext(deck, contextOptionsOf(parsed)),
    targets,
    recorded: record.recorded,
    dryRun,
  })
  if (!dryRun) {
    const skills = record.recorded.filter(
      (path) => !report.removed.includes(path) && !report.absent.includes(path),
    )
    record.write(skills)
  }
  if (parsed.switches.has("json")) {
    io.out(`${JSON.stringify({ command: "remove", ...report }, null, 2)}\n`)
  } else {
    io.out(`the skills of the deck ${deck.source}: ${report.removed.length} removed, ${report.absent.length} were not there.\n`)
    for (const path of report.removed) io.out(`  removed: ${path}\n`)
  }
  return EXIT_OK
}

/**
 * Install the skills of the rizzdeck of the rizzler into the IDEs of the machine.
 *
 * The init of the rizzler is the install of every Cmoniq tool: the skills of the rizzler reach
 * the IDEs the way the skills of every other tool reach them, and the rizzler goes into the list
 * of the Cmoniq tools of the machine.
 */
export function initCommand(parsed: ParsedArgs, io: RizzlerIo): number {
  const deckFolder = parsed.positional[0] ?? findDeckFolderOfPackage()
  if (deckFolder === undefined) {
    io.err(refuse("the package of the rizzler holds no rizzdeck: there are no skills to install."))
    return EXIT_FAILED
  }
  const explicitDryRun = parsed.switches.has("dry-run")
  const yes = parsed.switches.has("yes")
  const applied = yes && !explicitDryRun
  const dryRun = !applied
  const nextStep = parsed.positional[0] ? `rizzler init ${parsed.positional[0]} --yes` : "rizzler init --yes"
  const report = initRizzler({ deckFolder, env: process.env, dryRun })
  const registry = cmoniqToolsPath(process.env)
  if (parsed.switches.has("json")) {
    io.out(
      `${JSON.stringify(
        { command: "init", ok: applied, applied, ...report, registry, ...(applied ? {} : { nextStep }) },
        null,
        2,
      )}\n`,
    )
  } else {
    io.out(
      `the skills of the ${report.tool}: ${report.written.length} written, ${report.unchanged.length} in step, ` +
        `${report.kept.length} kept, ${report.removed.length} removed.\n`,
    )
    for (const path of report.written) io.out(`  written: ${path}\n`)
    for (const path of report.removed) io.out(`  removed: ${path}\n`)
    for (const path of report.rizzplays) io.out(`  rizzplay: ${path}\n`)
    io.out(
      dryRun
        ? `the ${report.tool} would be in the list of the Cmoniq tools: ${registry}\n`
        : `the ${report.tool} is in the list of the Cmoniq tools: ${registry}\n`,
    )
    if (!yes && !explicitDryRun) {
      io.out(`preview only (no files changed) — run: ${nextStep}\n`)
    }
  }
  return applied || explicitDryRun ? EXIT_OK : EXIT_FAILED
}
