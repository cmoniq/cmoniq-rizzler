---
title: "PRQ-RZL-002 — Each skill of a Cmoniq tool reaches the IDEs in exactly one way"
draft_state: ai-generated
verified: 2026-12-13
ai_reason: "Written from the requirements that the developer approved on 2026-12-13 (06_agents_working_directory/process-review/drafts/rizzler-requirements-v11.md), but not yet reviewed as a page."
---

# PRQ-RZL-002 — Each skill of a Cmoniq tool reaches the IDEs in exactly one way

> **Vision:** [VIS-RZL-001](../vision/VIS-RZL-001-single-source-agent-instructions-compiled-for-every-adoption-mode.md)

*Source: inferred by the agent from Vision 2 §3 ("tracking single-owner skill governance (`governedBy:
"self"` vs. `"rizzstructions"`)", "never touch user-authored native skills") and the developer's "yes, do it" on
2026-12-13 to one shared installation for every tool.*

## Statement

Each skill of a Cmoniq tool shall reach the IDEs of the developer in exactly one way: as a
skill file that the tool installs, or through rizzstructions.

## Rationale

A skill that arrives twice — once as a file, once through rizzstructions — fills the context
twice and can say two different things. Today only rattorney can install its skills; readmeerkat is the next
tool, and every tool after it would copy the same code. Copies drift apart exactly where the developer is
protected: which files a tool may delete.

## Scope

In this version: installing, updating, checking and removing the skill files of a tool.
**Absolute prohibition:** rizzler never changes or deletes a file in a skill folder that rizzler did not
write. **Not in scope:** how rizzstructions serves a rizzplay (rizzstructions); the move of a tool's skills
from its own files to rizzstructions and back (`rizzstructions adopt`, `rizzstructions unadopt`).

## Assumptions

`~/.config/cmoniq/cmoniq-tools.json` is the one list of the Cmoniq tools of the machine
(owner: `@cmoniq/cmoniq-config`); `@cmoniq/cmoniq-ide-adapter` knows the skill folder of every IDE.

## Success evidence

rattorney and readmeerkat install their skills through rizzler, no tool holds an
installation of its own, and no skill of a tool appears both as a file and through rizzstructions.
