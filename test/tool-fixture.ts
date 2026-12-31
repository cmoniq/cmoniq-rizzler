/**
 * The fixtures of a tool on a machine of its own.
 *
 * Every test of the install, the sync and the check runs on a machine of its own: a temp home, a
 * temp config, a temp registry of the tools and a temp store of the rizzplays. The deck of the
 * tests is written into the temp folder, the IDEs are put on the machine, and the plugin slot of
 * the Cmoniq IDE adapter is installed in the IDEs that serve rizzstructions.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import {
  type AgenticIde,
  idePluginSlot,
  isolatedIdeEnv,
  resolveInterfaceModulePath,
  skillAreaDir,
} from "@cmoniq/cmoniq-ide-adapter"

/** A machine of its own: the env that names its folders and its registry of the tools. */
export function machine(): { readonly env: NodeJS.ProcessEnv; readonly dir: string } {
  const dir = mkdtempSync(join(tmpdir(), "rizz-tool-install-"))
  // Every IDE of the machine lives in the folder of the test, whatever the shell pins.
  const ideEnv = isolatedIdeEnv(dir)
  const configDir = ideEnv.XDG_CONFIG_HOME
  const home = ideEnv.HOME
  const playbook = join(dir, "playbook")
  mkdirSync(configDir, { recursive: true })
  mkdirSync(home, { recursive: true })
  mkdirSync(playbook, { recursive: true })
  return {
    dir,
    env: {
      ...process.env,
      ...ideEnv,
      CMONIQ_TOOLS_FILE: join(configDir, "cmoniq-tools.json"),
      RIZZSTRUCTIONS_CONFIG_DIR: playbook,
    },
  }
}

/** The registry of the tools of the machine. */
export function writeRegistry(env: NodeJS.ProcessEnv, tools: Record<string, unknown>): void {
  writeFileSync(env["CMONIQ_TOOLS_FILE"]!, JSON.stringify({ version: 1, tools }, null, 2), "utf8")
}

/** The registry of the tools of the machine, read back. */
export function readRegistry(env: NodeJS.ProcessEnv): { tools: Record<string, Record<string, unknown>> } {
  return JSON.parse(readFileSync(env["CMONIQ_TOOLS_FILE"]!, "utf8")) as {
    tools: Record<string, Record<string, unknown>>
  }
}

/**
 * A deck with two skills and a reminder that reads the surface of the session.
 *
 * The reminder makes the deck read the surface, so that the store holds a rizzplay per surface;
 * the skills are compiled for every IDE. A deck that names a service carries the three values of
 * the service of the tool.
 */
export function writeDeck(folder: string, tool: string, service?: Record<string, unknown>): void {
  mkdirSync(join(folder, "slices"), { recursive: true })
  mkdirSync(join(folder, "files"), { recursive: true })
  writeFileSync(join(folder, "slices", "overview.md"), "# Overview\n\nThe demo tool.\n", "utf8")
  writeFileSync(join(folder, "files", "reminder.md"), "Keep the demo small.\n", "utf8")
  const skill = (id: string): Record<string, unknown> => ({
    id,
    license: "FSL-1.1-ALv2",
    title: `Using ${tool}`,
    description: { base: `Use ${tool} through its command line.` },
    rizzplay: { priority: "normal", forms: { brief: "B.", nudge: "N." } },
    sections: [{ id: "overview", heading: "Overview", slices: [{ file: "slices/overview.md" }] }],
  })
  const deck: Record<string, unknown> = {
    schemaVersion: 1,
    tool,
    version: "1.0.0",
    configDefaults: { features: { demo: true } },
    ...(service === undefined ? {} : { service }),
    skills: [skill("use-demo"), skill("use-demo-notes")],
    reminders: [
      {
        id: "demo-reminder",
        title: "The demo reminder",
        when: { eq: { path: "target.surface", value: "cli" } },
        forms: {
          fullFile: "files/reminder.md",
          brief: "Keep the demo small.",
          nudge: "Keep the demo small.",
        },
      },
    ],
  }
  writeFileSync(join(folder, "rizzdeck.json"), JSON.stringify(deck, null, 2), "utf8")
}

/** Install the plugin of the interface into an IDE, so that rizzstructions reaches it. */
export function installPlugin(ide: AgenticIde, env: NodeJS.ProcessEnv): void {
  const slot = idePluginSlot(ide, resolveInterfaceModulePath(), env)
  for (const file of slot.files) {
    mkdirSync(dirname(file.path), { recursive: true })
    writeFileSync(file.path, file.content, "utf8")
  }
}

/** The skill files of the skill folder of an IDE. */
export function skillFiles(ide: AgenticIde, env: NodeJS.ProcessEnv): string[] {
  const folder = skillAreaDir(ide, env)
  if (!existsSync(folder)) return []
  return readdirSync(folder)
    .filter((name) => existsSync(join(folder, name, "SKILL.md")))
    .map((name) => join(folder, name, "SKILL.md"))
    .sort()
}

/** Put both IDEs on the machine: the folder of the plugins is what makes an IDE installed. */
export function installIdes(env: NodeJS.ProcessEnv): void {
  mkdirSync(join(env["XDG_CONFIG_HOME"]!, "opencode", "plugins"), { recursive: true })
  mkdirSync(join(env["HOME"]!, ".claude", "plugins"), { recursive: true })
}
