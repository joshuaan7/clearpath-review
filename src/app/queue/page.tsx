import Link from "next/link";
import { Badge, Card, RiskBadge, StatusBadge, cx } from "@/components/ui";
import { CHANNEL_LABELS, PRODUCTS, PRODUCT_LABELS, submissionRef, type Risk, type Status } from "@/lib/domain";
import { formatAgo, formatDue, formatWhen } from "@/lib/format";
import { listAll, sortForQueue, type QueueItem } from "@/lib/queries";
import { getPersonaId } from "@/lib/session";

const VIEWS = [
  { id: "open", label: "Needs review", statuses: ["in_review"] },
  { id: "legal", label: "With legal", statuses: ["with_legal"] },
  { id: "marketing", label: "Back with marketing", statuses: ["changes_requested"] },
  { id: "decided", label: "Decided", statuses: ["approved", "rejected"] },
] as const satisfies readonly { id: string; label: string; statuses: readonly Status[] }[];

type ViewId = (typeof VIEWS)[number]["id"];
const SORTS = ["title", "risk", "product", "round", "flags", "due", "status", "updated"] as const;
type SortKey = (typeof SORTS)[number];
type Dir = "asc" | "desc";
// The direction a column sorts in on its first click: names and dates due
// ascending, counts and recency with the biggest or newest first.
const FIRST_DIR: Record<SortKey, Dir> = {
  title: "asc", risk: "asc", product: "asc", round: "desc", flags: "desc", due: "asc", status: "asc", updated: "desc",
};

type Filters = {
  view: ViewId;
  risk?: Risk;
  product?: string;
  source?: "affiliate" | "own";
  due?: "overdue" | "soon";
  sort?: SortKey;
  dir?: Dir;
};

const RISKS: Risk[] = ["high", "medium", "low"];
const RISK_LABEL: Record<Risk, string> = { high: "High", medium: "Medium", low: "Low" };
const DAY = 24 * 3_600_000;

// Server component: rendered once per request, so reading the clock here is fine.
function requestTime(): number {
  return Date.now();
}

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

// Needs review shows Due where the other tabs show Status.
function sortFits(sort: SortKey, view: ViewId): boolean {
  return sort !== (view === "open" ? "status" : "due");
}

function readFilters(sp: Record<string, string | string[] | undefined>): Filters {
  const view = VIEWS.find((v) => v.id === one(sp.view))?.id ?? "open";
  const risk = RISKS.find((r) => r === one(sp.risk));
  const product = (PRODUCTS as readonly string[]).find((p) => p === one(sp.product));
  const s = one(sp.source);
  const d = one(sp.due);
  const sort = SORTS.find((k) => k === one(sp.sort) && sortFits(k, view));
  const dir = one(sp.dir);
  return {
    view,
    risk,
    product,
    source: s === "affiliate" || s === "own" ? s : undefined,
    due: view === "open" && (d === "overdue" || d === "soon") ? d : undefined,
    sort,
    dir: sort ? (dir === "asc" || dir === "desc" ? dir : FIRST_DIR[sort]) : undefined,
  };
}

// A link to the queue with some filters changed; null removes one.
function hrefWith(f: Filters, change: Partial<Record<keyof Filters, string | null>>): string {
  const next: Record<string, string | undefined> = { ...f };
  for (const [k, v] of Object.entries(change)) next[k] = v ?? undefined;
  if (next.view !== "open") delete next.due;
  if (!next.sort) delete next.dir;
  const q = new URLSearchParams();
  for (const k of ["view", "risk", "product", "source", "due", "sort", "dir"] as const) {
    const v = next[k];
    if (v && !(k === "view" && v === "open")) q.set(k, v);
  }
  const s = q.toString();
  return s ? `/queue?${s}` : "/queue";
}

