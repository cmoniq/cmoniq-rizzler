/**
 * The check of the service of a rizzdeck.
 *
 * The service of a deck names the command that starts the service of the tool, the address that
 * answers whether the service is healthy and whether a configuration has to be there before the
 * service starts. The init and the update of the tool copy these three values into the entry of
 * the tool in the registry of the tools of the machine.
 */
import { isPlainObject } from "@cmoniq/cmoniq-config"
import type { RizzdeckProblem } from "./errors.js"
import { checkAllowedKeys } from "./validate-checks.js"

/** The fields the service of a rizzdeck holds. */
const SERVICE_FIELDS = ["command", "healthUrl", "needsConfig"] as const

/** The protocols a health address of a service may use. */
const ALLOWED_HEALTH_PROTOCOLS = new Set(["http:", "https:"])

/**
 * Check the service of a rizzdeck; a deck that names no service names no service.
 *
 * The value is read as it was written in the file of the deck: a deck that was never validated
 * holds whatever its file holds.
 */
export function checkService(service: unknown, problems: RizzdeckProblem[]): void {
  if (service === undefined) return
  if (!isPlainObject(service)) {
    problems.push({
      cause: "the service of the rizzdeck is not an object.",
      nearest: "A service holds a command, a health URL and whether a configuration is needed.",
      wayOut: "Write the service of the rizzdeck as an object with those three values.",
    })
    return
  }

  checkAllowedKeys(service, SERVICE_FIELDS, "the service of the rizzdeck", problems)

  const command = service["command"]
  if (!Array.isArray(command) || command.length === 0) {
    problems.push({
      cause: "the command of the service of the rizzdeck is no command.",
      nearest: "A command is a list of texts that names a program and its arguments.",
      wayOut: "Write the command of the service of the rizzdeck as a list of texts.",
    })
  } else if (!command.every((part) => typeof part === "string" && part.trim().length > 0)) {
    problems.push({
      cause: "the command of the service of the rizzdeck holds a part that is no text.",
      nearest: "A command is a list of texts that names a program and its arguments.",
      wayOut: "Write every part of the command of the service of the rizzdeck as a text.",
    })
  }

  const healthUrl = service["healthUrl"]
  if (typeof healthUrl !== "string" || healthUrl.trim().length === 0) {
    problems.push({
      cause: "the health URL of the service of the rizzdeck is no address.",
      nearest: `A health URL is an address that answers whether the service is healthy, such as "http://127.0.0.1:8787/health".`,
      wayOut: "Write the health URL of the service of the rizzdeck as an http(s) address.",
    })
  } else {
    let parsed: URL | undefined
    try {
      parsed = new URL(healthUrl.trim())
    } catch {
      parsed = undefined
    }
    if (parsed === undefined) {
      problems.push({
        cause: `the health URL of the service of the rizzdeck is the unreadable address "${healthUrl}".`,
        nearest: `A health URL is an address that answers whether the service is healthy, such as "http://127.0.0.1:8787/health".`,
        wayOut: "Write the health URL of the service of the rizzdeck as an http(s) address.",
      })
    } else if (!ALLOWED_HEALTH_PROTOCOLS.has(parsed.protocol)) {
      problems.push({
        cause: `the health URL of the service of the rizzdeck uses the protocol "${parsed.protocol}".`,
        nearest: "A health URL is an http(s) address.",
        wayOut: "Write the health URL of the service of the rizzdeck as an http(s) address.",
      })
    }
  }

  if (typeof service["needsConfig"] !== "boolean") {
    problems.push({
      cause: "the needsConfig of the service of the rizzdeck is no yes-or-no value.",
      nearest: "needsConfig answers whether the tool needs a configuration before the service can start.",
      wayOut: "Write the needsConfig of the service of the rizzdeck as true or false.",
    })
  }
}
