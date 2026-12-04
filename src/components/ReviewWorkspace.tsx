"use client";

import { useMemo, useState, useTransition } from "react";
import { addReviewerFlag, decide, resolveFinding, type DecisionKind } from "@/app/actions";
import { CopyWithFlags } from "@/components/CopyWithFlags";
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

export function ReviewWorkspace(props: Props) {
  const { submissionId, canAct, body, findings } = props;
  const [activeId, setActiveId] = useState<number | null>(null);
  const [selection, setSelection] = useState<{ start: number; end: number; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [showDiff, setShowDiff] = useState(false);

  const ordered = useMemo(() => {
    const rank = { open: 0, accepted: 1, dismissed: 2 };
    return [...findings].sort(
      (a, b) => rank[a.status] - rank[b.status] || (a.start ?? 1e9) - (b.start ?? 1e9),
    );
  }, [findings]);
  const labels = useMemo(() => {
    const byPosition = [...findings].sort((a, b) => (a.start ?? 1e9) - (b.start ?? 1e9) || a.id - b.id);
    return new Map(byPosition.map((f, i) => [f.id, i + 1]));
  }, [findings]);

  const open = findings.filter((f) => f.status === "open");
  const accepted = findings.filter((f) => f.status === "accepted");

  function run(fn: () => Promise<{ error?: string }>, after?: () => void) {
    setError(null);
    startTransition(async () => {
      const r = await fn();
      if (r.error) setError(r.error);
      else after?.();
    });
  }

  function focusFlag(id: number) {
    setActiveId(id);
    document.getElementById(`flag-${id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
      {/* The copy ------------------------------------------------------------ */}
      <div className="space-y-3 lg:sticky lg:top-4 lg:self-start">
        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
              {showDiff ? `Changes since version ${props.versionNumber - 1}` : `Version ${props.versionNumber}`}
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
              flags={findings.map((f) => ({ id: f.id, label: labels.get(f.id)!, start: f.start, end: f.end, severity: f.severity, status: f.status }))}
              activeId={activeId}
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
            <p className="text-xs text-zinc-500">Tip: select any words in the copy to add a flag the checks missed.</p>
          )
        ) : null}
      </div>

      {/* Flags and decision -------------------------------------------------- */}
      <div className="space-y-4">
        {error ? <Notice tone="red">{error}</Notice> : null}
        {props.isCurrent ? (
          <DecisionPanel {...props} openCount={open.length} accepted={accepted} pending={pending} run={run} />
        ) : (
          <Notice>This is an earlier version. Decisions happen on the latest one.</Notice>
        )}
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold">Flags</h2>
          <p className="text-xs text-zinc-500">
            To review: {open.length} · Real issues: {accepted.length} · Not issues: {findings.length - open.length - accepted.length}
          </p>
        </div>
        {canAct && open.length ? (
          <p className="text-xs text-zinc-500">
            <strong className="font-medium text-zinc-700">Real issue</strong> accepts the flag: it has to be fixed before approval.{" "}
            <strong className="font-medium text-zinc-700">Not an issue</strong> dismisses it, with a reason for the audit trail.
          </p>
        ) : null}
        {findings.length === 0 ? (
          <Card className="p-4 text-sm text-zinc-600">No flags on this version. The automated checks found nothing to raise.</Card>
        ) : null}
        <div className="space-y-2">
          {ordered.map((f) => (
            <FindingCard
              key={f.id}
              f={f}
              label={labels.get(f.id)!}
              active={f.id === activeId}
              canAct={canAct}
              pending={pending}
              onFocus={() => setActiveId(f.id)}
              onResolve={(action, reason, note) => run(() => resolveFinding(f.id, action, reason, note))}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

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
  onResolve: (action: "accept" | "dismiss" | "reopen", reason?: string, note?: string) => void;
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
            <span className="text-xs font-medium text-zinc-500">{f.fix.kind === "append" ? "Suggested addition: " : f.fix.text ? "Suggested fix: " : "Suggested fix: "}</span>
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

function DecisionPanel(
  props: Props & {
    openCount: number;
    accepted: FindingView[];
    pending: boolean;
    run: (fn: () => Promise<{ error?: string }>, after?: () => void) => void;
  },
) {
  const { submissionId, status, canAct, openCount, accepted, pending, run, body } = props;
  const [mode, setMode] = useState<"none" | "edit" | "changes" | "reject" | "escalate">("none");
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
        <button className={buttonClass.primary} disabled={pending || !comment.trim()} onClick={() => submit("legal_response", { comment })}>
          Record answer and return to review
        </button>
      </Card>
    );
  }

  if (status !== "in_review") return null;

  const total = props.findings.length;
  const done = total - openCount;

  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-semibold">Decision</p>
        {total ? (
          <p className="text-xs text-zinc-500">
            {done} of {total} flag{total === 1 ? "" : "s"} reviewed
          </p>
        ) : null}
      </div>
      {total ? (
        <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100" aria-hidden>
          <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${(done / total) * 100}%` }} />
        </div>
      ) : null}
      {openCount ? (
        <p className="text-sm text-zinc-600">
          <strong className="font-medium text-zinc-900">Next:</strong> mark each flag below as a real issue or not an issue. Then you
          can approve or send it back. Reject and Escalate work any time.
        </p>
      ) : accepted.length ? (
        <p className="text-sm text-zinc-600">
          <strong className="font-medium text-zinc-900">Next:</strong> {accepted.length} real issue{accepted.length === 1 ? "" : "s"} to
          fix. <strong className="font-medium text-zinc-900">Approve with edits</strong> fixes {accepted.length === 1 ? "it" : "them"} here;{" "}
          <strong className="font-medium text-zinc-900">Request changes</strong> sends it back to marketing.
        </p>
      ) : (
        <p className="text-sm text-zinc-600">
          <strong className="font-medium text-zinc-900">Next:</strong> {total ? "no real issues, so you can approve." : "no flags, so you can approve."}
        </p>
      )}

      {mode === "none" ? (
        <div className="flex flex-wrap gap-2">
          <button className={buttonClass.primary} disabled={pending || openCount > 0 || accepted.length > 0} onClick={() => submit("approve")}>
            Approve
          </button>
          <button
            className={buttonClass.secondary}
            disabled={pending || openCount > 0}
            onClick={() => {
              setEdited(suggested);
              setMode("edit");
            }}
            title="Fix the real issues yourself and approve, with no round trip"
          >
            Approve with edits
          </button>
          <button
            className={buttonClass.secondary}
            disabled={pending || openCount > 0}
            onClick={() => {
              setComment(changesDraft);
              setMode("changes");
            }}
          >
            Request changes
          </button>
          <button className={buttonClass.danger} disabled={pending} onClick={() => { setComment(""); setMode("reject"); }}>
            Reject
          </button>
          <button className={buttonClass.ghost} disabled={pending} onClick={() => { setComment(""); setMode("escalate"); }}>
            Escalate to legal
          </button>
        </div>
      ) : null}

      {mode === "edit" ? (
        <div className="space-y-2">
          <p className="text-xs text-zinc-500">
            The suggested fixes for the real issues are applied below. Edit anything, then approve. The edited copy is saved as a new version and goes
            through the pattern checks first.
          </p>
          <textarea className={cx(inputClass, "font-mono text-xs")} rows={10} value={edited} onChange={(e) => setEdited(e.target.value)} />
          <details className="text-sm">
            <summary className="cursor-pointer text-xs text-zinc-500">Preview changes</summary>
            <div className="mt-2 rounded border border-zinc-200 p-2">
              <DiffView before={body} after={edited} />
            </div>
          </details>
          <div className="flex gap-2">
            <button className={buttonClass.primary} disabled={pending} onClick={() => submit("approve_with_edits", { editedBody: edited })}>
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
    </Card>
  );
}
