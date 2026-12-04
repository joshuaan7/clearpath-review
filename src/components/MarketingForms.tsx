"use client";

import { useState, useTransition } from "react";
import { precheck, resubmit, submitPiece } from "@/app/actions";
import { CopyWithFlags } from "@/components/CopyWithFlags";
import { Badge, Card, Label, Notice, SeverityDot, buttonClass, cx, inputClass } from "@/components/ui";
import { SAMPLES } from "@/lib/demo/samples";
import { CHANNELS, CHANNEL_LABELS, PARTNERS, PRODUCTS, PRODUCT_LABELS, type Channel, type Product } from "@/lib/domain";
import { applyFixes, locateQuote, type DraftFinding } from "@/lib/findings";
import { RULES } from "@/lib/rules/catalog";
import { SOURCE_LABELS, type FindingView } from "@/lib/views";

// Applies one suggested fix to the current text, finding the flagged words again in
// case the copy has been edited since the check ran.
function applyOne(body: string, f: { quote: string | null; fix: DraftFinding["fix"]; ruleId: DraftFinding["ruleId"] }): string {
  if (!f.fix) return body;
  if (f.fix.kind === "append") return applyFixes(body, [{ ruleId: f.ruleId, start: null, end: null, fix: f.fix }]);
  const span = f.quote ? locateQuote(body, f.quote) : null;
  if (!span) return body;
  return applyFixes(body, [{ ruleId: f.ruleId, start: span.start, end: span.end, fix: f.fix }]);
}

