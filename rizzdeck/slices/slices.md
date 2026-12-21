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
