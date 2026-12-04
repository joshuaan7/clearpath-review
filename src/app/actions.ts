"use server";

import { and, asc, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { aiNote, analyze } from "@/lib/analyze";
import { db, t } from "@/lib/db";
import {
  CHANNELS,
  DISMISS_REASONS,
  PARTNERS,
  PERSONAS,
  PRODUCTS,
  type Channel,
  type PersonaId,
  type Product,
} from "@/lib/domain";
import { computeRisk, dueDate, locateQuote, normalizeQuote, type DraftFinding } from "@/lib/findings";
import { RULES, RULE_IDS, type RuleId } from "@/lib/rules/catalog";
import { runFixedChecks } from "@/lib/rules/fixed";
import { resetDemo } from "@/lib/seed";
import { getPersonaId } from "@/lib/session";
import { logEvent, priorFindings, saveVersion } from "@/lib/workflow";

// Every action checks the persona cookie. In production this is where a real
// session and role check would go.

export type ActionResult = { error?: string };

const MAX_COPY = 6000;
const DANA = { name: PERSONAS.dana.name, team: "compliance" as const };
const SAM = { name: PERSONAS.sam.name, team: "marketing" as const };

async function requirePersona(p: PersonaId) {
  if ((await getPersonaId()) !== p) {
    throw new Error(p === "dana" ? "Switch to Dana (Compliance) to do this." : "Switch to Sam (Marketing) to do this.");
  }
}

// --- Demo controls -------------------------------------------------------------

export async function setPersona(persona: PersonaId) {
  const store = await cookies();
  store.set("persona", persona, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 30 });
  redirect(persona === "dana" ? "/queue" : "/submissions");
}

export async function dismissIntro() {
  const store = await cookies();
  store.set("intro", "dismissed", { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 30 });
  refresh();
}

export async function resetDemoAction() {
  await resetDemo();
  const store = await cookies();
  store.delete("intro");
  redirect((await getPersonaId()) === "dana" ? "/queue" : "/submissions");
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
  const body = input.body.replace(/\r\n/g, "\n").trim();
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
    await logEvent({ submissionId: id, versionNumber: 1, actor: SAM, type: "submitted", message: "Submitted version 1.", data: note ? { note } : null, at: now });
    await saveVersion({ submissionId: id, number: 1, body: copy.body, author: SAM, note, analysis, at: now });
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
    const number = sub.currentVersion + 1;
    const now = new Date();
    const note = input.note.trim() || null;
    await logEvent({ submissionId, versionNumber: number, actor: SAM, type: "resubmitted", message: `Resubmitted as version ${number}.`, data: note ? { note } : null, at: now });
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
    await db()
      .update(t.submissions)
      .set({ status: "in_review", risk, rounds: sub.rounds + 1, currentVersion: number, dueAt: dueDate(now, risk), updatedAt: now })
      .where(eq(t.submissions.id, submissionId));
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

export async function resolveFinding(
  findingId: number,
  action: "accept" | "dismiss" | "reopen",
  reason?: string,
  note?: string,
): Promise<ActionResult> {
  try {
    await requirePersona("dana");
    const [f] = await db().select().from(t.findings).where(eq(t.findings.id, findingId)).limit(1);
    if (!f) return { error: "Flag not found." };
    const { sub, version } = await loadForReview(f.submissionId);
    if (f.versionId !== version.id) return { error: "Only flags on the latest version can be changed." };
    if (sub.status !== "in_review" && sub.status !== "with_legal") return { error: "This piece is no longer in review." };
    if (action === "dismiss" && !(DISMISS_REASONS as readonly string[]).includes(reason ?? "")) return { error: "Pick a reason." };
    if (action === "dismiss" && reason === "Other" && !note?.trim()) return { error: "Add a short note for \"Other\"." };

    const now = new Date();
    await db()
      .update(t.findings)
      .set(
        action === "reopen"
          ? { status: "open", dismissReason: null, dismissNote: null, resolvedBy: null, resolvedAt: null }
          : {
              status: action === "accept" ? "accepted" : "dismissed",
              dismissReason: action === "dismiss" ? reason : null,
              dismissNote: action === "dismiss" ? note?.trim() || null : null,
              resolvedBy: DANA.name,
              resolvedAt: now,
            },
      )
      .where(eq(t.findings.id, findingId));
    const title = RULES[f.ruleId].title;
    await logEvent({
      submissionId: f.submissionId,
      versionNumber: version.number,
      actor: DANA,
      type: action === "accept" ? "finding_accepted" : action === "dismiss" ? "finding_dismissed" : "finding_reopened",
      message:
        action === "accept"
          ? `Accepted flag: ${title}.`
          : action === "dismiss"
            ? `Dismissed flag: ${title} (${reason}${note?.trim() ? `: ${note.trim()}` : ""}).`
            : `Reopened flag: ${title}.`,
      at: now,
    });
    await db().update(t.submissions).set({ updatedAt: now }).where(eq(t.submissions.id, f.submissionId));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not update the flag." };
  }
  refresh();
  return {};
}

export async function addReviewerFlag(
  submissionId: number,
  input: { quote: string; ruleId: string; explanation: string; fixText: string },
): Promise<ActionResult> {
  try {
    await requirePersona("dana");
    const { sub, version } = await loadForReview(submissionId);
    if (sub.status !== "in_review" && sub.status !== "with_legal") return { error: "This piece is no longer in review." };
    const ruleId = input.ruleId as RuleId;
    if (!RULE_IDS.includes(ruleId)) return { error: "Pick a rule." };
    const explanation = input.explanation.trim();
    if (!explanation) return { error: "Say what's wrong." };
    const span = locateQuote(version.body, input.quote);
    if (!span) return { error: "That text isn't in the current version." };
    const now = new Date();
    await db()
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
      });
    await logEvent({ submissionId, versionNumber: version.number, actor: DANA, type: "finding_added", message: `Added a flag: ${RULES[ruleId].title}.`, at: now });
    await db().update(t.submissions).set({ updatedAt: now }).where(eq(t.submissions.id, submissionId));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not add the flag." };
  }
  refresh();
  return {};
}

