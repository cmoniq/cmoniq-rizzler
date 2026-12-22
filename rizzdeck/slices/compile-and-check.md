The deck is the one source of the skills of a tool. The compiler turns it into the files that the
tool ships:

```bash
rizzler compile            # writes skills/<id>/SKILL.md and rizzplay/<tool>.json
rizzler compile --check    # writes nothing and names the drift
rizzler check-tool <tool> # names the drift of the installed skills of a tool
rizzler validate           # names every problem of the deck at once
```

- `rizzler compile` writes the skill file of every skill of the deck into the folder `skills` and
  the rizzplay of the deck into the file `rizzplay/<tool>.json` - the layout of the family.
- `rizzler compile --check` writes nothing: it names every file that differs from what the deck
  compiles to and leaves with the code `1` when there is one. Every file it names comes with the
  command that writes that file again, so that the reader knows what to run. The check is the
  gate of the deck: a commit that changes the deck changes the files with it.
- `rizzler check-tool` checks the skills of a tool that are installed on the machine against the
  deck of the tool, for every IDE of the machine: the skill files an IDE lacks, the ones that hold
  another text, the ones of the skills the deck no longer gives, the skill files that lie in an
  IDE that `rizzstructions` serves and the rizzplay that the store lacks or that holds another
  text.
- `rizzler validate` refuses the deck when it does not hold together: a slice file that is not
  there, a condition that names a condition the deck does not hold, a circle between the
  conditions and every shape that does not fit the schema. Every problem is named at once, and no
  file is written.

The same deck and the same context always compile to the same files, so a file of the skill
folder can be compared with the deck byte for byte.

The tools of the family deliver their skills the same way: `rizzler init --yes` installs the skills of
the rizzdeck of the rizzler itself, and every other tool of the family asks the rizzler for the
same install. Where `rizzstructions` governs the skills of a tool, the rizzplay of the tool goes
into the store of `rizzstructions` and no skill file is written into the IDE; where it does not,
the skill files go into the skill folder of the IDE.

The install writes the record of the tool into the registry of the tools of the machine, so that
the next install and the removal know which files belong to the tool. A skill of the developer
that has the same folder name as a skill of the tool is never touched.
