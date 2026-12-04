// Scores the checks against the labeled test ads.
//
//   npm run eval                 pattern checks + AI (calls the Claude API, about $0.50)
//   npm run eval -- --pattern-only
//
// Scoring is per ad, per rule: did the checks raise each rule a careful analyst
// would raise (recall), and was every rule they raised a real problem (precision)?

import "../scripts/env";
import { writeFileSync } from "node:fs";
import { runFixedChecks } from "@/lib/rules/fixed";
import { mergeFindings, type DraftFinding } from "@/lib/findings";
import { CASES, type EvalCase } from "./cases";
import type { RuleId } from "@/lib/rules/catalog";

const patternOnly = process.argv.includes("--pattern-only");
// --tune-only: score just the tuning ads, so the held-out ones stay unseen while
// the prompt is being adjusted.
const tuneOnly = process.argv.includes("--tune-only");

type Scored = {
  c: EvalCase;
  pattern: Set<RuleId>;
  combined: Set<RuleId>;
  aiNote: string;
};

function score(expected: Set<RuleId>, got: Set<RuleId>) {
  let tp = 0;
  for (const r of got) if (expected.has(r)) tp++;
  return { tp, fp: got.size - tp, fn: expected.size - tp };
}

function summarize(rows: Scored[], pick: (s: Scored) => Set<RuleId>) {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let cleanPassed = 0;
  let clean = 0;
  for (const s of rows) {
    const exp = new Set(s.c.expected);
    const r = score(exp, pick(s));
    tp += r.tp;
    fp += r.fp;
    fn += r.fn;
    if (exp.size === 0) {
      clean++;
      if (pick(s).size === 0) cleanPassed++;
    }
  }
  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
  return { tp, fp, fn, precision, recall, cleanPassed, clean };
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

async function main() {
  const reviewAd = patternOnly ? null : (await import("@/lib/ai/review")).reviewWithAi;
  const rows: Scored[] = [];

  for (const c of CASES.filter((x) => !tuneOnly || x.split === "tune")) {
    const input = { body: c.body, product: c.product, channel: c.channel, partner: c.partner ?? null };
    const pattern = runFixedChecks(input);
    let combined: DraftFinding[] = pattern;
    let aiNote = "";
    if (reviewAd) {
      const ai = await reviewAd(input);
      if (ai.status === "ok") {
        combined = mergeFindings(pattern, ai.findings);
        if (ai.dropped) aiNote = `${ai.dropped} AI flag(s) dropped: quote not found`;
      } else {
        aiNote = `AI ${ai.status}: ${ai.error ?? ""}`;
      }
    }
    rows.push({
      c,
      pattern: new Set(pattern.map((f) => f.ruleId)),
      combined: new Set(combined.map((f) => f.ruleId)),
      aiNote,
    });
    process.stdout.write(".");
  }
  process.stdout.write("\n\n");

  const lines: string[] = [];
  const log = (s = "") => {
    lines.push(s);
    console.log(s);
  };

  log(`# Eval results (${new Date().toISOString().slice(0, 10)})`);
  log();
  log(patternOnly ? "Pattern checks only." : "Pattern checks alone vs. pattern checks plus the AI first pass.");
  log();
  log("| Split | Checks | Precision | Recall | Clean ads with no flags |");
  log("|---|---|---|---|---|");
  for (const split of ["tune", "holdout"] as const) {
    const subset = rows.filter((r) => r.c.split === split);
    if (!subset.length) continue;
    const p = summarize(subset, (s) => s.pattern);
    log(`| ${split} (${subset.length}) | Pattern only | ${pct(p.precision)} | ${pct(p.recall)} | ${p.cleanPassed} of ${p.clean} |`);
    if (!patternOnly) {
      const b = summarize(subset, (s) => s.combined);
      log(`| ${split} (${subset.length}) | Pattern + AI | ${pct(b.precision)} | ${pct(b.recall)} | ${b.cleanPassed} of ${b.clean} |`);
    }
  }
  log();
  log("## Per ad");
  log();
  log("| Ad | Split | Expected | Raised | Missed | False alarms | Note |");
  log("|---|---|---|---|---|---|---|");
  for (const s of rows) {
    const got = patternOnly ? s.pattern : s.combined;
    const exp = new Set(s.c.expected);
    const missed = s.c.expected.filter((r) => !got.has(r));
    const extra = [...got].filter((r) => !exp.has(r));
    log(
      `| ${s.c.id} | ${s.c.split} | ${s.c.expected.join(", ") || "(clean)"} | ${[...got].join(", ") || "none"} | ${missed.join(", ") || ""} | ${extra.join(", ") || ""} | ${s.aiNote} |`,
    );
  }

  if (!patternOnly && !tuneOnly) {
    writeFileSync("evals/results.md", `${lines.join("\n")}\n`);
    console.log("\nWrote evals/results.md");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