function compareBy(key: SortKey): (a: QueueItem, b: QueueItem) => number {
  switch (key) {
    case "title":
      return (a, b) => a.title.localeCompare(b.title);
    case "risk":
      return (a, b) => RISKS.indexOf(a.risk) - RISKS.indexOf(b.risk);
    case "product":
      return (a, b) => `${PRODUCT_LABELS[a.product]} ${CHANNEL_LABELS[a.channel]}`.localeCompare(`${PRODUCT_LABELS[b.product]} ${CHANNEL_LABELS[b.channel]}`);
    case "round":
      return (a, b) => a.rounds - b.rounds;
    case "flags":
      return (a, b) => a.openFlags - b.openFlags || a.totalFlags - b.totalFlags;
    case "due":
      return (a, b) => a.dueAt.getTime() - b.dueAt.getTime();
    case "status":
      return (a, b) => a.status.localeCompare(b.status);
    case "updated":
      return (a, b) => a.updatedAt.getTime() - b.updatedAt.getTime();
  }
}

// A column the reviewer picked; ties keep the default order underneath.
function sortBy(items: QueueItem[], key: SortKey, dir: Dir): QueueItem[] {
  const cmp = compareBy(key);
  return [...items].sort((a, b) => (dir === "asc" ? cmp(a, b) : cmp(b, a)));
}

function matches(s: QueueItem, f: Filters, now: number): boolean {
  if (f.risk && s.risk !== f.risk) return false;
  if (f.product && s.product !== f.product) return false;
  if (f.source === "affiliate" && !s.partner) return false;
  if (f.source === "own" && s.partner) return false;
  if (f.due === "overdue" && s.dueAt.getTime() >= now) return false;
  if (f.due === "soon" && (s.dueAt.getTime() < now || s.dueAt.getTime() - now > DAY)) return false;
  return true;
}

