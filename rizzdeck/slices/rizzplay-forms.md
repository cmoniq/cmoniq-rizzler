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
