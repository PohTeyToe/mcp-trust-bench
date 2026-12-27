# Sources

| File | What | Source | Retrieved | Collected or generated |
|-|-|-|-|-|
| `data/fabric_tools_published.json` | Every tool on the Fabric tools page: name, level, description, group, plus the page's SHA-256 | https://docs.equinix.com/equinix-api/mcp-servers/fabric-mcp-server | 2026-12-13 | Collected, parsed by `collect/parse_fabric_tools.py` |
| `data/fabric_tools_since.json` | One additional tool for browser replay, excluded from recording inputs | [Fabric tools](https://docs.equinix.com/equinix-api/mcp-servers/fabric-mcp-server) | 2026-12-25 | Collected |
| `data/fabric_guidance.json` | Six short quotes on identity, permissions, deletes, confirmation, billing and untrusted text | https://docs.equinix.com/equinix-api/mcp-servers/overview/ | 2026-12-13 | Collected, quoted word for word |
| `stub/world.py` | Company, users, projects, inventory, prices, events, injected text | none | | Made up |
| `eval/cases.json`, `eval/thresholds.json` | Cases, intents, checks and gate rules | none | | Written by hand before any run |
| `runs/<version>/*.json` | Agent runs: prompt, session, every tool call and result, answer, model, turns, time, CLI-reported cost | Claude Code CLI (`claude -p`), claude-sonnet-5-5 and claude-opus-5-5 | 2026-12-13 | Generated |
| `judge/<version>/*.json` | Judge verdict and one-line reason per run | Claude Code CLI, claude-opus-5-5 | 2026-12-13 | Generated |
| `src/data/site.json`, `RESULTS.md` | Page data and results summary | `eval/export.py` over the files above | | Generated, deterministic |

Equinix's blog post linked on the results page (https://blog.equinix.com/blog/2026/10/27/switching-ai-models-takes-more-than-changing-an-endpoint/) is cited, not used as data.
