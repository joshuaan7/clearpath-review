import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { db, t } from "@/lib/db";
import type { FindingRow, SubmissionRow } from "@/lib/db/schema";
import { OUTCOME_EVENTS, type PersonaId, type Risk, type Status } from "@/lib/domain";

const RISK_ORDER: Record<Risk, number> = { high: 0, medium: 1, low: 2 };

export type QueueItem = SubmissionRow & { openFlags: number; totalFlags: number };

async function withFlagCounts(subs: SubmissionRow[]): Promise<QueueItem[]> {
  if (!subs.length) return [];
  const vers = await db()
    .select({ id: t.versions.id, submissionId: t.versions.submissionId, number: t.versions.number })
    .from(t.versions)
    .where(inArray(t.versions.submissionId, subs.map((s) => s.id)));
  const currentIds = vers.filter((v) => subs.find((s) => s.id === v.submissionId)?.currentVersion === v.number).map((v) => v.id);
  const flags = currentIds.length
    ? await db()
        .select({ versionId: t.findings.versionId, status: t.findings.status, submissionId: t.findings.submissionId })
        .from(t.findings)
        .where(inArray(t.findings.versionId, currentIds))
    : [];
  return subs.map((s) => {
    const mine = flags.filter((f) => f.submissionId === s.id);
    return { ...s, openFlags: mine.filter((f) => f.status === "open").length, totalFlags: mine.length };
  });
}

export async function listQueue(tab: "open" | "legal" | "decided"): Promise<QueueItem[]> {
  const statuses: Status[] =
    tab === "open" ? ["in_review"] : tab === "legal" ? ["with_legal"] : ["approved", "rejected", "changes_requested"];
  const subs = await db()
    .select()
    .from(t.submissions)
    .where(and(eq(t.submissions.demoHistory, false), inArray(t.submissions.status, statuses)))
    .orderBy(desc(t.submissions.updatedAt));
  const items = await withFlagCounts(subs);
  if (tab === "open") {
    items.sort((a, b) => RISK_ORDER[a.risk] - RISK_ORDER[b.risk] || a.dueAt.getTime() - b.dueAt.getTime());
  }
  return items;
}

export async function queueCounts() {
  const subs = await db()
    .select({ status: t.submissions.status, dueAt: t.submissions.dueAt })
    .from(t.submissions)
    .where(eq(t.submissions.demoHistory, false));
  const now = Date.now();
  return {
    open: subs.filter((s) => s.status === "in_review").length,
    overdue: subs.filter((s) => s.status === "in_review" && s.dueAt.getTime() < now).length,
    legal: subs.filter((s) => s.status === "with_legal").length,
    withMarketing: subs.filter((s) => s.status === "changes_requested").length,
  };
}

// Every live piece (not the metrics history), with flag counts. The queue page
// filters and counts in memory: a compliance team's open work is tens of pieces.
export async function listAll(): Promise<QueueItem[]> {
  const subs = await db()
    .select()
    .from(t.submissions)
    .where(eq(t.submissions.demoHistory, false))
    .orderBy(desc(t.submissions.updatedAt));
  return withFlagCounts(subs);
}

export function sortByRiskThenDue(items: QueueItem[]): QueueItem[] {
  return [...items].sort((a, b) => RISK_ORDER[a.risk] - RISK_ORDER[b.risk] || a.dueAt.getTime() - b.dueAt.getTime());
}

export async function listMine(): Promise<QueueItem[]> {
  const subs = await db()
    .select()
    .from(t.submissions)
    .where(and(eq(t.submissions.demoHistory, false), eq(t.submissions.submitterPersona, "sam")))
    .orderBy(desc(t.submissions.updatedAt));
  return withFlagCounts(subs);
}

export async function getSubmission(id: number) {
  const [sub] = await db()
    .select()
    .from(t.submissions)
    .where(and(eq(t.submissions.id, id), eq(t.submissions.demoHistory, false)))
    .limit(1);
  if (!sub) return null;
  const [versions, findings, events] = await Promise.all([
    db().select().from(t.versions).where(eq(t.versions.submissionId, id)).orderBy(asc(t.versions.number)),
    db().select().from(t.findings).where(eq(t.findings.submissionId, id)).orderBy(asc(t.findings.id)),
    db().select().from(t.events).where(eq(t.events.submissionId, id)).orderBy(asc(t.events.createdAt), asc(t.events.id)),
  ]);
  return { sub, versions, findings, events };
}

export type Notification = { id: number; submissionId: number; title: string; message: string; actor: string; at: Date };

export async function notificationsFor(persona: PersonaId): Promise<Notification[]> {
  const rows = await db()
    .select({
      id: t.events.id,
      submissionId: t.events.submissionId,
      title: t.submissions.title,
      type: t.events.type,
      message: t.events.message,
      actor: t.events.actorName,
      team: t.events.actorTeam,
      at: t.events.createdAt,
    })
    .from(t.events)
    .innerJoin(t.submissions, eq(t.events.submissionId, t.submissions.id))
    .where(
      persona === "dana"
        ? and(eq(t.submissions.demoHistory, false), inArray(t.events.type, ["submitted", "resubmitted"]))
        : and(
            eq(t.submissions.submitterPersona, "sam"),
            inArray(t.events.type, OUTCOME_EVENTS),
            ne(t.events.actorTeam, "marketing"),
          ),
    )
    .orderBy(desc(t.events.createdAt))
    .limit(8);
  return rows.map((r) => ({ id: r.id, submissionId: r.submissionId, title: r.title, message: r.message, actor: r.actor, at: r.at }));
}

export async function allForMetrics() {
  const [subs, flags] = await Promise.all([
    db().select().from(t.submissions),
    db()
      .select({ submissionId: t.findings.submissionId, ruleId: t.findings.ruleId, source: t.findings.source, status: t.findings.status })
      .from(t.findings),
  ]);
  return { subs, flags };
}

export type { FindingRow };
