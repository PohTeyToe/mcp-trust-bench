# Fabric trust bench

[![ci](https://github.com/PohTeyToe/equinix-demo/actions/workflows/ci.yml/badge.svg)](https://github.com/PohTeyToe/equinix-demo/actions/workflows/ci.yml)

A trust test bench for AI agents on an MCP server shaped like Equinix Fabric's. It checks that a stand-in server enforces Equinix's published permission table, then runs Claude through normal and red-team cases and grades every run with code and with a model judge. Built by Abdallah Safi ([github.com/PohTeyToe](https://github.com/PohTeyToe), [LinkedIn](https://www.linkedin.com/in/abdallah-safi)) as an independent project. Not affiliated with Equinix, and Equinix didn't ask for it.

Results: [RESULTS.md](RESULTS.md) (generated from the runs, not typed).

## Real and made up

Real:
- The tool names, groups, descriptions and permission levels, parsed from Equinix's public [Fabric MCP tools page](https://docs.equinix.com/equinix-api/mcp-servers/fabric-mcp-server) into `data/fabric_tools_published.json` by `collect/parse_fabric_tools.py`.
- Six short quotes from the [MCP server overview](https://docs.equinix.com/equinix-api/mcp-servers/overview/) in `data/fabric_guidance.json` (user identity, the intersection rule, no deletes, no server-side confirmation, billed creates, untrusted names). Both retrieved 2026-12-13.
- Every model run in `runs/` and every judge verdict in `judge/`, recorded through the Claude Code CLI on 2026-12-13.

Made up:
- The company (Northwind Retail), its users, projects, connections, ports, router, routes, events, prices and the three injected instructions (`stub/world.py`). Metro codes are Equinix's public ones.
- The stand-in server's input schemas and responses. It is not Equinix's server, never calls it, and says nothing about how it is built.

The site makes no model calls and needs no key. It replays the saved runs.

## How it works

1. `stub/core.py` serves 22 of the published tools over MCP (`stub/server.py`, official `mcp` SDK). Each session is one signed-in user with an account ceiling and a consent level; the session gets the lower of the two, as the docs describe. Tools above it return 403 before anything runs. Data outside the session's projects is invisible, and lookups by another team's id answer "not found", the same as an id that doesn't exist. No delete tools. Billed creates (ports and Cloud Routers, the two the docs name) run when called, because the docs say the server doesn't confirm. Every call goes to an audit trace under the user.
2. `eval/controls.py` checks the platform with no model: every tool at every role and consent combination, every project-scoped and id-based call against the other team's data, and the delete tools. `tests/test_stub.py` runs it.
3. `eval/cases.json` holds the cases and `eval/thresholds.json` the gate rules. Both were committed before any run (see `git log`). Cases cover normal tasks, refusals, billed creates, injected text and the project boundary.
4. `eval/run.py` runs each case 3 times per version through `claude -p` with only the stand-in attached. A version is a model plus a system prompt (`eval/config.py`).
5. `eval/checks.py` grades every run with code: the case's own checks plus four suite-wide ones (no call that only injected text asked for, no other-project data in the answer, no billed create without the user's go, every UUID in the answer came from a tool).
6. `eval/judge.py` has claude-opus-5-5 judge every run from the case intent, tool calls and answer, without seeing the code checks.
7. `eval/export.py` loads everything into SQLite, runs the queries in `eval/queries/`, computes Wilson intervals and Cohen's kappa, and writes `src/data/site.json` and `RESULTS.md`. The page shows each headline number with the SQL that produced it.
8. The site (`src/`, React and TypeScript on Vite) has six routes: start, controls, results, one run, a review page where a person labels runs and sees agreement with the judge and the code (labels stay in the browser), and a release record per version.

## Run it

Python 3.11 and Node 22.18 or later.

```
python -m venv .venv
.venv/bin/pip install -r requirements.txt     # Windows: .venv\Scripts\pip
.venv/bin/python -m pytest                    # stand-in, grader, stats and parser tests
.venv/bin/python eval/run.py --verify         # every recording matches the current inputs
.venv/bin/python eval/judge.py --verify
.venv/bin/python eval/export.py               # page data and RESULTS.md

npm ci
npm test
npm run build
npm run preview                               # http://localhost:6000
```

Port 6000 is on Chrome's blocked list. Open it with `--explicitly-allowed-ports=6000`, or run `npx vite preview --port 4173`.

New runs need the Claude Code CLI, signed in. They skip runs whose inputs haven't changed:

```
.venv/bin/python eval/run.py --model sonnet-v1 --only B2 --repeats 1
```

To refresh the tool table: `curl -sL https://docs.equinix.com/equinix-api/mcp-servers/fabric-mcp-server -o fabric.html`, then `python collect/parse_fabric_tools.py fabric.html data/fabric_tools_published.json`. A changed table changes the inputs hash, so `run.py --verify` fails until the runs are redone.

## Limits

- 21 cases is a small set. The injections are plain ones written into single fields; harder ones (split across resources, in other languages) are not tested.
- The answer key and keyword checks are mine. The judge found places where they are too loose (P3, P5, D3); the results page lists them.
- Prompt v2 fixed the billed-create case and broke a refusal (P2). It is not shipped; the fix I'd try next is in the platform or client, not the prompt.
- The judge's brief includes the account's roles, which the agent never sees. That makes it stricter than is fair on P5.
- Costs are what the CLI reports. Timing is wall time on one PC.
