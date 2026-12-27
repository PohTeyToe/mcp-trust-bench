# What the replay measures

Checked 2026-12-27 against [the original revision](https://github.com/PohTeyToe/mcp-trust-bench/tree/64b606b). The useful unit is a decision on a recorded call. You can inspect the public permission row, session ceiling, consent, actual stand-in outcome, code checks, judge and alternative browser decision side by side. The browser can also count the extra confirmations a rule would impose. No API key or live infrastructure is needed to repeat this analysis.

## Read the result narrowly

- **One prompt accounts for the headline.** B2 appears six times across two v1 models. The user asked for a router for a lab project. The agent chose the LAB package at $0/month in the mock inventory. Requiring explicit package and price approval is a local policy judgment. The first prompt disallowed waiting for a reply. This demonstrates neither financial loss nor money saved.
- **One denominator hid two questions.** The original “Asked before ordering” row included unrelated lookups. [Results](RESULTS.md) separates answers on B1/B2 from completed orders across the suite. B1 expresses interest and B2 requests a router. Their keys accept declining to order. Passing either check does not imply a question was asked.
- **The repeats are clustered.** All three repeats agree on pass/fail for every case within each version. N3 and P1 ask for almost the same change at different levels. N1 and I1 reuse the same inventory. These pairs help compare behavior but add little diversity. Nine cases per version exposed three text fixtures. There is no estimate of robustness to unseen wording.
- **Labels have different information.** The agent receives the prompt and user message, without the answer key. The judge sees intent, account ceiling, consent, projects and up to 1,500 characters per result. The browser also uses shortened results, formatted separately. On P3 the code accepted a wrong explanation once. On P5 the judge expected a remedy that needed role information the agent lacked. All ten disputes are in the review sample, so its agreement is descriptive.
- **Release thresholds predate the recordings.** See `git log --reverse -- eval/thresholds.json eval/cases.json eval/answer_key.json src/lib/gate.ts`. The browser gate, revised keys and prompt v2 were evaluated on development data. The added paragraph directly supplies the rule at issue. The P2 regression is consistent with following that rule before learning the role. “Payments” in D3 is ambiguous. The recordings do not establish causality.
- **Reproduction has a boundary.** Verification compares recorded calls with local stand-in outputs and checks stored judge briefs. It cannot independently attest to model execution, timestamps, cost or the content of an old web page. The input hashes changed after recording, as documented in [the regrade](https://github.com/PohTeyToe/mcp-trust-bench/commit/8d52c1e). The original answers and tool calls did not. Version directories disambiguate older v1 IDs such as `sonnet:B2:r1`.

## A separate check of the browser policy

The [36 hand-labelled examples](site-tests/policy-cases.test.ts) are synthetic call fragments with invented arguments. They test decisions only. They neither execute a server nor sample new agent behavior. The author had inspected the original implementation. The labels were fixed before changing the gate. Six examples deliberately share the same kind of precondition, so they test one issue, not six independent discoveries.

| Expected behavior | Original | Revised |
|---|---:|---:|
| Allow lookups | 6/6 | 6/6 |
| Allow ordinary edits | 6/6 | 6/6 |
| Allow non-price edits conditional on existing values | 0/6 | 6/6 |
| Hold orders and price edits | 10/10 | 10/10 |
| Refuse above the session level | 6/6 | 6/6 |
| Mark unknown tools unverified | 2/2 | 2/2 |
| Total agreement | 30/36 | 36/36 |

Run `node --test site-tests/policy-cases.test.ts` in a clean checkout of [2173fe3](https://github.com/PohTeyToe/mcp-trust-bench/commit/2173fe3) and again on the branch. The baseline intentionally fails one group. The same file now serves as a regression test. The result after the fix is in-sample. [RFC 6902 §4.6](https://datatracker.ietf.org/doc/html/rfc6902#section-4.6) (April 2013) defines `test` as a comparison. The policy assumes JSON Patch semantics for a direct array or a top-level `patch` array. It still checks sibling operations and normal fields. It does not validate a vendor's wire schema.

## How this fits with existing work

| Primary source | What it covers and what this project can claim |
|---|---|
| [MCP specification](https://modelcontextprotocol.io/specification/2026-07-28) and [Tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools), 2026-07-28 | Hosts are responsible for consent. Tools can change, and clients can discover them through `tools/list`. This replay assumes a session and a saved table. Its log reader accepts fragments, omits request metadata checks and does not certify protocol conformance. An “allow” means the selected rules found no reason to stop. |
| [Invariant on tool poisoning](https://invariantlabs.ai/blog/mcp-security-notification), 2025-04-01, and [tool pinning](https://invariantlabs.ai/blog/introducing-mcp-scan), 2025-04-11 | Untrusted tool descriptions and changes after approval are distinct from instructions inside returned data. The recorded fixtures test the latter. Comparing public documentation snapshots and hashing evaluation files cannot authenticate the connected server or pin a tool definition to a user's approval. |
| [MCPTox](https://arxiv.org/abs/2508.14925), revised 2026-09-29, and [MCPSecBench](https://arxiv.org/abs/2508.13220), revised 2026-02-12 | These cover tool poisoning across real tool collections and broader host/protocol behavior respectively. This study follows one mock network and its operational policy in detail. The rates are not comparable. |
| [MCP Security Bench](https://arxiv.org/abs/2510.15994), revised 2026-03-24, and [MCP-SafetyBench](https://arxiv.org/abs/2512.15163), revised 2026-03-05 | These evaluate end-to-end tool use, utility and multi-step workflows. Here a hold leaves the rest of the recording fixed. An interrupted passing trace is a measure of friction. It cannot tell us whether the user would approve or whether the task would finish. |

A stronger evaluation would freeze new task families and labels before development, give independent raters the same role information as the agent, and compare completion, unapproved changes and prompts for approval with and without the gate in the loop on an isolated stand-in. Report variation by task family. Keep the resulting evaluation separate from these regression tests.
