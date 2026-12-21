```bash
tracehound runs [--limit <n>] [--program <p>] [--since <iso|24h>] [--dir <path>] [--json]
tracehound session <id> [--dir <path>] [--json]
tracehound trace <id> [--dir <path>] [--json]
tracehound problems [--since <window>] [--program <p>] [--dir <path>] [--json]
tracehound summary [--since <window>] [--dir <path>] [--json]
```

The result goes to stdout, the diagnostics go to stderr. The exit code is `0` for a result and
`1` for a command that could not do what it was asked.
