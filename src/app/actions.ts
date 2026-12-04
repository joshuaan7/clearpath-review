"use server";

import { and, asc, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AI_SKIPPED, aiNote, analyze } from "@/lib/analyze";
import { db, t } from "@/lib/db";
import type { FindingRow } from "@/lib/db/schema";
import {
  CHANNELS,
  DISMISS_REASONS,
  PARTNERS,
  PERSONAS,
  PRODUCTS,
  homePath,
  type Channel,
  type PersonaId,
  type Product,
} from "@/lib/domain";
import { computeRisk, draft, dueDate, locateQuote, normalizeQuote, type DraftFinding } from "@/lib/findings";
import { RULES, RULE_IDS, type RuleId } from "@/lib/rules/catalog";
import { runFixedChecks } from "@/lib/rules/fixed";
import { resetDemo } from "@/lib/seed";
import { getPersonaId } from "@/lib/session";
import { eventInsert, priorFindings, saveVersion, type EventInput } from "@/lib/workflow";

// Every action checks the persona cookie. In production this is where a real
// session and role check would go. Inputs are validated here even when the UI
// can't send a bad value: server actions are reachable by direct POST.

export type ActionResult = { error?: string };

const MAX_COPY = 6000;
const DANA = { name: PERSONAS.dana.name, team: "compliance" as const };
const SAM = { name: PERSONAS.sam.name, team: "marketing" as const };

async function requirePersona(p: PersonaId) {
  if ((await getPersonaId()) !== p) {
    throw new Error(p === "dana" ? "Switch to Dana (Compliance) to do this." : "Switch to Sam (Marketing) to do this.");
  }
}

function normalizeCopy(text: string): string {
  return text.replace(/\r\n/g, "\n").trim();
}

// --- Demo controls -------------------------------------------------------------

export async function setPersona(persona: PersonaId) {
  if (persona !== "dana" && persona !== "sam") return;
  const store = await cookies();
  store.set("persona", persona, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 30 });
  redirect(homePath(persona));
}

export async function dismissIntro() {
  const store = await cookies();
  store.set("intro", "dismissed", { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 30 });
  refresh();
}

// The Activity menu has been seen up to its newest item (`upTo`, ms). Called when the
// menu closes, so the new items stay marked while it's open.
export async function markActivitySeen(upTo: number) {
  if (!Number.isFinite(upTo) || upTo <= 0) return;
  const store = await cookies();
  const at = Math.min(upTo, Date.now());
  store.set(`seen-${await getPersonaId()}`, String(at), { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 30 });
}

export async function resetDemoAction() {
  await resetDemo();
  const store = await cookies();
  store.delete("intro");
  store.delete("seen-dana");
  store.delete("seen-sam");
  redirect(homePath(await getPersonaId()));
}

// --- Marketing -------------------------------------------------------------------

type CopyInput = { title?: string; product: string; channel: string; partner: string; body: string };

function parseCopy(input: CopyInput) {
  const product = input.product as Product;
  const channel = input.channel as Channel;
  const partner = input.partner ? input.partner : null;
  if (!PRODUCTS.includes(product)) throw new Error("Pick a product.");
  if (!CHANNELS.includes(channel)) throw new Error("Pick a channel.");
  if (partner && !(PARTNERS as readonly string[]).includes(partner)) throw new Error("Unknown partner.");
  const body = normalizeCopy(input.body);
  if (body.length < 10) throw new Error("Paste the copy to review.");
  if (body.length > MAX_COPY) throw new Error(`Copy is limited to ${MAX_COPY.toLocaleString()} characters in this demo.`);
  return { product, channel, partner, body };
}

export type PrecheckResult = { error?: string; findings?: DraftFinding[]; note?: string | null };

