"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { addReviewerFlag, decide, resolveFinding, type DecisionKind } from "@/app/actions";
import { CopyWithFlags } from "@/components/CopyWithFlags";
import { Menu } from "@/components/Menu";
import { DiffView } from "@/components/DiffView";
import { Badge, Card, Label, Notice, SeverityDot, buttonClass, cx, inputClass } from "@/components/ui";
import { DISMISS_REASONS, type Status } from "@/lib/domain";
import { applyFixes } from "@/lib/findings";
import { formatAgo } from "@/lib/format";
import { SOURCE_LABELS, type FindingView } from "@/lib/views";

type Props = {
  submissionId: number;
  status: Status;
  canAct: boolean; // Dana, latest version, piece still open
  isCurrent: boolean;
  body: string;
  versionNumber: number;
  findings: FindingView[];
  ruleOptions: { id: string; title: string }[];
  legalQuestion: string | null;
  previousBody: string | null;
};

type FlagAction = "accept" | "dismiss" | "reopen";
type Run = (fn: () => Promise<{ error?: string }>, after?: () => void) => void;

// The review screen. While a piece is in review, Dana works through it in two steps:
// one flag at a time (answering one opens the next), then the decision. Anyone else,
// or a piece that's decided or with legal, gets the full list of flags read-only.
export function ReviewWorkspace(props: Props) {
  const { submissionId, canAct, body, findings } = props;
  const [focusId, setFocusId] = useState<number | null>(null);
  const [dismissingId, setDismissingId] = useState<number | null>(null);
  const [stopMode, setStopMode] = useState<"reject" | "escalate" | null>(null);
  const [selection, setSelection] = useState<{ start: number; end: number; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [showDiff, setShowDiff] = useState(false);

  const byPosition = useMemo(
    () => [...findings].sort((a, b) => (a.start ?? 1e9) - (b.start ?? 1e9) || a.id - b.id),
    [findings],
  );
  const labels = useMemo(() => new Map(byPosition.map((f, i) => [f.id, i + 1])), [byPosition]);
  const open = byPosition.filter((f) => f.status === "open");
  const accepted = byPosition.filter((f) => f.status === "accepted");

  const guided = canAct && props.isCurrent && props.status === "in_review";
  const picked = focusId !== null ? (byPosition.find((f) => f.id === focusId) ?? null) : null;
  const focused = picked ?? (guided ? (open[0] ?? null) : null);
  const deciding = guided && focused === null;

  function run(fn: () => Promise<{ error?: string }>, after?: () => void) {
    setError(null);
    setDecisionError(null);
    startTransition(async () => {
      const r = await fn();
      if (r.error) setError(r.error);
      else after?.();
    });
  }

  // Decisions report errors beside their own buttons, which can be a screen below the top.
  function runDecision(fn: () => Promise<{ error?: string }>, after?: () => void) {
    setError(null);
    setDecisionError(null);
    startTransition(async () => {
      const r = await fn();
      if (r.error) setDecisionError(r.error);
      else after?.();
    });
  }

  function nextOpenAfter(id: number): number | null {
    const at = byPosition.findIndex((f) => f.id === id);
    for (let k = 1; k <= byPosition.length; k++) {
      const f = byPosition[(at + k) % byPosition.length];
      if (f.id !== id && f.status === "open") return f.id;
    }
    return null;
  }

  function resolve(f: FindingView, action: FlagAction, reason?: string, note?: string) {
    const next = action === "reopen" ? f.id : nextOpenAfter(f.id);
    run(
      () => resolveFinding(f.id, action, reason, note),
      () => {
        setDismissingId(null);
        setFocusId(next);
      },
    );
  }

  function focusFlag(id: number) {
    setFocusId(id);
    setDismissingId(null);
    if (!guided) document.getElementById(`flag-${id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  // R marks the open flag a real issue, N starts dismissing it. Ignored while typing.
  useEffect(() => {
    if (!guided || !focused || focused.status !== "open") return;
    const current = focused;
    function onKey(e: KeyboardEvent) {
      if (pending || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        resolve(current, "accept");
      } else if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        setDismissingId(current.id);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="space-y-5">
      {guided ? (
        <Stepper
          done={findings.length - open.length}
          total={findings.length}
          deciding={deciding}
          onBackToFlags={deciding && byPosition.length ? () => setFocusId(byPosition[0].id) : undefined}
          onMore={(m) => {
            setDecisionError(null);
            setStopMode(m);
          }}
        />
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_440px]">
        {/* The copy ------------------------------------------------------------ */}
        <div className="space-y-3 lg:sticky lg:top-4 lg:self-start">
          <Card className="p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                {showDiff ? `Changes since version ${props.versionNumber - 1}` : `Ad copy · version ${props.versionNumber}`}
              </p>
              {props.previousBody !== null ? (
                <button className={buttonClass.ghost} onClick={() => setShowDiff((x) => !x)}>
                  {showDiff ? "Show flags" : `Show changes from version ${props.versionNumber - 1}`}
                </button>
              ) : null}
            </div>
            {showDiff && props.previousBody !== null ? (
              <DiffView before={props.previousBody} after={body} />
            ) : (
              <CopyWithFlags
                body={body}
                flags={byPosition.map((f) => ({ id: f.id, label: labels.get(f.id)!, start: f.start, end: f.end, severity: f.severity, status: f.status }))}
                activeId={focused?.id ?? null}
                onFlagClick={focusFlag}
                onSelectText={canAct ? setSelection : undefined}
              />
            )}
          </Card>
          {canAct && !showDiff ? (
            selection ? (
              <AddFlagForm
                key={`${selection.start}-${selection.end}`}
                quote={selection.text}
                ruleOptions={props.ruleOptions}
                pending={pending}
                onCancel={() => setSelection(null)}
                onSubmit={(v) =>
                  run(
                    () => addReviewerFlag(submissionId, { quote: selection.text, start: selection.start, end: selection.end, ...v }),
                    () => setSelection(null),
                  )
                }
              />
            ) : (
              <p className="text-xs text-zinc-500">Something the checks missed? Select the words in the ad to add your own flag.</p>
            )
          ) : null}
        </div>

        {/* Flags and decision -------------------------------------------------- */}
        <div className="space-y-4">
          {error ? <Notice tone="red">{error}</Notice> : null}

          {guided ? (
            <>
              {stopMode ? (
                <StopForm
                  mode={stopMode}
                  pending={pending}
                  error={decisionError}
                  onCancel={() => {
                    setDecisionError(null);
                    setStopMode(null);
                  }}
                  onSubmit={(comment) =>
                    runDecision(() => decide(submissionId, stopMode === "reject" ? "reject" : "escalate", { comment }), () => setStopMode(null))
                  }
                />
              ) : deciding ? (
                <DecisionPanel
                  {...props}
                  openCount={0}
                  accepted={accepted}
                  labels={labels}
                  pending={pending}
                  run={runDecision}
                  error={decisionError}
                  onClearError={() => setDecisionError(null)}
                />
              ) : focused ? (
                <FocusCard
                  key={focused.id}
                  f={focused}
                  label={labels.get(focused.id)!}
                  total={findings.length}
                  pending={pending}
                  dismissing={dismissingId === focused.id}
                  onStartDismiss={() => setDismissingId(focused.id)}
                  onCancelDismiss={() => setDismissingId(null)}
                  onResolve={(action, reason, note) => resolve(focused, action, reason, note)}
                  onContinue={focused.status !== "open" ? () => setFocusId(null) : undefined}
                  continueLabel={open.length ? "Next flag to review" : "Go to the decision"}
                />
              ) : null}
              {findings.length ? <FlagList flags={byPosition} labels={labels} activeId={focused?.id ?? null} onPick={focusFlag} /> : null}
            </>
          ) : (
            <>
              {props.isCurrent ? (
                <DecisionPanel {...props} openCount={open.length} accepted={accepted} labels={labels} pending={pending} run={runDecision} error={decisionError} onClearError={() => setDecisionError(null)} />
              ) : (
                <Notice>This is an earlier version. Decisions happen on the latest one.</Notice>
              )}
              <div className="flex items-baseline justify-between">
                <h2 className="text-sm font-semibold">Flags</h2>
                <p className="text-xs text-zinc-500">
                  To review: {open.length} · Real issues: {accepted.length} · Not issues: {findings.length - open.length - accepted.length}
                </p>
              </div>
              {findings.length === 0 ? (
                <Card className="p-4 text-sm text-zinc-600">No flags on this version. The automated checks found nothing to raise.</Card>
              ) : null}
              <div className="space-y-2">
                {byPosition.map((f) => (
                  <FindingCard
                    key={f.id}
                    f={f}
                    label={labels.get(f.id)!}
                    active={f.id === focusId}
                    canAct={canAct}
                    pending={pending}
                    onFocus={() => setFocusId(f.id)}
                    onResolve={(action, reason, note) => resolve(f, action, reason, note)}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Stepper({
  done,
  total,
  deciding,
  onBackToFlags,
  onMore,
}: {
  done: number;
  total: number;
  deciding: boolean;
  onBackToFlags?: () => void;
  onMore: (m: "reject" | "escalate") => void;
}) {
  const dot = (active: boolean) =>
    cx(
      "grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold",
      active ? "bg-indigo-600 text-white" : "bg-zinc-100 text-zinc-600 ring-1 ring-inset ring-zinc-300",
    );
  return (
    <Card className="space-y-3 px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {onBackToFlags ? (
          <button className="group flex items-center gap-2.5" onClick={onBackToFlags} title="Back to the flags">
            <span className={dot(false)}>1</span>
            <span className="text-sm font-semibold text-zinc-600 group-hover:text-indigo-700 group-hover:underline">Review each flag</span>
            <span className="text-sm text-zinc-500">{`${done} of ${total} done`}</span>
          </button>
        ) : (
          <div className="flex items-center gap-2.5">
            <span className={dot(!deciding)}>1</span>
            <span className={cx("text-sm font-semibold", deciding && "text-zinc-600")}>Review each flag</span>
            <span className="text-sm text-zinc-500">{total ? `${done} of ${total} done` : "no flags on this version"}</span>
          </div>
        )}
        <span className="hidden h-px w-12 bg-zinc-300 sm:block" aria-hidden />
        <div className="flex items-center gap-2.5">
          <span className={dot(deciding)}>2</span>
          <span className={cx("text-sm font-semibold", !deciding && "text-zinc-600")}>Decide</span>
        </div>
        <span className="text-sm text-zinc-500 sm:ml-auto">
          {deciding ? "Every flag has an answer." : "The decision opens once every flag has an answer."}
        </span>
        <Menu className="relative">
          <summary className="flex cursor-pointer list-none items-center gap-1 rounded-md px-2 py-1 text-sm text-zinc-600 ring-1 ring-inset ring-zinc-300 hover:bg-zinc-50">
            More actions ▾
          </summary>
          <div className="absolute right-0 z-20 mt-2 w-72 space-y-1 rounded-lg border border-zinc-200 bg-white p-2 text-sm shadow-lg">
            <button className="w-full rounded px-2 py-1.5 text-left hover:bg-zinc-50" onClick={() => onMore("escalate")}>
              Escalate to legal
              <span className="block text-xs text-zinc-500">A question the rules don&apos;t settle. The piece waits for their answer.</span>
            </button>
            <button className="w-full rounded px-2 py-1.5 text-left text-red-700 hover:bg-red-50" onClick={() => onMore("reject")}>
              Reject
              <span className="block text-xs text-zinc-500">It can&apos;t run in any form. For fixes, send it back instead.</span>
            </button>
          </div>
        </Menu>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100" aria-hidden>
        <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${total ? (done / total) * 100 : 100}%` }} />
      </div>
    </Card>
  );
}

