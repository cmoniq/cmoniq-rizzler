```bash
rizzler compile            # writes skills/<id>/SKILL.md and rizzplay/<tool>.json
rizzler compile --check    # read-only byte-for-byte drift gate (exit 1 on drift)
rizzler check-tool <tool>  # checks installed IDE skills & rizzplay against the deck
rizzler validate           # reports all deck schema, file, and cycle errors at once
```

- `rizzler compile --check` is the commit/land gate: any deck edit (or edit to its declared `workflows` file) must commit its compiled outputs alongside it.
- `rizzler check-tool <tool>` reports missing, stale, orphaned, or misrouted skill files and rizzplays across installed IDEs.
- Tool installation (`rizzler init --yes` and sibling tool installers) routes the compiled rizzplay to `rizzstructions` when `rizzstructions` governs the tool, or writes standalone `SKILL.md` files into IDE skill folders otherwise, recording owned paths in `cmoniq-tools.json` and never overwriting a developer's own skill.
