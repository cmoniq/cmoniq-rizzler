/**
 * The push function of a tool: the function that writes the rizzplay of the tool into the store.
 *
 * The test runs on a machine of its own: a temp home, a temp config, a temp registry of the
 * tools and a temp store of the rizzplays. The module that exports the push function of the
 * fixture tool is written into the temp folder, like the module of a tool on a real machine.
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import assert from "node:assert/strict"
import { createRizzlerLogger, setLogger } from "../src/logger.js"
import { callPushFunction } from "../src/push-function.js"
import { rizzplayPath } from "../src/rizzplay-store.js"

/** A machine of its own: the env that names its folders and its registry of the tools. */
function machine(): { readonly env: NodeJS.ProcessEnv; readonly dir: string } {
  const dir = mkdtempSync(join(tmpdir(), "rizz-push-function-"))
  const configDir = join(dir, "config")
  const home = join(dir, "home")
  const playbook = join(dir, "playbook")
  mkdirSync(configDir, { recursive: true })
  mkdirSync(home, { recursive: true })
  mkdirSync(playbook, { recursive: true })
  return {
    dir,
    env: {
      ...process.env,
      HOME: home,
      XDG_CONFIG_HOME: configDir,
      CMONIQ_TOOLS_FILE: join(configDir, "cmoniq-tools.json"),
      RIZZSTRUCTIONS_CONFIG_DIR: playbook,
    },
  }
}

/** The registry of the tools of the machine. */
function writeRegistry(env: NodeJS.ProcessEnv, tools: Record<string, unknown>): void {
  writeFileSync(env["CMONIQ_TOOLS_FILE"]!, JSON.stringify({ version: 1, tools }, null, 2), "utf8")
}

/**
 * A deck with one skill and a section that the config of the tool gives.
 *
 * The section is there when the config of the tool says so, so that the rizzplay of the tool
 * shows what the context of the tool holds.
 */
function writeDeck(folder: string, tool: string): void {
  mkdirSync(join(folder, "slices"), { recursive: true })
  writeFileSync(join(folder, "slices", "overview.md"), "# Overview\n\nThe demo tool.\n", "utf8")
  writeFileSync(join(folder, "slices", "feature.md"), "# Feature\n\nThe feature is on.\n", "utf8")
  const deck: Record<string, unknown> = {
    schemaVersion: 1,
    tool,
    version: "1.0.0",
    configDefaults: { features: { demo: false } },
    skills: [
      {
        id: "use-demo",
        license: "FSL-1.1-ALv2",
        title: `Using ${tool}`,
        description: { base: `Use ${tool} through its command line.` },
        sections: [
          { id: "overview", heading: "Overview", slices: [{ file: "slices/overview.md" }] },
          {
            id: "feature",
            heading: "Feature",
            when: { eq: { path: "config.features.demo", value: true } },
            slices: [{ file: "slices/feature.md" }],
          },
        ],
        rizzplay: {
          priority: "normal",
          forms: { brief: `Use ${tool} through its command line.`, nudge: `Use ${tool}.` },
        },
      },
    ],
  }
  writeFileSync(join(folder, "rizzdeck.json"), JSON.stringify(deck, null, 2), "utf8")
}

/**
 * The module of the fixture tool: it exports the push function of the tool.
 *
 * The module imports rizzler by its path on this machine, so that the fixture tool is a tool
 * like every other one.
 */
function writePushModule(dir: string): string {
  const path = join(dir, "demo-push.mjs")
  const rizzler = new URL("../src/index.js", import.meta.url).href
  writeFileSync(
    path,
    [
      `import { createPushFunction } from ${JSON.stringify(rizzler)}`,
      `export const pushRizzplay = createPushFunction("demo")`,
      "",
    ].join("\n"),
    "utf8",
  )
  return path
}

/** The rizzplay of the tool, as the store holds it. */
function readRizzplay(path: string): { inputHash: string; compiledAt: string; full: string } {
  const stored = JSON.parse(readFileSync(path, "utf8")) as {
    inputHash: string
    compiledAt: string
    rizzplay: { skills: Array<{ forms: { full: string } }> }
  }
  return { inputHash: stored.inputHash, compiledAt: stored.compiledAt, full: stored.rizzplay.skills[0]!.forms.full }
}

