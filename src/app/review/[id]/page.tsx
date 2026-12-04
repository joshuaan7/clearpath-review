import Link from "next/link";
import { notFound } from "next/navigation";
import { ReviewWorkspace } from "@/components/ReviewWorkspace";
import { Timeline } from "@/components/Timeline";
import { Badge, Notice, RiskBadge, StatusBadge, cx } from "@/components/ui";
import { CHANNEL_LABELS, PRODUCT_LABELS, submissionRef } from "@/lib/domain";
import { formatDue, formatWhen } from "@/lib/format";
import { getSubmission } from "@/lib/queries";
import { RULES, RULE_IDS, ruleApplies } from "@/lib/rules/catalog";
import { getPersonaId } from "@/lib/session";
import { toFindingView } from "@/lib/views";

export const maxDuration = 60;

export default async function ReviewPage(props: PageProps<"/review/[id]">) {
  const { id } = await props.params;
  const sp = await props.searchParams;
  const data = await getSubmission(Number(id));
  if (!data) notFound();
  const { sub, versions, findings, events } = data;
  const persona = await getPersonaId();

  const requested = Number(sp.v);
  const version = versions.find((v) => v.number === requested) ?? versions[versions.length - 1];
  const isCurrent = version.number === sub.currentVersion;
  const previous = versions.find((v) => v.number === version.number - 1) ?? null;
  const canAct = persona === "dana" && isCurrent && (sub.status === "in_review" || sub.status === "with_legal");
  const due = formatDue(sub.dueAt);
  const escalation = [...events].reverse().find((e) => e.type === "escalated");
  const lastDecisionNote = [...events].reverse().find((e) => ["changes_requested", "rejected", "approved", "approved_with_edits"].includes(e.type));

  const ruleOptions = RULE_IDS.filter((r) => ruleApplies(RULES[r], sub.product, sub.channel, sub.partner)).map((r) => ({
    id: r,
    title: RULES[r].title,
  }));

  return (
    <div className="space-y-6">
      <div>
        <Link href="/queue" className="text-sm text-zinc-500 hover:text-zinc-800">
          ← Review queue
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">{sub.title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm text-zinc-600">
              <span className="font-mono text-xs text-zinc-500">{submissionRef(sub.id)}</span>
              <StatusBadge status={sub.status} />
              <RiskBadge risk={sub.risk} />
              <Badge>{PRODUCT_LABELS[sub.product]}</Badge>
              <Badge>{CHANNEL_LABELS[sub.channel]}</Badge>
              {sub.partner ? <Badge tone="sky">Affiliate: {sub.partner}</Badge> : null}
            </div>
          </div>
          <div className="text-right text-sm">
            <p className="text-zinc-600">
              From <span className="font-medium text-zinc-900">{sub.submittedBy}</span> · round {sub.rounds}
            </p>
            {sub.status === "in_review" ? (
              <p className={cx(due.overdue ? "font-medium text-red-600" : "text-zinc-500")}>
                {due.text} ({formatWhen(sub.dueAt)} ET)
              </p>
            ) : sub.decidedAt ? (
              <p className="text-zinc-500">Decided {formatWhen(sub.decidedAt)} ET</p>
            ) : null}
          </div>
        </div>
      </div>

      {versions.length > 1 ? (
        <div className="flex flex-wrap items-center gap-1 text-sm">
          <span className="mr-1 text-xs text-zinc-500">Versions:</span>
          {versions.map((v) => (
            <Link
              key={v.id}
              href={`/review/${sub.id}?v=${v.number}`}
              className={cx(
                "rounded px-2 py-0.5 ring-1 ring-inset",
                v.number === version.number ? "bg-zinc-900 text-white ring-zinc-900" : "bg-white text-zinc-700 ring-zinc-300 hover:bg-zinc-50",
              )}
            >
              v{v.number}
              {v.authorTeam === "compliance" ? " (compliance edit)" : ""}
            </Link>
          ))}
        </div>
      ) : null}

      {version.note ? (
        <Notice>
          <span className="font-medium">{version.authorTeam === "marketing" ? `Note from ${version.authorName.split(" ")[0]}` : "Note"}:</span>{" "}
          {version.note}
        </Notice>
      ) : null}
      {version.aiStatus !== "ok" && version.aiStatus !== "skipped" && version.aiNote ? <Notice tone="amber">{version.aiNote}</Notice> : null}
      {sub.status !== "in_review" && sub.status !== "with_legal" && lastDecisionNote ? (
        <Notice tone={sub.status === "rejected" ? "red" : "indigo"}>
          <span className="font-medium">{lastDecisionNote.actorName}:</span> {lastDecisionNote.message}
          {(lastDecisionNote.data as { comment?: string } | null)?.comment ? (
            <span className="mt-1 block whitespace-pre-wrap">{(lastDecisionNote.data as { comment?: string }).comment}</span>
          ) : null}
        </Notice>
      ) : null}

      <ReviewWorkspace
        key={`${version.id}-${sub.status}`}
        submissionId={sub.id}
        status={sub.status}
        canAct={canAct}
        isCurrent={isCurrent}
        body={version.body}
        versionNumber={version.number}
        findings={findings.filter((f) => f.versionId === version.id).map(toFindingView)}
        ruleOptions={ruleOptions}
        legalQuestion={(escalation?.data as { question?: string } | null)?.question ?? null}
        previousBody={previous ? previous.body : null}
      />

      <Timeline events={events} />
    </div>
  );
}
