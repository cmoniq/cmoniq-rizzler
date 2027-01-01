/**
 * Stopping the background service of a Cmoniq tool during uninstall (SRQ-RZL-011, SRQ-RZL-015).
 *
 * A tool that declares a service in `cmoniq-tools.json` stops that service when it is removed from
 * the machine:
 * - When `serviceOwner` names a supervisor (`systemd-user`), the stop goes through the supervisor
 *   command (`systemctl --user stop <unit>`).
 * - When the tool owns its own service (`{ kind: "tool" }`, the default), a local loopback service
 *   identified by `service.healthUrl` is stopped by signalling the listening process with SIGTERM
 *   and waiting for it to exit.
 *
 * If no service is registered or no service is running, stopping finishes quietly without an error.
 */
import { spawnSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync, readlinkSync } from "node:fs"
import {
  cmoniqToolsPath,
  isLoopbackUiUrl,
  supervisorCommand,
  validateServiceOwner,
  type CmoniqToolEntry,
} from "@cmoniq/cmoniq-config"

/** Maximum time to wait for a supervisor stop command, in milliseconds. */
const SUPERVISOR_STOP_TIMEOUT_MS = 10_000

/** Maximum time to wait for a signalled service process to exit cleanly, in milliseconds. */
const STOP_WAIT_TIMEOUT_MS = 2_000

/** Maximum time to wait after a force-kill signal, in milliseconds. */
const FORCE_WAIT_TIMEOUT_MS = 500

/** Interval between process-exit checks, in milliseconds. */
const STOP_POLL_INTERVAL_MS = 25

/** Hexadecimal TCP state code for `TCP_LISTEN` in `/proc/net/tcp` and `/proc/net/tcp6`. */
const PROC_TCP_LISTEN_STATE = "0A"

/** Allowed local bind addresses in `/proc/net/tcp` (127.0.0.1 and 0.0.0.0 in little-endian hex). */
const LOOPBACK_OR_ANY_IPV4_HEX = new Set(["0100007F", "00000000"])

/** Allowed local bind addresses in `/proc/net/tcp6` (::1, ::, ::ffff:127.0.0.1, ::ffff:0.0.0.0). */
const LOOPBACK_OR_ANY_IPV6_HEX = new Set([
  "00000000000000000000000001000000",
  "00000000000000000000000000000000",
  "0000000000000000FFFF00000100007F",
  "0000000000000000FFFF000000000000",
])

/** Everything needed to stop the service of a tool during removal. */
export interface StopToolServiceInput {
  /** The name of the tool being removed. */
  readonly tool: string
  /** The registry entry of the tool before its service record is deleted. */
  readonly entry: CmoniqToolEntry | undefined
  /** The environment of the machine; defaults to `process.env`. */
  readonly env?: NodeJS.ProcessEnv
  /** Write and stop nothing when true. */
  readonly dryRun?: boolean
  /** Optional supervisor command runner override for tests. */
  readonly runSupervisor?: (command: readonly string[], env: NodeJS.ProcessEnv) => number | null
}

/** What stopping the service of a tool did. */
export interface ServiceStopReport {
  /** Whether a running service was stopped. */
  readonly stopped: boolean
  /** How the stop was performed: through a supervisor, by signal, or not needed. */
  readonly method: "none" | "supervisor" | "signal"
}

/** Sleep synchronously for the given duration in milliseconds without busy-spinning. */
function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

/** Parse the local TCP port from a loopback `healthUrl`, or `undefined` if not loopback/invalid. */
function loopbackPortOf(healthUrl: string): number | undefined {
  const trimmed = healthUrl.trim()
  if (trimmed.length === 0 || !isLoopbackUiUrl(trimmed)) return undefined
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return undefined
  }
  if (parsed.port.length > 0) {
    const port = Number(parsed.port)
    return Number.isInteger(port) && port > 0 && port <= 65535 ? port : undefined
  }
  if (parsed.protocol === "http:") return 80
  if (parsed.protocol === "https:") return 443
  return undefined
}

/** Collect socket inodes listening on `port` from `/proc/net/tcp` or `/proc/net/tcp6`. */
function readListeningInodesFromProcFile(
  procPath: string,
  portHex: string,
  allowedAddresses: ReadonlySet<string>,
): string[] {
  if (!existsSync(procPath)) return []
  let content: string
  try {
    content = readFileSync(procPath, "utf8")
  } catch {
    return []
  }
  const inodes: string[] = []
  const lines = content.split("\n")
  for (let i = 1; i < lines.length; i += 1) {
    const columns = lines[i]!.trim().split(/\s+/)
    if (columns.length < 10) continue
    const localAddress = columns[1]!
    const state = columns[3]!
    const inode = columns[9]!
    if (state.toUpperCase() !== PROC_TCP_LISTEN_STATE) continue
    const colon = localAddress.indexOf(":")
    if (colon === -1) continue
    const addrHex = localAddress.slice(0, colon).toUpperCase()
    const entryPortHex = localAddress.slice(colon + 1).toUpperCase()
    if (entryPortHex !== portHex) continue
    if (!allowedAddresses.has(addrHex)) continue
    if (inode !== "0") inodes.push(inode)
  }
  return inodes
}

