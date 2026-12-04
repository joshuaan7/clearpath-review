import Link from "next/link";
import { Badge, Card, RiskBadge, StatusBadge, buttonClass, cx } from "@/components/ui";
import { CHANNEL_LABELS, PRODUCT_LABELS, submissionRef, type Status } from "@/lib/domain";
import { formatAgo, formatDue } from "@/lib/format";
import { listMine, type QueueItem } from "@/lib/queries";

const NEXT_STEP: Record<Status, string> = {
  in_review: "With compliance",
  with_legal: "Compliance asked legal a question",
  changes_requested: "Your turn: changes requested",
  approved: "Approved, ready to launch",
  rejected: "Rejected",
};

// Sam's tabs, in the order he cares about: what needs him first.
const TABS = [
  { id: "yours", label: "Needs your changes", statuses: ["changes_requested"] },
  { id: "compliance", label: "With compliance", statuses: ["in_review", "with_legal"] },
  { id: "approved", label: "Approved", statuses: ["approved"] },
  { id: "rejected", label: "Rejected", statuses: ["rejected"] },
] as const satisfies readonly { id: string; label: string; statuses: readonly Status[] }[];

const ORDER: Record<Status, number> = { changes_requested: 0, in_review: 1, with_legal: 1, approved: 2, rejected: 3 };

// listMine returns newest first, and sort is stable, so each order falls back to recency.
const SORTS = [
  { id: "needs", label: "Needs you first", cmp: (a: QueueItem, b: QueueItem) => ORDER[a.status] - ORDER[b.status] },
  { id: "updated", label: "Recently updated", cmp: () => 0 },
  { id: "name", label: "A to Z", cmp: (a: QueueItem, b: QueueItem) => a.title.localeCompare(b.title) },
] as const;

function href(tab: string | undefined, sort: string): string {
  const q = new URLSearchParams();
  if (tab) q.set("tab", tab);
  if (sort !== "needs") q.set("sort", sort);
  const s = q.toString();
  return s ? `/submissions?${s}` : "/submissions";
}

export default async function SubmissionsPage(props: PageProps<"/submissions">) {
  const sp = await props.searchParams;
  const tabParam = Array.isArray(sp.tab) ? sp.tab[0] : sp.tab;
  const tab = TABS.find((x) => x.id === tabParam);
  const sortParam = Array.isArray(sp.sort) ? sp.sort[0] : sp.sort;
  const sort = SORTS.find((x) => x.id === sortParam) ?? SORTS[0];
  const all = await listMine();
  const count = (statuses: readonly Status[]) => all.filter((s) => statuses.includes(s.status)).length;
  const items = (tab ? all.filter((s) => (tab.statuses as readonly Status[]).includes(s.status)) : all).sort(sort.cmp);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">My submissions</h1>
          <p className="mt-1 text-sm text-zinc-500">Everything you&apos;ve sent to compliance. Click a number to see those pieces.</p>
        </div>
        <Link href="/submissions/new" className={buttonClass.primary}>
          New submission
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {TABS.map((t) => {
          const n = count(t.statuses);
          const active = tab?.id === t.id;
          return (
            <Link
              key={t.id}
              href={href(active ? undefined : t.id, sort.id)} scroll={false}
              className={cx(
                "rounded-lg border bg-white px-4 py-3 transition-colors hover:border-zinc-300",
                active ? "border-indigo-400 ring-1 ring-indigo-200" : "border-zinc-200",
              )}
            >
              <span className={cx("block text-2xl font-semibold tabular-nums", t.id === "yours" && n ? "text-amber-700" : "text-zinc-900")}>{n}</span>
              <span className="mt-0.5 block text-xs text-zinc-600">{t.label}</span>
            </Link>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-zinc-600">
          {tab ? `${tab.label}: ${items.length}` : `All ${items.length}`}
        </span>
        {tab ? (
          <Link href={href(undefined, sort.id)} scroll={false} className="text-xs font-medium text-indigo-700 hover:underline">
            Show all
          </Link>
        ) : null}
        <div className="ml-auto flex flex-wrap items-center gap-1">
          <span className="mr-1 text-xs text-zinc-500">Sort</span>
          {SORTS.map((o) => (
            <Link
              key={o.id}
              href={href(tab?.id, o.id)}
              scroll={false}
              className={cx(
                "rounded-full px-2.5 py-1 text-xs ring-1 ring-inset",
                o.id === sort.id ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-zinc-700 ring-zinc-300 hover:bg-zinc-50",
              )}
            >
              {o.label}
            </Link>
          ))}
        </div>
      </div>

      <div className="min-h-[28rem] space-y-2">
        {items.length === 0 ? <Card className="p-6 text-center text-sm text-zinc-500">Nothing here.</Card> : null}
        {items.map((s) => {
          const due = formatDue(s.dueAt);
          return (
            <Link key={s.id} href={`/submissions/${s.id}`} className="block">
              <Card
                className={cx(
                  "flex flex-wrap items-center gap-x-6 gap-y-2 p-4 hover:border-zinc-300",
                  s.status === "changes_requested" && "border-amber-300 bg-amber-50/40",
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{s.title}</p>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    <span className="font-mono">{submissionRef(s.id)}</span> · {PRODUCT_LABELS[s.product]} · {CHANNEL_LABELS[s.channel]}
                    {s.partner ? ` · ${s.partner}` : ""} · updated {formatAgo(s.updatedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <RiskBadge risk={s.risk} />
                  <StatusBadge status={s.status} />
                </div>
                <p className="w-56 text-right text-sm text-zinc-600">
                  {NEXT_STEP[s.status]}
                  {s.status === "in_review" ? <span className="block text-xs text-zinc-500">{due.text}</span> : null}
                  {s.status === "changes_requested" ? <Badge tone="amber">Round {s.rounds}</Badge> : null}
                </p>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
