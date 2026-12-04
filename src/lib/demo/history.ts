import { CHANNELS, PARTNERS, type Channel, type Decision, type DismissReason, type Product, type Risk } from "@/lib/domain";
import { RULES, RULE_IDS, ruleApplies, type RuleId } from "@/lib/rules/catalog";

// Six weeks of made-up past reviews, so the metrics page has something to show.
// The page labels it as demo data. Deterministic (fixed seed) so the numbers don't
// change on every reset.

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// How often reviewers accepted each rule's flags in this made-up history. The
// judgment rules are noisier, which is what the metrics page is meant to surface.
const ACCEPT_RATE: Record<RuleId, number> = {
  APR_LABEL: 0.95,
  CLOSED_END_TRIGGER: 0.9,
  INTRO_RATE: 0.92,
  ACTUAL_TERMS: 0.88,
  PROHIBITED_CLAIM: 0.93,
  CREDIT_IMPACT: 0.72,
  PREQUAL_AS_APPROVAL: 0.9,
  NMLS_ID: 0.97,
  EQUAL_HOUSING: 0.97,
  EMAIL_REQUIREMENTS: 0.9,
  SMS_OPT_OUT: 0.9,
  AFFILIATE_DISCLOSURE: 0.86,
  REVIEW_MANIPULATION: 1,
  MISLEADING_IMPRESSION: 0.52,
  FALSE_URGENCY: 0.64,
  FAIR_LENDING: 0.6,
  GOVERNMENT_AFFILIATION: 0.8,
  OTHER: 1,
};

const MARKETERS = ["Sam Ortiz", "Priya Nair", "Marcus Bell", "Elena Park"];

export type HistoryItem = {
  title: string;
  product: Product;
  channel: Channel;
  partner: string | null;
  submittedBy: string;
  risk: Risk;
  rounds: number;
  decision: Decision;
  createdAt: Date;
  decidedAt: Date;
  findings: {
    ruleId: RuleId;
    source: "rule" | "ai" | "reviewer";
    status: "accepted" | "dismissed";
    dismissReason: DismissReason | null;
  }[];
};

const TITLES: Record<Product, string[]> = {
  personal_loan: ["Debt consolidation email", "Check-your-rate banner", "Home improvement loan post", "Rate drop SMS", "Loan landing page refresh"],
  credit_card: ["Cash Card cash back post", "Balance transfer reminder", "Cash Card welcome email", "Intro APR banner"],
  mortgage: ["Prequal landing page", "Homebuyer webinar invite", "Refinance mailer", "First-time buyer guide"],
};

function pick<T>(r: () => number, list: readonly T[]): T {
  return list[Math.floor(r() * list.length)];
}

export function buildHistory(now: Date, count = 140): HistoryItem[] {
  const r = mulberry32(42);
  const items: HistoryItem[] = [];
  for (let i = 0; i < count; i++) {
    const daysAgo = 4 + (i / count) * 38 + r() * 0.8;
    const created = new Date(now.getTime() - daysAgo * 86_400_000);
    const day = created.getUTCDay();
    if (day === 0) created.setUTCDate(created.getUTCDate() - 2);
    if (day === 6) created.setUTCDate(created.getUTCDate() - 1);
    created.setUTCHours(13 + Math.floor(r() * 8), Math.floor(r() * 60));

    const roll = r();
    const product: Product = roll < 0.5 ? "personal_loan" : roll < 0.8 ? "credit_card" : "mortgage";
    const channel = pick(r, CHANNELS);
    const partner = r() < 0.25 ? pick(r, PARTNERS) : null;
    const roundsRoll = r();
    const rounds = roundsRoll < 0.45 ? 1 : roundsRoll < 0.85 ? 2 : 3;
    const decisionRoll = r();
    const decision: Decision = decisionRoll < 0.05 ? "rejected" : decisionRoll < 0.17 ? "approved_with_edits" : "approved";
    const hours = rounds === 1 ? 8 + r() * 32 : rounds === 2 ? 30 + r() * 60 : 60 + r() * 80;
    const risk: Risk = product === "mortgage" ? "high" : partner || r() < 0.3 ? "medium" : "low";

    const applicable = RULE_IDS.filter((id) => id !== "OTHER" && ruleApplies(RULES[id], product, channel, partner));
    const flagCount = Math.floor(r() * (rounds === 1 ? 3 : 5));
    const findings: HistoryItem["findings"] = [];
    for (let f = 0; f < flagCount; f++) {
      const reviewerAdded = r() < 0.08;
      const ruleId: RuleId = reviewerAdded ? (r() < 0.5 ? "OTHER" : pick(r, applicable)) : pick(r, applicable);
      const method = RULES[ruleId].method;
      const source = reviewerAdded ? "reviewer" : method === "pattern" ? "rule" : method === "ai" ? "ai" : r() < 0.5 ? "rule" : "ai";
      const accepted = reviewerAdded || r() < ACCEPT_RATE[ruleId];
      findings.push({
        ruleId,
        source,
        status: accepted ? "accepted" : "dismissed",
        dismissReason: accepted ? null : pick(r, ["Not applicable", "Disclosure appears elsewhere", "Claim verified", "Other"] as const),
      });
    }

    items.push({
      title: pick(r, TITLES[product]),
      product,
      channel,
      partner,
      submittedBy: pick(r, MARKETERS),
      risk,
      rounds,
      decision,
      createdAt: created,
      decidedAt: new Date(Math.min(created.getTime() + hours * 3_600_000, now.getTime() - 86_400_000)),
      findings,
    });
  }
  return items;
}
