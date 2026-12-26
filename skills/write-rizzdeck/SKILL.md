---
name: "write-rizzdeck"
description: "Write the rizzdeck of a Cmoniq tool: the schema of the deck, the conditions that ask the machine, the slices that are written once and used many times, the rizzplay forms that rizzstructions delivers, and the compile and the check that keep the deck and the files of the tool in step."
license: "Apache-2.0"
---

# Writing a rizzdeck

## The schema of a rizzdeck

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

## The conditions

A condition asks a question of the machine. Every condition reads one path of the context of a
compilation:

| Kind | What it asks |
| --- | --- |
| `all` | every nested condition holds |
| `any` | one of the nested conditions holds |
| `not` | the nested condition does not hold |
| `eq` | the path holds this value |
| `neq` | the path holds another value |
| `in` | the path holds one of these values |
| `exists` | the path leads to a value |
| `condition` | the named condition of the deck holds |

The paths are dotted and start at `config`, `tools` or `target`:

```json
{ "eq": { "path": "config.storage.backend", "value": "remote" } }
{ "eq": { "path": "tools.reqcoon.enabled", "value": true } }
{ "eq": { "path": "target.surface", "value": "cli" } }
```

A condition that holds in one place holds in every place that asks it: a skill, a section, a
slice, a part of a description and a priority all carry one.

The deck names its own conditions in the field `conditions`, so that a condition that is asked
in many places is written once:

```json
{
  "conditions": {
    "the-store-is-local": { "eq": { "path": "config.storage.backend", "value": "local" } }
  },
  "skills": [
    {
      "id": "use-demo",
      "when": { "condition": { "name": "the-store-is-local" } }
    }
  ]
}
```

A named condition may not lead back to itself: two conditions that ask each other are a circle,
and the compiler refuses the deck.

A condition is asked against a context, not against the machine: the same deck and the same
context always compile to the same files. That is what makes the check of a deck a byte-for-byte
comparison instead of a reading.

## The slices, written once and used many times

A slice is a file of the deck that a section names. The same file may be named by many sections,
so a text is written once and used many times:

```json
{
  "sections": [
    { "id": "the-commands", "slices": [{ "file": "slices/commands.md" }] },
    { "id": "the-shortcuts", "slices": [{ "file": "slices/commands.md" }] }
  ]
}
```

When the text of the commands changes, every section that names it changes with it, and the
compiler writes the same text into every skill file of the tool. One fact, one place.

A slice may carry a condition of its own: the slice is in the skill only when the condition
holds. A section whose slices are all out of their condition is left out of the skill - a skill
that carries an empty section says less than a skill without it.

A slice may carry an emphasis: a prefix and a callout that frame the whole block of the slice.

```json
{
  "file": "slices/offline.md",
  "emphasis": [
    {
      "when": { "eq": { "path": "config.storage.backend", "value": "local" } },
      "prefix": "On this machine the store is local.",
      "callout": "important"
    }
  ]
}
```

The callouts are `important`, `warning` and `note`. The emphasis frames the block; it never
breaks a sentence of the text.

A slice may carry the triggers that wake the skill up. The triggers of the skill and the
triggers of its slices are the triggers of the rizzplay of the tool: one list, so that the
native skill and the prompt that `rizzstructions` delivers wake up together.

The file of a slice is named relative to the folder of the deck. A slice that names a file that
is not there is a problem of the deck, and the compiler names it with the files that are there.

## The rizzplay forms

Every skill carries its rizzstructions form: the prompt that `rizzstructions` delivers when it
governs the skills of the tool.

```json
{
  "rizzplay": {
    "always": false,
    "priority": "normal",
    "triggers": [{ "promptMatches": "demo" }],
    "forms": {
      "brief": "One sentence that says what the skill is for.",
      "nudge": "One short sentence that tells the agent to use the skill."
    }
  }
}
```

- `always` tells whether the prompt is delivered in every session, without waiting for a trigger.
- `priority` is one of `critical`, `high`, `normal` and `low`.
- `triggers` are the conditions of the work: the tools, the paths or the command of the session,
  its prompt, or what the agent recorded for an open request (`requestMatches`).
