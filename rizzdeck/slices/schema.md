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
| `reminders[]?` | the instructions that hold in every session |
| `conditionalInstructions[]?` | the instructions that speak on their events |

A skill holds an `id`, a `title`, a `description`, an optional `license`, an optional `rizzplay`
and the `sections` that carry its text:

```json
{
  "id": "use-demo",
  "title": "Using the demo tool",
  "description": { "base": "What the skill is for, in one sentence." },
  "license": "FSL-1.1-ALv2",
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

A deck that names no file that is not there is a deck that holds together. The compiler refuses
every problem of a deck at once and writes no file, so a broken deck never reaches the IDEs.
