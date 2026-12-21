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
