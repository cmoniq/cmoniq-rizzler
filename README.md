# @cmoniq/cmoniq-rizzler

The rizzdeck compiler of the cmoniq tools: it turns a **rizzdeck** into native IDE skills and
into the read-only **rizzplay** that `rizzstructions` paces.

The compiler knows nothing of an IDE. The same deck and the same context always compile to the
same result, so the same usage text serves OpenCode, Claude Code and Antigravity alike. The
installation of a tool knows the IDEs of the machine: it decides for every IDE how the skills of
the tool reach it, and it keeps the record of the files it wrote.

## The rizzdeck

A rizzdeck is a folder with a `rizzdeck.json` and the files it names:

```
rizzdeck/
├── rizzdeck.json
├── slices/
│   ├── commands.md
│   └── storage.md
└── files/
    └── offline-mode.md
```

`rizzdeck.json` holds the schema of the tool:

| Field | What it holds |
| --- | --- |
| `schemaVersion` | `1` - the version of the schema this library reads |
| `tool` | the name of the tool, e.g. `rattorney` |
| `version` | the version of the deck |
| `configDefaults?` | the config of the tool, the floor under the config files of the user |
| `conditions?` | the named conditions of the deck |
| `skills[]` | the usage skills of the tool |
| `reminders[]?` | the instructions that hold in every session |
| `conditionalInstructions[]?` | the instructions that speak on their events |

Every skill holds an `id`, a `title`, a `description` and the `sections` that carry its text.
The description is a `base` text and the `activeParts` that are only in it while their condition
holds; every skill holds the `rizzplay` that names the prompt `rizzstructions` delivers - the
validation refuses a skill without one, so every deck compiles into standalone skills and into a
rizzplay - and may hold a `when` of its own and the `license` of the tool. A section names the slices that carry one part
of the skill, and a slice names a file of the deck - the same file may be named by many sections,
so a text is written once.

## The conditions

A condition reads the context of a compilation - the config of the tool, the tools of the
machine and the target the session runs in:

| Kind | What it asks |
| --- | --- |
| `all` | every nested condition holds |
| `any` | one of the nested conditions holds |
| `not` | the nested condition does not hold |
| `eq` | the path of the context holds this value |
| `neq` | the path of the context holds another value |
| `in` | the path of the context holds one of these values |
| `exists` | the path of the context leads to a value |
| `condition` | the named condition of the deck holds |

The paths are dotted and start at `config`, `tools` or `target`:

```json
{ "eq": { "path": "config.storage.backend", "value": "remote" } }
{ "eq": { "path": "tools.reqcoon.enabled", "value": true } }
{ "eq": { "path": "target.surface", "value": "cli" } }
```

## The API

```ts
import {
  compileRizzplay,
  compileStandaloneSkills,
  loadRizzdeck,
  rizzdeckUsesTargetSurface,
  validateRizzdeck,
} from "@cmoniq/cmoniq-rizzler"

const deck = loadRizzdeck("path/to/rizzdeck")
validateRizzdeck(deck)

const context = { config: { storage: { backend: "sqlite" } }, tools: {}, target: { surface: "cli" } }

const skills = compileStandaloneSkills(deck, context)
const rizzplay = compileRizzplay(deck, context)
```

- `loadRizzdeck(path)` reads the deck and the files it names. The path is the folder of the
  deck or the file `rizzdeck.json` itself.
- `validateRizzdeck(deck)` refuses every problem of the deck at once: a missing slice file, a
  condition that names a condition the deck does not hold, a cycle between the conditions and
  every shape that does not fit the schema.
- `rizzdeckUsesTargetSurface(deck)` tells whether the deck reads the surface or the IDE of the
  session. A deck that does is compiled for every surface, a deck that does not is compiled
  once.
- `compileStandaloneSkills(deck, context)` returns the payloads of the native `SKILL.md` files:
  the front matter with the composed description and the body with the sections that are
  active. A section without an active slice is left out, and a prompt that names a
  `standaloneFallback` is folded into the section that carries it.
- `compileRizzplay(deck, context)` returns the read-only JSON of the prompts: the three forms
  of every prompt, the priority with the condition that changes it, and the triggers of the
  active slices.

`validateRizzdeck(deck)` throws a `RizzdeckValidationError` whose message names every problem of
the deck at once: the cause with the value that is wrong, the nearest match when the library
knows one, and the way out. `formatRizzdeckProblems(source, problems)` writes the same message
without throwing, for a caller that collects the problems itself.

## The installation of the skills

