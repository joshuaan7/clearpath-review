import { asc, eq } from "drizzle-orm";
import { aiNote, type Analysis } from "@/lib/analyze";
import { db, t } from "@/lib/db";
import type { Team } from "@/lib/domain";
import type { EventType } from "@/lib/domain";
import { CARRIED_OVER, carryOver, type CarriedFinding, type DraftFinding, type PriorFinding } from "@/lib/findings";

// Persistence shared by the app's actions and the demo seed, so seeded history is
// written exactly the way real use writes it.

export type Actor = { name: string; team: Team | "system" | "legal" };
export const SYSTEM: Actor = { name: "Automated checks", team: "system" };

export type EventInput = {
  submissionId: number;
  versionNumber?: number | null;
  actor: Actor;
  type: EventType;
  message: string;
  data?: unknown;
  at?: Date;
};

export async function logEvent(e: EventInput) {
  await eventInsert(e);
}

// The insert without running it, so it can go in a db.batch() with the status
// change it records (both land, or neither does).
export function eventInsert(e: EventInput) {
  return db()
    .insert(t.events)
    .values({
      submissionId: e.submissionId,
      versionNumber: e.versionNumber ?? null,
      actorName: e.actor.name,
      actorTeam: e.actor.team,
      type: e.type,
      message: e.message,
      data: e.data ?? null,
      ...(e.at ? { createdAt: e.at } : {}),
    });
}

function asCarried(list: DraftFinding[]): CarriedFinding[] {
  return list.map((f) => ({
    ...f,
    status: "open",
    dismissReason: null,
    dismissNote: null,
    carriedFromId: null,
    stillPresent: false,
  }));
}

export function summarizeFlags(list: { source: string }[]): string {
  if (!list.length) return "no flags";
  const pattern = list.filter((f) => f.source === "rule").length;
  const ai = list.filter((f) => f.source === "ai").length;
  const parts = [pattern && `${pattern} from pattern checks`, ai && `${ai} from AI review`].filter(Boolean);
  return `${list.length} flag${list.length === 1 ? "" : "s"} (${parts.join(", ")})`;
}

// Saves a new version and its flags. With prior flags, dismissed ones carry over.
export async function saveVersion(opts: {
  submissionId: number;
  number: number;
  body: string;
  author: Actor & { team: Team };
  note?: string | null;
  analysis: Analysis;
  prior?: PriorFinding[];
  at?: Date;
}) {
  const at = opts.at ?? new Date();
  const [version] = await db()
    .insert(t.versions)
    .values({
      submissionId: opts.submissionId,
      number: opts.number,
      body: opts.body,
      authorName: opts.author.name,
      authorTeam: opts.author.team,
      note: opts.note ?? null,
      aiStatus: opts.analysis.ai.status,
      aiNote: aiNote(opts.analysis.ai),
      createdAt: at,
    })
    .returning({ id: t.versions.id });

  const carried = opts.prior ? carryOver(opts.prior, opts.analysis.findings) : asCarried(opts.analysis.findings);
  if (carried.length) {
    await db()
      .insert(t.findings)
      .values(
        carried.map((f) => ({
          submissionId: opts.submissionId,
          versionId: version.id,
          ruleId: f.ruleId,
          source: f.source,
          severity: f.severity,
          quote: f.quote,
          spanStart: f.start,
          spanEnd: f.end,
          explanation: f.explanation,
          fixKind: f.fix?.kind ?? null,
          fixText: f.fix?.text ?? null,
          status: f.status,
          dismissReason: f.dismissReason,
          dismissNote: f.dismissNote,
          resolvedBy: f.status === "dismissed" ? CARRIED_OVER : null,
          resolvedAt: f.status === "dismissed" ? at : null,
          carriedFromId: f.carriedFromId,
          stillPresent: f.stillPresent,
          model: f.source === "ai" ? opts.analysis.ai.model : null,
          promptVersion: f.source === "ai" ? opts.analysis.ai.promptVersion : null,
          createdAt: at,
        })),
      );
  }

  const carriedCount = carried.filter((f) => f.status === "dismissed").length;
  const still = carried.filter((f) => f.stillPresent).length;
  const extras = [
    carriedCount && `${carriedCount} previously dismissed flag(s) carried over`,
    still && `${still} accepted flag(s) still present`,
    opts.analysis.ai.status !== "ok" && aiNote(opts.analysis.ai),
  ].filter(Boolean);
  await logEvent({
    submissionId: opts.submissionId,
    versionNumber: opts.number,
    actor: SYSTEM,
    type: "analyzed",
    message: `Checked version ${opts.number}: ${summarizeFlags(carried)}.${extras.length ? ` ${extras.join(". ")}.` : ""}`,
    at: new Date(at.getTime() + 1000),
  });

  return { versionId: version.id, findings: carried };
}

export async function priorFindings(versionId: number): Promise<PriorFinding[]> {
  const rows = await db()
    .select()
    .from(t.findings)
    .where(eq(t.findings.versionId, versionId))
    .orderBy(asc(t.findings.id));
  return rows.map((r) => ({
    id: r.id,
    ruleId: r.ruleId,
    quote: r.quote,
    status: r.status,
    dismissReason: r.dismissReason,
    dismissNote: r.dismissNote,
  }));
}
