import { Card, Notice, PageTitle, cx } from "@/components/ui";
import { formatDay, hoursBetween } from "@/lib/format";
import { allForMetrics } from "@/lib/queries";
import { RULES, RULE_IDS } from "@/lib/rules/catalog";

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

export default async function MetricsPage() {
  const { subs, flags } = await allForMetrics();
  const now = new Date();
  const decided = subs.filter((s) => s.decidedAt);
  const approved = decided.filter((s) => s.decision !== "rejected");
  const cycle = decided.map((s) => hoursBetween(s.createdAt, s.decidedAt!));
  const firstPass = approved.filter((s) => s.rounds === 1).length / Math.max(1, approved.length);
  const avgRounds = decided.reduce((a, s) => a + s.rounds, 0) / Math.max(1, decided.length);
  const waiting = subs.filter((s) => s.status === "in_review");
  const overdue = waiting.filter((s) => s.dueAt < now).length;

  const resolved = flags.filter((f) => f.status !== "open");
  const acceptedFlags = resolved.filter((f) => f.status === "accepted");
  const automated = acceptedFlags.filter((f) => f.source !== "reviewer").length / Math.max(1, acceptedFlags.length);

  const perRule = RULE_IDS.map((id) => {
    const mine = resolved.filter((f) => f.ruleId === id && f.source !== "reviewer");
    const acc = mine.filter((f) => f.status === "accepted").length;
    return { id, raised: mine.length, accepted: acc, rate: mine.length ? acc / mine.length : 0 };
  })
    .filter((r) => r.raised >= 5) // too few to judge below that
    .sort((a, b) => a.rate - b.rate);

  // Decisions per week, last 6 weeks.
  const weeks = Array.from({ length: 6 }, (_, i) => {
    const end = new Date(now.getTime() - i * 7 * 86_400_000);
    const start = new Date(end.getTime() - 7 * 86_400_000);
    const n = decided.filter((s) => s.decidedAt! > start && s.decidedAt! <= end).length;
    return { label: formatDay(start), n };
  }).reverse();
  const maxWeek = Math.max(1, ...weeks.map((w) => w.n));

  const tiles = [
    { label: "Waiting on compliance", value: String(waiting.length), note: overdue ? `${overdue} overdue` : "none overdue" },
    { label: "Median time to decision", value: `${Math.round(median(cycle))}h`, note: "submission to final decision" },
    { label: "Rounds per piece", value: avgRounds.toFixed(1), note: "versions marketing had to write" },
    { label: "Approved first time", value: pct(firstPass), note: "no changes requested" },
    { label: "Accepted flags raised automatically", value: pct(automated), note: "the rest were added by reviewers" },
  ];

  return (
    <>
      <PageTitle title="Metrics" subtitle="Is the team keeping up, and are the automated checks earning their place?" />
      <div className="mb-6">
        <Notice tone="amber">
          <span className="font-medium">Demo data.</span> Six weeks of history here is made up so the page has something to show; the
          live queue is included. The calculations are real and would run on real reviews unchanged.
        </Notice>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {tiles.map((t) => (
          <Card key={t.label} className="p-4">
            <p className="text-xs text-zinc-500">{t.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{t.value}</p>
            <p className="mt-1 text-xs text-zinc-500">{t.note}</p>
          </Card>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="p-4">
          <h2 className="text-sm font-semibold">Which checks are noisy?</h2>
          <p className="mb-3 mt-1 text-xs text-zinc-500">
            Share of each rule&apos;s automated flags that reviewers accepted (rules with at least 5 resolved flags). Below 70%
            means reviewers spend time dismissing it: the rule or the prompt needs tuning.
          </p>
          <div className="space-y-2">
            {perRule.map((r) => (
              <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_140px_92px] items-center gap-3 text-sm">
                <span className="truncate" title={RULES[r.id].title}>
                  {RULES[r.id].title}
                </span>
                <div className="h-2 rounded-full bg-zinc-100">
                  <div className={cx("h-2 rounded-full", r.rate < 0.7 ? "bg-amber-500" : "bg-indigo-500")} style={{ width: `${r.rate * 100}%` }} />
                </div>
                <span className="text-right tabular-nums text-zinc-600">
                  {pct(r.rate)} <span className="text-xs text-zinc-400">of {r.raised}</span>
                </span>
              </div>
            ))}
          </div>
        </Card>
        <div className="space-y-6">
          <Card className="p-4">
            <h2 className="text-sm font-semibold">Decisions per week</h2>
            <div className="mt-4 flex h-32 items-end gap-2">
              {weeks.map((w) => (
                <div key={w.label} className="flex flex-1 flex-col items-center gap-1">
                  <span className="text-xs tabular-nums text-zinc-600">{w.n}</span>
                  <div className="w-full rounded-t bg-indigo-500" style={{ height: `${(w.n / maxWeek) * 96}px` }} />
                  <span className="text-[10px] text-zinc-500">{w.label}</span>
                </div>
              ))}
            </div>
          </Card>
          <Card className="p-4 text-sm text-zinc-700">
            <h2 className="text-sm font-semibold">What a pilot should measure</h2>
            <ul className="mt-2 space-y-1.5">
              <li>· Reviewer minutes per piece, before and after (time from opening a piece to deciding).</li>
              <li>· Rounds per piece and first-time approval, by team and by channel.</li>
              <li>· Flags reviewers add by hand: each one is something the checks missed.</li>
              <li>· Post-launch issues on approved pieces: the number that matters most and moves slowest.</li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