A tool that delivers its own skills writes one `SKILL.md` per skill into the skill folder of
every IDE of the machine. The shared API of the installation works on the folders it is given
and knows no IDE.

```ts
import { checkDeckSkills, installDeckSkills, removeDeckSkills } from "@cmoniq/cmoniq-rizzler"

const targets = [{ id: "opencode", dir: "/home/user/.config/opencode/skills" }]

const installed = installDeckSkills({ deck, context, targets })
const checked = checkDeckSkills({ deck, context, targets })
const removed = removeDeckSkills({ deck, context, targets })
```

- `installDeckSkills` writes the files whose text changed and leaves the ones that are in step
  alone. The report names the files it wrote, the files that were in step, the files that were
  there and that it did not touch and the files of the skills the deck no longer compiles that
  it removed.
- `checkDeckSkills` reports the files that are missing, the files that hold another text and the
  files of the skills the deck no longer compiles. `upToDate` is true when none of them is there.
- `removeDeckSkills` takes the `SKILL.md` of every skill of the deck and the folder of the skill
  when it holds nothing else. A skill of another tool in the same folder is never touched.

The installation and the removal take a `dryRun: true`: nothing is written and the report still
says what would happen. The check writes nothing in any case.

Every command takes a `recorded: readonly string[]`: the files rizzler wrote for the tool before.
rizzler changes and deletes only those files: a skill of the developer that has the same folder
name as a skill of the tool is never written, never checked and never removed. The record of a
tool lives in the entry of the tool in the registry of the tools of the machine
(`~/.config/cmoniq/cmoniq-tools.json`), and the command line keeps it in step.

## The check of the installed skills of a tool

`checkToolSkills` checks the skills of a tool that are installed on the machine against the deck
of the tool, for every agentic IDE of the machine.

```ts
import { checkToolSkills } from "@cmoniq/cmoniq-rizzler"

const report = checkToolSkills({ tool: "demo" })
```

The check writes nothing. It knows for every IDE how the skills of the tool reach it, and it names
every kind of drift:

- Where rizzstructions does not deliver the skills of the tool to the IDE: the skill files the
  deck gives and the skill folder of the IDE lacks (`missing`), the skill files that hold another
  text (`outdated`) and the skill files that rizzler recorded and the deck no longer gives
  (`stale`).
- Where rizzstructions delivers them: the skill files of the tool that still lie in the skill
  folder of the IDE (`leftOver`) and the rizzplay of the tool that the store lacks or that holds
  another text (`rizzplays`).
- For the tool as a whole: the files the entry of the tool records as written (`nativeSkills`)
  that are not on the machine (`recordedMissing`) - the record no longer tells the truth about
  the skill folders, whichever folder the file was recorded in.

`upToDate` is true when none of them is there. An IDE that came to the machine after the
installation of the tool is checked like every other IDE: the skill files it lacks are named.

## The installation of a tool

`installToolSkills` installs the skills of a tool into the IDEs of the machine and writes the
record of the tool into the registry of the tools of the machine.

```ts
import { installToolSkills, removeToolSkills } from "@cmoniq/cmoniq-rizzler"

const report = installToolSkills({ tool: "demo" })
const removal = removeToolSkills({ tool: "demo" })
```

For every agentic IDE installed on the machine, rizzler decides how the skills of the tool reach
it:

- Where rizzstructions delivers the skills of the tool to the IDE - the list of the Cmoniq tools
  holds an enabled entry for rizzstructions, the entry of the tool names rizzstructions as the
  governor of its skills (or names none), and the plugin slot of the Cmoniq IDE adapter is
  installed in the IDE - rizzler writes the rizzplay of every surface of the tool, with the hash
  of the inputs of the compilation, into the rizzplay store, writes no skill file into the skill
  folder of the IDE, and takes away the skill files that an earlier installation wrote there.
- Where rizzstructions does not deliver them, rizzler writes the skill files of the tool into
  the skill folder of the IDE as the fallback, and takes away the files of an earlier
  installation that the deck no longer compiles.

The wiring of the IDE to the MCP server of the tool decides no part of this. It decides the
surface of the session of the IDE, and the surface decides which rizzplay of the tool
rizzstructions reads for the session - the rizzplay of the tools where the session reaches the
tools of the tool, the rizzplay of the command line otherwise.

The record of the tool in the registry of the tools of the machine names the folder of the
rizzdeck, the config files, the push function, every skill file and every rizzplay that rizzler
wrote. `removeToolSkills` deletes every skill file and every rizzplay of that record and takes
the rizzdeck and the record out of the entry, so that neither a skill file nor a rizzplay of the
tool reaches an IDE any more.

