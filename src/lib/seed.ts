import { asc, eq, sql } from "drizzle-orm";
import type { Analysis } from "@/lib/analyze";
import { db, t } from "@/lib/db";
import { DEMO_PIECES, type DemoPiece } from "@/lib/demo/pieces";
import fixture from "@/lib/demo/ai-fixture.json";
import { buildHistory } from "@/lib/demo/history";
import { PERSONAS } from "@/lib/domain";
import { applyFixes, computeRisk, draft, dueDate, locateQuote, mergeFindings, type DraftFinding, type FixInput } from "@/lib/findings";
import { RULES, type RuleId } from "@/lib/rules/catalog";
import { runFixedChecks } from "@/lib/rules/fixed";
import { logEvent, priorFindings, saveVersion } from "@/lib/workflow";

// Resets the demo: clears every submission and writes the history and the live
// queue again. The AI result cache is kept.

export type FixtureEntry = {
  model: string;
  promptVersion: string;
  findings: { ruleId: RuleId; quote: string; explanation: string; suggestion: string | null }[];
};
const FIXTURE = fixture as Record<string, FixtureEntry>;

const SAM = { name: PERSONAS.sam.name, team: "marketing" as const };
const DANA = { name: PERSONAS.dana.name, team: "compliance" as const };

export async function resetDemo(now = new Date()) {
  await db().execute(sql`TRUNCATE TABLE events, findings, versions, submissions RESTART IDENTITY CASCADE`);
  await seedHistory(now);
  // Oldest first so the newest piece gets the highest reference number.
  const ordered = [...DEMO_PIECES].sort((a, b) => b.versions[0].hoursAgo - a.versions[0].hoursAgo);
  for (const piece of ordered) await seedPiece(piece, now);
}

async function seedHistory(now: Date) {
  const items = buildHistory(now);
  const subs = await db()
    .insert(t.submissions)
    .values(
      items.map((h) => ({
        title: h.title,
        product: h.product,
        channel: h.channel,
        partner: h.partner,
        submittedBy: h.submittedBy,
        status: h.decision === "rejected" ? ("rejected" as const) : ("approved" as const),
        decision: h.decision,
        risk: h.risk,
        rounds: h.rounds,
        currentVersion: h.rounds + (h.decision === "approved_with_edits" ? 1 : 0),
        dueAt: dueDate(h.createdAt, h.risk),
        decidedAt: h.decidedAt,
        demoHistory: true,
        createdAt: h.createdAt,
        updatedAt: h.decidedAt,
      })),
    )
    .returning({ id: t.submissions.id });

  const vers = await db()
    .insert(t.versions)
    .values(
      subs.map((s, i) => ({
        submissionId: s.id,
        number: 1,
        body: "Archived demo history item. The copy isn't kept for these.",
        authorName: items[i].submittedBy,
        authorTeam: "marketing" as const,
        aiStatus: "ok",
        createdAt: items[i].createdAt,
      })),
    )
    .returning({ id: t.versions.id, submissionId: t.versions.submissionId });

  const rows = vers.flatMap((v, i) =>
    items[i].findings.map((f) => ({
      submissionId: v.submissionId,
      versionId: v.id,
      ruleId: f.ruleId,
      source: f.source,
      severity: RULES[f.ruleId].severity,
      explanation: RULES[f.ruleId].title,
      status: f.status,
      dismissReason: f.dismissReason,
      resolvedBy: PERSONAS.dana.name,
      resolvedAt: items[i].decidedAt,
      createdAt: items[i].createdAt,
    })),
  );
  if (rows.length) await db().insert(t.findings).values(rows);
}

function fixtureAnalysis(piece: DemoPiece, number: number, body: string): Analysis {
  const input = { body, product: piece.product, channel: piece.channel, partner: piece.partner ?? null };
  const pattern = runFixedChecks(input);
  const entry = FIXTURE[`${piece.key}:v${number}`];
  if (!entry) {
    return {
      findings: pattern,
      ai: { status: "unavailable", dropped: 0, error: "no saved demo result", model: "", promptVersion: "" },
    };
  }
  const ai: DraftFinding[] = [];
  for (const f of entry.findings) {
    const span = locateQuote(body, f.quote);
    if (!span) continue;
    ai.push(draft(f.ruleId, "ai", body, span, f.explanation, f.suggestion === null ? null : { kind: "replace", text: f.suggestion }));
  }
  return {
    findings: mergeFindings(pattern, ai),
    ai: { status: "ok", dropped: 0, model: entry.model, promptVersion: entry.promptVersion },
  };
}

