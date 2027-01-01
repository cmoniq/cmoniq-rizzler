---
title: "UC-RZL-001 — Write the instructions of a Cmoniq tool once for every IDE"
draft_state: ai-generated
verified: 2026-12-13
ai_reason: "Written from the requirements that the developer approved on 2026-12-13 (06_agents_working_directory/process-review/drafts/rizzler-requirements-v11.md), but not yet reviewed as a page."
---

# UC-RZL-001 — Write the instructions of a Cmoniq tool once for every IDE

> **Status:** Built. Compilation (including optional `followUpCheck` pass-through), full schema/unknown-field/cycle/missing-slice validation with zero-write refusals, `--check` drift reporting, and the bundled `write-rizzdeck` skill are implemented and verified (`SRQ-RZL-001`, `SRQ-RZL-002`, `SRQ-RZL-007`, `SRQ-RZL-008`).
>
> **Required by:** [PRQ-RZL-001](../intent/PRQ-RZL-001-the-instructions-of-a-cmoniq-tool-for-agents-are-written-in-one-place.md), [PRQ-RZL-002](../intent/PRQ-RZL-002-each-skill-of-a-cmoniq-tool-reaches-the-ides-in-exactly-one-way.md)

## Actors

**Primary actor:** the developer. **Supporting actor:** an agent with the skill `write-rizzdeck`.

## Story

the developer wants readmeerkat to teach agents how to run its check. The agent writes the rizzdeck of
readmeerkat; `rizzler compile` writes `skills/use-readmeerkat/SKILL.md`. A slice that is named but missing
stops the compile with the name of the file, until the agent adds it.

## Trigger

The developer asks for a new rizzdeck or a change to one.

## Preconditions

The tool has a folder `rizzdeck/`, or the agent creates it.

## Basic flow

1. The agent writes `rizzdeck.json` and the slices, with the rizzstructions form of every skill.
2. The agent runs `rizzler compile`; rizzler writes the skill files of the tool.
3. The developer reads the skill files and commits them with the rizzdeck.

## Alternative flows

- 2a. The rizzdeck has problems → rizzler names every problem and writes nothing. The agent fixes them and
  continues at 2.

## Postconditions

The committed skill files are what rizzler writes from the committed rizzdeck.

## Acceptance criteria

A fixture rizzdeck compiles to the expected files (test); a fixture with two
problems is refused with both named, and no file is written (test).
