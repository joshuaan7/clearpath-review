import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyWithFlags } from "@/components/CopyWithFlags";
import { DiffView } from "@/components/DiffView";
import { ReviseForm } from "@/components/MarketingForms";
import { Timeline } from "@/components/Timeline";
import { Badge, Card, Notice, RiskBadge, SeverityDot, StatusBadge } from "@/components/ui";
import { CHANNEL_LABELS, PRODUCT_LABELS, submissionRef } from "@/lib/domain";
import { formatDue, formatWhen } from "@/lib/format";
import { getSubmission } from "@/lib/queries";
import { getPersonaId } from "@/lib/session";
import { toFindingView } from "@/lib/views";

export const maxDuration = 60;

export default async function SubmissionPage(props: PageProps<"/submissions/[id]">) {
  const { id } = await props.params;
  const data = await getSubmission(Number(id));
  if (!data) notFound();
  const { sub, versions, findings, events } = data;
  const persona = await getPersonaId();
  const current = versions[versions.length - 1];
  const currentFlags = findings.filter((f) => f.versionId === current.id).map(toFindingView);
  const lastMarketing = [...versions].reverse().find((v) => v.authorTeam === "marketing")!;
  const lastDecision = [...events].reverse().find((e) => ["changes_requested", "rejected", "approved", "approved_with_edits"].includes(e.type));
  const comment = (lastDecision?.data as { comment?: string } | null)?.comment;
  const due = formatDue(sub.dueAt);
  const toFix = currentFlags.filter((f) => f.status === "accepted");

  return (
    <div className="space-y-6">
      <div>
        <Link href="/submissions" className="text-sm text-zinc-500 hover:text-zinc-800">
          ← My submissions
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight">{sub.title}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-xs text-zinc-500">{submissionRef(sub.id)}</span>
          <StatusBadge status={sub.status} />
          <RiskBadge risk={sub.risk} />
          <Badge>{PRODUCT_LABELS[sub.product]}</Badge>
          <Badge>{CHANNEL_LABELS[sub.channel]}</Badge>
          {sub.partner ? <Badge tone="sky">Affiliate: {sub.partner}</Badge> : null}
          {persona === "dana" ? (
            <Link href={`/review/${sub.id}`} className="ml-2 text-sm text-indigo-700 hover:underline">
              Open in review →
            </Link>
          ) : null}
        </div>
      </div>

      {sub.status === "in_review" ? (
        <Notice tone="indigo">
          With compliance. {due.text.replace("Due", "Decision due")} ({formatWhen(sub.dueAt)} ET). You&apos;ll see an update in Activity.
        </Notice>
      ) : null}
      {sub.status === "with_legal" ? <Notice tone="indigo">Compliance asked legal a question about this piece. Nothing needed from you yet.</Notice> : null}
      {sub.status === "approved" ? (
        <Notice tone="indigo">
          <span className="font-medium">Approved{sub.decision === "approved_with_edits" ? " with edits by compliance" : ""}.</span> Launch
          exactly the approved version {current.number}
          {sub.decision === "approved_with_edits" ? " (changes shown below)" : ""}.
          {comment ? <span className="mt-1 block">{comment}</span> : null}
        </Notice>
      ) : null}
      {sub.status === "rejected" ? (
        <Notice tone="red">
          <span className="font-medium">Rejected.</span> {comment}
        </Notice>
      ) : null}

      {sub.status === "changes_requested" ? (
        <>
          <Card className="space-y-3 p-5">
            <h2 className="text-sm font-semibold">Compliance asked for changes</h2>
            {comment ? <p className="whitespace-pre-wrap rounded bg-amber-50 px-3 py-2 text-sm text-amber-950">{comment}</p> : null}
            {toFix.length ? (
              <ul className="space-y-2">
                {toFix.map((f) => (
                  <li key={f.id} className="rounded-md border border-zinc-200 p-3 text-sm">
                    <div className="flex items-center gap-2">
                      <SeverityDot severity={f.severity} />
                      <span className="font-medium">{f.title}</span>
                    </div>
                    {f.quote ? <p className="mt-1 text-zinc-600 italic">&ldquo;{f.quote}&rdquo;</p> : null}
                    <p className="mt-1 text-zinc-800">{f.explanation}</p>
                    {f.fix ? (
                      <p className="mt-1 text-zinc-600">
                        <span className="text-xs text-zinc-500">{f.fix.kind === "append" ? "Add: " : "Suggested: "}</span>
                        <span className="rounded bg-emerald-50 px-1 text-emerald-900">{f.fix.text || "(remove)"}</span>
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>
          {persona === "sam" ? (
            <ReviseForm
              submissionId={sub.id}
              currentBody={current.body}
              accepted={toFix}
              product={sub.product}
              channel={sub.channel}
              partner={sub.partner}
            />
          ) : (
            <Notice>Switch to Sam in the header to revise and resubmit.</Notice>
          )}
        </>
      ) : (
        <Card className="p-5">
          <p className="mb-3 text-xs font-medium uppercase tracking-wide text-zinc-500">
            {sub.decision === "approved_with_edits" ? `Compliance's edits to your version ${lastMarketing.number}` : `Version ${current.number}`}
          </p>
          {sub.decision === "approved_with_edits" ? (
            <DiffView before={lastMarketing.body} after={current.body} />
          ) : (
            <CopyWithFlags
              body={current.body}
              flags={currentFlags
                .filter((f) => f.status !== "dismissed")
                .map((f, i) => ({ id: f.id, label: i + 1, start: f.start, end: f.end, severity: f.severity, status: f.status }))}
            />
          )}
          {sub.status === "in_review" && currentFlags.length ? (
            <p className="mt-3 text-xs text-zinc-500">
              Automated checks raised {currentFlags.length} flag{currentFlags.length === 1 ? "" : "s"}. Compliance decides which ones stand.
            </p>
          ) : null}
        </Card>
      )}

      <Timeline events={events} />
    </div>
  );
}
