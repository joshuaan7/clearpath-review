// Times are shown in Eastern time so every viewer sees the same thing.
const TZ = "America/New_York";

export function formatWhen(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString("en-US", {
    timeZone: TZ,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatDay(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric" });
}

function span(ms: number): string {
  const hours = Math.round(Math.abs(ms) / 3_600_000);
  if (hours < 1) return "under an hour";
  if (hours < 36) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

export function formatDue(due: Date | string, now = new Date()): { text: string; overdue: boolean } {
  const ms = new Date(due).getTime() - now.getTime();
  return ms < 0 ? { text: `Overdue by ${span(ms)}`, overdue: true } : { text: `Due in ${span(ms)}`, overdue: false };
}

export function formatAgo(d: Date | string, now = new Date()): string {
  const ms = now.getTime() - new Date(d).getTime();
  if (ms < 60_000) return "just now";
  return `${span(ms)} ago`;
}

export function hoursBetween(a: Date, b: Date): number {
  return (b.getTime() - a.getTime()) / 3_600_000;
}