export type DecisionKind = "approve" | "approve_with_edits" | "request_changes" | "reject" | "escalate" | "legal_response";

export async function decide(
  submissionId: number,
  kind: DecisionKind,
  input: { comment?: string; editedBody?: string } = {},
): Promise<ActionResult> {
  try {
    await requirePersona("dana");
    const { sub, version, flags } = await loadForReview(submissionId);
    const comment = input.comment?.trim() ?? "";
    const open = flags.filter((f) => f.status === "open").length;
    const now = new Date();
    const finish = (values: Partial<typeof t.submissions.$inferInsert>) =>
      db().update(t.submissions).set({ ...values, updatedAt: now }).where(eq(t.submissions.id, submissionId));

    if (kind === "legal_response") {
      if (sub.status !== "with_legal") return { error: "This piece isn't with legal." };
      if (!comment) return { error: "Record legal's answer." };
      await logEvent({ submissionId, versionNumber: version.number, actor: { name: `Legal (recorded by ${DANA.name})`, team: "legal" }, type: "legal_response", message: "Legal answered.", data: { comment }, at: now });
      await finish({ status: "in_review" });
    } else {
      if (sub.status !== "in_review") return { error: "This piece isn't waiting on compliance." };
      if (kind === "approve") {
        if (open) return { error: `Resolve the ${open} open flag${open === 1 ? "" : "s"} first.` };
        // Accepting a flag means it's a real problem, so the copy can't go out as is.
        if (flags.some((f) => f.status === "accepted")) {
          return { error: "You accepted flags on this version. Fix them with Approve with edits, or send it back." };
        }
        await logEvent({ submissionId, versionNumber: version.number, actor: DANA, type: "approved", message: `Approved version ${version.number}.`, data: comment ? { comment } : null, at: now });
        await finish({ status: "approved", decision: "approved", decidedAt: now });
      } else if (kind === "approve_with_edits") {
        if (open) return { error: `Resolve the ${open} open flag${open === 1 ? "" : "s"} first.` };
        const body = (input.editedBody ?? "").replace(/\r\n/g, "\n").trim();
        if (!body || body === version.body) return { error: "Make an edit first, or use Approve." };
        if (body.length > MAX_COPY) return { error: "Copy is too long." };
        // An accepted flag with no suggested fix must be edited out by hand.
        const leftovers = flags.filter(
          (f) => f.status === "accepted" && !f.fixKind && f.quote && normalizeQuote(body).includes(normalizeQuote(f.quote)),
        );
        if (leftovers.length) {
          return {
            error: `Accepted flags are still in the copy: ${leftovers.map((f) => `${RULES[f.ruleId].title} ("${f.quote}")`).join("; ")}. Edit them out, or use Request changes.`,
          };
        }
        // The edited copy goes through the pattern checks before it can be approved.
        // Flags Dana already dismissed on the same words don't block her.
        const recheck = runFixedChecks({ body, product: sub.product, channel: sub.channel, partner: sub.partner }).filter(
          (f) => !flags.some((d) => d.status === "dismissed" && d.ruleId === f.ruleId && normalizeQuote(d.quote) === normalizeQuote(f.quote)),
        );
        if (recheck.length) {
          return { error: `The edited copy still has problems: ${[...new Set(recheck.map((f) => RULES[f.ruleId].title))].join("; ")}.` };
        }
        const number = version.number + 1;
        await saveVersion({
          submissionId,
          number,
          body,
          author: DANA,
          note: "Edited by compliance.",
          analysis: { findings: [], ai: { status: "unavailable", dropped: 0, error: "skipped", model: "", promptVersion: "" } },
          at: now,
        });
        await logEvent({ submissionId, versionNumber: number, actor: DANA, type: "approved_with_edits", message: `Edited the copy (version ${number}) and approved it.`, data: comment ? { comment } : null, at: new Date(now.getTime() + 2000) });
        await finish({ status: "approved", decision: "approved_with_edits", decidedAt: now, currentVersion: number });
      } else if (kind === "request_changes") {
        if (open) return { error: `Resolve the ${open} open flag${open === 1 ? "" : "s"} first, so marketing knows exactly what to fix.` };
        if (!comment && !flags.some((f) => f.status === "accepted")) return { error: "Add a comment or accept at least one flag." };
        await logEvent({ submissionId, versionNumber: version.number, actor: DANA, type: "changes_requested", message: `Requested changes on version ${version.number}.`, data: comment ? { comment } : null, at: now });
        await finish({ status: "changes_requested" });
      } else if (kind === "reject") {
        if (!comment) return { error: "Say why it's rejected." };
        await logEvent({ submissionId, versionNumber: version.number, actor: DANA, type: "rejected", message: `Rejected version ${version.number}.`, data: { comment }, at: now });
        await finish({ status: "rejected", decision: "rejected", decidedAt: now });
      } else if (kind === "escalate") {
        if (!comment) return { error: "Write the question for legal." };
        await logEvent({ submissionId, versionNumber: version.number, actor: DANA, type: "escalated", message: "Escalated to legal.", data: { question: comment }, at: now });
        await finish({ status: "with_legal" });
      }
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not save the decision." };
  }
  refresh();
  return {};
}
