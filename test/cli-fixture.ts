/**
 * The fixtures of the tests of the command line.
 *
 * The tests of the command line share the deck of the fixture, the collector of what the command
 * line writes and the machine they run on, so that every test reads a machine of its own and
 * never the machine of the developer.
 */
import { mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { isolatedIdeEnv } from "@cmoniq/cmoniq-ide-adapter"
import { type RizzlerIo } from "../src/cli.js"
import { fixtureFolder } from "./fixture-path.js"

/** The deck of the fixture. */
export const DECK = fixtureFolder("tracehound-deck")

/** A collector of what the command line writes. */
export interface Collector {
  readonly io: RizzlerIo
  readonly out: string[]
  readonly err: string[]
}

/** A collector of what the command line writes. */
export function collector(): Collector {
  const out: string[] = []
  const err: string[] = []
  return {
    io: {
      out: (text: string) => {
        out.push(text)
      },
      err: (text: string) => {
        err.push(text)
      },
    },
    out,
    err,
  }
}

/**
 * A registry of the tools of the machine for the run of a test.
 *
 * The command line keeps the record of the files it wrote in the registry of the tools of the
 * machine, so a test that installs or removes has to have a registry of its own.
 */
export function withRegistry<T>(run: () => T): T {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-registry-"))
  const before = process.env["CMONIQ_TOOLS_FILE"]
  process.env["CMONIQ_TOOLS_FILE"] = join(folder, "cmoniq-tools.json")
  try {
    return run()
  } finally {
    if (before === undefined) delete process.env["CMONIQ_TOOLS_FILE"]
    else process.env["CMONIQ_TOOLS_FILE"] = before
    rmSync(folder, { recursive: true, force: true })
  }
}

/**
 * A machine of its own for the run of a test.
 *
 * The command line reads the machine it runs on: the home, the config folder, the registry of
 * the tools and the store of the rizzplays. A test that checks the machine has to have a
 * machine of its own, or it reads the config of the machine of the developer.
 */
export function withMachine<T>(run: (env: NodeJS.ProcessEnv, folder: string) => T): T {
  const folder = mkdtempSync(join(tmpdir(), "rizzler-machine-"))
  // Every IDE of the machine lives in the folder of the test, whatever the shell pins.
  const ideEnv = isolatedIdeEnv(folder)
  const keys = [...Object.keys(ideEnv), "CMONIQ_TOOLS_FILE", "RIZZSTRUCTIONS_CONFIG_DIR"]
  const before = new Map(keys.map((key) => [key, process.env[key]]))
  Object.assign(process.env, ideEnv)
  process.env["CMONIQ_TOOLS_FILE"] = join(ideEnv.XDG_CONFIG_HOME, "cmoniq-tools.json")
  process.env["RIZZSTRUCTIONS_CONFIG_DIR"] = join(folder, "playbook")
  mkdirSync(ideEnv.HOME, { recursive: true })
  mkdirSync(ideEnv.XDG_CONFIG_HOME, { recursive: true })
  mkdirSync(process.env["RIZZSTRUCTIONS_CONFIG_DIR"], { recursive: true })
  try {
    return run(process.env, folder)
  } finally {
    for (const [key, value] of before) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    rmSync(folder, { recursive: true, force: true })
  }
}
