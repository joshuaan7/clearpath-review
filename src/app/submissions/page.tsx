import Link from "next/link";
import { Badge, Card, PageTitle, RiskBadge, StatusBadge, buttonClass } from "@/components/ui";
import { CHANNEL_LABELS, PRODUCT_LABELS, submissionRef } from "@/lib/domain";
import { formatAgo, formatDue } from "@/lib/format";
import { listMine } from "@/lib/queries";

const NEXT_STEP: Record<string, string> = {
  in_review: "With compliance",
  with_legal: "Compliance asked legal a question",
  changes_requested: "Your turn: changes requested",
  approved: "Approved, ready to launch",
  rejected: "Rejected",
};

export default async function SubmissionsPage() {
  const items = await listMine();
  const yourTurn = items.filter((s) => s.status === "changes_requested").length;
  return (
    <>
      <PageTitle
        title="My submissions"
        subtitle={yourTurn ? `${yourTurn} sent back to you with changes requested.` : "Everything you've sent to compliance."}
        right={
          <Link href="/submissions/new" className={buttonClass.primary}>
            New submission
          </Link>
        }
      />
      <div className="space-y-2">
        {items.map((s) => {
          const due = formatDue(s.dueAt);
          return (
            <Link key={s.id} href={`/submissions/${s.id}`} className="block">
              <Card className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4 hover:border-zinc-300">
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
    </>
  );
}
