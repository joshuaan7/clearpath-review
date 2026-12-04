"use client";

import { useRef, type ReactNode } from "react";
import { cx } from "@/components/ui";
import type { FindingStatus, Severity } from "@/lib/domain";

export type FlagMark = {
  id: number;
  label: number;
  start: number | null;
  end: number | null;
  severity: Severity;
  status: FindingStatus;
};

const SEVERITY_RANK: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
const STATUS_RANK: Record<FindingStatus, number> = { open: 0, accepted: 1, dismissed: 2 };

function markClass(f: FlagMark): string {
  if (f.status === "dismissed") return "bg-transparent text-zinc-600 underline decoration-dotted decoration-zinc-400 underline-offset-4";
  if (f.status === "accepted") return "bg-amber-100 underline decoration-amber-600 decoration-2 underline-offset-4";
  return f.severity === "high"
    ? "bg-red-100 underline decoration-red-500 decoration-2 underline-offset-4"
    : f.severity === "medium"
      ? "bg-red-50 underline decoration-red-400 decoration-2 underline-offset-4"
      : "bg-zinc-100 underline decoration-zinc-400 underline-offset-4";
}

// The copy, with each flag's words highlighted and numbered. Reviewers can select
// text to add their own flag (onSelectText).
export function CopyWithFlags({
  body,
  flags,
  activeId,
  onFlagClick,
  onSelectText,
}: {
  body: string;
  flags: FlagMark[];
  activeId?: number | null;
  onFlagClick?: (id: number) => void;
  onSelectText?: (sel: { start: number; end: number; text: string } | null) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const spans = flags.filter((f) => f.start !== null && f.end !== null && f.end > f.start);
  const points = new Set<number>([0, body.length]);
  for (const f of spans) {
    points.add(Math.max(0, Math.min(body.length, f.start!)));
    points.add(Math.max(0, Math.min(body.length, f.end!)));
  }
  const sorted = [...points].sort((a, b) => a - b);

  const parts: ReactNode[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    const text = body.slice(a, b);
    const covering = spans
      .filter((f) => f.start! <= a && f.end! >= b)
      .sort((x, y) => STATUS_RANK[x.status] - STATUS_RANK[y.status] || SEVERITY_RANK[x.severity] - SEVERITY_RANK[y.severity]);
    if (!covering.length) {
      parts.push(
        <span key={`s${a}`} data-start={a}>
          {text}
        </span>,
      );
    } else {
      const top = covering[0];
      const active = covering.some((f) => f.id === activeId);
      parts.push(
        <mark
          key={`m${a}`}
          data-start={a}
          onClick={() => onFlagClick?.(top.id)}
          className={cx(markClass(top), "cursor-pointer rounded-sm", active && "outline-2 outline-offset-1 outline-indigo-500")}
        >
          {text}
        </mark>,
      );
    }
    for (const f of spans.filter((x) => x.end === b)) {
      parts.push(
        <sup
          key={`l${f.id}`}
          onClick={() => onFlagClick?.(f.id)}
          className={cx(
            "ml-0.5 cursor-pointer select-none rounded px-1 text-[10px] font-semibold",
            f.status === "open" ? "bg-zinc-800 text-white" : "bg-zinc-200 text-zinc-600",
            f.id === activeId && "bg-indigo-600 text-white",
          )}
        >
          {f.label}
        </sup>,
      );
    }
  }

  function offsetOf(node: Node, offset: number): number | null {
    const el = (node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element))?.closest("[data-start]");
    if (!el || !ref.current?.contains(el)) return null;
    if (node.nodeType !== Node.TEXT_NODE) return Number((el as HTMLElement).dataset.start);
    return Number((el as HTMLElement).dataset.start) + offset;
  }

  function handleMouseUp() {
    if (!onSelectText) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return onSelectText(null);
    const range = sel.getRangeAt(0);
    const start = offsetOf(range.startContainer, range.startOffset);
    const end = offsetOf(range.endContainer, range.endOffset);
    if (start === null || end === null || end <= start) return onSelectText(null);
    const text = body.slice(start, end);
    if (!text.trim()) return onSelectText(null);
    onSelectText({ start, end, text });
  }

  return (
    <div ref={ref} onMouseUp={handleMouseUp} className="whitespace-pre-wrap break-words text-[15px] leading-7 text-zinc-900">
      {parts}
    </div>
  );
}
