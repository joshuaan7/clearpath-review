# Decisions

Each line: what I chose, what I chose against, and why. Made before writing code, in the order they depended on each other.

## Who and what

| Decision | Instead of | Why |
|---|---|---|
| The compliance team is the customer; their throughput is the measure | Building for marketing or affiliates | That's the bottleneck the brief names. |
| Marketers get a thin intake: submit (with pre-check), status, revise | Compliance pasting content in from emails | Work has to get in somehow; making compliance do data entry would slow the team we're speeding up. |
| Affiliates are not users; their content arrives through ClearPath's affiliate managers and is tagged with the partner | An affiliate portal | Keeps scope on the review bottleneck. The tag still switches on affiliate rules (paid-relationship disclosure). |
| Two personas from two departments (Dana, Compliance; Sam, Marketing) | Real login | Approvers shouldn't report to the people whose ads they approve, so the roles are distinct. A role switcher saves hours; production needs SSO and roles. |
| All three products: personal loans, credit cards, mortgage prequal | Going deep on one product | The brief names all three, and their rules differ. Mortgage is always high risk. |
| Text only | Images and video | Most of the rule logic is about words. Images are the second roadmap item. |
| No URL import | Pulling copy from a web address | Text-only, and affiliates aren't users. |

## The core bet

| Decision | Instead of | Why |
|---|---|---|
| AI first pass on the review screen is where most effort goes | A workflow tool (queue, assignments, notifications) with no AI | A workflow tool removes coordination time; reading and commenting is where most of the hours are. |
| Pattern checks plus AI | Rules only, or AI only | Pattern checks are free, instant and repeatable but miss new phrasing. AI covers judgment but varies. |
| The AI only flags; humans decide every piece | Auto-approving low-risk items | Regulators hold the company accountable for every approval. Auto-approval of tiny edits is a roadmap item with explicit conditions. |
| The AI can add flags but never remove a pattern flag; the catch-all rule never repeats words another rule flagged | Letting the model own the final list | Repeatable checks stay repeatable; fewer duplicates for the analyst. |
| Every AI quote must appear word for word in the ad, or the flag is dropped | Trusting the model's quotes | A made-up quote never reaches a reviewer. |
| Claude Opus 5.5 at low effort, structured output, model and prompt version saved on every flag | A cheaper or bigger setting | A few cents and a few seconds per check against reviewer minutes; traceable. |
| If the AI fails, pattern checks only, with a banner | Blocking until the AI answers | Reviewers should never wait on a spinner. |
| Show an injection attempt in the demo and the test set | Leaving it implicit | Affiliate copy is untrusted input to an LLM. Showing that the tool flags it, and can't be talked into approving anything, is the point. |

## The workflow

| Decision | Instead of | Why |
|---|---|---|
| Every flag must be accepted or dismissed (with a one-click reason) before approving or sending back | A warning only | The record of why a reviewer overrode the AI is what an examiner asks for, and it's how noisy rules show up. |
| Accepting a flag blocks plain Approve; approve with edits refuses copy that still contains an accepted, unfixed flag | Trusting the reviewer to remember | Accepting means "this is a real problem". (Found while testing.) |
| Approve with edits: the analyst applies accepted fixes, the edit is saved as a compliance-authored version and re-checked | Sending every small fix back | Removes a whole round for "add APR"-sized changes. Compliance teams commonly approve "as revised". The limit: the reviewer approves their own rewrite, so anything bigger than a fix should go back with Send back, and with real roles, edits beyond the suggested fixes get a second sign-off (roadmap). |
| Pre-check for marketers, who can't dismiss flags | No pre-check, or letting marketers dismiss | Cheapest way to cut rework rounds; dismissing stays a compliance decision. |
| Reviewers can select text and add their own flag | Only automated flags | The checks will miss things; without this the analyst falls back to email. |
| Resubmissions show a diff; flags dismissed on unchanged text stay dismissed | Re-reviewing from scratch | Round two only shows what's new. |
| Risk tier (product, channel, flags) sets queue order and due date (low 1, medium 2, high 3 business days); escalate to legal | Assignment and seniority rules | High-risk pieces are reviewed first (the queue sorts by risk, after anything overdue) but get the longest deadline, because they're the ones that need legal. Assignment is on the roadmap. |
| Reviewer-added flags carry forward to the next version while their words remain | Dropping them on resubmission | The checks never raise them again, so without this a reviewer's own catch would vanish in round two. (Found in code review.) |
| Notifications in-app only | Real email | The demo's personas can't receive mail; production would email or Slack. |

## Honesty and the demo

| Decision | Instead of | Why |
|---|---|---|
| Lead with measured precision and recall on labeled ads, plus a clearly labeled throughput estimate | A made-up "75% faster" | A made-up number is exactly what a careful reader dings. |
| Test ads written before the prompt; tune on 16, report on 8 held out | Tuning on everything | Keeps the held-out numbers honest. |
| Six weeks of made-up history on the metrics page, labeled as demo data | An empty page | The calculations are real; the label makes the data's status clear. |
| Demo queue uses saved results from a real AI run; Reset demo and CSV export in the Demo menu | Calling the API on every page view | Browsing costs nothing and looks the same every time; the interviewer can't break it permanently. |
| Plain, calm work-tool look | Polish or PromptArmor's branding | Time goes to the workflow; it's ClearPath's internal tool. |

## After the first click-through

Changed on 2026-12-04, after using the tool cold the way an interviewer would.

| Decision | Instead of | Why |
|---|---|---|
| Review one flag at a time; answering opens the next; the decision comes after the last flag | Every flag expanded at once, with greyed-out decision buttons above them | A first-time reviewer didn't know where to start. One thing to do at a time is the whole point of the tool. |
| Buttons say "Real issue" and "Not an issue" | "Accept" and "Dismiss" | "Accept" read like approving the ad. The data and audit trail still say accepted and dismissed. |
| The decision shows two buttons (Approve with edits, Send back); Reject and Escalate sit under "More actions" | Five buttons side by side | Those two are the everyday choices. Reject and Escalate are rare and still work at any point. |
| No override for approving past a real issue | An override button or an admin role | If a reviewer thinks a flag is fine, they change its answer to "Not an issue" with a reason, and that is recorded. A second sign-off belongs with real roles (roadmap). |
| Queue opens on count tiles that filter the list, plus risk, product and source filters | A plain table, or a pie chart | The tiles answer "what's waiting and what's urgent" and take you to those pieces; a chart alone wouldn't. |
| Overdue pieces sort to the top of the queue, then risk, then due date | Risk first, so an overdue low-risk ad sat at the bottom | A missed deadline is what marketing chases you about; a high-risk piece with days left can wait an hour. |
| Every column header sorts the table (click again to reverse), kept in the URL; the priority order stays the default | Only the fixed priority order | Reviewers look for things in different ways ("what changed most recently", "which piece is this"). The default still answers "what next". |
