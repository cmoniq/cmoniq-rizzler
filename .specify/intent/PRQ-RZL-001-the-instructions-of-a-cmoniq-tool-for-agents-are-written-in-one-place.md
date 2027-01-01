---
title: "PRQ-RZL-001 — The instructions of a Cmoniq tool for agents are written in one place"
draft_state: ai-generated
verified: 2026-12-13
ai_reason: "Written from the requirements that the developer approved on 2026-12-13 (06_agents_working_directory/process-review/drafts/rizzler-requirements-v11.md), but not yet reviewed as a page."
---

# PRQ-RZL-001 — The instructions of a Cmoniq tool for agents are written in one place

> **Vision:** [VIS-RZL-001](../vision/VIS-RZL-001-single-source-agent-instructions-compiled-for-every-adoption-mode.md)

*Source: inferred by the agent from Vision 2 §2.3 (the rizzdeck as "each tool's single self-contained authored
source of usage skills, reminders, and declarative conditional instructions"); not yet stated by the developer.*

## Statement

The instructions that a Cmoniq tool gives to agents shall be written only in the rizzdeck of
the tool.

## Rationale

An agent works in OpenCode, Claude Code or Antigravity, and the same tool can be set up with
different features. Before the rizzdeck, rizzstructions kept a hand-written `SKILL.md` next to a second copy of
its brief in `rizz/pack.json`; the two said different things. When every IDE and every set of features gets
its text from one rizzdeck, a change is made once and reaches every form.

## Scope

In this version: the skills of a tool, their rizzstructions form (priority, brief, nudge,
triggers), the reminders and the instructions on events. **Not in scope:** the instructions that the developer
writes in the playbook of rizzstructions; the instructions of a project (`AGENTS.md`).

## Success evidence

rizzstructions, rattorney and readmeerkat hold no skill text outside their rizzdeck,
and the committed skill files are what rizzler writes from the rizzdeck.
