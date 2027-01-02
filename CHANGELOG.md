# Changelog

All notable changes to `@cmoniq/cmoniq-rizzler` are documented in this file.

## 0.11.0 - 2027-01-02

### Added

- Rizzdecks can now declare a `workflows` file (such as `../WORKFLOWS.md`) and reference workflows directly (`{ "workflow": "<WF-ID>" }`) in skill sections and `conditionalInstructions`, compiling workflow titles, step tables, recovery branches, and `Step commands` triggers into `SKILL.md` files and rizzplays with full input-hash drift tracking.
- Rizzdeck validation now verifies declared workflow paths, workflow identifiers, `Step commands` declarations and step ranges, and rejects overlapping `tool.before` command or MCP tool triggers in a single zero-write refusal.

### Documentation

- Documented explicit `WORKFLOWS.md` compilation and validation in `README.md`.

## 0.10.0 - 2027-01-01

### Added

- Tool uninstall now stops a running Cmoniq background service cleanly before removing skills and registry entries.

### Fixed

- When a requested tool is not found in the Cmoniq tools registry, error messages now list the currently registered tools.

### Documentation

- Added documented user workflows (`WORKFLOWS.md`).

## 0.9.0 - 2026-12-31

### added

- name the new checks of the doctor in llms.txt (SRQ-RZL-012)
- make the doctor report a wrong service version and a silent IDE hook (SRQ-RZL-012)
- record the service command, the health address and the configuration need of a tool in the tools registry (SRQ-RZL-013)
- validate and compile declarative contributions in rizzdecks and rizzplays (SRQ-RZL-001, SRQ-RZL-002, SRQ-RIZ-109)

### fixed

- ask the service of a tool on the health address of its record (SRQ-RZL-012)
- declare the outgoing call of the doctor (SRQ-HRN-148, SRQ-RZL-012)

### Documentation

- name the new checks of the doctor in the spec and the readme (SRQ-RZL-012)
- the readme describes the service section of a rizzdeck (SRQ-RZL-013)

## 0.8.0 - 2026-12-30

### Added

- Support the `addsText` condition in both `trigger` and `until` of reminders and conditional instructions so rizzdeck rules can match lines newly added to a file.

## 0.7.0 - 2026-12-29

### Added

- Accept the condition `namesPath` in the trigger and the `until` of reminders and conditional instructions: the work names a file or folder of the project, also in a shell command.
- Export and record rizzler's own `pushFunction` during `init` and `update` so tool-owned skills stay synchronized.

### Changed

- Require `@cmoniq/cmoniq-config` `^0.10.0` and `@cmoniq/cmoniq-ide-adapter` `^0.16.0`.

### Fixed

- Honor disabled IDEs from `cmoniq-tools.json` when installing, syncing, and checking tool skills.

## 0.6.0 - 2026-12-29

### Added

- Validate and compile optional `situationCheck` conditions on skills, reminders, and conditional instructions into compiled rizzplays.
- Validate optional `adherenceChecks` (`id`, `where`, `run`) on rizzdeck entries while leaving them out of compiled skill files and rizzplays.
- Add `rizzler run-checks --where <pre-commit|land-gate> --base <ref> [--head <ref>] [--repo <dir>] [--json]` to validate tracked rizzdecks, execute matching check scripts without a shell, and log `rizzler.adherence_check.finished` results via structured logging.
- Export shared drift formatting (`formatToolSkillDrift`) and non-looping remediation (`skillDriftRemediation`) helpers for Cmoniq tool `doctor` checks.

### Fixed

- Clean up untracked rizzdeck leftovers during skill sync and report all drift categories cleanly.

### Documentation

- Document `rizzler run-checks`, `adherenceChecks`, `situationCheck`, and the `rizzler.adherence_check.finished` log event.

## 0.5.0 - 2026-12-28

### Added

- Enforce unknown-field rejection across the rizzdeck schema with strict zero-write refusals when validation fails.
- Validate and compile optional `followUpCheck` conditions on rizzdeck entries.

### Changed

- Require `@cmoniq/cmoniq-ide-adapter` `^0.14.0`.

### Fixed

- Report predicate values that match never or always as rizzdeck validation errors.

### Documentation

- Document `followUpCheck` and strict zero-write rizzdeck validation in `README.md`.

## 0.4.1 - 2026-12-26

### changed

- align @cmoniq/cmoniq-config (^0.7.0) and @cmoniq/cmoniq-ide-adapter (^0.13.0) dependency ranges (SRQ-HRN-044)