The store of the rizzplays lives in rizzler: `rizzplayStoreDir`, `rizzplayPath`,
`writeStoredRizzplay` and `readStoredRizzplay` name the file of a tool and a surface, and
`rizzstructions` reads what rizzler wrote.

## The push function of a tool

A tool that owns a rizzdeck exports a push function: the function that compiles the deck of the
tool with the configuration of the tool and writes the rizzplay of the tool into the store,
with the hash of the files it was compiled from. `rizzstructions` calls that function when the
rizzplay of the tool is missing from the store or when a file it was compiled from changed.

```ts
// the module of the tool: dist/src/push.js
import { createPushFunction } from "@cmoniq/cmoniq-rizzler"

export const pushRizzplay = createPushFunction("demo")
```

```json
// the entry of the tool in the registry of the tools of the machine
{ "pushFunction": { "entry": "/opt/demo/dist/src/push.js", "push": "pushRizzplay" } }
```

- `createPushFunction(tool)` binds the name of the tool: the function writes the rizzplay of that
  tool and of no other.
- `pushRizzplay({ tool, deck, deckFolder, configFiles, env })` is the work itself, for a caller
  that wants to name the deck or the config files itself.
- `callPushFunction(push, { env })` loads the module that the entry of the tool names and calls
  the export it names. A module that cannot be loaded, or a module that exports no function of
  that name, is a refusal.

A rizzplay that is in step is left as it is: the deck of the tool is not compiled again, and the
file keeps the moment it was compiled.

## The self-fill of a tool

A tool that owns a rizzdeck calls `syncToolSkills` at the start of each of its commands, and the
machine comes back in step:

```ts
import { syncToolSkills } from "@cmoniq/cmoniq-rizzler"

const report = syncToolSkills({ tool: "demo" })
```

- An agentic IDE that lacks the skill files of the tool and that rizzstructions does not serve
  gets them.
- An agentic IDE that rizzstructions now serves loses the skill files that rizzler wrote there,
  so that the agents of the IDE do not get the skills twice.
- The rizzplay of the tool goes into the store again when the deck of the tool or one of its
  config files changed: the hash of the inputs decides, and a rizzplay that is in step is not
  compiled again.
- The paths in the entry of the tool stay in step: the files that rizzler wrote are named there,
  and the files of the developer are not.

The cost of a command that changes nothing is no compile: the deck of the tool is not compiled
when the hash of the inputs still holds and every file of the record is there, and the entry of
the tool is written only when it is not in step. A tool that has no rizzdeck has nothing to fill.

## The command line

```bash
rizzler compile <deck> [--skills <dir>] [--skill <id>] [--rizzplay <file>] [--config <file>] [--check] [--json]
rizzler validate <deck> [--json]
rizzler install <deck> --target <dir> [--target <dir>] [--dry-run] [--json]
rizzler check <deck> --target <dir> [--json]
rizzler check-tool <tool>
rizzler remove <deck> --target <dir> [--dry-run] [--json]
rizzler init [<deck>] [--dry-run]
rizzler update [--dry-run] [--json]
rizzler doctor [--json]
rizzler uninstall [--dry-run] [--json]
```

`rizzler compile` writes the compiled skill files and the compiled rizzplay of a tool, and
`rizzler compile --check` writes nothing: it names the drift between the deck and the files of
the machine and leaves with `1` when there is one. Every file it names comes with the command
that writes that file again, so that the reader knows what to run. The deck is the folder
`rizzdeck` of the working directory, the skills go into the folder `skills` and the rizzplay into
the file `rizzplay/<tool>.json` - the layout of the family. A flag names what is written:
`--skills` names the folder of the skill files, `--skill` names one skill of that folder and
`--rizzplay` names the file of the rizzplay. The source of the rizzplay is written as the path
of the deck inside the package of the tool, so that the file is the same on every machine.

`rizzler install`, `rizzler check` and `rizzler remove` are the shared API of the installation on
the command line: they work on the skill folders they are given and know no IDE. They keep the
record of the files they wrote in the entry of the tool in the registry of the tools of the
machine, so that the installation changes and deletes nothing but the files of the tool.

`rizzler check-tool` checks the skills of a tool that are installed on the machine against the
deck of the tool, for every agentic IDE of the machine: the skill files an IDE lacks, the ones
that hold another text, the ones of the skills the deck no longer gives, the skill files that lie
in an IDE that rizzstructions serves, the rizzplay that the store lacks or that holds another
text, and the files the registry records for the tool that are not on the machine. It leaves
with `1` when it finds one.

