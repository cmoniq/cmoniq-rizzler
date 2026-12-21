/**
 * The surface of a session: what a session reaches of a tool.
 *
 * A session of OpenCode reaches the tools of a tool through the plugin of the harness, so it
 * gets the prompts of the tools and of the command line. A session of Claude Code or of
 * Antigravity reaches them only when the IDE is wired to the MCP server of the tool, and a
 * program that is none of these reaches the command line only.
 */
import { mcpServerWired, type AgenticIde } from "@cmoniq/cmoniq-ide-adapter"

/**
 * The surface of a session for one tool.
 *
 * The surface names what the session reaches of the tool: the tools and the command line, or
 * the command line alone. A tool whose deck reads no surface has one rizzplay for every
 * session, so the surface decides nothing for it.
 */
export function sessionSurface(
  program: string,
  tool: string,
  env: NodeJS.ProcessEnv = process.env,
): "tools+cli" | "cli" {
  if (program === "opencode") return "tools+cli"
  if (program === "antigravity" || program === "claude-code" || program === "codex") {
    return mcpServerWired(program as AgenticIde, tool, env) ? "tools+cli" : "cli"
  }
  return "cli"
}
