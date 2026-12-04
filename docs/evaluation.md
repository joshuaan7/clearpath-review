# Evaluation and throughput estimate

The detail behind the README's "What I measured" section.

## The test set

24 labeled test ads ([evals/cases.ts](../evals/cases.ts)), written and committed **before** the AI prompt existed (see git history). I tuned the prompt on 16 and report the 8 held-out ones separately. Scoring is strict: a problem counts as caught only if it's raised under the rule I labeled it with.

| Ads | Checks | Precision | Recall | Clean ads with no flags |
|---|---|---|---|---|
| Tuning (16) | Pattern checks only | 100% | 76% | 4 of 4 |
| Tuning (16) | Pattern + AI | 81 to 85% | 100% | 4 of 4 |
| **Held out (8)** | Pattern checks only | 100% | 44% | 1 of 1 |
| **Held out (8)** | **Pattern + AI** | **67%** | **89%** | 1 of 1 |

Three runs of the shipped prompt (`2026-12-03.4`); the held-out numbers were the same all three times, and tuning precision ranged from 81 to 85%. [evals/results.md](../evals/results.md) holds the per-ad results of the latest run (85%); the earlier two runs weren't saved. Run it with `npm run eval` (it calls the API, about $0.70 a run).

## How to read it

The pattern checks never raise a false alarm, but miss everything that takes judgment (implied approval, false deadlines, fair lending, rates written in words). The AI catches those. Its costs:

- **Extra flags**, almost all from the catch-all "misleading impression" rule raising something real but not on my label list ("Bad credit? No problem."). A dismissal takes one click; a missed violation can mean a regulatory action. That's the trade I chose, and the metrics page tracks each rule's dismiss rate so a noisy rule is visible.
- **One "miss" that isn't really one:** on H02 the AI flags "a year and a half" of zero interest as misleading rather than as a term ClearPath doesn't offer, so the reviewer still sees the problem under the wrong rule.

## History

The prompt went through three versions while tuning (`.1` to `.3`, not committed separately). Version `.3` scored 75% precision / 100% recall on the held-out ads in a single run. After a [check of every legal citation against primary sources](research/citations.md), I corrected several rules' wording (which the prompt includes) as version `.4`, re-ran everything, and report `.4` above. I didn't tune anything against the held-out ads.

## Caveats

24 ads written by the person who built the checks is a small, friendly set. It catches regressions; it doesn't prove accuracy. The next step is growing it from real dismissals: every "Not applicable" in production is a labeled example.

## Speed and cost

About 3 to 4 seconds and a few cents per check (Claude Opus 5.5 at low effort, structured output). Results are cached by content hash, so a pre-check followed by submitting the same text costs one call.

## Throughput: an estimate, not a measurement

I can't measure reviewer time with demo data. My working estimate, to validate in a pilot:

| | Today (assumed) | With the tool (estimated) |
|---|---|---|
| Reviewer time per round | ~25 min: read, check the rate sheet, write comments, update the tracker | ~8 min first round (confirm drafted flags); ~3 min later rounds (diff only) |
| Rounds per piece | ~2.4 | ~1.6 (pre-check fixes the obvious things; approve-with-edits removes the last round for small fixes) |
| Reviewer time per piece | ~60 min | ~13 min |

That's roughly 3 to 4 times more pieces per reviewer-hour **if** the assumptions hold. The metrics page shows what a pilot would track: time to decision, rounds per piece, first-time approval, and flags reviewers add by hand (each one is something the checks missed).
