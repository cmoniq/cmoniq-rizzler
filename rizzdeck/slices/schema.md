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
| `conditions?` | Named deck conditions |
| `skills[]` | Usage skills (`id`, `title`, `description`, `license?`, `rizzplay`, `sections[]`) |
| `reminders[]?` | Session reminders (`id`, `title`, `situation?`, `triggers?`, `forms`, `standaloneFallback`) |
| `conditionalInstructions[]?` | Event-triggered instructions |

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
- Sections hold `id`, `heading?`, `when?`, `slices[]`; slices hold `file`, `when?`, `emphasis?`, `triggers?`. Slice prose lives in markdown files, never inline in JSON.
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

The compiler reports every schema/file error in one refusal and writes nothing when invalid.
