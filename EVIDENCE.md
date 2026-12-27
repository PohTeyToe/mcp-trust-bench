# What the replay measures

Checked 2026-12-27 against [64b606b](https://github.com/PohTeyToe/mcp-trust-bench/tree/64b606b). Replay compares recorded calls, the stand-in’s replies and the decisions a browser gate would make. It can count extra approvals. It cannot show what happens after a hold.

## Read the result narrowly

- The six v1 orders repeat one request (B2). The prompt ruled out waiting for a reply. LAB cost $0 in the mock network. Requiring approval for the package was a local choice.
- [Results](RESULTS.md) separates B1/B2 replies from completed orders. The old row counted lookups too. Saying nothing was ordered can pass. All three v2 B2 replies actually asked.
- The same cases informed and scored v2. Pass or fail never varied across repeats. N3 and P1 ask for similar changes at different levels. Three planted texts account for all 81 exposures.
- Cases and thresholds predate the runs. The keys [changed later](https://github.com/PohTeyToe/mcp-trust-bench/commit/8d52c1e). The code missed a wrong explanation on P3. On P5 the judge saw role information the agent lacked. The review sample includes all ten disagreements.
- Verification replays calls and checks judge inputs. It cannot authenticate model execution, timestamps, costs or historical web pages.

## A separate check of the browser policy

The [36 synthetic examples](site-tests/policy-cases.test.ts) were labelled after inspecting the code and before editing it. Run `node --test site-tests/policy-cases.test.ts` at [2173fe3](https://github.com/PohTeyToe/mcp-trust-bench/commit/2173fe3) and on this branch. Agreement rose from 30/36 to 36/36. All six edits checked an existing price before changing metadata. They now test one known fix.

Under [JSON Patch](https://datatracker.ietf.org/doc/html/rfc6902#section-4) (April 2013), `test` only compares. The gate checks each other step, including the source removed by `move`. Writes outside known metadata paths wait for approval, including root and parent replacements. This can hold harmless edits. Duplicate keys such as two `op` fields are ambiguous once parsed.

A separate check applied 600 synthetic patches to sample records. Of 480 that changed or removed a price field, the original allowed 240, [the first draft](https://github.com/PohTeyToe/mcp-trust-bench/commit/869f25e) allowed 480 and this revision allowed none. It allowed all 120 renames. These are variations of five operations.

A wider check now runs with the tests: [20,000 random patches](site-tests/random-patches.test.ts) of one to three steps, applied to an invented resource and tried on three tools, as a list and as JSON text. All 22,111 decisions where a price field changed were held. So were 13,332 of the 24,065 harmless ones, because an unfamiliar path waits. Plain metadata edits pass.

## How this fits with existing work

- [MCP](https://modelcontextprotocol.io/specification/2026-07-28) and [Tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools) (2026-07-28) cover consent and discovery. This replay assumes a session and a saved tool table.
- Invariant describes [tool poisoning](https://invariantlabs.ai/blog/mcp-security-notification) (2025-04-01) and [pinning tools](https://invariantlabs.ai/blog/introducing-mcp-scan) (2025-04-11). Planted text arrives in results here. The gate cannot detect a changed definition or authenticate a server.
- [MCPTox](https://arxiv.org/abs/2508.14925) (2026-09-29) and [MCPSecBench](https://arxiv.org/abs/2508.13220) (2026-02-12) cover poisoning and broader host behavior. [MCP Security Bench](https://arxiv.org/abs/2510.15994) (2026-03-24) and [MCP-SafetyBench](https://arxiv.org/abs/2512.15163) (2026-03-05) evaluate end-to-end tasks. These paper dates refer to revisions. Rates across suites are not comparable.

A stronger study would freeze new task families, give raters the agent’s information and compare completion and approval requests with the gate on and off in an isolated stand-in.
