import { and, asc, eq, inArray } from "drizzle-orm";
import { db, t } from "@/lib/db";
import { OUTCOME_EVENTS, submissionRef } from "@/lib/domain";
import { getPersonaId } from "@/lib/session";

// The decision log as CSV: what used to be the Excel tracker, now generated from the
// audit trail instead of typed by hand. Compliance only.

function csv(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  // Neutralize spreadsheet formulas, then quote.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET() {
  if ((await getPersonaId()) !== "dana") {
    return new Response("The decision log is for compliance. Switch to Dana (Compliance) to export it.", { status: 403 });
  }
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
    .where(and(eq(t.submissions.demoHistory, false), inArray(t.events.type, OUTCOME_EVENTS)))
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
    // An approve-with-edits event points at compliance's new version, which has no
    // flags; the flags that were resolved are on the version before it.
    const reviewed = r.type === "approved_with_edits" && r.version ? r.version - 1 : r.version;
    const v = versions.find((x) => x.submissionId === r.submissionId && x.number === reviewed);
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
