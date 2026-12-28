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