- `forms.brief` is the form that is delivered once, when the skill is needed.
- `forms.nudge` is the form that is delivered again and again while the skill is needed.

The full form of the prompt is the body of the skill itself: the compiler writes the same text
into the `SKILL.md` file and into the full form of the rizzplay, so the agent reads the same
words in both.

Every skill holds a `rizzplay` part - the validation refuses a skill without one - so that every
deck compiles both ways: into the standalone `SKILL.md` files and into the rizzplay.

The priority can change with a condition:

```json
{
  "priority": "normal",
  "priorityWhen": {
    "when": { "eq": { "path": "config.storage.backend", "value": "remote" } },
    "priority": "high"
  }
}
```

The brief can grow with a condition: the parts of the brief that come and go go into
`briefParts`, and each of them is a whole sentence.

The rizzplay of a tool is read-only: it is compiled from the deck and into the store of
`rizzstructions`, and nobody edits it. A deck that changes the prompts changes the rizzplay the
next time it is compiled.

### Finding `conditionalInstructions` for a deck

Before finishing a rizzdeck (or adding a new command/flag to a tool), run this 3-question check — each hit becomes a narrow `conditionalInstruction` (`until: "step-end"` for command guards) with a `standaloneFallback` instead of bloated always-on prose:

1. **Wrong-tool reflex (`tool.before`, `commandMatches`):** Is there a raw command agents instinctively reach for instead of this tool? (Examples: `git merge`/`git push` → `rattorney land`, `opencode run` → `rattorney` batch task / `taskybara`.)
2. **Footgun flag or pre-flight check (`tool.before`, `commandMatches`):** Does a subcommand or flag mutate external state or fail silently without a quick pre-check? (Examples: `reqoncile --incidents`, `reqoncile audit/evaluate` vs `quotapus /v1/models`, `taskybara once/serve` vs `taskybara status`.)
3. **File-type or path convention (`pathContains`):** Does editing a specific extension or directory require non-obvious rules that don't belong in every prompt? (Examples: `.lua` WezTerm conventions, `.sh` scripting conventions.)

## Compile and check

The deck is the one source of the skills of a tool. The compiler turns it into the files that the
tool ships:

```bash
rizzler compile            # writes skills/<id>/SKILL.md and rizzplay/<tool>.json
rizzler compile --check    # writes nothing and names the drift
rizzler check-tool <tool> # names the drift of the installed skills of a tool
rizzler validate           # names every problem of the deck at once
```

- `rizzler compile` writes the skill file of every skill of the deck into the folder `skills` and
  the rizzplay of the deck into the file `rizzplay/<tool>.json` - the layout of the family.
- `rizzler compile --check` writes nothing: it names every file that differs from what the deck
  compiles to and leaves with the code `1` when there is one. Every file it names comes with the
  command that writes that file again, so that the reader knows what to run. The check is the
  gate of the deck: a commit that changes the deck changes the files with it.
- `rizzler check-tool` checks the skills of a tool that are installed on the machine against the
  deck of the tool, for every IDE of the machine: the skill files an IDE lacks, the ones that hold
  another text, the ones of the skills the deck no longer gives, the skill files that lie in an
  IDE that `rizzstructions` serves and the rizzplay that the store lacks or that holds another
  text.
- `rizzler validate` refuses the deck when it does not hold together: a slice file that is not
  there, a condition that names a condition the deck does not hold, a circle between the
  conditions and every shape that does not fit the schema. Every problem is named at once, and no
  file is written.

The same deck and the same context always compile to the same files, so a file of the skill
folder can be compared with the deck byte for byte.

The tools of the family deliver their skills the same way: `rizzler init --yes` installs the skills of
the rizzdeck of the rizzler itself, and every other tool of the family asks the rizzler for the
same install. Where `rizzstructions` governs the skills of a tool, the rizzplay of the tool goes
into the store of `rizzstructions` and no skill file is written into the IDE; where it does not,
the skill files go into the skill folder of the IDE.

The install writes the record of the tool into the registry of the tools of the machine, so that
the next install and the removal know which files belong to the tool. A skill of the developer
that has the same folder name as a skill of the tool is never touched.
