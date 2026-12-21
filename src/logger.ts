/**
 * The logger of rizzler.
 *
 * The lines of rizzler go through cmon-logging into the archive of the machine; the logger is
 * made when the first line is written.
 */
import { createLogger, type Logger, type LoggerOptions } from "@cmoniq/cmoniq-logging"

/** The name of rizzler in the archive and in the names of the events. */
const PROGRAM_NAME = "rizzler"

let current: Logger | undefined

/**
 * A logger of rizzler: its own archive, and the verdict of a line on the console.
 *
 * The archive keeps the level, the event and the fields of every line; the console shows the
 * line as the library wrote it.
 */
export function createRizzlerLogger(options: LoggerOptions = {}): Logger {
  return createLogger({ name: PROGRAM_NAME, ...options })
}

/** The logger of rizzler; a run without one gets one. */
export function getLogger(): Logger {
  current ??= createRizzlerLogger()
  return current
}

/** The logger that the next line of rizzler goes to; a host mounts its own. */
export function setLogger(logger: Logger | undefined): void {
  current = logger
}
