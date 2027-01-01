---
title: "UC-RZL-002 — Get the skills of a Cmoniq tool into my IDEs and keep them current"
draft_state: ai-generated
verified: 2026-12-13
ai_reason: "Written from the requirements that the developer approved on 2026-12-13 (06_agents_working_directory/process-review/drafts/rizzler-requirements-v11.md), but not yet reviewed as a page."
---

# UC-RZL-002 — Get the skills of a Cmoniq tool into my IDEs and keep them current

> **Status:** Not built.
>
> **Required by:** [PRQ-RZL-001](../intent/PRQ-RZL-001-the-instructions-of-a-cmoniq-tool-for-agents-are-written-in-one-place.md), [PRQ-RZL-002](../intent/PRQ-RZL-002-each-skill-of-a-cmoniq-tool-reaches-the-ides-in-exactly-one-way.md)

## Actors

**Primary actor:** the developer. **Supporting actor:** the Cmoniq tool, which asks rizzler.

## Story

the developer runs `readmeerkat init`. `use-readmeerkat` and `write-public-cmoniq-kit` appear in OpenCode and
Claude Code. A later version of readmeerkat drops a skill; `readmeerkat init` deletes that skill file,
rewrites the one whose text changed, and leaves every skill that the developer wrote untouched.

## Trigger

The developer installs, updates or removes a Cmoniq tool.

## Preconditions

The tool is in the list of the Cmoniq tools of the machine.

## Basic flow

1. The developer runs `<tool> init`.
2. The tool asks rizzler to install its skills.
3. rizzler records the rizzdeck of the tool in the entry of the tool and reads, for every agentic IDE installed
   on the machine, whether rizzstructions delivers the skills of the tool to the IDE.
4. For an IDE that rizzstructions does not reach: rizzler writes the skill files that are new or changed into
   the skill folder of the IDE, deletes the skill files that rizzler wrote there before and no longer writes, and
   records which skill files rizzler wrote.
5. rizzler reports which files rizzler wrote, kept and deleted.

## Alternative flows

- 4a. For an IDE that rizzstructions reaches → rizzler writes no skill file into the IDE and deletes the skill files that rizzler wrote
  for the tool before; rizzler compiles the rizzplays from the rizzdeck and rizzstructions loads them through the push function named by the tool entry (SRQ-RZL-003, SRQ-RZL-009). Ends in success.
- 4b. A new agentic IDE is installed later → the next command of the tool writes the skill files into the new
  IDE as the fallback; once the plugin of rizzstructions is installed in that IDE, the next command deletes them
  again. Ends in success.
- 4c. The developer asks for a dry run → rizzler reports and writes nothing.
- 1a. The developer runs `<tool> uninstall` → rizzler deletes every skill file that rizzler recorded for the
  tool and removes the rizzdeck and the record of the skill files from the entry, so that rizzstructions
  drops the rizzplay of the tool. Ends in success.

## Postconditions

The skill folders hold exactly the skills the rizzdeck gives for this configuration;
every file that rizzler did not write is as it was.

## Acceptance criteria

The 9 tests of `rattorney/test/skills-sync.test.ts` pass on rizzler with a fixture
tool; rattorney's tests pass unchanged; a skill file written by the developer next to the skills of a tool is
byte for byte the same after install, update and uninstall (test).
