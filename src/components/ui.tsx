import type { ReactNode } from "react";
import { STATUS_LABELS, type Risk, type Severity, type Status } from "@/lib/domain";

// Small presentational pieces with no state, usable from server and client components.

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export function Badge({ children, tone = "zinc", title }: { children: ReactNode; tone?: "zinc" | "red" | "amber" | "green" | "indigo" | "sky"; title?: string }) {
  const tones = {
    zinc: "bg-zinc-100 text-zinc-700 ring-zinc-200",
    red: "bg-red-50 text-red-700 ring-red-200",
    amber: "bg-amber-50 text-amber-800 ring-amber-200",
    green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    indigo: "bg-indigo-50 text-indigo-700 ring-indigo-200",
    sky: "bg-sky-50 text-sky-700 ring-sky-200",
  };
  return (
    <span title={title} className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset", tones[tone])}>
      {children}
    </span>
  );
}

export function RiskBadge({ risk }: { risk: Risk }) {
  const tone = risk === "high" ? "red" : risk === "medium" ? "amber" : "zinc";
  return <Badge tone={tone}>{risk === "high" ? "High risk" : risk === "medium" ? "Medium risk" : "Low risk"}</Badge>;
}

export function StatusBadge({ status }: { status: Status }) {
  const tone = status === "approved" ? "green" : status === "rejected" ? "red" : status === "with_legal" ? "sky" : status === "changes_requested" ? "amber" : "indigo";
  return <Badge tone={tone}>{STATUS_LABELS[status]}</Badge>;
}

export function SeverityDot({ severity }: { severity: Severity }) {
  const color = severity === "high" ? "bg-red-500" : severity === "medium" ? "bg-amber-500" : "bg-zinc-400";
  return <span aria-label={`${severity} severity`} className={cx("inline-block size-2 shrink-0 rounded-full", color)} />;
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("rounded-lg border border-zinc-200 bg-white", className)}>{children}</div>;
}

export function PageTitle({ title, subtitle, right }: { title: string; subtitle?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-zinc-500">{subtitle}</p> : null}
      </div>
      {right}
    </div>
  );
}

export function Notice({ tone = "zinc", children }: { tone?: "zinc" | "amber" | "indigo" | "red"; children: ReactNode }) {
  const tones = {
    zinc: "border-zinc-200 bg-zinc-50 text-zinc-700",
    amber: "border-amber-200 bg-amber-50 text-amber-900",
    indigo: "border-indigo-200 bg-indigo-50 text-indigo-900",
    red: "border-red-200 bg-red-50 text-red-800",
  };
  return <div className={cx("rounded-md border px-3 py-2 text-sm", tones[tone])}>{children}</div>;
}

export const buttonClass = {
  primary:
    "inline-flex items-center justify-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-zinc-300",
  secondary:
    "inline-flex items-center justify-center gap-1.5 rounded-md bg-white px-3 py-1.5 text-sm font-medium text-zinc-800 shadow-sm ring-1 ring-inset ring-zinc-300 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:text-zinc-400",
  danger:
    "inline-flex items-center justify-center gap-1.5 rounded-md bg-white px-3 py-1.5 text-sm font-medium text-red-700 shadow-sm ring-1 ring-inset ring-red-200 hover:bg-red-50 disabled:cursor-not-allowed disabled:text-zinc-400",
  ghost: "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800",
};

export const inputClass =
  "block w-full rounded-md border-0 bg-white px-2.5 py-1.5 text-sm text-zinc-900 shadow-sm ring-1 ring-inset ring-zinc-300 placeholder:text-zinc-400 focus:ring-2 focus:ring-inset focus:ring-indigo-500";

export function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-xs font-medium text-zinc-600">
      {children}
    </label>
  );
}
