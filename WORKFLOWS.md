# rizzler — Workflows

The jobs of a developer and an agent with rizzler: change what a tool tells the agents, and find out why its skills do not arrive.

---

## `WF-RZL-01` — Change what a tool tells the agents

- **Kind:** `dev`
- **Traces to:** `SRQ-RZL-001`, `SRQ-RZL-002`, `SRQ-RZL-007`
- **Actor & surfaces:** Developer or agent · `rizzdeck/` of the tool, `rizzler` CLI, Git
- **Trigger:** A skill or a reminder of a tool is wrong, outdated or missing
- **Interaction budget:** `2` commands
- **Success criterion:** `rizzler compile --check` exits `0`, and the commit holds the deck and its compiled files
- **Proof:** `test/cli.test.ts` (`WF-RZL-01`). No test covers Steps 1, 3 and 5.

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | `rizzdeck/` | Edit the slice, never the compiled skill file | The source holds the new text | Step 2 |
| 2 | CLI | In the folder of the tool, run `rizzler compile`, without `--skills` | `skills/` and `rizzplay/` are written | Step 3 |
| 3 | `skills/` | Read the changed skill files | The text reads as intended | Step 4 |
| 4 | CLI | Run `rizzler compile --check` | Exit `0` | Step 5 |
| 5 | Git | Commit `rizzdeck/`, `skills/` and `rizzplay/` together | Source and compiled files stay in step | Done |

- **Recovery & edge branches:**
  - **The deck is broken:** nothing is written, and the refusal names every problem → fix them all, then rejoin Step 2.
  - **`--check` names a file:** exit `1` with the command that writes it → run that command, then rejoin Step 3.

---

## `WF-RZL-02` — Find out why the skills of a tool do not arrive

- **Kind:** `agent`
- **Traces to:** `SRQ-RZL-005`, `SRQ-RZL-010`
- **Actor & surfaces:** Agent or developer · `rizzler` CLI, CLI of the tool
- **Trigger:** An agent lacks a skill, or follows an old text
- **Interaction budget:** `3` commands
- **Success criterion:** `rizzler check-tool <tool>` exits `0`
- **Proof:** `test/check-tool-cli.test.ts` (`WF-RZL-02`), `test/update-cli.test.ts` (`WF-RZL-02`)

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | CLI | Run `rizzler check-tool <tool>` | Exit `1` names each missing, outdated or left-over file by IDE | Step 2 |
| 2 | CLI | Run `<tool> update` | The skills of the tool are written again | Step 3 |
| 3 | CLI | Run `rizzler check-tool <tool>` again | Exit `0` | Done |

- **Recovery & edge branches:**
  - **Exit `0` at Step 1:** the files are right → look at the triggers of the skill, clean end.
  - **Tool not registered:** the refusal lists the registered tools → correct the name, or install the tool, then rejoin Step 1.
  - **Tool without a rizzdeck:** it has no skills to deliver, clean end.
  - **Recorded files are missing:** the report names them and the registry → reinstall the skills of the tool, then rejoin Step 3.