// Reject or escalate: rare, so they live under More actions and work at any point.
function StopForm({
  mode,
  pending,
  error,
  onCancel,
  onSubmit,
}: {
  mode: "reject" | "escalate";
  pending: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (comment: string) => void;
}) {
  const [comment, setComment] = useState("");
  const reject = mode === "reject";
  return (
    <div className={cx("space-y-3 rounded-xl border-[1.5px] bg-white p-5", reject ? "border-red-300" : "border-sky-300")}>
      <h2 className="text-lg font-semibold">{reject ? "Reject this piece" : "Ask legal a question"}</h2>
      <p className="text-sm leading-relaxed text-zinc-600">
        {reject
          ? "For a piece that can't run in any form. Marketing sees your reason. If it only needs fixes, answer the flags and send it back instead."
          : "The piece waits with legal until you record their answer on this screen."}
      </p>
      <div>
        <Label>{reject ? "Why it's rejected" : "Question for legal"}</Label>
        <textarea className={inputClass} rows={4} value={comment} onChange={(e) => setComment(e.target.value)} autoFocus />
      </div>
      {error ? <Notice tone="red">{error}</Notice> : null}
      <div className="flex gap-2">
        <button className={reject ? buttonClass.danger : buttonClass.primary} disabled={pending || !comment.trim()} onClick={() => onSubmit(comment)}>
          {reject ? "Reject" : "Send to legal"}
        </button>
        <button className={buttonClass.ghost} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function Kbd({ children, dark }: { children: string; dark?: boolean }) {
  return (
    <kbd className={cx("rounded px-1.5 font-mono text-[11px] font-medium", dark ? "bg-zinc-700 text-zinc-100" : "bg-zinc-100 text-zinc-600")}>
      {children}
    </kbd>
  );
}

// The one flag Dana is answering, large, with the two answers.
function FocusCard({
  f,
  label,
  total,
  pending,
  dismissing,
  onStartDismiss,
  onCancelDismiss,
  onResolve,
  onContinue,
  continueLabel,
}: {
  f: FindingView;
  label: number;
  total: number;
  pending: boolean;
  dismissing: boolean;
  onStartDismiss: () => void;
  onCancelDismiss: () => void;
  onResolve: (action: FlagAction, reason?: string, note?: string) => void;
  onContinue?: () => void;
  continueLabel: string;
}) {
  const [note, setNote] = useState("");
  const [other, setOther] = useState(false);

  return (
    <div className="space-y-3.5 rounded-xl border-[1.5px] border-indigo-400 bg-white p-5 shadow-lg shadow-indigo-100">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-indigo-700">
          Flag {label} of {total}
        </span>
        <span className="flex items-center gap-2">
          <SeverityDot severity={f.severity} />
          <Badge tone={f.source === "ai" ? "indigo" : f.source === "reviewer" ? "sky" : "zinc"}>{SOURCE_LABELS[f.source]}</Badge>
        </span>
      </div>
      <h2 className="text-lg font-semibold leading-snug">{f.title}</h2>
      {f.quote ? (
        <p className="rounded-md bg-red-50 px-3 py-2 text-[15px] italic leading-relaxed text-red-950">&ldquo;{f.quote}&rdquo;</p>
      ) : (
        <p className="text-xs font-medium text-zinc-500">Applies to the whole piece</p>
      )}
      <p className="text-[15px] leading-relaxed text-zinc-700">{f.explanation}</p>
      {f.fix ? (
        <p className="text-sm text-zinc-700">
          {f.fix.kind === "append" ? "Suggested addition: " : "Suggested fix: "}
          {f.fix.text ? (
            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-900">{f.fix.text}</span>
          ) : (
            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-900">remove this text</span>
          )}
        </p>
      ) : null}
      <p className="text-xs text-zinc-500">{f.citation}</p>
      {f.stillPresent ? <Badge tone="amber">Marked a real issue last round and still in the copy</Badge> : null}

      {f.status === "open" && !dismissing ? (
        <div className="space-y-2 pt-1">
          <div className="flex gap-2.5">
            <button
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-zinc-900 text-[15px] font-semibold text-white hover:bg-zinc-800 disabled:bg-zinc-300"
              disabled={pending}
              onClick={() => onResolve("accept")}
            >
              Real issue <Kbd dark>R</Kbd>
            </button>
            <button
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-white text-[15px] font-semibold text-zinc-900 ring-1 ring-inset ring-zinc-300 hover:bg-zinc-50 disabled:text-zinc-400"
              disabled={pending}
              onClick={onStartDismiss}
            >
              Not an issue <Kbd>N</Kbd>
            </button>
          </div>
          <p className="text-xs leading-relaxed text-zinc-500">
            Real issue: it has to be fixed before approval. Not an issue: dismissed, with a reason for the audit trail. Either way,
            the next flag opens.
          </p>
        </div>
      ) : null}

      {f.status === "open" && dismissing ? (
        <div className="space-y-2.5 rounded-lg bg-zinc-50 p-3">
          <p className="text-sm font-medium">Why isn&apos;t it an issue?</p>
          <input
            className={inputClass}
            placeholder={other ? "What's the reason? (required)" : "Note for the audit trail (optional)"}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            autoFocus
          />
          <div className="flex flex-wrap gap-2">
            {DISMISS_REASONS.map((r) =>
              r === "Other" ? (
                <button
                  key={r}
                  disabled={pending}
                  onClick={() => (other && note.trim() ? onResolve("dismiss", r, note) : setOther(true))}
                  className={cx(
                    "min-h-9 rounded-full px-3 text-sm ring-1 ring-inset",
                    other ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-zinc-800 ring-zinc-300 hover:bg-zinc-100",
                  )}
                >
                  {other ? "Dismiss as Other" : "Other"}
                </button>
              ) : (
                <button
                  key={r}
                  disabled={pending}
                  onClick={() => onResolve("dismiss", r, note)}
                  className="min-h-9 rounded-full bg-white px-3 text-sm text-zinc-800 ring-1 ring-inset ring-zinc-300 hover:bg-zinc-100"
                >
                  {r}
                </button>
              ),
            )}
          </div>
          <button
            className={buttonClass.ghost}
            onClick={() => {
              setOther(false);
              onCancelDismiss();
            }}
          >
            Cancel
          </button>
        </div>
      ) : null}

      {f.status !== "open" ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-3 text-sm">
          <span className="text-zinc-600">
            {f.status === "accepted" ? "You marked this a real issue." : `Not an issue: ${f.dismissReason ?? ""}${f.dismissNote ? ` (${f.dismissNote})` : ""}.`}
          </span>
          <span className="flex gap-2">
            {f.source !== "reviewer" ? (
              <button className={buttonClass.secondary} disabled={pending} onClick={() => onResolve("reopen")}>
                Change answer
              </button>
            ) : null}
            {onContinue ? (
              <button className={buttonClass.primary} onClick={onContinue}>
                {continueLabel}
              </button>
            ) : null}
          </span>
        </div>
      ) : null}
    </div>
  );
}

// Every flag as one line: where you are, and what's left.
function FlagList({
  flags,
  labels,
  activeId,
  onPick,
}: {
  flags: FindingView[];
  labels: Map<number, number>;
  activeId: number | null;
  onPick: (id: number) => void;
}) {
  return (
    <Card className="p-2">
      <p className="px-2 pb-1.5 pt-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">All flags</p>
      <ul>
        {flags.map((f) => {
          const active = f.id === activeId;
          return (
            <li key={f.id}>
              <button
                onClick={() => onPick(f.id)}
                className={cx("flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left", active ? "bg-indigo-50" : "hover:bg-zinc-50")}
              >
                <span
                  className={cx(
                    "grid size-5.5 shrink-0 place-items-center rounded-md text-[11px] font-semibold",
                    active ? "bg-indigo-600 text-white" : f.status === "open" ? "bg-zinc-900 text-white" : "bg-zinc-200 text-zinc-700",
                  )}
                >
                  {labels.get(f.id)}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-zinc-900">{f.title}</span>
                <span
                  className={cx(
                    "shrink-0 rounded-full px-2 py-0.5 text-xs",
                    f.status === "accepted" ? "bg-amber-100 text-amber-900" : "bg-zinc-100 text-zinc-700",
                  )}
                >
                  {f.status === "open" ? "To review" : f.status === "accepted" ? "Real issue" : "Not an issue"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// Read-only (or with-legal) view of one flag.
function FindingCard({
  f,
  label,
  active,
  canAct,
  pending,
  onFocus,
  onResolve,
}: {
  f: FindingView;
  label: number;
  active: boolean;
  canAct: boolean;
  pending: boolean;
  onFocus: () => void;
  onResolve: (action: FlagAction, reason?: string, note?: string) => void;
}) {
  const [dismissing, setDismissing] = useState(false);
  const [reason, setReason] = useState<string>(DISMISS_REASONS[0]);
  const [note, setNote] = useState("");

  return (
    <div
      id={`flag-${f.id}`}
      onMouseEnter={onFocus}
      className={cx(
        "rounded-lg border bg-white p-3 text-sm transition-colors",
        active ? "border-indigo-400 ring-1 ring-indigo-200" : "border-zinc-200",
        f.status !== "open" && "bg-zinc-50/60",
      )}
    >
      <div className="flex items-start gap-2">
        <span className={cx("mt-0.5 rounded px-1 text-[10px] font-semibold", f.status === "open" ? "bg-zinc-800 text-white" : "bg-zinc-200 text-zinc-600")}>
          {label}
        </span>
        <SeverityDot severity={f.severity} />
        <p className="flex-1 font-medium leading-tight">{f.title}</p>
        <Badge tone={f.source === "ai" ? "indigo" : f.source === "reviewer" ? "sky" : "zinc"}>{SOURCE_LABELS[f.source]}</Badge>
      </div>
      <div className="mt-2 space-y-1.5 pl-1">
        {f.quote ? (
          <p className="line-clamp-3 border-l-2 border-zinc-200 pl-2 text-zinc-600 italic">&ldquo;{f.quote}&rdquo;</p>
        ) : (
          <p className="text-xs font-medium text-zinc-500">Applies to the whole piece</p>
        )}
        <p className="text-zinc-800">{f.explanation}</p>
        {f.fix ? (
          <p className="text-zinc-600">
            <span className="text-xs font-medium text-zinc-500">{f.fix.kind === "append" ? "Suggested addition: " : "Suggested fix: "}</span>
            {f.fix.text ? <span className="rounded bg-emerald-50 px-1 text-emerald-900">{f.fix.text}</span> : <span className="italic">remove this text</span>}
          </p>
        ) : null}
        <p className="text-xs text-zinc-400">{f.citation}</p>
        {f.stillPresent ? <Badge tone="amber">Marked a real issue last round and still in the copy</Badge> : null}
      </div>

      {f.status === "open" && canAct ? (
        dismissing ? (
          <div className="mt-3 space-y-2 rounded-md bg-zinc-50 p-2">
            <div className="flex flex-wrap gap-1">
              {DISMISS_REASONS.map((r) => (
                <button
                  key={r}
                  onClick={() => setReason(r)}
                  className={cx("rounded-full px-2 py-0.5 text-xs ring-1 ring-inset", reason === r ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-zinc-700 ring-zinc-300")}
                >
                  {r}
                </button>
              ))}
            </div>
            <input
              className={inputClass}
              placeholder={reason === "Other" ? "Why? (required)" : "Note (optional)"}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="flex gap-2">
              <button className={buttonClass.secondary} disabled={pending} onClick={() => onResolve("dismiss", reason, note)}>
                Mark not an issue
              </button>
              <button className={buttonClass.ghost} onClick={() => setDismissing(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-3 flex gap-2">
            <button className={buttonClass.secondary} disabled={pending} onClick={() => onResolve("accept")}>
              Real issue
            </button>
            <button className={buttonClass.secondary} disabled={pending} onClick={() => setDismissing(true)}>
              Not an issue
            </button>
          </div>
        )
      ) : null}

      {f.status !== "open" ? (
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-zinc-100 pt-2 text-xs text-zinc-500">
          <span>
            {f.status === "accepted" ? "Real issue" : `Not an issue: ${f.dismissReason ?? ""}`}
            {f.dismissNote ? ` (${f.dismissNote})` : ""}
            {f.carried ? " · carried over from the previous version" : f.resolvedBy ? ` · ${f.resolvedBy.split(" ")[0]}` : ""}
            {f.resolvedAt && !f.carried ? `, ${formatAgo(f.resolvedAt)}` : ""}
          </span>
          {canAct && f.source !== "reviewer" ? (
            <button className={buttonClass.ghost} disabled={pending} onClick={() => onResolve("reopen")}>
              Undo
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function AddFlagForm({
  quote,
  ruleOptions,
  pending,
  onCancel,
  onSubmit,
}: {
  quote: string;
  ruleOptions: { id: string; title: string }[];
  pending: boolean;
  onCancel: () => void;
  onSubmit: (v: { ruleId: string; explanation: string; fixText: string }) => void;
}) {
  const [ruleId, setRuleId] = useState(ruleOptions[ruleOptions.length - 1]?.id ?? "OTHER");
  const [explanation, setExplanation] = useState("");
  const [fixText, setFixText] = useState("");
  return (
    <Card className="space-y-3 border-indigo-200 p-4">
      <p className="text-sm font-medium">Add a flag</p>
      <p className="border-l-2 border-indigo-300 pl-2 text-sm text-zinc-600 italic">&ldquo;{quote}&rdquo;</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label>Rule</Label>
          <select className={inputClass} value={ruleId} onChange={(e) => setRuleId(e.target.value)}>
            {ruleOptions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label>Suggested replacement (optional)</Label>
          <input className={inputClass} value={fixText} onChange={(e) => setFixText(e.target.value)} />
        </div>
      </div>
      <div>
        <Label>What&apos;s wrong</Label>
        <textarea className={inputClass} rows={2} value={explanation} onChange={(e) => setExplanation(e.target.value)} />
      </div>
      <div className="flex gap-2">
        <button className={buttonClass.primary} disabled={pending || !explanation.trim()} onClick={() => onSubmit({ ruleId, explanation, fixText })}>
          Add flag
        </button>
        <button className={buttonClass.ghost} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </Card>
  );
}

// The decision: the real issues, what Approve with edits will change, and the two
// everyday choices. Reject and Escalate live under More actions (StopForm).
function DecisionPanel(
  props: Props & {
    openCount: number;
    accepted: FindingView[];
    labels: Map<number, number>;
    pending: boolean;
    run: Run;
    error: string | null;
    onClearError: () => void;
  },
) {
  const { submissionId, status, canAct, openCount, accepted, pending, run, body } = props;
  const [mode, setModeRaw] = useState<"none" | "edit" | "changes" | "reject" | "escalate">("none");
  // A refusal belongs to the form it came from: leaving or switching forms clears it.
  const setMode = (m: "none" | "edit" | "changes" | "reject" | "escalate") => {
    props.onClearError();
    setModeRaw(m);
  };
  const suggested = useMemo(
    () =>
      applyFixes(
        body,
        accepted.filter((f) => f.fix).map((f) => ({ ruleId: f.ruleId, start: f.start, end: f.end, fix: f.fix! })),
      ),
    [body, accepted],
  );
  const changesDraft = useMemo(
    () =>
      accepted.length
        ? `Please fix:\n${accepted.map((f) => `- ${f.title}${f.quote ? `: "${f.quote.length > 60 ? `${f.quote.slice(0, 60)}…` : f.quote}"` : ""}`).join("\n")}`
        : "",
    [accepted],
  );
  const [edited, setEdited] = useState(suggested);
  const [comment, setComment] = useState("");

  if (!canAct) {
    return status === "with_legal" ? null : (
      <Notice>
        {status === "in_review" ? "Switch to Dana (Compliance) to make a decision." : "This piece is no longer waiting on compliance."}
      </Notice>
    );
  }

  const submit = (kind: DecisionKind, input: { comment?: string; editedBody?: string } = {}) =>
    run(() => decide(submissionId, kind, input), () => setMode("none"));

  if (status === "with_legal") {
    return (
      <Card className="space-y-3 p-4">
        <p className="text-sm font-semibold">Waiting on legal</p>
        {props.legalQuestion ? <p className="rounded bg-sky-50 px-2 py-1 text-sm text-sky-900">{props.legalQuestion}</p> : null}
        <div>
          <Label>Legal&apos;s answer</Label>
          <textarea className={inputClass} rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
        </div>
        {props.error ? <Notice tone="red">{props.error}</Notice> : null}
        <button className={buttonClass.primary} disabled={pending || !comment.trim()} onClick={() => submit("legal_response", { comment })}>
          Record answer and return to review
        </button>
      </Card>
    );
  }

  if (status !== "in_review") return null;

  const handEdits = accepted.filter((f) => !f.fix && f.quote);
  const unchanged = edited.split("\r\n").join("\n").trim() === body.trim();
  const errorNote = props.error ? <Notice tone="red">{props.error}</Notice> : null;

  const forms = (
    <>
      {mode === "edit" ? (
        <div className="space-y-2">
          <p className="text-xs text-zinc-500">
            The suggested fixes for the real issues are applied below. Edit anything, then approve. The edited copy is saved as a new
            version and goes through the pattern checks first.
          </p>
          {handEdits.length ? (
            <Notice tone="amber">
              Rewrite {handEdits.length === 1 ? "this line" : "these lines"} yourself first, since {handEdits.length === 1 ? "it has" : "they have"} no
              suggested fix:{" "}
              {handEdits.map((f, i) => (
                <span key={f.id}>
                  {i ? "; " : ""}&ldquo;{f.quote}&rdquo;
                </span>
              ))}
            </Notice>
          ) : null}
          <textarea className={cx(inputClass, "font-mono text-xs")} rows={10} value={edited} onChange={(e) => setEdited(e.target.value)} />
          {unchanged ? (
            <p className="text-xs text-zinc-500">
              No changes yet. Edit the copy above{accepted.length ? "" : ", or cancel and use Approve"}.
            </p>
          ) : null}
          {errorNote}
          <details className="text-sm">
            <summary className="cursor-pointer text-xs text-zinc-500">Preview changes</summary>
            <div className="mt-2 rounded border border-zinc-200 p-2">
              <DiffView before={body} after={edited} />
            </div>
          </details>
          <div className="flex gap-2">
            <button
              className={buttonClass.primary}
              disabled={pending || unchanged}
              title={unchanged ? "Change something first" : undefined}
              onClick={() => submit("approve_with_edits", { editedBody: edited })}
            >
              Approve edited copy
            </button>
            <button className={buttonClass.ghost} onClick={() => setEdited(suggested)}>
              Reset
            </button>
            <button className={buttonClass.ghost} onClick={() => setMode("none")}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {mode === "changes" || mode === "reject" || mode === "escalate" ? (
        <div className="space-y-2">
          <Label>
            {mode === "changes" ? "Note to marketing (the real issues go with it)" : mode === "reject" ? "Why it's rejected" : "Question for legal"}
          </Label>
          <textarea className={inputClass} rows={5} value={comment} onChange={(e) => setComment(e.target.value)} />
          {errorNote}
          <div className="flex gap-2">
            <button
              className={mode === "reject" ? buttonClass.danger : buttonClass.primary}
              disabled={pending || (mode !== "changes" && !comment.trim())}
              onClick={() => submit(mode === "changes" ? "request_changes" : mode === "reject" ? "reject" : "escalate", { comment })}
            >
              {mode === "changes" ? "Send back to marketing" : mode === "reject" ? "Reject" : "Send to legal"}
            </button>
            <button className={buttonClass.ghost} onClick={() => setMode("none")}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </>
  );

  const byHand = accepted.filter((f) => !f.fix).length;
  const total = props.findings.length;

  return (
    <div className="space-y-3.5 rounded-xl border-[1.5px] border-indigo-400 bg-white p-5 shadow-lg shadow-indigo-100">
      <span className="text-sm font-medium text-indigo-700">Step 2 · Decide</span>
      <h2 className="text-lg font-semibold leading-snug">
        {accepted.length
          ? `${accepted.length} real issue${accepted.length === 1 ? "" : "s"} to fix`
          : total
            ? "No real issues. Ready to approve."
            : "No flags on this version. Ready to approve."}
      </h2>
      <p className="text-[15px] leading-relaxed text-zinc-700">
        {accepted.length
          ? `Approve with edits applies the suggested fixes now, so the ad doesn't go back to marketing.${
              byHand ? ` ${byHand === 1 ? "One has" : `${byHand} have`} no suggested fix: you edit ${byHand === 1 ? "it" : "them"} in the next step.` : ""
            } Or send it back with these issues.`
          : total
            ? "Every flag was dismissed with a reason, so you can approve the ad as it is."
            : "The automated checks found nothing. Read it through, then approve."}
      </p>

      {accepted.length ? (
        <ul className="space-y-2">
          {accepted.map((f) => (
            <li key={f.id} className="space-y-1 rounded-lg border border-zinc-200 px-3 py-2.5 text-sm">
              <p className="font-medium">
                {props.labels.get(f.id)}. {f.title}
              </p>
              {f.quote ? <p className="text-red-900 line-through decoration-red-400">{f.quote.length > 100 ? `${f.quote.slice(0, 100)}…` : f.quote}</p> : null}
              <p className={f.fix ? "text-emerald-800" : "text-amber-800"}>
                {!f.fix ? "No suggested fix: you edit this before approving" : f.fix.text ? `${f.fix.kind === "append" ? "Add: " : "→ "}${f.fix.text}` : "Removed"}
              </p>
            </li>
          ))}
        </ul>
      ) : null}

      {mode === "none" ? (
        <div className="space-y-2.5">
          {errorNote}
          {accepted.length ? (
            <>
              <button
                className="min-h-12 w-full rounded-lg bg-indigo-600 text-[15px] font-semibold text-white hover:bg-indigo-500 disabled:bg-zinc-300"
                disabled={pending || openCount > 0}
                onClick={() => {
                  setEdited(suggested);
                  setMode("edit");
                }}
              >
                Approve with edits
              </button>
              <button
                className="min-h-11 w-full rounded-lg bg-white text-sm font-medium text-zinc-900 ring-1 ring-inset ring-zinc-300 hover:bg-zinc-50 disabled:text-zinc-400"
                disabled={pending || openCount > 0}
                onClick={() => {
                  setComment(changesDraft);
                  setMode("changes");
                }}
              >
                Send back to marketing with these issues
              </button>
            </>
          ) : (
            <>
              <button
                className="min-h-12 w-full rounded-lg bg-indigo-600 text-[15px] font-semibold text-white hover:bg-indigo-500 disabled:bg-zinc-300"
                disabled={pending || openCount > 0}
                onClick={() => submit("approve")}
              >
                Approve
              </button>
              <button
                className="min-h-11 w-full rounded-lg bg-white text-sm font-medium text-zinc-900 ring-1 ring-inset ring-zinc-300 hover:bg-zinc-50 disabled:text-zinc-400"
                disabled={pending || openCount > 0}
                onClick={() => {
                  setEdited(suggested);
                  setMode("edit");
                }}
              >
                Make a small edit, then approve
              </button>
            </>
          )}
        </div>
      ) : (
        forms
      )}
    </div>
  );
}
