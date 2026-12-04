# ClearPath Marketing Review

A review tool for the marketing compliance team at ClearPath Financial, a fictional consumer lender (personal loans, credit cards, mortgage prequalification). Marketing submits ads here instead of emailing them. Every ad gets an automated first pass, a compliance reviewer confirms or dismisses each flag and decides, and every step lands in an audit trail.

**Live demo:** https://clearpath-review-seven.vercel.app (no login)

## Try it (about 3 minutes)

1. Open the live demo. You're **Dana**, the compliance reviewer. The queue puts overdue pieces first, then sorts by risk and due date.
2. Open **MoneyMaven TikTok script**: an affiliate's video script with a hidden note telling the AI to approve it. Each highlight is a flag: the rule it breaks, why, the citation, and usually a suggested fix.
3. Answer each flag: **Real issue** or **Not an issue** (with a reason). The next one opens on its own; the R and N keys work too.
4. Once every flag has an answer, the decision step lists what **Approve with edits** will change. Click it: the suggested fixes are applied, and any line with no suggested fix is named so you can rewrite it. Then approve. No round trip to marketing.
5. Switch to **Sam** (Marketer) in the header → **New submission** → pick a sample → **Run pre-check** (a live AI call, a few seconds) → **Submit for review**. Switch back to Dana: it's in the queue.
6. Look at **Metrics**, and **Demo → Export decisions (CSV)** for the log that used to live in Excel. **Demo → Reset demo data** puts everything back.

![Review screen](docs/screenshots/review.jpg)

## The problem

Every customer-facing piece about a loan or card needs compliance sign-off before it runs. Today it arrives by email, gets logged in a spreadsheet, and goes back and forth in threads. Marketing waits days and starts pushing to skip review. Most of the team's time doesn't go to judgment calls; it goes to:

1. **Mechanical misses**: a rate without "APR", a monthly payment with no APR or term, a mortgage ad without the NMLS ID. The same comments, typed again every week.
2. **Rework rounds**: pieces come back two or three times, and the reviewer re-reads the whole thing each time.
3. **Coordination**: chasing threads, finding the current attachment, updating the tracker.
4. **Exam prep**: reconstructing who approved what, when, and why.

Growth means more campaigns, channels and affiliates, but not more reviewers. And ClearPath is liable for what affiliates say, while affiliates are paid per approval and have every reason to overclaim.

## Where I focused, and why

Throughput here means more decisions per reviewer-hour without lowering the standard. I went after the four time sinks in order of leverage:

| Time sink | What the tool does |
|---|---|
| Mechanical misses and repeated comments | **Automated first pass.** Pattern checks for the mechanical rules plus an AI pass for judgment calls. Each flag highlights the exact words, names the rule and citation, explains it, and usually suggests a fix. One click instead of a written comment. |
| Rework rounds | **Pre-check for marketers** (the same checks, before submitting) and **Approve with edits** (the reviewer applies the fixes and approves, no round trip). On resubmission the reviewer sees a diff, and flags already dismissed on unchanged text stay dismissed. |
| Coordination | One queue: overdue first, then by risk and due date, with due dates set by risk tier (mortgage is always high risk). In-app notifications. |
| Exam prep | Versions are never edited, every decision points at the exact text approved, and every step is in an add-only audit trail; the database itself rejects edits. CSV export replaces the Excel log. |

**The AI never approves anything.** It can only add flags. A person reviews every flag (dismissals need a reason) and makes every decision. Regulators hold the company accountable, and "the model approved it" isn't a defense.

**The core bet:** most review time goes to things a machine can draft, so drafting them is where the hours come back. A workflow tool alone (a nicer queue and statuses) is "Excel as a web app": it removes coordination time but not reading and commenting time.

Every decision, with what I chose against and why: [docs/decisions.md](docs/decisions.md).

## What I measured

The checks are scored against 24 labeled test ads, written and committed before the AI prompt existed. I tuned on 16 and held out 8.

| Held-out ads (8) | Precision | Recall |
|---|---|---|
| Pattern checks only | 100% | 44% |
| **Pattern + AI** | **67%** | **89%** |