## 0.4.0 - 2026-12-26

### Added

- Let a reminder of a rizzdeck name its `situation` and the `triggers` that show it, so the reminder comes when the situation begins. An incomplete pair is refused.

### Changed

- **Breaking:** refuse a `cadence` on a reminder or an instruction, and remove the `RizzdeckCadence` type. Remove the field; a prompt now comes when its trigger matches, or with the first message when it has none.

## 0.3.0 - 2026-12-26

### Added

- Validate every `trigger` and `until` condition in a rizzdeck, including `requestMatches`.
- Expose opening conditions directly on prompt windows.

### Fixed

- Refuse unknown short options and unexpected trailing arguments after `help` with explicit error diagnostics.

### Documentation

- Document `--help` and `--version` in the CLI synopsis.

## 0.2.6 - 2026-12-23

### Changed

- Update `@cmoniq/cmoniq-config` (`^0.5.0`), `@cmoniq/cmoniq-logging` (`^0.7.0`), and `@cmoniq/cmoniq-ide-adapter` (`^0.8.0`) dependency ranges.

## 0.2.5 - 2026-12-23

### Fixed

- Canonicalize symlinked skill directories consistently across `install`, `sync`, and `check`.

## 0.2.4 - 2026-12-22

### Added

- Add project brand artwork (`icon.svg`, light/dark lockups, and social preview card) and updated `README.md` header with npm and CI badges.

### Changed

- Update `@cmoniq/cmoniq-logging` dependency range to `^0.6.0`.

### Fixed

- Ensure refusal recovery commands include `--yes` when applying `rizzler init`, and report planned actions (`would write`, `would remove`) clearly during non-writing `--dry-run` / preview runs across `init`, `update`, and `uninstall`.

### Documentation

- Document `rizzler init --yes` preview behavior and exit code `1` for preview-only runs in `README.md`, `llms.txt`, and CLI usage output.

## 0.2.3 - 2026-12-22

### Changed

- Require `--yes` in `rizzler init` before mutating files, keeping bare `rizzler init` non-destructive by default.
- Relicense `@cmoniq/cmoniq-rizzler` from FSL-1.1-ALv2 to Apache-2.0, update package `homepage` to `https://cmoniq.eu/#tools`, add thin GitHub Actions CI workflow and live npm/CI badges, and require `@cmoniq/cmoniq-config` `^0.4.0` and `@cmoniq/cmoniq-ide-adapter` `^0.7.0`.

### Documentation

- Document the `--yes` flag on `rizzler init` in `README.md`, `llms.txt`, and bundled skill docs.

## 0.2.2 - 2026-12-22

### changed

- ship verbatim FSL-1.1-ALv2 LICENSE, widen @cmoniq/cmoniq-ide-adapter to ^0.5.0, and add GitHub Actions OIDC publish workflow (SRQ-HRN-116, SRQ-HRN-117)

### fixed

- support --version and -V in the rizzler CLI (SRQ-HRN-093)

## 0.2.1 - 2026-12-22

### Fixed

- Stage TypeScript build output and swap compiled files into `dist/` atomically during rebuilds so concurrent readers never observe missing modules.

## 0.2.0 - 2026-12-21

### Added

- Deterministic rizzdeck compiler (`loadRizzdeck`, `validateRizzdeck`, `compileStandaloneSkills`, `compileRizzplay`) turning single-source Markdown slices into native `SKILL.md` files and read-only rizzplay JSON.
- Tool-level multi-IDE skill installation, checking, removal, self-healing sync (`syncToolSkills`), and rizzplay push callbacks across OpenCode, Claude Code, Codex, and Antigravity.
- Lifecycle CLI commands (`init`, `update`, `doctor`, `uninstall`, `check-tool`, and `compile --check`) with bundled `write-rizzdeck` skill.
- Public Tier 3 library kit (`README.md`, `llms.txt`, and `assets/cmoniq-wordmark.svg`).

### Changed

- Replaced the internal IDE union with `AgenticIde` from `@cmoniq/cmoniq-ide-adapter`.
- Rizzplay vs native `SKILL.md` delivery switches automatically based on `rizzstructions` and plugin-slot presence while leaving user-authored skills untouched.

### Fixed

- Isolated CLI tests from host `cmoniq-tools.json`.
- Explicit refusals with recovery commands on missing slice files and invalid condition roots; `init` honors named deck paths.
