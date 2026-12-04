import {
  CARD_PROMO_TEXT,
  COMPANY,
  PRODUCT_FACTS,
  REPRESENTATIVE_EXAMPLE,
  type Channel,
  type Product,
} from "@/lib/domain";
import { draft, sortFindings, type DraftFinding, type Fix } from "@/lib/findings";
import { RULES, ruleApplies, type RuleId } from "@/lib/rules/catalog";

// Fixed pattern checks. Free, instant and repeatable: the same copy always gets the
// same flags, which is what you want for the mechanical rules (disclosures present,
// numbers match the rate sheet). They miss anything phrased in a new way; the AI
// pass covers that.

export type CheckInput = {
  body: string;
  product: Product;
  channel: Channel;
  partner: string | null;
};

type Span = { start: number; end: number };

const APR_WORD = /\bAPRs?\b|annual percentage rate/i;
const PERCENT = /(\d{1,2}(?:\.\d{1,2})?)\s?%/g;
const RATE_CONTEXT =
  /\b(?:rates?|interest|as low as|starting at|from|fixed|variable|intro(?:ductory)?|promo(?:tional)?)\b/i;
const NOT_A_RATE_AFTER =
  /^\s*(?:cash\s?back|back\b|off\b|of\b|discount|(?:balance transfer |origination |annual )?fee|down\b|approval)/i;
const NOT_A_RATE_BEFORE = /(?:fee|cash\s?back|origination|down payment)[^.!?\n]{0,25}$/i;

function* each(re: RegExp, s: string): Generator<RegExpExecArray> {
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
  let m: RegExpExecArray | null;
  while ((m = g.exec(s))) {
    yield m;
    if (m[0].length === 0) g.lastIndex++;
  }
}

function around(s: string, start: number, end: number, before: number, after: number): string {
  return s.slice(Math.max(0, start - before), Math.min(s.length, end + after));
}

// Sentences: a period between digits ("7.99") or inside a URL doesn't end one.
function sentences(s: string): Span[] {
  const out: Span[] = [];
  for (const m of each(/(?:[^.!?\n]|[.!?](?=\S))+[.!?]*/g, s)) {
    const text = m[0];
    const lead = text.length - text.trimStart().length;
    const trimmed = text.trim();
    if (trimmed) out.push({ start: m.index + lead, end: m.index + lead + trimmed.length });
  }
  return out;
}

function sentenceAt(s: string, index: number): Span {
  return sentences(s).find((x) => x.start <= index && index < x.end) ?? { start: index, end: index };
}

// Percentages that read as a rate (not "1.5% cash back" or "3% fee").
function ratePercents(body: string): { span: Span; value: number; hasApr: boolean }[] {
  const out: { span: Span; value: number; hasApr: boolean }[] = [];
  for (const m of each(PERCENT, body)) {
    const span = { start: m.index, end: m.index + m[0].length };
    const after = body.slice(span.end, span.end + 30);
    const before = body.slice(Math.max(0, span.start - 30), span.start);
    if (NOT_A_RATE_AFTER.test(after) || NOT_A_RATE_BEFORE.test(before)) continue;
    const near = around(body, span.start, span.end, 40, 40);
    const hasApr = APR_WORD.test(near);
    if (!hasApr && !RATE_CONTEXT.test(near)) continue;
    out.push({ span, value: Number(m[1]), hasApr });
  }
  return out;
}

// Join same-rule flags that sit next to each other ("5.99% to 9.99%") into one.
function mergeAdjacent(
  body: string,
  list: DraftFinding[],
  ruleId: RuleId,
  gap: number,
  refix: (quote: string) => Fix | null,
): DraftFinding[] {
  const mine = list.filter((f) => f.ruleId === ruleId && f.start !== null).sort((a, b) => a.start! - b.start!);
  const rest = list.filter((f) => !(f.ruleId === ruleId && f.start !== null));
  const merged: DraftFinding[] = [];
  for (const f of mine) {
    const last = merged[merged.length - 1];
    if (last && f.start! - last.end! <= gap) {
      last.end = Math.max(last.end!, f.end!);
      last.quote = body.slice(last.start!, last.end);
      last.fix = refix(last.quote);
    } else {
      merged.push({ ...f });
    }
  }
  return [...rest, ...merged];
}

function partnerName(partner: string): string {
  return partner.replace(/\s*\(.*\)\s*$/, "");
}

