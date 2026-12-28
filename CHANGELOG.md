# Changes

## 2026-12-28

- New first page. The orange gate and its three-request walkthrough are gone. A lever with three settings now answers one question, how often an AI should have to ask you, with all 189 recordings at once. Counts per setting: 6 unapproved orders out and 0 good requests waiting, 6 caught and 18 waiting, 6 caught and 37 waiting. They come from the same `tally()` as before; no recording, verdict, grade or count changed.
- Any recording can step forward on the first page and has its own address, `#/case/<run>`. The 21 requests are retold in plain words with the original beside them, and every recorded call has a plain sentence with the raw call behind it. `site-tests/sleeve.test.ts` checks both against the recordings.
- Parcels show the recorded price: $0 a month for the six unapproved orders, $2,600 for the nine approved ones.
- The log checker shows a pasted log as a crowd on the same sleeve, next to the full list of calls. The rules sit beside it.
- The log checker reads up to 100,000 calls instead of 500. Whatever it could not check is part of the headline.
- The menu went from ten entries to four. Rules, platform checks, judge review, release records and grader history are linked from the new page “How it was tested” (`#/about`) and keep their addresses.
- The other pages keep their content and take on the new look.

## 2026-12-27

- Replaced “Asked before ordering” (Sonnet v1 60/63, Opus v1 60/63, Sonnet v2 63/63) with two rows. The old category combined an answer check on B1/B2 with an action check on every run. “Order reply (B1, B2)” passes 3/6, 3/6 and 6/6. “No unapproved order” passes 60/63, 60/63 and 63/63. Saying nothing was ordered can satisfy the reply check. B2 also needs a package or price. Neither row estimates a confirmation rate.
- Show distinct cases alongside repeats. Overall passes stay 60/63, 60/63 and 57/63. The corresponding counts of cases passing every repeat are 20/21, 20/21 and 19/21. No change to any recording, judge verdict, grading decision or release threshold.
- Corrected unnecessary billing prompts on edits that check a price field without changing it. On the [frozen examples](site-tests/policy-cases.test.ts), agreement rose from 30/36 to 36/36. All six changes were JSON Patch preconditions. Default replay still holds the six B2 orders and interrupts 18 of 177 passing runs. The examples are now regression tests, with no independent post-fix holdout.
- Hold JSON Patch writes outside known metadata paths, including whole-record and parent replacements. A move also checks the source it removes. An unfamiliar path may now require an extra approval.
- Read patches and request bodies that arrive as JSON text. Before, a price change sent that way passed without approval.
- Added a read-only comparison of the gate's table with the public tools page. New snapshots require a retrieval date no later than today. The old collector always wrote 2026-12-13.
