/**
 * The report of a push: what a push of the rizzplay of a tool did.
 *
 * The schema of the report is the one source of the report: the type of the report and the
 * check of a report that comes from another module are both read from it.
 */
import { getLogger } from "./logger.js"

/**
 * The fields of the report of a push, and the kind each field holds.
 *
 * The schema holds the kind of every field, so that a report that comes from another module is
 * checked against the same facts that the type of the report says.
 */
export const PUSH_REPORT_SCHEMA = {
  /** The name of the tool the report belongs to. */
  tool: "name",
  /** The files of the store that hold the rizzplay of the tool. */
  files: "paths",
  /** The files of the store that were written. */
  written: "paths",
  /** The files of the store that were in step and were left as they were. */
  unchanged: "paths",
  /** The hash of the files the rizzplay was compiled from. */
  inputHash: "hash",
  /** Whether the deck was compiled again. */
  compiled: "flag",
  /** Whether the push wrote nothing. */
  dryRun: "flag",
} as const

/** The type each kind of a field of a report holds. */
interface ReportFieldTypes {
  readonly name: string
  readonly paths: readonly string[]
  readonly hash: string
  readonly flag: boolean
}

/** What a push of the rizzplay of a tool did. */
export type PushRizzplayReport = {
  readonly [Field in keyof typeof PUSH_REPORT_SCHEMA]: ReportFieldTypes[typeof PUSH_REPORT_SCHEMA[Field]]
}

/**
 * The problem of a report that is not one, or nothing when the report holds together.
 *
 * The field that is wrong is named, so that the tool that wrote the report knows what to fix.
 */
export function checkPushReport(report: unknown): string | undefined {
  if (typeof report !== "object" || report === null || Array.isArray(report)) {
    return `the report is ${valueOf(report)}, not an object.`
  }
  const fields = report as Record<string, unknown>
  for (const [name, kind] of Object.entries(PUSH_REPORT_SCHEMA)) {
    const value = fields[name]
    if (kind === "paths") {
      if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
        return `the field "${name}" holds ${valueOf(value)}, not a list of paths.`
      }
      continue
    }
    if (kind === "flag") {
      if (typeof value !== "boolean") {
        return `the field "${name}" holds ${valueOf(value)}, not true or false.`
      }
      continue
    }
    if (typeof value !== "string" || (kind === "name" && value.length === 0)) {
      return `the field "${name}" holds ${valueOf(value)}, not ${kind === "name" ? "the name of a tool" : "a hash"}.`
    }
  }
  return undefined
}

/**
 * The value of a field, as a reader can act on it.
 *
 * A refusal that says only "the value is wrong" sends the reader after the wrong thing.
 */
export function valueOf(value: unknown): string {
  if (typeof value === "string") return `"${value}"`
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  if (value === undefined) return "nothing"
  if (value === null) return "null"
  try {
    return JSON.stringify(value) ?? String(value)
  } catch (cause) {
    getLogger().warn("the value of a field of a report cannot be written", {
      event: "rizzler.report_value.unwritable",
      err: cause instanceof Error ? cause : new Error(String(cause)),
    })
    return "a value that cannot be written"
  }
}
