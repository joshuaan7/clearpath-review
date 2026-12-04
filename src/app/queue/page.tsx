import Link from "next/link";
import { Badge, Card, PageTitle, RiskBadge, StatusBadge, cx } from "@/components/ui";
import { CHANNEL_LABELS, PRODUCT_LABELS, submissionRef } from "@/lib/domain";
import { formatAgo, formatDue, formatWhen } from "@/lib/format";
import { listQueue, queueCounts } from "@/lib/queries";
import { getPersonaId } from "@/lib/session";

const TABS = [
  { id: "open", label: "Needs review" },
  { id: "legal", label: "With legal" },
  { id: "decided", label: "Sent back & decided" },
] as const;

export default async function QueuePage(props: PageProps<"/queue">) {
  const sp = await props.searchParams;
  const tab = TABS.find((x) => x.id === sp.tab)?.id ?? "open";
  const [items, counts, persona] = await Promise.all([listQueue(tab), queueCounts(), getPersonaId()]);

  return (
    <>
      <PageTitle
        title="Review queue"
        subtitle={
          <>
            {counts.open} waiting on compliance
            {counts.overdue ? <span className="text-red-600"> · {counts.overdue} overdue</span> : null} · {counts.legal} with legal ·{" "}
            {counts.withMarketing} back with marketing. Sorted by risk, then due date.
          </>
        }
      />
      {persona !== "dana" ? (
        <p className="mb-4 text-sm text-zinc-500">You&apos;re viewing as Sam. Switch to Dana to review.</p>
      ) : null}

      <div className="mb-4 flex gap-1 border-b border-zinc-200 text-sm">
        {TABS.map((x) => (
          <Link
            key={x.id}
            href={x.id === "open" ? "/queue" : `/queue?tab=${x.id}`}
            className={cx(
              "-mb-px border-b-2 px-3 py-2",
              tab === x.id ? "border-indigo-600 font-medium text-zinc-900" : "border-transparent text-zinc-500 hover:text-zinc-800",
            )}
          >
            {x.label}
            {x.id === "open" ? ` (${counts.open})` : x.id === "legal" ? ` (${counts.legal})` : ""}
          </Link>
        ))}
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-zinc-200 text-left text-xs text-zinc-500">
            <tr>
              <th className="px-4 py-2 font-medium">Piece</th>
              <th className="px-4 py-2 font-medium">Risk</th>
              <th className="px-4 py-2 font-medium">Product · channel</th>
              <th className="px-4 py-2 font-medium">Round</th>
              <th className="px-4 py-2 font-medium">Flags</th>
              <th className="px-4 py-2 font-medium">{tab === "open" ? "Due" : "Status"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-zinc-500">
                  Nothing here.
                </td>
              </tr>
            ) : null}
            {items.map((s) => {
              const due = formatDue(s.dueAt);
              return (
                <tr key={s.id} className="hover:bg-zinc-50">
                  <td className="px-4 py-3">
                    <Link href={`/review/${s.id}`} className="font-medium text-zinc-900 hover:text-indigo-700">
                      {s.title}
                    </Link>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
                      <span className="font-mono">{submissionRef(s.id)}</span>
                      <span>· {s.submittedBy}</span>
                      <span>· updated {formatAgo(s.updatedAt)}</span>
                      {s.partner ? <Badge tone="sky">Affiliate: {s.partner.replace(/\s*\(.*\)$/, "")}</Badge> : null}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <RiskBadge risk={s.risk} />
                  </td>
                  <td className="px-4 py-3 text-zinc-600">
                    {PRODUCT_LABELS[s.product]} · {CHANNEL_LABELS[s.channel]}
                  </td>
                  <td className="px-4 py-3 text-zinc-600">{s.rounds}</td>
                  <td className="px-4 py-3">
                    {s.openFlags ? (
                      <span className="font-medium text-zinc-900">{s.openFlags} to review</span>
                    ) : (
                      <span className="text-zinc-500">{s.totalFlags ? "all resolved" : "none"}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {tab === "open" ? (
                      <span className={cx(due.overdue ? "font-medium text-red-600" : "text-zinc-600")} title={formatWhen(s.dueAt)}>
                        {due.text}
                      </span>
                    ) : (
                      <StatusBadge status={s.status} />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <p className="mt-3 text-xs text-zinc-500">
        Due dates follow risk: low risk 1 business day, medium 2, high 3. Mortgage is always high risk.
      </p>
    </>
  );
}