/** The message of a refusal, as the reader of it sees it. */
async function refusalOf(call: () => Promise<unknown>): Promise<string> {
  try {
    await call()
  } catch (cause) {
    return cause instanceof Error ? cause.message : String(cause)
  }
  assert.fail("the call did not refuse")
}

/**
 * The fields of a line of the archive of cmon-logging.
 *
 * The line of the archive holds its columns separated by " | ": the fields are the tokens of the
 * sixth column.
 */
function fieldsOfLine(line: string): Record<string, string> {
  const column = line.split(" | ")[5] ?? ""
  const fields: Record<string, string> = {}
  for (const match of column.matchAll(/(?:^|\s)([a-z_]+)=("(?:[^"\\]|\\.)*"|[^\s]+)/g)) {
    fields[match[1]] = match[2]
  }
  return fields
}

/** The lines of the archive of cmon-logging under a folder. */
function readArchiveLines(logDir: string): string[] {
  try {
    return readdirSync(logDir)
      .filter((file) => file.endsWith(".log"))
      .sort()
      .flatMap((file) =>
        readFileSync(join(logDir, file), "utf8")
          .split("\n")
          .filter((line) => line.trim().length > 0),
      )
  } catch {
    return []
  }
}

test("the push of the tool writes its rizzplay into the store, and a changed config file makes it write it again", async () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  const configFile = join(dir, "demo.json")
  writeFileSync(configFile, JSON.stringify({ features: { demo: false } }), "utf8")
  const pushModule = writePushModule(dir)
  writeRegistry(env, {
    demo: {
      rizzdeck: deckFolder,
      configFiles: [configFile],
      pushFunction: { entry: pushModule, push: "pushRizzplay" },
    },
  })

  // The push of the tool writes the rizzplay of the tool into the store.
  const report = await callPushFunction({ entry: pushModule, push: "pushRizzplay" }, { env })
  assert.equal(report.tool, "demo")
  assert.equal(report.written.length, 1)
  assert.equal(report.compiled, true)

  const path = rizzplayPath(env, "demo", "any")
  const first = readRizzplay(path)
  assert.notEqual(first.inputHash, "")
  // The context of the tool gives no feature: the rizzplay holds no section of the feature.
  assert.equal(first.full.includes("The feature is on."), false)

  // The config file of the tool changed: the push writes the rizzplay again, with the new hash.
  writeFileSync(configFile, JSON.stringify({ features: { demo: true } }), "utf8")
  const second = await callPushFunction({ entry: pushModule, push: "pushRizzplay" }, { env })
  assert.deepEqual(second.written, [path])

  const again = readRizzplay(path)
  assert.notEqual(again.inputHash, first.inputHash)
  // The context of the tool gives the feature now: the rizzplay holds its section.
  assert.equal(again.full.includes("The feature is on."), true)
})

test("a push of a tool whose rizzplay is in step writes nothing", async () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  const pushModule = writePushModule(dir)
  writeRegistry(env, {
    demo: { rizzdeck: deckFolder, pushFunction: { entry: pushModule, push: "pushRizzplay" } },
  })

  await callPushFunction({ entry: pushModule, push: "pushRizzplay" }, { env })
  const path = rizzplayPath(env, "demo", "any")
  const before = readRizzplay(path)

  const report = await callPushFunction({ entry: pushModule, push: "pushRizzplay" }, { env })

  // The rizzplay is in step: the deck is not compiled again and the file keeps its moment.
  assert.deepEqual(report.written, [])
  assert.deepEqual(report.unchanged, [path])
  assert.equal(report.compiled, false)
  assert.equal(readRizzplay(path).compiledAt, before.compiledAt)
})

test("the push of a tool without a rizzdeck is a refusal", async () => {
  const { env, dir } = machine()
  const pushModule = writePushModule(dir)
  writeRegistry(env, { demo: { pushFunction: { entry: pushModule, push: "pushRizzplay" } } })

  const message = await refusalOf(() => callPushFunction({ entry: pushModule, push: "pushRizzplay" }, { env }))

  // The refusal names the verdict, the cause and the way out.
  assert.match(message, /^REFUSED: the rizzplay of the tool "demo" was not pushed\.$/m)
  assert.match(message, /the entry of the tool "demo" in .*cmoniq-tools\.json names no rizzdeck\./)
  assert.match(message, /Fix: install the deck of the tool, so that the entry of the tool names its rizzdeck:/)
  assert.match(message, /rizzler init <deck> --yes/)
})

