A rizzdeck folder holds `rizzdeck.json` plus referenced slice/file markdown:

```
rizzdeck/
├── rizzdeck.json
├── slices/commands.md
└── files/offline-mode.md
```

| Field | Purpose |
| --- | --- |
| `schemaVersion` | `1` |
| `tool`, `version` | Tool name (e.g. `rattorney`) and deck version |
| `configDefaults?` | Base tool config beneath developer config files |
| `service?` | The service of the tool: `command` (the arguments of the program that starts it), `healthUrl` (the address that answers whether it is healthy) and `needsConfig` (whether a configuration has to be there before it starts); `<tool> init` and `<tool> update` copy the three values into the entry of the tool in the tools registry |
| `workflows?` | Optional workflow specification file relative to `rizzdeck/` and strictly inside the enclosing project folder (e.g. `../WORKFLOWS.md`); included in the rizzplay inputs so workflow edits trigger drift detection |
| `conditions?` | Named deck conditions |
| `skills[]` | Usage skills (`id`, `title`, `description`, `license?`, `rizzplay`, `adherenceChecks?`, `sections[]`) |
| `reminders[]?` | Session reminders (`id`, `title`, `situation?`, `triggers?`, `adherenceChecks?`, `forms`, `standaloneFallback`) |
| `conditionalInstructions[]?` | Event-triggered instructions (either hand-authored with `on`/`trigger`/`until`/`forms`, or `{ workflow, when?, priority?, priorityWhen?, standaloneFallback?, followUpCheck?, followUpChecks?, situationCheck?, adherenceChecks? }` compiled from `Step commands` in the declared `workflows` file) |
| `contributions[]?` | Declarative live-guidance templates (`id`, `label`, `on`, `factKeys`, `forms`, optional `wireId`, `supersedesLegacyRuleId`, `match`, `pace`, `maxAgeMs`, `settledBy`, `followUpCheck`/`followUpChecks`, `situationCheck`, `adherenceChecks?`; zero executable payloads) |

```json
{
  "id": "use-demo",
  "title": "Using the demo tool",
  "description": { "base": "One sentence saying what the skill is for." },
  "license": "Apache-2.0",
  "sections": [{ "id": "commands", "heading": "Commands", "slices": [{ "file": "slices/commands.md" }] }]
}
```

- `id` names the compiled folder (`skills/<id>/SKILL.md`), rizzplay key, and tools-registry entry.
- `description.activeParts` adds conditional whole sentences (never mid-sentence fragments).
- Sections hold `id`, `heading?`, `when?`, `slices[]`; slices hold either `file` (relative to `rizzdeck/`) or `workflow` (a `WF-<PREFIX>-NN` ID defined in the declared `workflows` file), plus optional `when`, `emphasis`, and `triggers`. Slice prose lives in markdown or workflow files, never inline in JSON.
- Workflow-backed `conditionalInstructions` entries (`{ "workflow": "WF-DEMO-01", "when"?, "priority"?, "priorityWhen"?, "standaloneFallback"?, "followUpCheck"?, "followUpChecks"?, "situationCheck"?, "adherenceChecks"? }`) compile each `Step commands:` group of that workflow into one `tool.before` instruction with `until: "step-end"`, inlining referenced steps and recovery branches of other workflows in the same declared workflow file while keeping pointers to external workflows as written. Two `tool.before` conditional instructions in the same rizzdeck (manual or workflow-compiled) may never map to the same command or MCP tool.
- Reminder `situation` finishes "You need it when ..."; `situation` and `triggers` must be paired (one without the other is refused):

```json
{
  "id": "finish-the-list",
  "title": "Finish the list",
  "situation": "you close a task",
  "triggers": [{ "tools": ["mcp__demo__close_task"] }, { "commandMatches": "demo task close" }],
  "forms": { "fullFile": "files/finish-the-list.md", "brief": "…", "nudge": "…" }
}
```

- `adherenceChecks?` (optional on a skill, reminder, or conditional instruction): list of `{ id, where, run }` entries where `id` is unique across the whole rizzdeck, `where` is `"pre-commit"` or `"land-gate"`, and `run` is a script path relative to and strictly inside `rizzdeck/`. A compile leaves `adherenceChecks` out of both `SKILL.md` and `rizzplay/<tool>.json`.

The compiler reports every schema/file error in one refusal and writes nothing when invalid.
