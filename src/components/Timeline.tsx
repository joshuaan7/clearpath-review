import type { EventRow } from "@/lib/db/schema";
import { formatWhen } from "@/lib/format";
import { Card, cx } from "@/components/ui";

const TEAM_DOT: Record<string, string> = {
  compliance: "bg-indigo-500",
  marketing: "bg-zinc-800",
  system: "bg-zinc-300",
  legal: "bg-sky-500",
};

// The audit trail: every submission, check, flag decision and outcome, in order.
// Rows are only ever added.
export function Timeline({ events }: { events: EventRow[] }) {
  return (
    <Card className="p-4">
      <h2 className="mb-1 text-sm font-semibold">Audit trail</h2>
      <p className="mb-4 text-xs text-zinc-500">Every step is recorded and can&apos;t be edited. This is what an examiner would ask for.</p>
      <ol className="space-y-3">
        {events.map((e) => {
          const data = (e.data ?? {}) as { comment?: string; note?: string; question?: string };
          const extra = data.comment ?? data.note ?? data.question;
          return (
            <li key={e.id} className="flex gap-3 text-sm">
              <span className={cx("mt-1.5 size-2 shrink-0 rounded-full", TEAM_DOT[e.actorTeam] ?? "bg-zinc-300")} />
              <div className="min-w-0 flex-1">
                <p>
                  <span className="font-medium">{e.actorName}</span> <span className="text-zinc-700">{e.message}</span>
                </p>
                {extra ? <p className="mt-1 whitespace-pre-wrap rounded bg-zinc-50 px-2 py-1 text-zinc-700">{extra}</p> : null}
                <p className="text-xs text-zinc-400">
                  {formatWhen(e.createdAt)} ET{e.versionNumber ? ` · version ${e.versionNumber}` : ""}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