test("the push of a tool that the registry does not hold is a refusal", async () => {
  const { env, dir } = machine()
  const pushModule = writePushModule(dir)
  writeRegistry(env, {})

  const message = await refusalOf(() => callPushFunction({ entry: pushModule, push: "pushRizzplay" }, { env }))

  // The cause is the registry that was looked up, not a tool without a rizzdeck.
  assert.match(message, /the registry .*cmoniq-tools\.json holds no tool "demo"\./)
  assert.match(message, /Fix: install the deck of the tool/)
  assert.match(message, /rizzler init <deck> --yes/)
})

test("the push of a tool with a config file that is not there is a refusal", async () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  const configFile = join(dir, "demo.json")
  const pushModule = writePushModule(dir)
  writeRegistry(env, {
    demo: {
      rizzdeck: deckFolder,
      configFiles: [configFile],
      pushFunction: { entry: pushModule, push: "pushRizzplay" },
    },
  })

  const message = await refusalOf(() => callPushFunction({ entry: pushModule, push: "pushRizzplay" }, { env }))

  // The config file is named, not dropped: the push says which file is not there.
  assert.match(message, /the config files of the tool that are not there:/)
  assert.ok(message.includes(configFile), `the refusal does not name the config file:\n${message}`)
  assert.match(message, /Fix: create the config files of the tool/)
  assert.match(message, /rizzler check-tool 'demo'/)
})

test("the push of a tool whose report is not one is a refusal", async () => {
  const { env, dir } = machine()
  const path = join(dir, "broken-push.mjs")
  writeFileSync(path, "export function pushRizzplay() {\n  return { tool: 'demo' }\n}\n", "utf8")

  const message = await refusalOf(() => callPushFunction({ entry: path, push: "pushRizzplay" }, { env }))

  // The field that is wrong is named, so that the tool knows what to fix.
  assert.match(message, /returned a report that is not one: the field "files" holds nothing, not a list of paths\./)
  assert.match(message, /Fix: the report of a push has to hold the fields: tool, files, written, unchanged/)
})

test("a relative entry of the push function is resolved against the folder that is named", async () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  const pushModule = writePushModule(dir)
  writeRegistry(env, {
    demo: { rizzdeck: deckFolder, pushFunction: { entry: "demo-push.mjs", push: "pushRizzplay" } },
  })

  const report = await callPushFunction({ entry: "demo-push.mjs", push: "pushRizzplay" }, { env, base: dir })

  // The base of the relative entry is the folder that was named, not the working folder.
  assert.equal(report.tool, "demo")
})

test("the call of the push function of a tool is written into the archive of cmon-logging", async () => {
  const { env, dir } = machine()
  const deckFolder = join(dir, "demo-deck")
  writeDeck(deckFolder, "demo")
  const pushModule = writePushModule(dir)
  writeRegistry(env, {
    demo: { rizzdeck: deckFolder, pushFunction: { entry: pushModule, push: "pushRizzplay" } },
  })

  const logDir = join(dir, "logs")
  const logger = createRizzlerLogger({ logDir, console: false })
  setLogger(logger)
  try {
    const report = await callPushFunction({ entry: pushModule, push: "pushRizzplay" }, { env })
    assert.equal(report.tool, "demo")
    logger.close()

    const lines = readArchiveLines(logDir)
    const call = lines.map(fieldsOfLine).find((fields) => fields["event"] === "rizzler.push_function.answered")
    assert.ok(call, `the archive names no outcome of the call:\n${lines.join("\n")}`)
    // The line names what was asked and what came back.
    assert.equal(call["entry"], pushModule)
    assert.equal(call["push"], "pushRizzplay")
    assert.equal(call["tool"], "demo")
    assert.equal(call["dry_run"], "false")
    assert.notEqual(call["file_count"], "missing")
    assert.notEqual(call["written_count"], "missing")
  } finally {
    setLogger(undefined)
  }
})
