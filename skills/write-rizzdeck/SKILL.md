---
name: "write-rizzdeck"
description: "Write the rizzdeck of a Cmoniq tool: the schema of the deck, the conditions that ask the machine, the slices that are written once and used many times, the rizzplay forms that rizzstructions delivers, and the compile and the check that keep the deck and the files of the tool in step."
license: "Apache-2.0"
---

# Writing a rizzdeck

## The schema of a rizzdeck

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

## The conditions

Conditions evaluate dotted paths against the compilation context (`config.*`, `tools.*`, `target.*`):

| Kind | Meaning |
| --- | --- |
| `all` / `any` / `not` | Boolean combinators over nested conditions |
| `eq` / `neq` / `in` / `exists` | Value or presence checks on `path` |
| `condition` | Reference a named entry in `conditions` |

```json
{ "eq": { "path": "config.storage.backend", "value": "remote" } }
{ "eq": { "path": "tools.reqcoon.enabled", "value": true } }
{ "eq": { "path": "target.surface", "value": "cli" } }
```

Use `when` on skills, sections, slices, description `activeParts`, priorities, reminders, and conditional instructions. Define reusable predicates once in top-level `conditions` (cycles are refused):

```json
{
  "conditions": { "local-store": { "eq": { "path": "config.storage.backend", "value": "local" } } },
  "skills": [{ "id": "use-demo", "when": { "condition": { "name": "local-store" } } }]
}
```

Evaluation is deterministic against context, making `rizzler compile --check` an exact byte-for-byte comparison.

## The slices, written once and used many times

A slice file can be referenced by multiple sections so shared facts live in one place:

```json
{
  "sections": [
    { "id": "commands", "slices": [{ "file": "slices/commands.md" }] },
    { "id": "shortcuts", "slices": [{ "file": "slices/commands.md" }] }
  ]
}
```

- Paths are relative to `rizzdeck/`; missing files fail validation.
- Slices support `when` (sections with zero active slices are omitted) and `triggers` (merged with skill triggers into the compiled rizzplay).
- `emphasis` frames a whole slice block with `callout` (`important`, `warning`, or `note`) and `prefix`:

```json
{
  "file": "slices/offline.md",
  "emphasis": [{ "when": { "eq": { "path": "config.storage.backend", "value": "local" } }, "prefix": "On this machine the store is local.", "callout": "important" }]
}
```

When a rizzdeck declares top-level `"workflows": "../WORKFLOWS.md"`, a slice may reference a workflow ID explicitly instead of `file`:

```json
{
  "workflow": "WF-DEMO-01",
  "when": { "condition": { "name": "local-store" } }
}
```

The compiler renders the workflow's title, step table, and recovery branches into both `SKILL.md` and `rizzplay/<tool>.json`, omitting tracker metadata (`Traces to`, `Proof`, `Step commands`).

## The rizzplay forms

Every skill declares a required `rizzplay` block so the deck compiles both standalone `SKILL.md` files and the read-only `rizzplay/<tool>.json` (full form = compiled `SKILL.md` body):

```json
{
  "rizzplay": {
    "always": false,
    "priority": "normal",
    "triggers": [{ "promptMatches": "demo" }],
    "forms": {
      "brief": "Run demo check before committing; never skip failing checks.",
      "nudge": "Run demo check before committing."
    }
  }
}
```

- `always`: deliver in every session without waiting for triggers. `priority`: `critical`, `high`, `normal`, or `low` (use `priorityWhen` for conditional priority).
- `triggers`: `tools`, `pathContains`, `commandMatches`, `outputMatches`, `promptMatches`, `requestMatches`.
- `followUpCheck?` / `followUpChecks?` (optional on `skill.rizzplay`, reminders, conditional instructions, and contributions): history-observable work condition(s) (`tools`, `pathContains`, `commandMatches`) used by `rizzstructions adherence` to measure whether a delivery was followed (`followUpChecks` accepts alternatives such as MCP tool OR CLI command).
- `situationCheck?` (optional wherever `followUpCheck` / `followUpChecks` is allowed, with the same conditions): history-observable work condition showing whether the situation of the rizz occurred; compiled into the rizzplay so `rizzstructions adherence` can classify deliveries as `not-needed` instead of `not-followed`.
- `contributions[]?` (optional top-level list): declarative owner-defined live guidance templates compiled into the rizzplay with a deterministic `ref` (`<tool>/<id>`) and `digest` (`sha256:<hex>`). Templates use literal `{{factKey}}` placeholders (every placeholder must be listed in `factKeys`) and never hold executable payloads; dynamic facts arrive separately over `POST /state` (`contribute`).
- `forms` follow the canonical definition in `rizzstructions/docs/reference.md` ("Canonical prompt forms"): `brief` covers the normal case alone (action, exact command(s) from `full`, most-broken rule; extend conditionally via whole-sentence `briefParts`), and `nudge` is a ~10-word reminder of an action already read.

### Finding `conditionalInstructions` for a deck

Before finishing a deck or adding a CLI command/flag, run this 3-question check — turn hits into narrow `conditionalInstructions` (`until: "step-end"` for command guards) with `standaloneFallback`:

1. **Wrong-tool reflex (`tool.before`, `commandMatches`):** Does an agent reach for a raw command instead of this tool (e.g. `git merge`/`git push` → `rattorney land`)?
2. **Footgun or pre-check (`tool.before`, `commandMatches`):** Does a flag/subcommand mutate state or fail silently without a pre-check (e.g. `reqoncile --incidents`, `taskybara once`)?
3. **Path convention (`pathContains`, or `namesPath` when a shell command that names the path counts too):** Do specific file types/folders carry non-obvious rules (e.g. `.lua`, `.sh`)?

## Compile and check

```bash
rizzler compile            # writes skills/<id>/SKILL.md and rizzplay/<tool>.json
rizzler compile --check    # read-only byte-for-byte drift gate (exit 1 on drift)
rizzler check-tool <tool>  # checks installed IDE skills & rizzplay against the deck
rizzler validate           # reports all deck schema, file, and cycle errors at once
```

- `rizzler compile --check` is the commit/land gate: any deck edit (or edit to its declared `workflows` file) must commit its compiled outputs alongside it.
- `rizzler check-tool <tool>` reports missing, stale, orphaned, or misrouted skill files and rizzplays across installed IDEs.
- Tool installation (`rizzler init --yes` and sibling tool installers) routes the compiled rizzplay to `rizzstructions` when `rizzstructions` governs the tool, or writes standalone `SKILL.md` files into IDE skill folders otherwise, recording owned paths in `cmoniq-tools.json` and never overwriting a developer's own skill.