export default async function QueuePage(props: PageProps<"/queue">) {
  const f = readFilters(await props.searchParams);
  const [all, persona] = await Promise.all([listAll(), getPersonaId()]);
  const now = requestTime();

  const inView = (id: ViewId) => all.filter((s) => (VIEWS.find((v) => v.id === id)!.statuses as readonly Status[]).includes(s.status));
  const waiting = inView("open");
  const overdue = waiting.filter((s) => s.dueAt.getTime() < now).length;
  const dueSoon = waiting.filter((s) => s.dueAt.getTime() >= now && s.dueAt.getTime() - now <= DAY).length;
  const byRisk = Object.fromEntries(RISKS.map((r) => [r, waiting.filter((s) => s.risk === r).length])) as Record<Risk, number>;
  const fromAffiliates = waiting.filter((s) => s.partner).length;

  const shown = inView(f.view).filter((s) => matches(s, f, now));
  // Default order: priority (overdue, risk, due) on Needs review, newest first elsewhere.
  const byDefault = f.view === "open" ? sortForQueue(shown, now) : shown;
  const items = f.sort && f.dir ? sortBy(byDefault, f.sort, f.dir) : byDefault;
  const filtered = Boolean(f.risk || f.product || f.source || f.due);
  const onOpen = f.view === "open";

  const tiles = [
    { label: "Waiting on compliance", value: waiting.length, href: "/queue", active: onOpen && !filtered },
    { label: "Overdue", value: overdue, href: hrefWith({ view: "open" }, { due: "overdue" }), active: f.due === "overdue", alert: overdue > 0 },
    { label: "Due in 24 hours", value: dueSoon, href: hrefWith({ view: "open" }, { due: "soon" }), active: f.due === "soon" },
    { label: "High risk", value: byRisk.high, href: hrefWith({ view: "open" }, { risk: "high" }), active: onOpen && f.risk === "high" && !f.due },
    { label: "From affiliates", value: fromAffiliates, href: hrefWith({ view: "open" }, { source: "affiliate" }), active: onOpen && f.source === "affiliate" && !f.due },
    { label: "With legal", value: inView("legal").length, href: "/queue?view=legal", active: f.view === "legal" && !filtered },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Review queue</h1>
          <p className="mt-1 text-sm text-zinc-500">Everything waiting on compliance at a glance. Click a number to see those pieces.</p>
        </div>
        {persona !== "dana" ? <p className="text-sm text-zinc-500">You&apos;re viewing as Sam. Switch to Dana to review.</p> : null}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {tiles.map((t) => (
          <Link
            key={t.label}
            href={t.href} scroll={false}
            className={cx(
              "rounded-lg border bg-white px-4 py-3 transition-colors hover:border-zinc-300",
              t.active ? "border-indigo-400 ring-1 ring-indigo-200" : "border-zinc-200",
            )}
          >
            <span className={cx("block text-2xl font-semibold tabular-nums", t.alert ? "text-red-600" : "text-zinc-900")}>{t.value}</span>
            <span className="mt-0.5 block text-xs text-zinc-600">{t.label}</span>
          </Link>
        ))}
      </div>

      <Card className="space-y-2 px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-medium">What&apos;s waiting, by risk</p>
          <p className="text-xs text-zinc-500">Overdue first, then by risk. Due dates: high 3 business days, medium 2, low 1. Mortgage is always high.</p>
        </div>
        {waiting.length ? (
          <div className="flex h-3 overflow-hidden rounded-full bg-zinc-100">
            {RISKS.filter((r) => byRisk[r]).map((r) => (
              <Link
                key={r}
                href={hrefWith({ view: "open" }, { risk: r })} scroll={false}
                title={`${byRisk[r]} ${RISK_LABEL[r].toLowerCase()} risk`}
                className={cx("h-full", r === "high" ? "bg-red-500" : r === "medium" ? "bg-amber-400" : "bg-zinc-400")}
                style={{ width: `${(byRisk[r] / waiting.length) * 100}%` }}
              />
            ))}
          </div>
        ) : null}
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-600">
          {RISKS.map((r) => (
            <Link key={r} href={hrefWith({ view: "open" }, { risk: r })} scroll={false} className="inline-flex items-center gap-1.5 hover:text-zinc-900">
              <span className={cx("size-2 rounded-full", r === "high" ? "bg-red-500" : r === "medium" ? "bg-amber-400" : "bg-zinc-400")} />
              {RISK_LABEL[r]} risk: {byRisk[r]}
            </Link>
          ))}
        </div>
      </Card>

      <div className="space-y-3">
        <div className="flex flex-wrap gap-1 border-b border-zinc-200 text-sm">
          {VIEWS.map((v) => (
            <Link
              key={v.id}
              href={hrefWith(f, { view: v.id, due: null, ...(f.sort && !sortFits(f.sort, v.id) ? { sort: null, dir: null } : {}) })}
              scroll={false}
              className={cx(
                "-mb-px border-b-2 px-3 py-2",
                f.view === v.id ? "border-indigo-600 font-medium text-zinc-900" : "border-transparent text-zinc-500 hover:text-zinc-800",
              )}
            >
              {v.label} ({inView(v.id).filter((s) => matches(s, { ...f, view: v.id, due: v.id === "open" ? f.due : undefined }, now)).length})
            </Link>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <FilterGroup
            label="Risk"
            options={[{ label: "All", href: hrefWith(f, { risk: null }), on: !f.risk }, ...RISKS.map((r) => ({ label: RISK_LABEL[r], href: hrefWith(f, { risk: r }), on: f.risk === r }))]}
          />
          <FilterGroup
            label="Product"
            options={[
              { label: "All", href: hrefWith(f, { product: null }), on: !f.product },
              ...PRODUCTS.map((p) => ({ label: PRODUCT_LABELS[p], href: hrefWith(f, { product: p }), on: f.product === p })),
            ]}
          />
          <FilterGroup
            label="Source"
            options={[
              { label: "All", href: hrefWith(f, { source: null }), on: !f.source },
              { label: "Our own", href: hrefWith(f, { source: "own" }), on: f.source === "own" },
              { label: "Affiliates", href: hrefWith(f, { source: "affiliate" }), on: f.source === "affiliate" },
            ]}
          />
          {f.due ? (
            <Badge tone={f.due === "overdue" ? "red" : "amber"}>{f.due === "overdue" ? "Overdue only" : "Due in 24 hours only"}</Badge>
          ) : null}
          {filtered ? (
            <Link href={hrefWith({ view: f.view, sort: f.sort, dir: f.dir }, {})} scroll={false} className="text-xs font-medium text-indigo-700 hover:underline">
              Clear filters
            </Link>
          ) : null}
          {f.sort ? (
            <Link href={hrefWith(f, { sort: null, dir: null })} scroll={false} className="text-xs font-medium text-indigo-700 hover:underline">
              Reset sort{onOpen ? " (overdue, then risk, then due date)" : ""}
            </Link>
          ) : null}
        </div>
      </div>

      {/* A steady height, so a filter with fewer rows doesn't pull the page up under you. */}
      <Card className="min-h-[28rem] overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="border-b border-zinc-200 text-left text-xs text-zinc-500">
            <tr>
              <SortHeader label="Piece" col="title" f={f} />
              <SortHeader label="Risk" col="risk" f={f} />
              <SortHeader label="Product · channel" col="product" f={f} />
              <SortHeader label="Round" col="round" f={f} />
              <SortHeader label="Flags" col="flags" f={f} />
              <SortHeader label={onOpen ? "Due" : "Status"} col={onOpen ? "due" : "status"} f={f} />
              <SortHeader label="Updated" col="updated" f={f} />
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-zinc-500">
                  {filtered ? (
                    <>
                      No pieces match these filters.{" "}
                      <Link href={hrefWith({ view: f.view, sort: f.sort, dir: f.dir }, {})} scroll={false} className="text-indigo-700 hover:underline">
                        Clear filters
                      </Link>
                    </>
                  ) : (
                    "Nothing here."
                  )}
                </td>
              </tr>
            ) : null}
            {items.map((s) => {
              const due = formatDue(s.dueAt);
              return (
                <tr key={s.id} className="hover:bg-zinc-50">
                  <td className="px-4 py-3">
                    <Link href={`/review/${s.id}`} className="font-medium text-zinc-900 hover:text-indigo-700">
                      {s.title}
                    </Link>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
                      <span className="font-mono">{submissionRef(s.id)}</span>
                      <span>· {s.submittedBy}</span>
                      {s.partner ? <Badge tone="sky">Affiliate: {s.partner.replace(/\s*\(.*\)$/, "")}</Badge> : null}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <RiskBadge risk={s.risk} />
                  </td>
                  <td className="px-4 py-3 text-zinc-600">
                    {PRODUCT_LABELS[s.product]} · {CHANNEL_LABELS[s.channel]}
                  </td>
                  <td className="px-4 py-3 text-zinc-600">{s.rounds}</td>
                  <td className="px-4 py-3">
                    {s.openFlags ? (
                      <span className="font-medium text-zinc-900">{s.openFlags} to review</span>
                    ) : (
                      <span className="text-zinc-500">{s.totalFlags ? "all answered" : "none"}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {onOpen ? (
                      <span className={cx(due.overdue ? "font-medium text-red-600" : "text-zinc-600")} title={formatWhen(s.dueAt)}>
                        {due.text}
                      </span>
                    ) : (
                      <StatusBadge status={s.status} />
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-zinc-600" title={formatWhen(s.updatedAt)}>
                    {formatAgo(s.updatedAt)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

// A column header that sorts the table: first click sorts, the next reverses.
function SortHeader({ label, col, f }: { label: string; col: SortKey; f: Filters }) {
  const on = f.sort === col;
  const nextDir: Dir = on ? (f.dir === "asc" ? "desc" : "asc") : FIRST_DIR[col];
  return (
    <th className="px-4 py-2 font-medium" aria-sort={on ? (f.dir === "asc" ? "ascending" : "descending") : undefined}>
      <Link
        href={hrefWith(f, { sort: col, dir: nextDir })}
        scroll={false}
        className={cx("inline-flex items-center gap-1 hover:text-zinc-900", on && "text-zinc-900")}
        title={`Sort by ${label.toLowerCase()}`}
      >
        {label}
        <span aria-hidden className={cx("text-[10px]", on ? "text-indigo-600" : "text-zinc-300")}>
          {on ? (f.dir === "asc" ? "▲" : "▼") : "↕"}
        </span>
      </Link>
    </th>
  );
}

function FilterGroup({ label, options }: { label: string; options: { label: string; href: string; on: boolean }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <span className="mr-1 text-xs text-zinc-500">{label}</span>
      {options.map((o) => (
        <Link
          key={o.label}
          href={o.href} scroll={false}
          className={cx(
            "rounded-full px-2.5 py-1 text-xs ring-1 ring-inset",
            o.on ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-zinc-700 ring-zinc-300 hover:bg-zinc-50",
          )}
        >
          {o.label}
        </Link>
      ))}
    </div>
  );
}