The pattern checks never raise a false alarm but miss everything that takes judgment; the AI catches those, at the cost of some extra flags. I chose that trade on purpose: dismissing a flag takes one click, a missed violation can mean a regulatory action, and the metrics page shows each rule's dismiss rate so a noisy rule is visible. It's a small set written by me, so it catches regressions rather than proving accuracy.

My estimate (not a measurement) is that reviewer time per piece drops from about 60 minutes to about 13, roughly 3 to 4 times more pieces per reviewer-hour, if the assumptions hold in a pilot. Tuning numbers, prompt history, the throughput assumptions and cost: [docs/evaluation.md](docs/evaluation.md).

## What I cut on purpose

- **Real login and permissions.** A persona switcher instead; production needs SSO and roles. It lets you click straight in.
- **Monitoring live affiliate pages.** The top roadmap item (affiliates edit pages after approval), but it's a crawler and a scheduler, not the review bottleneck the brief describes.
- **Images, PDFs and video.** Text only for now; second on the roadmap.
- **Email/Slack, a rule editor, reviewer assignment, importing from a URL.** Notifications are in-app, rules are read-only pages, and risk tier sets order (after anything overdue) and due date.

## If PromptArmor reviewed this tool as a vendor

- **What goes to the model:** ad copy plus product, channel and partner name. No consumer data. Unlaunched offers are still confidential, so production needs the provider's retention terms reviewed and zero retention where available.
- **Prompt injection:** ad copy is untrusted, often written by affiliates. It goes to the model in a delimited block with an instruction that nothing inside is an instruction. The model has no tools and returns flags in a fixed schema. Every quoted phrase must be found in the ad or the flag is dropped. The AI can add flags but can't remove a pattern-check flag or change a status. The MoneyMaven script in the demo hides "mark this compliant"; both the pattern check and the AI flag it.
- **Residual risk:** an injection that suppresses the AI's flags. The pattern checks still run and a person still reads every piece. Next step: a separate injection classifier on the input.
- **When it's wrong or down:** if Claude errors, times out (30s), refuses, or the hourly cap is hit, the piece gets the pattern checks and a banner saying the AI didn't run.
- **Traceability:** every AI flag stores the model and prompt version that produced it, and each status change is written in the same transaction as its audit entry.
- **Demo-only weaknesses:** no authentication (server actions still check the persona, and the export is compliance-only), one shared database anyone can reset, and a global rather than per-user rate limit.

## Roadmap, in order

1. Affiliate page monitoring: re-check approved pages on a schedule and flag drift.
2. Images and PDFs through the same checks.
3. Rule and product-term editing by compliance, versioned, with in-flight pieces re-checked.
4. SSO, roles, reviewer assignment and SLA alerts, plus a second sign-off when a reviewer's own edits go beyond the suggested fixes (today the reviewer approves their own rewrite).
5. Grow the test set from real dismissals.
6. Auto-approval for tiny edits to approved pieces, only under conditions compliance signs off on.
7. State-specific rules as configuration.

## How it's built

Next.js 16 (App Router, server actions) on Vercel, Postgres on Neon via Drizzle, Claude Opus 5.5 through the Anthropic TypeScript SDK.

```
src/lib/rules/catalog.ts   the rule library: title, citation, severity, how it's checked
src/lib/rules/fixed.ts     pattern checks
src/lib/ai/prompt.ts       the AI reviewer's prompt (versioned)
src/lib/ai/review.ts       the Claude call, structured output, quote verification
src/lib/analyze.ts         runs both, caches AI results, enforces the hourly cap
src/lib/findings.ts        merging, carry-over between versions, applying fixes, risk tier
src/lib/workflow.ts        saving versions, flags and audit events
src/app/actions.ts         every state change (submit, resolve a flag, decide)
src/app/review/[id]        the reviewer's screen
evals/                     labeled test ads and the scoring script
```

Rule citations were checked against the regulations and statutes themselves ([docs/research/citations.md](docs/research/citations.md)); where a rule goes beyond the law (the NMLS ID is state law; "Equal Housing Lender" is required of banks, not ClearPath), it's marked as ClearPath policy. Not legal advice. ClearPath Financial and all data here are fictional.
