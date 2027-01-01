---
title: "UC-RZL-003 — Know before a commit that the skills of a tool say what its rizzdeck says"
draft_state: ai-generated
verified: 2026-12-13
ai_reason: "Written from the requirements that the developer approved on 2026-12-13 (06_agents_working_directory/process-review/drafts/rizzler-requirements-v11.md), but not yet reviewed as a page."
---

# UC-RZL-003 — Know before a commit that the skills of a tool say what its rizzdeck says

> **Status:** Not built.
>
> **Required by:** [PRQ-RZL-001](../intent/PRQ-RZL-001-the-instructions-of-a-cmoniq-tool-for-agents-are-written-in-one-place.md), [PRQ-RZL-002](../intent/PRQ-RZL-002-each-skill-of-a-cmoniq-tool-reaches-the-ides-in-exactly-one-way.md)

## Actors

**Primary actor:** the developer. **Supporting actor:** an agent; later the gate of the commit.

## Story

The agent changes a slice of rattorney but forgets to compile. `rizzler compile --check` names
`skills/use-rattorney/SKILL.md` as different, and the agent compiles before the commit.

## Trigger

The developer or the agent asks rizzler to check.

## Basic flow

1. The agent runs `rizzler compile --check` for the committed skill files, or `rizzler check-tool <tool>` for the
   installed ones (SRQ-RZL-005).
2. rizzler compares the files with what rizzler would write.
3. rizzler lists every difference, or none, and ends with the matching exit code.

## Postconditions

A passing check means every file is what rizzler would write.

## Acceptance criteria

A changed slice makes `--check` fail with the name of the file (test); an
installed skill that is missing, changed or left over from an older rizzdeck is listed (test).
