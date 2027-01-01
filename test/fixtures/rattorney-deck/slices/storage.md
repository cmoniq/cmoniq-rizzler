The store of the machine holds the requests, the tasks and the approvals.

| backend | what it is | what it costs |
| --- | --- | --- |
| `sqlite` | a file of the machine | nothing, until the file is copied |
| `remote` | a store of the company | the latency of the network on every call |
| `offline` | no store at all | the work waits for the remote server |
