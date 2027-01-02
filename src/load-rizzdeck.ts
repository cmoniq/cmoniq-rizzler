/**
 * The loading of a rizzdeck: the folder that holds `rizzdeck.json` and the files it names.
 *
 * The loader reads and nothing more: it does not judge the deck, because the validation is a
 * separate step that names every problem of a deck at once.
 */
import { existsSync, readFileSync } from "node:fs"
import { dirname, isAbsolute, join, resolve } from "node:path"
import { isPlainObject } from "@cmoniq/cmoniq-config"
import { RIZZDECK_DOCUMENT_KEYS, type Rizzdeck } from "./types.js"
import { resolveDeclaredWorkflowPath } from "./workflow-parse.js"

/** The name of the folder that holds a rizzdeck, beside the code of the package that ships it. */
export const DECK_FOLDER_NAME = "rizzdeck"

/** The name of the file that holds a rizzdeck. */
export const RIZZDECK_FILE_NAME = "rizzdeck.json"

/**
 * The files a rizzdeck names, by their name relative to the rizzdeck folder.
 *
 * A slice names a file and a prompt names the file of its full form; the walk finds both
 * without judging the deck, because a deck that does not hold together is refused by the
 * validation and not by the loading.
 */
function collectNamedFiles(value: unknown, names: Set<string>): void {
  if (Array.isArray(value)) {
    value.forEach((item) => collectNamedFiles(item, names))
    return
  }
  if (!isPlainObject(value)) return
  for (const [key, item] of Object.entries(value)) {
    if ((key === "file" || key === "fullFile") && typeof item === "string" && item.length > 0) names.add(item)
    else collectNamedFiles(item, names)
  }
}

/** The path of the rizzdeck.json of a folder, or the file itself when it is given. */
function rizzdeckFileOf(path: string): { readonly file: string; readonly folder: string } {
  const absolute = resolve(path)
  if (absolute.endsWith(".json")) return { file: absolute, folder: dirname(absolute) }
  return { file: join(absolute, RIZZDECK_FILE_NAME), folder: absolute }
}

/** The refusal of a rizzdeck file that cannot be read. */
function unreadableMessage(file: string, folder: string, detail: string): string {
  return [
    `ERROR: the rizzdeck file ${file} cannot be read: ${detail}`,
    `  Read the file ${file} and fix the JSON in it, or point the caller at a rizzdeck that is there.`,
    `  The folder of the rizzdeck is ${folder}.`,
  ].join("\n")
}

/**
 * Read a rizzdeck: the schema of the tool and the text of every file it names.
 *
 * The path is the folder of the rizzdeck or the file `rizzdeck.json` itself. A file that the
 * deck names but that is not there is not a refusal of the loading: the validation names it,
 * because only the validation knows which file belongs where.
 */
export function loadRizzdeck(path: string): Rizzdeck {
  const { file, folder } = rizzdeckFileOf(path)
  if (!existsSync(file)) {
    throw new Error(
      [
        `ERROR: the rizzdeck file ${file} does not exist.`,
        `  Read a rizzdeck that is there, or create ${file} with the schema of a rizzdeck.`,
        `  The folder of the rizzdeck is ${folder}.`,
      ].join("\n"),
    )
  }

  let raw: string
  try {
    raw = readFileSync(file, "utf8")
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause)
    throw new Error(unreadableMessage(file, folder, detail), { cause })
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause)
    throw new Error(unreadableMessage(file, folder, `it holds no JSON (${detail})`), { cause })
  }
  if (!isPlainObject(parsed)) {
    throw new Error(
      [
        `ERROR: the rizzdeck file ${file} holds no object.`,
        `  Write the rizzdeck as a JSON object, or point the caller at a rizzdeck that is one.`,
      ].join("\n"),
    )
  }

  const names = new Set<string>()
  collectNamedFiles(parsed, names)

  const files: Record<string, string> = {}
  for (const name of names) {
    const filePath = isAbsolute(name) ? name : join(folder, name)
    if (!existsSync(filePath)) continue
    files[name] = readFileSync(filePath, "utf8")
  }

  const document = parsed as Record<string, unknown>
  const rawWorkflows = document["workflows"]
  let workflowContent: string | undefined
  if (typeof rawWorkflows === "string" && rawWorkflows.trim().length > 0) {
    const resolvedWorkflow = resolveDeclaredWorkflowPath(folder, rawWorkflows)
    if (resolvedWorkflow.ok) {
      workflowContent = readFileSync(resolvedWorkflow.realPath, "utf8")
    }
  }
  const deck: Rizzdeck = {
    schemaVersion: document["schemaVersion"] as number,
    tool: document["tool"] as string,
    version: document["version"] as string,
    configDefaults: document["configDefaults"] as Record<string, unknown> | undefined,
    ...(document["service"] !== undefined
      ? { service: document["service"] as Rizzdeck["service"] }
      : {}),
    ...(rawWorkflows !== undefined ? { workflows: rawWorkflows as string } : {}),
    ...(workflowContent !== undefined ? { workflowContent } : {}),
    conditions: document["conditions"] as Rizzdeck["conditions"],
    skills: (document["skills"] ?? []) as Rizzdeck["skills"],
    reminders: document["reminders"] as Rizzdeck["reminders"],
    conditionalInstructions: document["conditionalInstructions"] as Rizzdeck["conditionalInstructions"],
    ...(document["contributions"] !== undefined
      ? { contributions: document["contributions"] as Rizzdeck["contributions"] }
      : {}),
    files,
    source: file,
  }
  Object.defineProperty(deck, RIZZDECK_DOCUMENT_KEYS, {
    value: Object.keys(document),
    enumerable: false,
  })
  return deck
}