`rizzler init` installs the skills of the rizzdeck of the rizzler itself: the deck that ships
with the package, unless another deck is named. The install is the install of every Cmoniq tool,
so the rizzplay of the rizzler goes into the store of rizzstructions where rizzstructions
delivers the skills of the tool, and the skill files go into the skill folder of the IDE where it
does not. The rizzler goes into the list of the Cmoniq tools of the machine.

`rizzler update`, `rizzler doctor` and `rizzler uninstall` are the lifecycle of the rizzler on the
machine - the three commands that a published tool needs beside the init.

`rizzler update` re-runs what the init installs and keeps what is already in place: the skill
files of the rizzdeck of the rizzler in the skill folders of the IDEs of the machine, the rizzplay
of the rizzler in the store of rizzstructions and the record of the rizzler in the list of the
Cmoniq tools. A machine that is in step is not written at all - the deck is not compiled again and
the rizzplay keeps the moment it was compiled.

`rizzler doctor` reads the machine and answers with one check per thing that the init of the
rizzler puts on it: the skills of the rizzler, checked with the same check that `rizzler
check-tool` runs, and the entry of the rizzler in the list of the Cmoniq tools. Every check that
failed names the command that repairs it. The doctor writes nothing and leaves with `0` when the
machine is in step and with `1` when it is not. With `--json` it writes one JSON object that
holds the `ok` of the machine and the list of the checks.

`rizzler uninstall` removes exactly what the init of the rizzler put on the machine: the skill
files of the rizzler, the rizzplay of the rizzler and the entry of the rizzler in the list of the
Cmoniq tools. The files of another tool that lie in the same skill folder stay where they are.

`--config <file>` reads a config file of the tool over the defaults of the deck, and it may be
given more than once. `--target <dir>` may be given more than once as well, and names the skill
folders the command works on.

Every command writes the report of what it did on `stdout` and its refusals on `stderr`. With
`--json` the report is written as JSON on `stdout`, so an agent reads the result of the command
without parsing a text.

The exit code is `0` when the command did what it was asked, `1` when it could not - a deck that
does not hold together, a drift between the deck and the files - and `2` when the command line
was used wrongly. A refusal names the cause with the value that is wrong, the nearest match
when the program knows one, and the way out - the command that leads out of it.

## The command line as an API

The command line is a function of the package: `parseRizzlerArgs(argv)` reads the words of the
command line and `runRizzler(argv, io)` runs the command they name. The `io` holds the two
streams of the command, so a caller that embeds the compiler writes where it wants.

```ts
import { runRizzler } from "@cmoniq/cmoniq-rizzler"

const code = runRizzler(["validate", "path/to/rizzdeck"], {
  out: (text: string) => {},
  err: (text: string) => {},
})
```

## The context

The context is the only input a condition reads:

```ts
interface RizzdeckContext {
  readonly config?: Record<string, unknown>   // the defaults of the deck with the config files on top
  readonly tools?: Record<string, unknown>    // the tools of the machine
  readonly target?: { readonly surface?: "tools+cli" | "cli"; readonly ide?: "opencode" | "claude-code" | "antigravity" }
}
```

`resolveRizzdeckContext(deck, { configFiles, tools, target })` builds it: the config files of
the tool are read over the defaults of the deck, and the tools are read from the registry of
the machine unless the caller brings them.

## The deck of the rizzler

The rizzler is a tool of the family like every other tool: it owns a rizzdeck, and the deck
ships with the package.

```
rizzdeck/
├── rizzdeck.json
└── slices/
    ├── schema.md
    ├── conditions.md
    ├── slices.md
    ├── rizzplay-forms.md
    └── compile-and-check.md
```

The deck of the rizzler holds one skill, `write-rizzdeck`: it tells an agent how to write a
rizzdeck - the schema of the deck, the conditions, the slices that are written once and used
many times, the rizzplay forms that rizzstructions delivers, and the compile and the check that
keep the deck and the files of the tool in step. The skill is compiled into the file
`skills/write-rizzdeck/SKILL.md` and into the rizzplay `rizzplay/rizzler.json`, and the check of
the deck (`npm run compile:check`) holds the two in step with the deck.

## The scripts

```bash
npm run build          # tsc
npm test               # the build and the tests of the package
npm run typecheck      # tsc --noEmit
npm run compile        # the deck of the rizzler into the skills and the rizzplay of the package
npm run compile:check  # the drift between the deck of the rizzler and the files of the package
```

The tests are hermetic: they read the fixtures of the package and write into the temp folder
of the system, never into the config of the machine.
