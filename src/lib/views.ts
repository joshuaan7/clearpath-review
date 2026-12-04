import type { FindingRow } from "@/lib/db/schema";
import type { FindingSource, FindingStatus, Severity } from "@/lib/domain";
import type { Fix } from "@/lib/findings";
import { RULES, type RuleId } from "@/lib/rules/catalog";

// Plain, serializable shapes passed from server pages to client components.

export type FindingView = {
  id: number;
  ruleId: RuleId;
  title: string;
  citation: string;
  severity: Severity;
  source: FindingSource;
  quote: string | null;
  start: number | null;
  end: number | null;
  explanation: string;
  fix: Fix | null;
  status: FindingStatus;
  dismissReason: string | null;
  dismissNote: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  carried: boolean;
  stillPresent: boolean;
};

export function toFindingView(r: FindingRow): FindingView {
  return {
    id: r.id,
    ruleId: r.ruleId,
    title: RULES[r.ruleId].title,
    citation: RULES[r.ruleId].citation,
    severity: r.severity,
    source: r.source,
    quote: r.quote,
    start: r.spanStart,
    end: r.spanEnd,
    explanation: r.explanation,
    fix: r.fixKind && r.fixText !== null ? { kind: r.fixKind, text: r.fixText } : null,
    status: r.status,
    dismissReason: r.dismissReason,
    dismissNote: r.dismissNote,
    resolvedBy: r.resolvedBy,
    resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
    carried: r.carriedFromId !== null && r.status === "dismissed" && r.resolvedBy?.startsWith("Carried") === true,
    stillPresent: r.stillPresent,
  };
}

export const SOURCE_LABELS: Record<FindingSource, string> = {
  rule: "Pattern check",
  ai: "AI review",
  reviewer: "Reviewer",
};
