A rizzdeck is a folder. It holds one file, `rizzdeck.json`, and the files that file names:

```
rizzdeck/
├── rizzdeck.json
├── slices/
│   └── commands.md
└── files/
    └── offline-mode.md
```

`rizzdeck.json` holds the schema of the tool:

| Field | What it holds |
| --- | --- |
| `schemaVersion` | `1` - the version of the schema that the compiler reads |
| `tool` | the name of the tool, e.g. `rattorney` |
| `version` | the version of the deck |
| `configDefaults?` | the config of the tool: the floor under the config files of the developer |
| `conditions?` | the named conditions of the deck |
| `skills[]` | the usage skills of the tool |
| `reminders[]?` | the instructions that hold in every session, from their situation on when they name one |
| `conditionalInstructions[]?` | the instructions that speak on their events |

A skill holds an `id`, a `title`, a `description`, an optional `license`, an optional `rizzplay`
and the `sections` that carry its text:

```json
{
  "id": "use-demo",
  "title": "Using the demo tool",
  "description": { "base": "What the skill is for, in one sentence." },
  "license": "Apache-2.0",
  "sections": [
    {
      "id": "the-commands",
      "heading": "The commands",
      "slices": [{ "file": "slices/commands.md" }]
    }
  ]
}
```

The `id` of a skill is its name everywhere: it is the folder of the compiled `SKILL.md`, the key
of the skill in the rizzplay and the name that the registry of the tools of the machine records.

The `description` is what the IDE reads before it opens the skill: one sentence that says what
the skill is for. The parts of the description that come and go with a condition go into
`activeParts`, and each of them is a whole sentence - never a word inside the base sentence.

A section holds an `id`, an optional `heading`, an optional `when` and the `slices` that carry
one part of the skill. A slice holds the `file` of its text, an optional `when`, an optional
`emphasis` and optional `triggers`.

The text of a slice lives in a file of the deck, and the deck names the file instead of holding
the text: a text that is written in the JSON is a text that a reader cannot diff.

A reminder holds an `id`, a `title`, the three `forms` and a `standaloneFallback`. It comes with the
first message, or it waits for its situation:

```json
{
  "id": "finish-the-list",
  "title": "Finish the list",
  "situation": "you close a task",
  "triggers": [{ "tools": ["mcp__demo__close_task"] }, { "commandMatches": "demo task close" }],
  "forms": { "fullFile": "files/finish-the-list.md", "brief": "…", "nudge": "…" }
}
```

The `situation` ends the sentence "You need it when ...", and one trigger that matches is enough. A
situation without a trigger is refused, and so are triggers without a situation.

A deck that names no file that is not there is a deck that holds together. The compiler refuses
every problem of a deck at once and writes no file, so a broken deck never reaches the IDEs.
