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
- `followUpCheck?` (optional on `skill.rizzplay`, reminders, and conditional instructions): history-observable work condition (`tools`, `pathContains`, `commandMatches`) used by `rizzstructions adherence` to measure whether a delivery was followed.
- `situationCheck?` (optional wherever `followUpCheck` is allowed, with the same conditions): history-observable work condition showing whether the situation of the rizz occurred; compiled into the rizzplay alongside `followUpCheck` so `rizzstructions adherence` can classify deliveries as `not-needed` instead of `not-followed`.
- `forms` follow the canonical definition in `rizzstructions/docs/reference.md` ("Canonical prompt forms"): `brief` covers the normal case alone (action, exact command(s) from `full`, most-broken rule; extend conditionally via whole-sentence `briefParts`), and `nudge` is a ~10-word reminder of an action already read.

### Finding `conditionalInstructions` for a deck

Before finishing a deck or adding a CLI command/flag, run this 3-question check — turn hits into narrow `conditionalInstructions` (`until: "step-end"` for command guards) with `standaloneFallback`:

1. **Wrong-tool reflex (`tool.before`, `commandMatches`):** Does an agent reach for a raw command instead of this tool (e.g. `git merge`/`git push` → `rattorney land`)?
2. **Footgun or pre-check (`tool.before`, `commandMatches`):** Does a flag/subcommand mutate state or fail silently without a pre-check (e.g. `reqoncile --incidents`, `taskybara once`)?
3. **Path convention (`pathContains`, or `namesPath` when a shell command that names the path counts too):** Do specific file types/folders carry non-obvious rules (e.g. `.lua`, `.sh`)?