function PrecheckResults({
  body,
  checkedBody,
  findings,
  note,
  onApply,
}: {
  body: string;
  checkedBody: string;
  findings: DraftFinding[];
  note: string | null | undefined;
  onApply: (f: DraftFinding) => void;
}) {
  const stale = body !== checkedBody;
  return (
    <Card className="space-y-3 p-4">
      <div>
        <h2 className="text-sm font-semibold">Pre-check</h2>
        <p className="text-xs text-zinc-500">The same checks compliance sees. Fixing these now saves a round trip.</p>
      </div>
      {note ? <Notice tone="amber">{note}</Notice> : null}
      {stale ? <Notice>The copy has changed since this check. Run it again before submitting.</Notice> : null}
      {findings.length === 0 ? (
        <Notice tone="indigo">No flags. Compliance still reviews every piece, but this one should be quick.</Notice>
      ) : (
        <>
          {!stale ? (
            <div className="rounded border border-zinc-100 bg-zinc-50 p-3">
              <CopyWithFlags
                body={checkedBody}
                flags={findings.map((f, i) => ({ id: i, label: i + 1, start: f.start, end: f.end, severity: f.severity, status: "open" }))}
              />
            </div>
          ) : null}
          <ul className="space-y-2">
            {findings.map((f, i) => (
              <li key={i} className="rounded-md border border-zinc-200 p-3 text-sm">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-zinc-800 px-1 text-[10px] font-semibold text-white">{i + 1}</span>
                  <SeverityDot severity={f.severity} />
                  <span className="flex-1 font-medium">{RULES[f.ruleId].title}</span>
                  <Badge tone={f.source === "ai" ? "indigo" : "zinc"}>{SOURCE_LABELS[f.source]}</Badge>
                </div>
                <p className="mt-1 text-zinc-700">{f.explanation}</p>
                {f.fix ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-zinc-500">{f.fix.kind === "append" ? "Add:" : "Change to:"}</span>
                    <span className="rounded bg-emerald-50 px-1 text-emerald-900">{f.fix.text || "(remove)"}</span>
                    <button className={buttonClass.ghost} onClick={() => onApply(f)}>
                      Apply
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

export function SubmitForm() {
  const [title, setTitle] = useState("");
  const [product, setProduct] = useState<Product>("personal_loan");
  const [channel, setChannel] = useState<Channel>("email");
  const [partner, setPartner] = useState("");
  const [body, setBody] = useState("");
  const [note, setNote] = useState("");
  const [result, setResult] = useState<{ findings: DraftFinding[]; note?: string | null; checkedBody: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<"check" | "submit" | null>(null);

  function loadSample(i: number) {
    const s = SAMPLES[i];
    setTitle(s.title);
    setProduct(s.product);
    setChannel(s.channel);
    setPartner(s.partner);
    setBody(s.body);
    setResult(null);
  }

  function runCheck() {
    setError(null);
    setBusy("check");
    startTransition(async () => {
      const r = await precheck({ product, channel, partner, body });
      setBusy(null);
      if (r.error) setError(r.error);
      else setResult({ findings: r.findings ?? [], note: r.note, checkedBody: body.replace(/\r\n/g, "\n").trim() });
    });
  }

  function submit() {
    setError(null);
    setBusy("submit");
    startTransition(async () => {
      const r = await submitPiece({ title, product, channel, partner, body, note });
      setBusy(null);
      if (r?.error) setError(r.error);
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_440px]">
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-xs text-zinc-500">Start from a sample:</span>
          {SAMPLES.map((s, i) => (
            <button key={s.label} className={buttonClass.ghost} onClick={() => loadSample(i)}>
              {s.label}
            </button>
          ))}
        </div>
        <div>
          <Label htmlFor="title">Title</Label>
          <input id="title" className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Spring debt consolidation email" />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor="product">Product</Label>
            <select id="product" className={inputClass} value={product} onChange={(e) => setProduct(e.target.value as Product)}>
              {PRODUCTS.map((p) => (
                <option key={p} value={p}>
                  {PRODUCT_LABELS[p]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="channel">Channel</Label>
            <select id="channel" className={inputClass} value={channel} onChange={(e) => setChannel(e.target.value as Channel)}>
              {CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {CHANNEL_LABELS[c]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="partner">Affiliate partner</Label>
            <select id="partner" className={inputClass} value={partner} onChange={(e) => setPartner(e.target.value)}>
              <option value="">None (our own marketing)</option>
              {PARTNERS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <Label htmlFor="body">Copy</Label>
          <textarea id="body" className={cx(inputClass, "font-mono text-[13px] leading-6")} rows={12} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Paste the full copy, including subject lines and fine print." />
        </div>
        <div>
          <Label htmlFor="note">Note to compliance (optional)</Label>
          <input id="note" className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Deadlines, context, or why a flag doesn't apply" />
        </div>
        {error ? <Notice tone="red">{error}</Notice> : null}
        <div className="flex flex-wrap gap-2">
          <button className={result ? buttonClass.secondary : buttonClass.primary} disabled={pending || !body.trim()} onClick={runCheck}>
            {busy === "check" ? "Checking… (a few seconds)" : result ? "Run pre-check again" : "Run pre-check"}
          </button>
          <button className={result ? buttonClass.primary : buttonClass.secondary} disabled={pending || !body.trim() || !title.trim()} onClick={submit}>
            {busy === "submit" ? "Submitting…" : "Submit for review"}
          </button>
        </div>
      </Card>
      <div>
        {result ? (
          <PrecheckResults
            body={body.replace(/\r\n/g, "\n").trim()}
            checkedBody={result.checkedBody}
            findings={result.findings}
            note={result.note}
            onApply={(f) => {
              setBody((b) => applyOne(b.replace(/\r\n/g, "\n").trim(), f));
              setResult((r) => (r ? { ...r, findings: r.findings.filter((x) => x !== f) } : r));
            }}
          />
        ) : (
          <Card className="p-4 text-sm text-zinc-600">
            <p className="font-medium text-zinc-900">Run the pre-check before you submit</p>
            <p className="mt-1">
              It runs the same pattern checks and AI review compliance will see, so you can fix the obvious things now instead of
              waiting a round. Compliance still makes every decision.
            </p>
          </Card>
        )}
      </div>
    </div>
  );
}

export function ReviseForm({
  submissionId,
  currentBody,
  accepted,
  product,
  channel,
  partner,
}: {
  submissionId: number;
  currentBody: string;
  accepted: FindingView[];
  product: Product;
  channel: Channel;
  partner: string | null;
}) {
  const [body, setBody] = useState(currentBody);
  const [note, setNote] = useState("");
  const [result, setResult] = useState<{ findings: DraftFinding[]; note?: string | null; checkedBody: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<"check" | "submit" | null>(null);
  const withFixes = accepted.filter((f) => f.fix);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_440px]">
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Revise and resubmit</h2>
          {withFixes.length ? (
            <button
              className={buttonClass.secondary}
              disabled={body !== currentBody}
              title={body !== currentBody ? "Only available before you edit" : undefined}
              onClick={() =>
                setBody(applyFixes(currentBody, withFixes.map((f) => ({ ruleId: f.ruleId, start: f.start, end: f.end, fix: f.fix! }))))
              }
            >
              Apply compliance&apos;s {withFixes.length} suggested fix{withFixes.length === 1 ? "" : "es"}
            </button>
          ) : null}
        </div>
        <textarea className={cx(inputClass, "font-mono text-[13px] leading-6")} rows={12} value={body} onChange={(e) => setBody(e.target.value)} />
        <div>
          <Label>Note to compliance (optional)</Label>
          <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What you changed" />
        </div>
        {error ? <Notice tone="red">{error}</Notice> : null}
        <div className="flex flex-wrap gap-2">
          <button
            className={buttonClass.secondary}
            disabled={pending}
            onClick={() => {
              setError(null);
              setBusy("check");
              startTransition(async () => {
                const r = await precheck({ product, channel, partner: partner ?? "", body });
                setBusy(null);
                if (r.error) setError(r.error);
                else setResult({ findings: r.findings ?? [], note: r.note, checkedBody: body.replace(/\r\n/g, "\n").trim() });
              });
            }}
          >
            {busy === "check" ? "Checking…" : "Run pre-check"}
          </button>
          <button
            className={buttonClass.primary}
            disabled={pending || body === currentBody}
            onClick={() => {
              setError(null);
              setBusy("submit");
              startTransition(async () => {
                const r = await resubmit(submissionId, { body, note });
                setBusy(null);
                if (r.error) setError(r.error);
              });
            }}
          >
            {busy === "submit" ? "Resubmitting… (runs the checks)" : "Resubmit"}
          </button>
        </div>
      </Card>
      <div>
        {result ? (
          <PrecheckResults
            body={body.replace(/\r\n/g, "\n").trim()}
            checkedBody={result.checkedBody}
            findings={result.findings}
            note={result.note}
            onApply={(f) => {
              setBody((b) => applyOne(b.replace(/\r\n/g, "\n").trim(), f));
              setResult((r) => (r ? { ...r, findings: r.findings.filter((x) => x !== f) } : r));
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
