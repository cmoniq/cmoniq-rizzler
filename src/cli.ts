#!/usr/bin/env node
/**
 * The command line of the rizzdeck compiler.
 *
 * The library compiles a deck; the command line compiles the deck of a tool into the files the
 * tool ships: the skills of the IDEs and the rizzplay of `rizzstructions`. Every command that
 * writes has a `--check` mode that writes nothing and names the drift between the deck and
 * the files of the machine.
 *
 * The command line knows no IDE: it writes into the folders it is given.
 */
import { readFileSync, realpathSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import {
  checkCommand,
  checkToolCommand,
  compileCommand,
  COMMAND_NAMES,
  EXIT_FAILED,
  EXIT_OK,
  EXIT_USAGE,
  initCommand,
  installCommand,
  removeCommand,
  validateCommand,
  type Command,
  type ParsedArgs,
  type RizzlerIo,
} from "./commands.js"
import { doctorCommand, uninstallCommand, updateCommand } from "./lifecycle/commands.js"
import { runChecksCommand } from "./run-checks.js"
import { refuse, RIZZLER_USAGE, withVerdict } from "./usage.js"

export type { RizzlerIo }

/** The options that take a value, by command. */
const VALUE_FLAGS: Record<Command, readonly string[]> = {
  compile: ["skills", "skill", "rizzplay", "config"],
  validate: [],
  "run-checks": ["where", "base", "head", "repo"],
  install: ["target"],
  check: ["target"],
  "check-tool": [],
  remove: ["target"],
  init: [],
  update: [],
  doctor: [],
  uninstall: [],
}

/** The options that are a switch, by command. */
const SWITCH_FLAGS: Record<Command, readonly string[]> = {
  compile: ["check", "json", "help"],
  validate: ["json", "help"],
  "run-checks": ["json", "help"],
  install: ["dry-run", "json", "help"],
  check: ["json", "help"],
  "check-tool": ["json", "help"],
  remove: ["dry-run", "json", "help"],
  init: ["yes", "dry-run", "json", "help"],
  update: ["dry-run", "json", "help"],
  doctor: ["json", "help"],
  uninstall: ["dry-run", "json", "help"],
}

/** The options that take more than one value: the others take exactly one. */
const REPEATABLE_FLAGS: readonly string[] = ["config", "target"]

/** The words that ask for the usage of rizzler. */
const HELP_WORDS: readonly string[] = ["--help", "-h", "help"]

/** The words that ask for the version of rizzler. */
const VERSION_WORDS: readonly string[] = ["--version", "-V"]

/** The options of a command, by name: the ones that take a value and the ones that are a switch. */
function optionsOf(command: Command): string[] {
  return [...VALUE_FLAGS[command], ...SWITCH_FLAGS[command]].map((name) => `--${name}`).concat("-h")
}

/**
 * The refusal of an option that the command does not take.
 *
 * The option is named as it was written and the options of the command are listed: a reader
 * who mistyped an option sees the one that was meant.
 */
function unknownOptionRefusal(word: string, command: Command): string {
  return refuse(
    [
      `the option ${word} is not one of the options of "${command}".`,
      `  The options of "${command}": ${optionsOf(command).join(", ")}.`,
      `  Run "rizzler --help" to see what every option does.`,
    ].join("\n"),
  )
}

/**
 * The refusal of a word that stands behind a form of rizzler that takes none.
 *
 * The forms of rizzler that ask for something take no word behind them: a word there is a
 * mistake, and a mistake that is dropped in silence is a mistake the reader never learns of.
 */
function trailingWordRefusal(form: string, words: readonly string[], wayOut: string): string {
  return refuse(
    [
      `the form "${form}" takes no word, and it was given ${words.length}: ${words.join(" ")}.`,
      `  ${wayOut}`,
    ].join("\n"),
  )
}

/**
 * Read the command line.
 *
 * Every word of the command line is a command, an option or a value; a word that is none of
 * them is refused by its name, because a mistyped option is a command that does something else
 * than the one that was meant. Nothing is dropped: a second path or a second value of an
 * option that takes one is refused too.
 *
 * A word that begins with a dash is an option and never a path or a value: an option the
 * command does not know is refused by its name instead of becoming the path of the deck.
 */
export function parseRizzlerArgs(argv: readonly string[]): ParsedArgs | { readonly refusal: string } {
  const first = argv[0]
  if (first === undefined) {
    return { refusal: "" }
  }
  if (HELP_WORDS.includes(first)) {
    // The form that asks for the usage takes no word behind it: a word there is refused.
    const trailing = argv.slice(1)
    if (trailing.length > 0) {
      return { refusal: trailingWordRefusal(`rizzler ${first}`, trailing, 'Run "rizzler help" to see what every command does.') }
    }
    return { refusal: "" }
  }
  if (!(COMMAND_NAMES as readonly string[]).includes(first)) {
    return {
      refusal: refuse(
        [
          `the command "${first}" is not one of the commands of rizzler.`,
          `  The commands of rizzler: ${COMMAND_NAMES.join(", ")}.`,
          `  Run "rizzler help" to see what every command does.`,
        ].join("\n"),
      ),
    }
  }
  const command = first as Command
  const positional: string[] = []
  const values: Record<string, string[]> = {}
  const switches = new Set<string>()

  for (let index = 1; index < argv.length; index += 1) {
    const word = argv[index]
    if (word === undefined) continue
    if (word === "-h") {
      switches.add("help")
      continue
    }
    if (!word.startsWith("--")) {
      // A word that begins with a dash is an option and never a path: an option the command
      // does not know is refused by name instead of becoming the path of the deck.
      if (word.startsWith("-")) {
        return { refusal: unknownOptionRefusal(word, command) }
      }
      positional.push(word)
      continue
    }
    const name = word.slice(2)
    if ((SWITCH_FLAGS[command] as readonly string[]).includes(name)) {
      switches.add(name)
      continue
    }
    if ((VALUE_FLAGS[command] as readonly string[]).includes(name)) {
      const value = argv[index + 1]
      if (value === undefined || value.startsWith("-")) {
        return {
          refusal: refuse(
            [
              `the option --${name} of "${command}" needs a value, and it has none.`,
              `  Give the option a value:  rizzler ${command} --${name} <value>`,
            ].join("\n"),
          ),
        }
      }
      const given = values[name] ?? []
      if (!REPEATABLE_FLAGS.includes(name) && given.length > 0) {
        return {
          refusal: refuse(
            [
              `the option --${name} of "${command}" takes one value, and it was given ${given.length + 1}: ${[...given, value].join(" ")}.`,
              `  Give the option one value:  rizzler ${command} --${name} <value>`,
            ].join("\n"),
          ),
        }
      }
      values[name] = [...given, value]
      index += 1
      continue
    }
    return { refusal: unknownOptionRefusal(word, command) }
  }

  if (positional.length > 1) {
    return {
      refusal: refuse(
        [
          `the command "${command}" takes one path of a rizzdeck, and it was given ${positional.length}: ${positional.join(" ")}.`,
          `  Give the command one path:  rizzler ${command} <deck>`,
        ].join("\n"),
      ),
    }
  }

  return { command, positional, values, switches }
}

function packageVersion(): string {
  const manifestPath = resolve(dirname(fileURLToPath(import.meta.url)), "../../package.json")
  const parsed = JSON.parse(readFileSync(manifestPath, "utf8")) as { version?: unknown }
  return typeof parsed.version === "string" && parsed.version.trim() !== "" ? parsed.version.trim() : "0.0.0"
}

/**
 * Run the command line and return its exit code.
 *
 * The command line writes its result on stdout and its refusals on stderr, so that a caller
 * that reads the result as JSON reads it from stdout alone.
 */
export function runRizzler(argv: readonly string[], io: RizzlerIo): number {
  const first = argv[0]
  if (first !== undefined && VERSION_WORDS.includes(first)) {
    // The form that asks for the version takes no word behind it: a word there is refused.
    const trailing = argv.slice(1)
    if (trailing.length > 0) {
      io.err(trailingWordRefusal(`rizzler ${first}`, trailing, 'Run "rizzler --version" to see the version of rizzler.'))
      return EXIT_USAGE
    }
    io.out(`${packageVersion()}\n`)
    return EXIT_OK
  }
  const parsed = parseRizzlerArgs(argv)
  if ("refusal" in parsed) {
    if (parsed.refusal === "") {
      io.out(RIZZLER_USAGE)
      return EXIT_OK
    }
    io.err(parsed.refusal)
    return EXIT_USAGE
  }
  if (parsed.switches.has("help")) {
    io.out(RIZZLER_USAGE)
    return EXIT_OK
  }
  try {
    switch (parsed.command) {
      case "compile":
        return compileCommand(parsed, io)
      case "validate":
        return validateCommand(parsed, io)
      case "run-checks":
        return runChecksCommand(parsed, io)
      case "install":
        return installCommand(parsed, io)
      case "check":
        return checkCommand(parsed, io)
      case "check-tool":
        return checkToolCommand(parsed, io)
      case "remove":
        return removeCommand(parsed, io)
      case "init":
        return initCommand(parsed, io)
      case "update":
        return updateCommand(parsed, io)
      case "doctor":
        return doctorCommand(parsed, io)
      case "uninstall":
        return uninstallCommand(parsed, io)
    }
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause)
    io.err(withVerdict(detail, parsed.command))
    return EXIT_FAILED
  }
}

/**
 * Whether this module is the program that is run.
 *
 * The program is often run through the link of the bin folder, so the path of the entry is
 * resolved before it is compared with the path of this module.
 */
function isDirectRun(): boolean {
  const entry = process.argv[1]
  if (entry === undefined) return false
  try {
    return pathToFileURL(realpathSync(entry)).href === import.meta.url
  } catch {
    return false
  }
}

if (isDirectRun()) {
  process.exitCode = runRizzler(process.argv.slice(2), {
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
  })
}
