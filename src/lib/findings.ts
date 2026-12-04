import type { Channel, FindingSource, Product, Risk, Severity } from "@/lib/domain";
import { RULES, type RuleId } from "@/lib/rules/catalog";

// A flag on a piece of copy, before it is saved. quote/start/end are null for
// document-level problems ("no NMLS ID anywhere").
export type Fix = { kind: "replace"; text: string } | { kind: "append"; text: string };

export type DraftFinding = {
  ruleId: RuleId;
  source: FindingSource;
  severity: Severity;
  quote: string | null;
  start: number | null;
  end: number | null;
  explanation: string;
  fix: Fix | null;
};

export function draft(
  ruleId: RuleId,
  source: FindingSource,
  body: string,
  span: { start: number; end: number } | null,
  explanation: string,
  fix: Fix | null,
): DraftFinding {
  return {
    ruleId,
    source,
    severity: RULES[ruleId].severity,
    quote: span ? body.slice(span.start, span.end) : null,
    start: span ? span.start : null,
    end: span ? span.end : null,
    explanation,
    fix,
  };
}

// ---------------------------------------------------------------------------
// Finding a quote in the copy. The AI must quote the ad word for word; a quote we
// can't find is dropped rather than shown, so a made-up quote never reaches a
// reviewer. Matching tolerates curly quotes, dashes, spacing and case only.
// ---------------------------------------------------------------------------

function normalizeWithMap(s: string): { text: string; map: number[] } {
  let text = "";
  const map: number[] = [];
  let prevSpace = false;
  for (let i = 0; i < s.length; i++) {
    let ch = s[i];
    if (/\s/.test(ch)) {
      if (prevSpace) continue;
      ch = " ";
      prevSpace = true;
    } else {
      prevSpace = false;
    }
    ch = ch
      .replace(/[‘’‛′]/, "'")
      .replace(/[“”″]/, '"')
      .replace(/[‐-―]/, "-")
      .toLowerCase();
    text += ch;
    map.push(i);
  }
  return { text, map };
}

export function locateQuote(body: string, quote: string): { start: number; end: number } | null {
  const q = quote.trim();
  if (!q) return null;
  const exact = body.indexOf(q);
  if (exact >= 0) return { start: exact, end: exact + q.length };
  const nb = normalizeWithMap(body);
  const nq = normalizeWithMap(q).text.trim();
  if (!nq) return null;
  const i = nb.text.indexOf(nq);
  if (i < 0) return null;
  return { start: nb.map[i], end: nb.map[i + nq.length - 1] + 1 };
}

export function normalizeQuote(q: string | null): string {
  return q ? normalizeWithMap(q).text.trim() : "";
}

function overlaps(a: DraftFinding, b: DraftFinding): boolean {
  if (a.start === null || b.start === null || a.end === null || b.end === null) return false;
  return a.start < b.end && b.start < a.end;
}

// Pattern findings win over AI findings for the same rule on the same text: they
// are repeatable. The AI can add findings, never remove one.
// The catch-all rule never repeats words another rule already flagged.
export function mergeFindings(pattern: DraftFinding[], ai: DraftFinding[]): DraftFinding[] {
  const out = [...pattern];
  const specificFirst = [...ai].sort(
    (a, b) => Number(a.ruleId === "MISLEADING_IMPRESSION") - Number(b.ruleId === "MISLEADING_IMPRESSION"),
  );
  for (const f of specificFirst) {
    const duplicate = out.some(
      (p) =>
        (p.ruleId === f.ruleId &&
          (overlaps(p, f) || p.start === null || normalizeQuote(p.quote) === normalizeQuote(f.quote))) ||
        (f.ruleId === "MISLEADING_IMPRESSION" && overlaps(p, f)),
    );
    if (!duplicate) out.push(f);
  }
  return sortFindings(out);
}

const SEVERITY_ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

export function sortFindings<T extends { start: number | null; severity: Severity }>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const as = a.start ?? Number.MAX_SAFE_INTEGER;
    const bs = b.start ?? Number.MAX_SAFE_INTEGER;
    if (as !== bs) return as - bs;
    return SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
  });
}

// ---------------------------------------------------------------------------
// Applying suggested fixes ("approve with edits", and the marketer's pre-check).
// Replacements are applied back to front so earlier offsets stay valid; when two
// fixes touch the same text, the higher-priority rule wins.
// ---------------------------------------------------------------------------

