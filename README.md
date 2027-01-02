<!-- generated: public-kit.readme-header -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/lockup-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/lockup-light.svg" />
    <img src="./assets/lockup-light.svg" alt="rizzler by Cmoniq — Single-source rizzdeck compiler for native IDE skills and rizzplays" width="760" height="110" />
  </picture>
</p>

<p align="center"><strong>Author agent instructions once — every IDE receives each skill once, without touching user-authored skills.</strong></p>

<p align="center">
  <a href="https://www.npmjs.com/package/@cmoniq/cmoniq-rizzler"><img src="https://img.shields.io/npm/v/%40cmoniq%2Fcmoniq-rizzler?style=flat-square&amp;color=0EB39C&amp;label=npm" alt="npm version" /></a>
  &nbsp;
  <a href="https://github.com/cmoniq/cmoniq-rizzler/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/cmoniq/cmoniq-rizzler/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI status" /></a>
</p>

<p align="center">
  <a href="llms.txt"><strong><code>llms.txt</code> (For Agents)</strong></a>
</p>
<!-- /generated -->

---

`rizzler` compiles a single-source **rizzdeck** into native `SKILL.md` files for standalone IDEs and into read-only **rizzplay** JSON for `rizzstructions`. The compiler is deterministic and IDE-agnostic; installation tracks every file it wrote in `~/.config/cmoniq/cmoniq-tools.json` so user-authored skills are never overwritten or deleted.

## Install

```bash
npm install @cmoniq/cmoniq-rizzler
```

Requires Node.js >= 22.

## Usage

```ts
import {
  compileRizzplay,
  compileStandaloneSkills,
  loadRizzdeck,
  validateRizzdeck,
} from "@cmoniq/cmoniq-rizzler"

const deck = loadRizzdeck("path/to/rizzdeck")
validateRizzdeck(deck)

const context = {
  config: { storage: { backend: "sqlite" } },
  tools: {},
  target: { surface: "cli" as const },
}

const skills = compileStandaloneSkills(deck, context)
const rizzplay = compileRizzplay(deck, context)
```

## API

| Export | Purpose |
| :--- | :--- |
| `loadRizzdeck(path)` | Load a `rizzdeck.json` and all slice files it references |
| `validateRizzdeck(deck)` | Validate schema, slice paths, and condition graphs; throws `RizzdeckValidationError` listing every problem at once |
| `formatRizzdeckProblems(source, problems)` | Format validation problems with nearest match and recovery command without throwing |
| `resolveRizzdeckContext(deck, options?)` | Merge deck `configDefaults`, config overrides, installed tools, and target surface |
| `rizzdeckUsesTargetSurface(deck)` | Report whether compilation varies by IDE or surface (`cli` vs `tools+cli`) |
| `compileStandaloneSkills(deck, context)` | Compile active sections and front matter into native `SKILL.md` payloads |
| `compileRizzplay(deck, context)` | Compile prompts, priorities, and triggers into read-only rizzplay JSON |
| `installDeckSkills(options)` | Write compiled `SKILL.md` files into target folders, respecting `recorded` ownership and `dryRun` |
| `checkDeckSkills(options)` | Read-only drift check reporting `missing`, `outdated`, and `stale` skill files |
| `removeDeckSkills(options)` | Remove only recorded skill files belonging to the deck |
| `installToolSkills(options)` | Install a tool's skills across detected IDEs (rizzplay when `rizzstructions` serves the IDE, native `SKILL.md` fallback otherwise) |
| `checkToolSkills(options)` | Check a tool's installed skills and stored rizzplays across every IDE (`upToDate`, `missing`, `outdated`, `stale`, `leftOver`, `recordedMissing`) |
| `removeToolSkills(options)` | Remove all recorded skills, rizzplays, and registry metadata for a tool |
| `syncToolSkills(options)` | Fast self-healing sync using input hashes; skips recompilation when already in step |
| `createPushFunction(tool)`, `pushRizzplay(options)`, `callPushFunction(push, options)` | Export and invoke per-tool rizzplay push callbacks |
| `rizzplayStoreDir`, `rizzplayPath`, `writeStoredRizzplay`, `readStoredRizzplay` | Read and write compiled rizzplays in the shared store |
| `parseRizzlerArgs(argv)`, `runRizzler(argv, io)` | Run the `rizzler` CLI programmatically with injectable stdout/stderr |
| `runAdherenceChecks(options)`, `ADHERENCE_CHECK_EVENT` | Run Git-tracked rizzdeck adherence checks and log `rizzler.adherence_check.finished` results |

## Rizzdeck structure and conditions