async function seedPiece(piece: DemoPiece, now: Date) {
  const at = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
  const first = piece.versions[0];

  const [sub] = await db()
    .insert(t.submissions)
    .values({
      title: piece.title,
      product: piece.product,
      channel: piece.channel,
      partner: piece.partner ?? null,
      submittedBy: PERSONAS.sam.name,
      submitterPersona: "sam",
      status: "in_review",
      risk: "low",
      dueAt: now,
      createdAt: at(first.hoursAgo),
      updatedAt: at(first.hoursAgo),
    })
    .returning({ id: t.submissions.id });
  const submissionId = sub.id;

  let previousVersionId: number | null = null;
  let previousBody = "";
  let rounds = 0;
  let lastMarketingAt = at(first.hoursAgo);
  let lastEventAt = at(first.hoursAgo);
  let lastVersionId = 0;

  for (let i = 0; i < piece.versions.length; i++) {
    const v = piece.versions[i];
    const number = i + 1;
    const vAt = at(v.hoursAgo);
    const isLast = i === piece.versions.length - 1;

    if (v.author === "sam") {
      await logEvent({
        submissionId,
        versionNumber: number,
        actor: SAM,
        type: number === 1 ? "submitted" : "resubmitted",
        message: number === 1 ? `Submitted version 1.` : `Resubmitted as version ${number}.`,
        data: v.note ? { note: v.note } : null,
        at: vAt,
      });
      const saved = await saveVersion({
        submissionId,
        number,
        body: v.body,
        author: SAM,
        note: v.note ?? null,
        analysis: fixtureAnalysis(piece, number, v.body),
        prior: previousVersionId ? await priorFindings(previousVersionId) : undefined,
        at: vAt,
      });
      previousVersionId = saved.versionId;
      previousBody = v.body;
      rounds++;
      lastMarketingAt = vAt;
    } else {
      // Compliance edit: the accepted fixes from the previous version, applied.
      const accepted = await db()
        .select()
        .from(t.findings)
        .where(eq(t.findings.versionId, previousVersionId!))
        .orderBy(asc(t.findings.id));
      const fixes: FixInput[] = accepted
        .filter((f) => f.status === "accepted" && f.fixKind && f.fixText !== null)
        .map((f) => ({
          ruleId: f.ruleId,
          start: f.spanStart,
          end: f.spanEnd,
          fix: { kind: f.fixKind!, text: f.fixText! },
        }));
      const body = applyFixes(previousBody, fixes);
      const input = { body, product: piece.product, channel: piece.channel, partner: piece.partner ?? null };
      const saved = await saveVersion({
        submissionId,
        number,
        body,
        author: DANA,
        note: "Edited by compliance: applied the accepted fixes.",
        analysis: {
          findings: runFixedChecks(input),
          ai: { status: "unavailable", dropped: 0, error: "skipped", model: "", promptVersion: "" },
        },
        at: vAt,
      });
      previousVersionId = saved.versionId;
      previousBody = body;
    }
    lastVersionId = previousVersionId!;
    lastEventAt = vAt;

    // Dana's review of this version.
    const next = piece.versions[i + 1];
    const decidedHoursAgo =
      next ? next.hoursAgo + (next.author === "sam" ? Math.max(2, (v.hoursAgo - next.hoursAgo) / 2) : 0.2) : "hoursAgo" in piece.outcome ? piece.outcome.hoursAgo : null;
    const reviewAt = decidedHoursAgo === null ? null : at(decidedHoursAgo + 0.1);
    const rows = await db().select().from(t.findings).where(eq(t.findings.versionId, previousVersionId!)).orderBy(asc(t.findings.id));

    for (const f of rows) {
      if (f.status !== "open") continue;
      const listed = v.resolutions?.find((r) => r.ruleId === f.ruleId);
      let action: "accept" | "dismiss" | null = listed?.action ?? null;
      let reason = listed?.reason ?? null;
      let note = listed?.note ?? null;
      if (!action) {
        if (!isLast) action = "accept";
        else if (piece.outcome.status === "rejected") action = "accept";
        else if (piece.outcome.status === "approved" && v.author === "sam") {
          action = "dismiss";
          reason = "Claim verified";
          note = "Reviewed: acceptable as written.";
        }
      }
      if (!action) continue;
      const when = reviewAt ?? lastEventAt;
      await db()
        .update(t.findings)
        .set({
          status: action === "accept" ? "accepted" : "dismissed",
          dismissReason: action === "dismiss" ? reason ?? "Not applicable" : null,
          dismissNote: action === "dismiss" ? note : null,
          resolvedBy: DANA.name,
          resolvedAt: when,
        })
        .where(eq(t.findings.id, f.id));
      await logEvent({
        submissionId,
        versionNumber: number,
        actor: DANA,
        type: action === "accept" ? "finding_accepted" : "finding_dismissed",
        message:
          action === "accept"
            ? `Accepted flag: ${RULES[f.ruleId].title}.`
            : `Dismissed flag: ${RULES[f.ruleId].title} (${reason ?? "Not applicable"}${note ? `: ${note}` : ""}).`,
        at: when,
      });
    }

    if (next?.author === "sam" && reviewAt) {
      await logEvent({
        submissionId,
        versionNumber: number,
        actor: DANA,
        type: "changes_requested",
        message: `Requested changes on version ${number}.`,
        data: { comment: v.reviewComment ?? "Please address the accepted flags." },
        at: new Date(reviewAt.getTime() + 60_000),
      });
    }
  }

  // Final state.
  const outcome = piece.outcome;
  const outcomeAt = "hoursAgo" in outcome ? at(outcome.hoursAgo) : null;
  const versionNumber = piece.versions.length;
  if (outcome.status === "with_legal") {
    await logEvent({ submissionId, versionNumber, actor: DANA, type: "escalated", message: "Escalated to legal.", data: { question: outcome.question }, at: outcomeAt! });
  } else if (outcome.status === "approved") {
    await logEvent({
      submissionId,
      versionNumber,
      actor: DANA,
      type: outcome.withEdits ? "approved_with_edits" : "approved",
      message: outcome.withEdits ? `Edited the copy (version ${versionNumber}) and approved it.` : `Approved version ${versionNumber}.`,
      data: outcome.comment ? { comment: outcome.comment } : null,
      at: new Date(outcomeAt!.getTime() + 60_000),
    });
  } else if (outcome.status === "rejected") {
    await logEvent({ submissionId, versionNumber, actor: DANA, type: "rejected", message: `Rejected version ${versionNumber}.`, data: { comment: outcome.comment }, at: new Date(outcomeAt!.getTime() + 60_000) });
  } else if (outcome.status === "changes_requested") {
    await logEvent({ submissionId, versionNumber, actor: DANA, type: "changes_requested", message: `Requested changes on version ${versionNumber}.`, data: { comment: outcome.comment }, at: outcomeAt! });
  }

  const current = await db().select().from(t.findings).where(eq(t.findings.versionId, lastVersionId));
  const risk = computeRisk(piece.product, piece.channel, piece.partner ?? null, current);
  await db()
    .update(t.submissions)
    .set({
      status: outcome.status,
      decision: outcome.status === "approved" ? (outcome.withEdits ? "approved_with_edits" : "approved") : outcome.status === "rejected" ? "rejected" : null,
      risk,
      rounds,
      currentVersion: versionNumber,
      dueAt: dueDate(lastMarketingAt, risk),
      decidedAt: outcome.status === "approved" || outcome.status === "rejected" ? outcomeAt : null,
      updatedAt: outcomeAt ?? lastEventAt,
    })
    .where(eq(t.submissions.id, submissionId));
}
