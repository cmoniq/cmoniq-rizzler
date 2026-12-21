```bash
rattorney read --request <id>
rattorney clarify --request <id> --question "<question>"
rattorney validate --request <id> --verdict completed --evidence "<evidence>"
rattorney task list --project <project>
rattorney task claim <id> --session <session> --worktree <path> --branch <branch>
```

Every refusal names the cause and the way out. The exit code is `0` for a result and `1` for a
refusal.