export async function precheck(input: CopyInput): Promise<PrecheckResult> {
  try {
    await requirePersona("sam");
    const copy = parseCopy(input);
    const result = await analyze(copy);
    return { findings: result.findings, note: aiNote(result.ai) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Pre-check failed." };
  }
}

export async function submitPiece(input: CopyInput & { note: string }): Promise<ActionResult> {
  let id: number;
  try {
    await requirePersona("sam");
    const copy = parseCopy(input);
    const title = (input.title ?? "").trim();
    if (!title) return { error: "Give it a title." };
    const analysis = await analyze(copy);
    const now = new Date();
    const risk = computeRisk(copy.product, copy.channel, copy.partner, analysis.findings.map((f) => ({ severity: f.severity, status: "open" })));
    const [sub] = await db()
      .insert(t.submissions)
      .values({
        title: title.slice(0, 120),
        product: copy.product,
        channel: copy.channel,
        partner: copy.partner,
        submittedBy: SAM.name,
        submitterPersona: "sam",
        status: "in_review",
        risk,
        dueAt: dueDate(now, risk),
      })
      .returning({ id: t.submissions.id });
    id = sub.id;
    const note = input.note.trim() || null;
    try {
      await saveVersion({ submissionId: id, number: 1, body: copy.body, author: SAM, note, analysis, at: now });
      await eventInsert({ submissionId: id, versionNumber: 1, actor: SAM, type: "submitted", message: "Submitted version 1.", data: note ? { note } : null, at: now });
    } catch (e) {
      // Don't leave a submission with no copy behind (cascades to anything written).
      await db().delete(t.submissions).where(eq(t.submissions.id, id));
      throw e;
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Submit failed." };
  }
  redirect(`/submissions/${id}`);
}

export async function resubmit(submissionId: number, input: { body: string; note: string }): Promise<ActionResult> {
  try {
    await requirePersona("sam");
    const [sub] = await db().select().from(t.submissions).where(eq(t.submissions.id, submissionId)).limit(1);
    if (!sub || sub.submitterPersona !== "sam") return { error: "Not found." };
    if (sub.status !== "changes_requested") return { error: "Only pieces sent back by compliance can be resubmitted." };
    const copy = parseCopy({ product: sub.product, channel: sub.channel, partner: sub.partner ?? "", body: input.body });
    const [current] = await db()
      .select()
      .from(t.versions)
      .where(and(eq(t.versions.submissionId, submissionId), eq(t.versions.number, sub.currentVersion)))
      .limit(1);
    if (current.body === copy.body) return { error: "The copy hasn't changed." };
    const analysis = await analyze(copy);

    // A reviewer's own flags aren't raised by the checks, so carry them forward
    // while their words are still in the copy. carryOver marks them "still present".
    const reviewerFlags = await db()
      .select()
      .from(t.findings)
      .where(and(eq(t.findings.versionId, current.id), eq(t.findings.source, "reviewer"), eq(t.findings.status, "accepted")));
    for (const f of reviewerFlags) {
      const span = f.quote ? locateQuote(copy.body, f.quote) : null;
      if (!span) continue;
      analysis.findings.push(
        draft(f.ruleId, "reviewer", copy.body, span, f.explanation, f.fixKind && f.fixText !== null ? { kind: f.fixKind, text: f.fixText } : null),
      );
    }

    const number = sub.currentVersion + 1;
    const now = new Date();
    const note = input.note.trim() || null;
    const saved = await saveVersion({
      submissionId,
      number,
      body: copy.body,
      author: SAM,
      note,
      analysis,
      prior: await priorFindings(current.id),
      at: now,
    });
    const risk = computeRisk(sub.product, sub.channel, sub.partner, saved.findings);
    await db().batch([
      eventInsert({ submissionId, versionNumber: number, actor: SAM, type: "resubmitted", message: `Resubmitted as version ${number}.`, data: note ? { note } : null, at: now }),
      db()
        .update(t.submissions)
        .set({ status: "in_review", risk, rounds: sub.rounds + 1, currentVersion: number, dueAt: dueDate(now, risk), updatedAt: now })
        .where(eq(t.submissions.id, submissionId)),
    ]);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Resubmit failed." };
  }
  refresh();
  return {};
}

// --- Compliance --------------------------------------------------------------------

async function loadForReview(submissionId: number) {
  const [sub] = await db().select().from(t.submissions).where(eq(t.submissions.id, submissionId)).limit(1);
  if (!sub || sub.demoHistory) throw new Error("Not found.");
  const [version] = await db()
    .select()
    .from(t.versions)
    .where(and(eq(t.versions.submissionId, submissionId), eq(t.versions.number, sub.currentVersion)))
    .limit(1);
  const flags = await db().select().from(t.findings).where(eq(t.findings.versionId, version.id)).orderBy(asc(t.findings.id));
  return { sub, version, flags };
}

// Records an audit event together with the submission change it describes: both
// land, or neither does.
async function record(event: EventInput, submissionId: number, values: Partial<typeof t.submissions.$inferInsert>) {
  const at = event.at ?? new Date();
  await db().batch([
    eventInsert({ ...event, at }),
    db().update(t.submissions).set({ ...values, updatedAt: at }).where(eq(t.submissions.id, submissionId)),
  ]);
}

const FLAG_ACTIONS = {
  accept: {
    type: "finding_accepted",
    update: (now: Date) => ({ status: "accepted" as const, dismissReason: null, dismissNote: null, resolvedBy: DANA.name, resolvedAt: now }),
    message: (title: string) => `Accepted flag: ${title}.`,
  },
  dismiss: {
    type: "finding_dismissed",
    update: (now: Date, reason?: string, note?: string) => ({
      status: "dismissed" as const,
      dismissReason: reason ?? null,
      dismissNote: note || null,
      resolvedBy: DANA.name,
      resolvedAt: now,
    }),
    message: (title: string, reason?: string, note?: string) => `Dismissed flag: ${title} (${reason}${note ? `: ${note}` : ""}).`,
  },
  reopen: {
    type: "finding_reopened",
    update: () => ({ status: "open" as const, dismissReason: null, dismissNote: null, resolvedBy: null, resolvedAt: null }),
    message: (title: string) => `Reopened flag: ${title}.`,
  },
} as const;

export async function resolveFinding(
  findingId: number,
  action: keyof typeof FLAG_ACTIONS,
  reason?: string,
  note?: string,
): Promise<ActionResult> {
  try {
    await requirePersona("dana");
    const handler = Object.hasOwn(FLAG_ACTIONS, action) ? FLAG_ACTIONS[action] : null;
    if (!handler) return { error: "Unknown action." };
    const [f] = await db().select().from(t.findings).where(eq(t.findings.id, findingId)).limit(1);
    if (!f) return { error: "Flag not found." };
    const { sub, version } = await loadForReview(f.submissionId);
    if (f.versionId !== version.id) return { error: "Only flags on the latest version can be changed." };
    if (sub.status !== "in_review" && sub.status !== "with_legal") return { error: "This piece is no longer in review." };
    const trimmedNote = note?.trim() || undefined;
    if (action === "dismiss" && !(DISMISS_REASONS as readonly string[]).includes(reason ?? "")) return { error: "Pick a reason." };
    if (action === "dismiss" && reason === "Other" && !trimmedNote) return { error: "Add a short note for \"Other\"." };

    const now = new Date();
    const title = RULES[f.ruleId].title;
    await db().batch([
      db().update(t.findings).set(handler.update(now, reason, trimmedNote)).where(eq(t.findings.id, findingId)),
      eventInsert({
        submissionId: f.submissionId,
        versionNumber: version.number,
        actor: DANA,
        type: handler.type,
        message: handler.message(title, reason, trimmedNote),
        at: now,
      }),
      db().update(t.submissions).set({ updatedAt: now }).where(eq(t.submissions.id, f.submissionId)),
    ]);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not update the flag." };
  }
  refresh();
  return {};
}

export async function addReviewerFlag(
  submissionId: number,
  input: { quote: string; start?: number; end?: number; ruleId: string; explanation: string; fixText: string },
): Promise<ActionResult> {
  try {
    await requirePersona("dana");
    const { sub, version } = await loadForReview(submissionId);
    if (sub.status !== "in_review" && sub.status !== "with_legal") return { error: "This piece is no longer in review." };
    const ruleId = input.ruleId as RuleId;
    if (!RULE_IDS.includes(ruleId)) return { error: "Pick a rule." };
    const explanation = input.explanation.trim();
    if (!explanation) return { error: "Say what's wrong." };
    // Use the exact place Dana selected when it checks out; otherwise find the words.
    const exact =
      typeof input.start === "number" && typeof input.end === "number" && version.body.slice(input.start, input.end) === input.quote
        ? { start: input.start, end: input.end }
        : null;
    const span = exact ?? locateQuote(version.body, input.quote);
    if (!span) return { error: "That text isn't in the current version." };
    const now = new Date();
    await db().batch([
      db()
        .insert(t.findings)
        .values({
          submissionId,
          versionId: version.id,
          ruleId,
          source: "reviewer",
          severity: RULES[ruleId].severity,
          quote: version.body.slice(span.start, span.end),
          spanStart: span.start,
          spanEnd: span.end,
          explanation,
          fixKind: input.fixText.trim() ? "replace" : null,
          fixText: input.fixText.trim() || null,
          status: "accepted", // a reviewer's own flag is accepted by definition
          resolvedBy: DANA.name,
          resolvedAt: now,
          createdAt: now,
        }),
      eventInsert({ submissionId, versionNumber: version.number, actor: DANA, type: "finding_added", message: `Added a flag: ${RULES[ruleId].title}.`, at: now }),
      db().update(t.submissions).set({ updatedAt: now }).where(eq(t.submissions.id, submissionId)),
    ]);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not add the flag." };
  }
  refresh();
  return {};
}

const DECISIONS = ["approve", "approve_with_edits", "request_changes", "reject", "escalate", "legal_response"] as const;
export type DecisionKind = (typeof DECISIONS)[number];

function unresolved(open: number): string {
  return `Answer the ${open} flag${open === 1 ? "" : "s"} still to review first.`;
}

// Accepted flags whose words are still in the edited copy and weren't replaced by
// their suggested fix. Accepting a flag means it's a real problem.
function stillPresent(flags: FindingRow[], body: string): FindingRow[] {
  const text = normalizeQuote(body);
  return flags.filter((f) => {
    if (f.status !== "accepted" || !f.quote) return false;
    if (!text.includes(normalizeQuote(f.quote))) return false;
    // e.g. "5.99%" fixed to "5.99% APR": the original words remain, inside the fix.
    return !(f.fixText && text.includes(normalizeQuote(f.fixText)));
  });
}

export async function decide(
  submissionId: number,
  kind: DecisionKind,
  input: { comment?: string; editedBody?: string } = {},
): Promise<ActionResult> {
  try {
    await requirePersona("dana");
    if (!DECISIONS.includes(kind)) return { error: "Unknown decision." };
    const { sub, version, flags } = await loadForReview(submissionId);
    const comment = input.comment?.trim() ?? "";
    const open = flags.filter((f) => f.status === "open").length;
    const base = { submissionId, versionNumber: version.number, actor: DANA, at: new Date() };

    if (kind === "legal_response") {
      if (sub.status !== "with_legal") return { error: "This piece isn't with legal." };
      if (!comment) return { error: "Record legal's answer." };
      await record(
        { ...base, actor: { name: `Legal (recorded by ${DANA.name})`, team: "legal" }, type: "legal_response", message: "Legal answered.", data: { comment } },
        submissionId,
        { status: "in_review" },
      );
    } else if (sub.status !== "in_review") {
      return { error: "This piece isn't waiting on compliance." };
    } else if (kind === "approve") {
      if (open) return { error: unresolved(open) };
      if (flags.some((f) => f.status === "accepted")) {
        return { error: "This version has real issues. Fix them with Approve with edits, or send it back to marketing." };
      }
      await record(
        { ...base, type: "approved", message: `Approved version ${version.number}.`, data: comment ? { comment } : null },
        submissionId,
        { status: "approved", decision: "approved", decidedAt: base.at },
      );
    } else if (kind === "approve_with_edits") {
      if (open) return { error: unresolved(open) };
      const body = normalizeCopy(input.editedBody ?? "");
      if (!body || body === version.body) return { error: "Make an edit first, or use Approve." };
      if (body.length > MAX_COPY) return { error: "Copy is too long." };
      const leftovers = stillPresent(flags, body);
      if (leftovers.length) {
        return {
          error: `Real issues are still in the copy: ${leftovers.map((f) => `${RULES[f.ruleId].title} ("${f.quote}")`).join("; ")}. Edit them out, or send it back to marketing.`,
        };
      }
      // The edited copy also goes through the pattern checks. Flags Dana already
      // dismissed on the same words don't block her.
      const recheck = runFixedChecks({ body, product: sub.product, channel: sub.channel, partner: sub.partner }).filter(
        (f) => !flags.some((d) => d.status === "dismissed" && d.ruleId === f.ruleId && normalizeQuote(d.quote) === normalizeQuote(f.quote)),
      );
      if (recheck.length) {
        const problems = [...new Set(recheck.map((f) => (f.quote ? `${RULES[f.ruleId].title} ("${f.quote}")` : RULES[f.ruleId].title)))];
        return { error: `The edited copy still has problems: ${problems.join("; ")}. Change those words, then approve.` };
      }
      const number = version.number + 1;
      await saveVersion({ submissionId, number, body, author: DANA, note: "Edited by compliance.", analysis: { findings: [], ai: AI_SKIPPED }, at: base.at });
      await record(
        {
          ...base,
          versionNumber: number,
          type: "approved_with_edits",
          message: `Edited the copy (version ${number}) and approved it.`,
          data: comment ? { comment } : null,
          at: new Date(base.at.getTime() + 2000),
        },
        submissionId,
        { status: "approved", decision: "approved_with_edits", decidedAt: base.at, currentVersion: number },
      );
    } else if (kind === "request_changes") {
      if (open) return { error: `${unresolved(open)} That way marketing knows exactly what to fix.` };
      if (!comment && !flags.some((f) => f.status === "accepted")) return { error: "Add a comment or accept at least one flag." };
      await record(
        { ...base, type: "changes_requested", message: `Requested changes on version ${version.number}.`, data: comment ? { comment } : null },
        submissionId,
        { status: "changes_requested" },
      );
    } else if (kind === "reject") {
      if (!comment) return { error: "Say why it's rejected." };
      await record({ ...base, type: "rejected", message: `Rejected version ${version.number}.`, data: { comment } }, submissionId, {
        status: "rejected",
        decision: "rejected",
        decidedAt: base.at,
      });
    } else if (kind === "escalate") {
      if (!comment) return { error: "Write the question for legal." };
      await record({ ...base, type: "escalated", message: "Escalated to legal.", data: { question: comment } }, submissionId, {
        status: "with_legal",
      });
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not save the decision." };
  }
  refresh();
  return {};
}