const FIX_PRIORITY: RuleId[] = ["ACTUAL_TERMS", "INTRO_RATE", "PROHIBITED_CLAIM", "PREQUAL_AS_APPROVAL"];

export type FixInput = { ruleId: RuleId; start: number | null; end: number | null; fix: Fix };

export function applyFixes(body: string, fixes: FixInput[]): string {
  const priority = (r: RuleId) => {
    const i = FIX_PRIORITY.indexOf(r);
    return i === -1 ? FIX_PRIORITY.length : i;
  };
  const candidates = fixes.filter((f) => f.fix.kind === "replace" && f.start !== null && f.end !== null);
  // A fix whose words sit inside another fix's words is dropped: the outer fix rewrites
  // the whole phrase ("Zero interest until 2028" vs "until 2028"). Applying the inner
  // one first used to block the outer one and leave half the problem.
  const replaces = candidates
    .filter(
      (f) =>
        !candidates.some((g) => g !== f && g.start! <= f.start! && g.end! >= f.end! && g.end! - g.start! > f.end! - f.start!),
    )
    .sort((a, b) => (b.start! - a.start!) || priority(a.ruleId) - priority(b.ruleId));
  let out = body;
  let floor = Number.POSITIVE_INFINITY;
  for (const f of replaces) {
    if (f.end! > floor) continue; // overlaps a fix already applied
    out = out.slice(0, f.start!) + f.fix.text + out.slice(f.end!);
    floor = f.start!;
  }
  out = out.replace(/[ \t]{2,}/g, " ").replace(/ +([.,!?])/g, "$1");
  const appends = [...new Set(fixes.filter((f) => f.fix.kind === "append").map((f) => f.fix.text))];
  if (appends.length) out = `${out.trimEnd()}\n\n${appends.join(" ")}`;
  return out;
}

// ---------------------------------------------------------------------------
// Carry-over on resubmission. A flag the reviewer dismissed stays dismissed when the
// same rule fires on the same text again, so round two only shows what's new.
// A flag the reviewer accepted that fires again means marketing didn't fix it.
// ---------------------------------------------------------------------------

// resolvedBy on a flag that stayed dismissed because it was dismissed last round.
export const CARRIED_OVER = "Carried over from the previous version";

export type PriorFinding = {
  id: number;
  ruleId: RuleId;
  quote: string | null;
  status: "open" | "accepted" | "dismissed";
  dismissReason: string | null;
  dismissNote: string | null;
};

export type CarriedFinding = DraftFinding & {
  status: "open" | "dismissed";
  dismissReason: string | null;
  dismissNote: string | null;
  carriedFromId: number | null;
  stillPresent: boolean;
};

export function carryOver(prior: PriorFinding[], next: DraftFinding[]): CarriedFinding[] {
  return next.map((f) => {
    const match = prior.find((p) => p.ruleId === f.ruleId && normalizeQuote(p.quote) === normalizeQuote(f.quote));
    if (match?.status === "dismissed") {
      return {
        ...f,
        status: "dismissed",
        dismissReason: match.dismissReason,
        dismissNote: match.dismissNote,
        carriedFromId: match.id,
        stillPresent: false,
      };
    }
    return {
      ...f,
      status: "open",
      dismissReason: null,
      dismissNote: null,
      carriedFromId: match ? match.id : null,
      stillPresent: match?.status === "accepted",
    };
  });
}

// ---------------------------------------------------------------------------
// Risk tier and due date.
// ---------------------------------------------------------------------------

export function computeRisk(
  product: Product,
  channel: Channel,
  partner: string | null,
  findings: { severity: Severity; status: string }[],
): Risk {
  const open = findings.filter((f) => f.status !== "dismissed");
  if (product === "mortgage") return "high";
  if (open.some((f) => f.severity === "high")) return "high";
  if (partner) return "medium";
  if (channel === "direct_mail" || channel === "video_script") return "medium";
  if (open.some((f) => f.severity === "medium")) return "medium";
  return "low";
}

const DUE_BUSINESS_DAYS: Record<Risk, number> = { low: 1, medium: 2, high: 3 };

export function addBusinessDays(from: Date, days: number): Date {
  const d = new Date(from);
  let added = 0;
  while (added < days) {
    d.setUTCDate(d.getUTCDate() + 1);
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) added++;
  }
  return d;
}

export function dueDate(from: Date, risk: Risk): Date {
  return addBusinessDays(from, DUE_BUSINESS_DAYS[risk]);
}
