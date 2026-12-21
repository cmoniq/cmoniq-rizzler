The gates live in `02_configs/git/hooks/` and are installed for every clone of the repository.

- The pre-commit hook refuses a commit without the coverage of a validated request.
- The pre-push hook refuses to publish content the ledger does not hold.
- The scope gate refuses a write that no open request of the session covers.

A gate that refuses names the file and the request that claims it.
