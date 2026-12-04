import { and, asc, eq, inArray } from "drizzle-orm";
import { db, t } from "@/lib/db";
import { submissionRef } from "@/lib/domain";

// The decision log as CSV: what used to be the Excel tracker, now generated from the
// audit trail instead of typed by hand.

const DECISION_TYPES = ["changes_requested", "approved", "approved_with_edits", "rejected", "escalated", "legal_response"];

function csv(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  // Neutralize spreadsheet formulas, then quote.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET() {
  const rows = await db()
    .select({
      submissionId: t.events.submissionId,
      title: t.submissions.title,
      product: t.submissions.product,
      channel: t.submissions.channel,
      partner: t.submissions.partner,
      submittedBy: t.submissions.submittedBy,
      version: t.events.versionNumber,
      type: t.events.type,
      actor: t.events.actorName,
      at: t.events.createdAt,
      data: t.events.data,
    })
    .from(t.events)
    .innerJoin(t.submissions, eq(t.events.submissionId, t.submissions.id))
    .where(and(eq(t.submissions.demoHistory, false), inArray(t.events.type, DECISION_TYPES)))
    .orderBy(asc(t.events.createdAt));

  const flags = await db()
    .select({ versionId: t.findings.versionId, submissionId: t.findings.submissionId, status: t.findings.status })
    .from(t.findings)
    .innerJoin(t.submissions, eq(t.findings.submissionId, t.submissions.id))
    .where(eq(t.submissions.demoHistory, false));
  const versions = await db()
    .select({ id: t.versions.id, submissionId: t.versions.submissionId, number: t.versions.number })
    .from(t.versions)
    .innerJoin(t.submissions, eq(t.versions.submissionId, t.submissions.id))
    .where(eq(t.submissions.demoHistory, false));

  const header = ["ref", "title", "product", "channel", "affiliate", "submitted_by", "version", "action", "by", "at_utc", "accepted_flags", "dismissed_flags", "comment"];
  const lines = [header.map(csv).join(",")];
  for (const r of rows) {
    const v = versions.find((x) => x.submissionId === r.submissionId && x.number === r.version);
    const vf = v ? flags.filter((f) => f.versionId === v.id) : [];
    const d = (r.data ?? {}) as { comment?: string; question?: string };
    lines.push(
      [
        submissionRef(r.submissionId),
        r.title,
        r.product,
        r.channel,
        r.partner,
        r.submittedBy,
        r.version,
        r.type,
        r.actor,
        r.at.toISOString(),
        vf.filter((f) => f.status === "accepted").length,
        vf.filter((f) => f.status === "dismissed").length,
        d.comment ?? d.question ?? "",
      ]
        .map(csv)
        .join(","),
    );
  }

  return new Response(`${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="clearpath-review-decisions.csv"`,
    },
  });
}