/** Find PIDs on Linux holding any of the given listening socket inodes. */
function findPidsBySocketInodes(inodes: ReadonlySet<string>): number[] {
  if (inodes.size === 0) return []
  let procEntries: string[]
  try {
    procEntries = readdirSync("/proc")
  } catch {
    return []
  }
  const pids: number[] = []
  for (const entry of procEntries) {
    if (!/^\d+$/.test(entry)) continue
    const pid = Number(entry)
    if (pid === process.pid) continue
    let fds: string[]
    try {
      fds = readdirSync(`/proc/${entry}/fd`)
    } catch {
      continue
    }
    let matched = false
    for (const fd of fds) {
      let target: string
      try {
        target = readlinkSync(`/proc/${entry}/fd/${fd}`)
      } catch {
        continue
      }
      if (!target.startsWith("socket:[") || !target.endsWith("]")) continue
      const inode = target.slice("socket:[".length, -1)
      if (inodes.has(inode)) {
        matched = true
        break
      }
    }
    if (matched) pids.push(pid)
  }
  return pids
}

/** Find local PIDs listening on a loopback TCP port. */
function findListeningPids(port: number): number[] {
  if (process.platform === "linux") {
    const portHex = port.toString(16).toUpperCase().padStart(4, "0")
    const inodes = new Set<string>([
      ...readListeningInodesFromProcFile("/proc/net/tcp", portHex, LOOPBACK_OR_ANY_IPV4_HEX),
      ...readListeningInodesFromProcFile("/proc/net/tcp6", portHex, LOOPBACK_OR_ANY_IPV6_HEX),
    ])
    return findPidsBySocketInodes(inodes)
  }
  if (process.platform === "darwin") {
    // connection: outside — macOS lsof lookup for a loopback listener when /proc is absent
    const result = spawnSync("lsof", ["-ti", `tcp:${port}`, "-sTCP:LISTEN"], {
      encoding: "utf8",
      timeout: STOP_WAIT_TIMEOUT_MS,
    })
    if (result.status !== 0 || !result.stdout) return []
    return result.stdout
      .split(/\s+/)
      .map((line) => Number(line.trim()))
      .filter((pid) => Number.isInteger(pid) && pid > 0 && pid !== process.pid)
  }
  return []
}

/** Whether a process is still alive (treating Linux zombies as already exited). */
function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
  } catch {
    return false
  }
  if (process.platform === "linux") {
    try {
      const status = readFileSync(`/proc/${pid}/status`, "utf8")
      if (/^State:\s*Z\b/m.test(status)) return false
    } catch {
      return false
    }
  }
  return true
}

/** Wait until all given PIDs have exited, up to `timeoutMs`. */
function waitForPidsExit(pids: readonly number[], timeoutMs: number): number[] {
  const deadline = Date.now() + timeoutMs
  let remaining = pids.filter(isProcessAlive)
  while (remaining.length > 0 && Date.now() < deadline) {
    sleepSync(STOP_POLL_INTERVAL_MS)
    remaining = remaining.filter(isProcessAlive)
  }
  return remaining
}

/** Run a supervisor stop command (`systemctl --user stop <unit>`). */
function defaultRunSupervisor(command: readonly string[], env: NodeJS.ProcessEnv): number | null {
  const [binary, ...args] = command
  if (!binary) return null
  // connection: outside — the systemd user manager that owns the service of the tool
  const result = spawnSync(binary, args, {
    env,
    stdio: "ignore",
    timeout: SUPERVISOR_STOP_TIMEOUT_MS,
  })
  return result.error ? null : result.status
}

/**
 * Stop the background service of a Cmoniq tool when one is registered and running.
 *
 * Finishes quietly without an error when no service is declared or no service is running.
 */
export function stopToolService(input: StopToolServiceInput): ServiceStopReport {
  if (input.dryRun === true || input.entry === undefined || input.entry.service === undefined) {
    return { stopped: false, method: "none" }
  }
  const env = input.env ?? process.env
  const owner = validateServiceOwner(cmoniqToolsPath(env), input.tool, input.entry.serviceOwner)
  const supervisor = supervisorCommand(owner, "stop")
  if (supervisor !== undefined) {
    const runner = input.runSupervisor ?? defaultRunSupervisor
    const status = runner(supervisor, env)
    return { stopped: status === 0, method: "supervisor" }
  }

  const port = loopbackPortOf(input.entry.service.healthUrl)
  if (port === undefined) return { stopped: false, method: "none" }

  const pids = findListeningPids(port)
  if (pids.length === 0) return { stopped: false, method: "none" }

  const signaled: number[] = []
  for (const pid of pids) {
    try {
      process.kill(pid, "SIGTERM")
      signaled.push(pid)
    } catch {
      // Process may have exited concurrently; ignore.
    }
  }
  if (signaled.length === 0) return { stopped: false, method: "none" }

  const stubborn = waitForPidsExit(signaled, STOP_WAIT_TIMEOUT_MS)
  if (stubborn.length > 0) {
    for (const pid of stubborn) {
      try {
        process.kill(pid, "SIGKILL")
      } catch {
        // Process may have exited concurrently; ignore.
      }
    }
    waitForPidsExit(stubborn, FORCE_WAIT_TIMEOUT_MS)
  }

  return { stopped: true, method: "signal" }
}
