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