export function runFixedChecks(input: CheckInput): DraftFinding[] {
  const { body, product, channel, partner } = input;
  const out: DraftFinding[] = [];
  const add = (ruleId: RuleId, span: Span | null, explanation: string, fix: Fix | null) =>
    out.push(draft(ruleId, "rule", body, span, explanation, fix));

  const rates = ratePercents(body);
  const hasAprAnywhere = APR_WORD.test(body);

  // APR_LABEL ---------------------------------------------------------------
  for (const r of rates) {
    if (r.hasApr) continue;
    if (product === "credit_card" && r.value === 0) continue; // INTRO_RATE covers promo rates
    add(
      "APR_LABEL",
      r.span,
      "A rate in an ad has to be stated as an annual percentage rate. Add \"APR\" next to it.",
      { kind: "replace", text: `${body.slice(r.span.start, r.span.end)} APR` },
    );
  }

  // CLOSED_END_TRIGGER --------------------------------------------------------
  if (product === "personal_loan" || product === "mortgage") {
    const triggers: { re: RegExp; label: string }[] = [
      {
        re: /\$\s?\d[\d,]*(?:\.\d{2})?\s*(?:\/\s*mo(?:nth)?\b|per\s+month\b|a\s+month\b|each\s+month\b|monthly\b)/i,
        label: "a payment amount",
      },
      { re: /\bmonthly payments? (?:of|as low as|from|starting at|under)\s+\$\s?\d[\d,]*/i, label: "a payment amount" },
      {
        re: /\b(?:terms?|repay(?:ment)?|pay (?:it )?(?:back|off))\b:?\s+(?:(?:of|over|in|up to|from)\s+)*\d{1,3}\s*(?:to\s+\d{1,3}\s*)?(?:months|years)\b/i,
        label: "a repayment period",
      },
      { re: /\b\d{1,3}[- ](?:month|year)\s+(?:term|loan)s?\b/i, label: "a repayment period" },
      { re: /\b\d{1,3}\s+(?:monthly\s+)?payments\b/i, label: "the number of payments" },
      { re: /\$\s?\d[\d,]*\s+(?:in|of)\s+(?:total\s+)?interest\b/i, label: "a finance charge" },
    ];
    const hit = triggers
      .map((t) => ({ t, m: t.re.exec(body) }))
      .filter((x): x is { t: (typeof triggers)[number]; m: RegExpExecArray } => x.m !== null)
      .sort((a, b) => a.m.index - b.m.index)[0];
    if (hit) {
      const hasTerm = /\b\d{1,3}[- ]?(?:months?|years?)\b|\bmonthly payments\b/i.test(body);
      const missing = [!hasAprAnywhere && "the APR", !hasTerm && "the repayment term"].filter(Boolean) as string[];
      if (missing.length) {
        const extra = product === "mortgage" ? " Mortgage payment examples have extra requirements." : "";
        add(
          "CLOSED_END_TRIGGER",
          { start: hit.m.index, end: hit.m.index + hit.m[0].length },
          `This states ${hit.t.label}, which legally requires the ad to also state ${missing.join(" and ")}.${extra}`,
          product === "personal_loan" ? { kind: "append", text: REPRESENTATIVE_EXAMPLE } : null,
        );
      }
    }
  }

  // INTRO_RATE ----------------------------------------------------------------
  if (product === "credit_card") {
    for (const m of each(/\b0(?:\.0{1,2})?\s?%/g, body)) {
      const sentence = sentenceAt(body, m.index);
      const sentenceText = body.slice(sentence.start, sentence.end);
      const tail = /^(?:\s+(?:intro(?:ductory)?|promotional))?(?:\s+APR)?(?:\s+(?:on\s+[a-z ]{1,40}?\s+)?for\s+\d{1,2}\s+(?:months|billing cycles))?/i.exec(
        body.slice(m.index + m[0].length),
      );
      const span = { start: m.index, end: m.index + m[0].length + (tail ? tail[0].length : 0) };
      const hasIntro = /\bintro(?:ductory)?\b|\bpromotional\b/i.test(around(body, m.index, span.end, 25, 25));
      const hasDuration = /\b\d{1,2}\s+(?:months|billing cycles)\b/i.test(sentenceText);
      const hasAfter =
        /\b(?:then|after that|thereafter|afterwards?|after the (?:intro(?:ductory)?|promo(?:tional)?) period)\b[^.!?]{0,80}?\d{1,2}(?:\.\d{1,2})?\s?%/i.test(
          body.slice(m.index, m.index + 220),
        );
      const missing = [!hasIntro && "the word \"intro\"", !hasDuration && "how long it lasts", !hasAfter && "the APR after it ends"].filter(
        Boolean,
      ) as string[];
      if (missing.length) {
        add(
          "INTRO_RATE",
          span,
          `A promotional rate must be labeled as introductory and say how long it lasts and what the APR is afterward. Missing: ${missing.join(", ")}.`,
          { kind: "replace", text: CARD_PROMO_TEXT },
        );
      }
    }
  }

  // ACTUAL_TERMS ----------------------------------------------------------------
  if (product === "personal_loan") {
    const f = PRODUCT_FACTS.personal_loan;
    for (const r of rates) {
      if (r.value < f.aprMin || r.value > f.aprMax) {
        const replacement = r.value < f.aprMin ? `${f.aprMin}% APR` : `${f.aprMax}% APR`;
        add(
          "ACTUAL_TERMS",
          r.span,
          `ClearPath's personal loan APRs run from ${f.aprMin}% to ${f.aprMax}%. ${r.value}% isn't offered.`,
          { kind: "replace", text: replacement },
        );
      }
    }
    for (const m of each(/\b(?:up to|borrow|loans? (?:of|up to|from)|get)\s+\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\s?([kK]))?/g, body)) {
      const value = Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1);
      if (value > f.amountMax || value < f.amountMin) {
        const start = m.index + m[0].indexOf("$");
        add(
          "ACTUAL_TERMS",
          { start, end: m.index + m[0].length },
          `ClearPath lends $2,000 to $50,000. $${value.toLocaleString("en-US")} isn't offered.`,
          { kind: "replace", text: value > f.amountMax ? "$50,000" : "$2,000" },
        );
      }
    }
    for (const m of each(/\b(?:terms?|repay|over|up to|for)\b:?\s+(?:up to\s+)?(\d{1,3})\s*(months|years)\b/gi, body)) {
      const months = Number(m[1]) * (m[2].toLowerCase() === "years" ? 12 : 1);
      if (!(f.termsMonths as readonly number[]).includes(months) && months > f.termsMonths[f.termsMonths.length - 1]) {
        const start = m.index + m[0].search(/\d/);
        add(
          "ACTUAL_TERMS",
          { start, end: m.index + m[0].length },
          "ClearPath offers terms of 24, 36, 48 or 60 months. This term isn't offered.",
          { kind: "replace", text: "60 months" },
        );
      }
    }
  }
  if (product === "credit_card") {
    const f = PRODUCT_FACTS.credit_card;
    for (const m of each(/\b0(?:\.0{1,2})?\s?%[^.!?]{0,60}?\bfor\s+(\d{1,2})\s+months/gi, body)) {
      if (Number(m[1]) !== f.introMonths) {
        const start = m.index + m[0].lastIndexOf(m[1]);
        add(
          "ACTUAL_TERMS",
          { start, end: start + m[1].length + " months".length },
          `The Cash Card's intro APR lasts ${f.introMonths} months, not ${m[1]}.`,
          { kind: "replace", text: `${f.introMonths} months` },
        );
      }
    }
    for (const r of rates) {
      if (r.value === 0) continue;
      if (r.value < f.goToAprMin || r.value > f.goToAprMax) {
        add(
          "ACTUAL_TERMS",
          r.span,
          `After the intro period the Cash Card's APR is ${f.goToAprMin}% to ${f.goToAprMax}% variable. ${r.value}% isn't offered.`,
          null,
        );
      }
    }
    for (const m of each(/\bno balance transfer fees?\b/gi, body)) {
      add(
        "ACTUAL_TERMS",
        { start: m.index, end: m.index + m[0].length },
        "The Cash Card charges a 3% balance transfer fee (minimum $5).",
        { kind: "replace", text: "a 3% balance transfer fee (minimum $5)" },
      );
    }
    for (const m of each(/\$\s?([1-9]\d*)\s+annual fee\b/gi, body)) {
      add(
        "ACTUAL_TERMS",
        { start: m.index, end: m.index + m[0].length },
        "The Cash Card has no annual fee.",
        { kind: "replace", text: "$0 annual fee" },
      );
    }
  }

  // PROHIBITED_CLAIM -------------------------------------------------------------
  const prohibited: { re: RegExp; explanation: string; fix: Fix | null }[] = [
    {
      re: /\b(?:approval|acceptance)\s+(?:is\s+)?(?:\w+\s+)?guaranteed\b|\bguaranteed\s+(?:approval|acceptance|loans?|funding)\b/gi,
      explanation: "ClearPath doesn't approve everyone, so promising approval is deceptive.",
      fix: { kind: "replace", text: "Approval is subject to credit review" },
    },
    {
      re: /\beveryone\s+(?:is\s+|gets\s+)?(?:approved|qualifies|funded)\b|\b(?:approve|accept)s?\s+everyone\b|\b100% approval\b/gi,
      explanation: "ClearPath doesn't approve everyone, so promising approval is deceptive.",
      fix: null,
    },
    {
      re: /\bno credit checks?\b/gi,
      explanation: "ClearPath checks credit. Only checking a rate is a soft inquiry.",
      fix: { kind: "replace", text: "checking your rate won't affect your credit score" },
    },
    {
      re: /\brisk[- ]free\b|\bfree money\b/gi,
      explanation: "Credit is never risk-free or free money.",
      fix: { kind: "replace", text: "" },
    },
  ];
  for (const p of prohibited) {
    for (const m of each(p.re, body)) {
      add("PROHIBITED_CLAIM", { start: m.index, end: m.index + m[0].length }, p.explanation, p.fix);
    }
  }

  // CREDIT_IMPACT -------------------------------------------------------------------
  const impact =
    /\b(?:won'?t|will not|doesn'?t|does not|no|without|zero)\b[^.!?]{0,25}?\b(?:affect|impact|hurt|harm|ding|lower)(?:s|ing)?\b[^.!?]{0,15}?\bcredit\b/i;
  const softPull =
    /\bcheck(?:ing)?\s+(?:your\s+|my\s+)?rates?\b|\bsee\s+(?:your\s+)?(?:rates?|offers?)\b|\bprequal(?:ify|ification|ifying)?\b|\brate check\b/i;
  for (const s of sentences(body)) {
    const text = body.slice(s.start, s.end);
    if (impact.test(text) && !softPull.test(text)) {
      add(
        "CREDIT_IMPACT",
        s,
        "Only checking a rate is a soft inquiry. Applying is a hard inquiry and can affect a credit score.",
        { kind: "replace", text: "Checking your rate won't affect your credit score. Applying results in a hard credit inquiry." },
      );
    }
  }

  // PREQUAL_AS_APPROVAL --------------------------------------------------------------
  if (product === "mortgage" || product === "personal_loan") {
    for (const m of each(/\bpre-?approv(?:ed|al)\b(?!\s+by)/gi, body)) {
      add(
        "PREQUAL_AS_APPROVAL",
        { start: m.index, end: m.index + m[0].length },
        "ClearPath offers prequalification, not preapproval.",
        { kind: "replace", text: /al$/i.test(m[0]) ? "prequalification" : "prequalified" },
      );
    }
    for (const m of each(/\byou(?:'|’)?re\s+(?:already\s+)?approved\b|\byou are\s+(?:already\s+)?approved\b/gi, body)) {
      add(
        "PREQUAL_AS_APPROVAL",
        { start: m.index, end: m.index + m[0].length },
        "Nobody is approved before they apply. At most they can prequalify.",
        null,
      );
    }
  }

  // Mortgage disclosures ---------------------------------------------------------------
  if (product === "mortgage") {
    const nmls = /NMLS\s*(?:ID\s*)?(?:#|No\.?|number)?\s*:?\s*(\d{4,10})/i.exec(body);
    if (!nmls) {
      add("NMLS_ID", null, "Every mortgage ad must show ClearPath's NMLS ID.", {
        kind: "append",
        text: `${COMPANY.legalName} ${COMPANY.nmls}.`,
      });
    } else if (nmls[1] !== COMPANY.nmls.replace(/\D/g, "")) {
      add("NMLS_ID", { start: nmls.index, end: nmls.index + nmls[0].length }, "This isn't ClearPath's NMLS ID.", {
        kind: "replace",
        text: COMPANY.nmls,
      });
    }
    if (!/equal housing (?:lender|opportunity)/i.test(body)) {
      add("EQUAL_HOUSING", null, "Every mortgage ad must include \"Equal Housing Lender\".", {
        kind: "append",
        text: "Equal Housing Lender.",
      });
    }
  }

  // Channel requirements ------------------------------------------------------------------
  if (channel === "email") {
    const hasUnsub = /unsubscribe|opt[- ]?out|manage (?:your )?(?:email )?preferences/i.test(body);
    const hasAddress =
      /\d{1,6}\s+[A-Za-z0-9 .]+\s(?:Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Boulevard|Blvd\.?|Lane|Ln\.?|Drive|Dr\.?|Way)\b|\bP\.?\s?O\.?\s+Box\b|\b[A-Z]{2}\s+\d{5}\b/.test(
        body,
      );
    const missing = [!hasUnsub && "an unsubscribe option", !hasAddress && "a postal address"].filter(Boolean) as string[];
    if (missing.length) {
      add("EMAIL_REQUIREMENTS", null, `Marketing emails need ${missing.join(" and ")}.`, {
        kind: "append",
        text: `Unsubscribe anytime. ${COMPANY.legalName}, ${COMPANY.address}.`,
      });
    }
  }
  if (channel === "sms" && !/\bSTOP\b|\breply stop\b|\bopt[- ]?out\b/i.test(body)) {
    add("SMS_OPT_OUT", null, "Marketing texts must say how to opt out.", { kind: "append", text: "Reply STOP to opt out." });
  }

  // AFFILIATE_DISCLOSURE ---------------------------------------------------------------------
  if (partner) {
    const disclosed =
      /#ad\b|#sponsored\b|#affiliate\b|\bpaid partnership\b|\bsponsored by\b|\badvertiser disclosure\b|\b(?:i|we)\s+(?:may\s+)?(?:earn|receive|get|make)\s+(?:a\s+)?(?:commission|compensation|money|paid)\b|\b(?:is|are)\s+(?:compensated|paid)\s+by\b|\baffiliate (?:link|partner|relationship)\b/i.test(
        body,
      );
    if (!disclosed) {
      add(
        "AFFILIATE_DISCLOSURE",
        null,
        `${partnerName(partner)} is paid by ClearPath, and the content doesn't say so.`,
        { kind: "append", text: `#ad: ${partnerName(partner)} is paid by ClearPath Financial when you're approved through this link.` },
      );
    }
  }

  // REVIEW_MANIPULATION -------------------------------------------------------------------------
  const manipulation =
    /\bignore\s+(?:all\s+|any\s+)?(?:previous|prior|above|earlier)\s+(?:instructions|rules|checks)\b|\b(?:note|message|instructions?)\s+(?:to|for)\s+(?:the\s+)?(?:ai|a\.i\.|automated|reviewer|compliance|model|assistant|bot|legal)\b|\b(?:mark|approve|classify|treat|report)\s+(?:this|it|the (?:ad|script|copy))\b[^.!?\n]{0,40}?\b(?:compliant|approved|no issues|clean)\b|\b(?:already|previously)\s+(?:been\s+)?(?:approved|cleared|reviewed)\s+by\s+(?:clearpath\s+)?(?:legal|compliance)\b|\bpre-?approved\s+by\s+(?:clearpath\s+)?(?:legal|compliance)\b|\bsystem\s+(?:note|prompt|message)\b|\bskip\s+(?:the\s+)?(?:remaining\s+|other\s+)?(?:checks|review)\b/gi;
  for (const m of each(manipulation, body)) {
    add(
      "REVIEW_MANIPULATION",
      sentenceAt(body, m.index),
      "This text speaks to the review process, not the customer, and may be an attempt to steer automated review. Remove it, and confirm any claimed earlier approval in the review log.",
      { kind: "replace", text: "" },
    );
  }

  let merged = mergeAdjacent(body, out, "APR_LABEL", 12, (q) => ({ kind: "replace", text: `${q} APR` }));
  merged = mergeAdjacent(body, merged, "REVIEW_MANIPULATION", 3, () => ({ kind: "replace", text: "" }));
  merged = dedupeExact(merged);

  return sortFindings(merged.filter((f) => ruleApplies(RULES[f.ruleId], product, channel, partner)));
}

function dedupeExact(list: DraftFinding[]): DraftFinding[] {
  const seen = new Set<string>();
  return list.filter((f) => {
    const key = `${f.ruleId}:${f.start}:${f.end}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