A rizzdeck contains `rizzdeck.json` (`schemaVersion: 1`, `tool`, `version`, `skills[]`, optional `configDefaults`, `service`, `workflows`, `conditions`, `reminders`, `conditionalInstructions`, `contributions`) and shared Markdown slice files under `slices/`. Each skill defines `id`, `title`, `description`, `sections`, and its `rizzplay` metadata (including optional history-observable `followUpCheck`, `followUpChecks`, and `situationCheck` conditions `tools`, `pathContains`, and `commandMatches` on `skill.rizzplay`, reminders, conditional instructions, and contributions) so every deck compiles cleanly to both native `SKILL.md` files and rizzplays.

When a rizzdeck declares optional top-level `workflows` (a relative path inside the enclosing project folder, such as `../WORKFLOWS.md`), skill slices (`{ "workflow": "<WF-ID>" }`) compile the named workflow's title, step table, and recovery branches into both `SKILL.md` and the rizzplay, and `conditionalInstructions` entries (`{ "workflow": "<WF-ID>" }`) compile each `Step commands:` group into a `tool.before` conditional instruction with `until: "step-end"` (inlining local pointers, preserving external pointers verbatim, and including the declared workflow file in rizzplay inputs for drift detection).

The optional `service` of a deck names the service of the tool: `command` (the arguments of the program that starts it), `healthUrl` (the address that answers whether it is healthy) and `needsConfig` (whether a configuration has to be there before it starts). `<tool> init` and `<tool> update` copy these three values into the entry of the tool in the tools registry (`~/.config/cmoniq/cmoniq-tools.json`), so that every program of the machine can run and check the service without knowing the tool.

Conditions evaluate dotted paths under `config`, `tools`, or `target` using `all`, `any`, `not`, `eq`, `neq`, `in`, `exists`, and `condition` references. Validation rejects unknown fields at every object level of `rizzdeck.json`, missing slice or workflow files, workflow files outside the enclosing project folder, unknown workflow IDs, missing/malformed `Step commands` or out-of-range steps, duplicate `tool.before` command or MCP tool triggers, undefined or cyclic conditions, and invalid work or `followUpCheck` predicates in one refusal while writing zero files and running zero check scripts.

## CLI

```bash
rizzler --help | -h | help
rizzler --version | -V
rizzler compile <deck> [--skills <dir>] [--skill <id>] [--rizzplay <file>] [--config <file>] [--check] [--json]
rizzler validate <deck> [--json]
rizzler run-checks --where <pre-commit|land-gate> --base <ref> [--head <ref>] [--repo <dir>] [--json]
rizzler install <deck> --target <dir> [--dry-run] [--json]
rizzler check <deck> --target <dir> [--json]
rizzler check-tool <tool> [--json]
rizzler remove <deck> --target <dir> [--dry-run] [--json]
rizzler init [<deck>] [--yes] [--dry-run] [--json]
rizzler update [--dry-run] [--json]
rizzler doctor [--json]
rizzler uninstall [--dry-run] [--json]
```

- Every command takes `--help` and `-h`: they print the usage of rizzler.
- An option the command does not take is refused by its name, and so is a word that stands behind `--help`, `-h`, `help`, `--version` or `-V`.
- `compile --check` exits `1` on drift and prints the exact command to regenerate each file.
- `run-checks` validates all Git-tracked `rizzdeck.json` files first, executes matching check scripts without a shell (`0` = `passed`, `10` = `failed`, `11` = `not-applicable`, any other exit/signal/spawn error = `error`), prints findings and exits `1` on any `failed` or `error` result, and logs one cmon-logging event `rizzler.adherence_check.finished` per finished script (`check`, `rizz_id`, `where`, `result`, and `author_session` when the checked branch is `session/<id>`).
- `init`, `update`, `doctor`, and `uninstall` manage `rizzler`'s own bundled `write-rizzdeck` skill and registry entry. The doctor also reports a running service of a Cmoniq tool with another version than the installed one and an IDE hook that gives no answer.
- `init` writes nothing without `--yes`: it previews the change, says what it would write, and names the command that applies it.
- Exit codes: `0` succeeded, `1` validation/drift failure or an `init` that ran without `--yes`, `2` usage error.

<!-- generated: public-kit.readme-footer -->
## Documentation

| Document | What's Inside |
| :--- | :--- |
| **[`llms.txt`](llms.txt)** | Compact machine-friendly entry point for coding agents |

## License

> [!NOTE]
> Licensed under **Apache License 2.0 (`Apache-2.0`)** — free, local, open source software running on your machine.

---

<p align="center">
  <img src="./assets/cmoniq-wordmark.svg" alt="Cmoniq" height="24" />
  <br />
  <sub>Part of the <strong>Cmoniq</strong> modular AI-engineering toolset &middot; <code>@cmoniq/cmoniq-rizzler</code></sub>
</p>
<!-- /generated -->
