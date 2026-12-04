// The vocabulary of the review workflow: who submits, what gets reviewed, and the
// product terms every claim is checked against.

export const PRODUCTS = ["personal_loan", "credit_card", "mortgage"] as const;
export type Product = (typeof PRODUCTS)[number];

export const CHANNELS = [
  "email",
  "landing_page",
  "social",
  "display_ad",
  "direct_mail",
  "sms",
  "video_script",
] as const;
export type Channel = (typeof CHANNELS)[number];

export type Severity = "high" | "medium" | "low";
export type Risk = "high" | "medium" | "low";

// in_review: waiting on compliance. changes_requested: waiting on marketing.
// with_legal: compliance asked legal a question. approved / rejected: final.
export type Status = "in_review" | "changes_requested" | "with_legal" | "approved" | "rejected";
export type Decision = "approved" | "approved_with_edits" | "rejected";

export type FindingSource = "rule" | "ai" | "reviewer";
export type FindingStatus = "open" | "accepted" | "dismissed";

export const PRODUCT_LABELS: Record<Product, string> = {
  personal_loan: "Personal loan",
  credit_card: "Credit card",
  mortgage: "Mortgage prequal",
};

export const CHANNEL_LABELS: Record<Channel, string> = {
  email: "Email",
  landing_page: "Landing page",
  social: "Social post",
  display_ad: "Display ad",
  direct_mail: "Direct mail",
  sms: "SMS",
  video_script: "Video / audio script",
};

export const STATUS_LABELS: Record<Status, string> = {
  in_review: "In review",
  changes_requested: "Changes requested",
  with_legal: "With legal",
  approved: "Approved",
  rejected: "Rejected",
};

// Audit trail entries.
export type EventType =
  | "submitted"
  | "resubmitted"
  | "analyzed"
  | "finding_accepted"
  | "finding_dismissed"
  | "finding_reopened"
  | "finding_added"
  | "changes_requested"
  | "approved"
  | "approved_with_edits"
  | "rejected"
  | "escalated"
  | "legal_response";

// The events a reviewer's outcome is recorded as (export, notifications, banners).
export const OUTCOME_EVENTS: EventType[] = ["changes_requested", "approved", "approved_with_edits", "rejected", "escalated", "legal_response"];

export const DISMISS_REASONS = [
  "Not applicable",
  "Disclosure appears elsewhere",
  "Claim verified",
  "Other",
] as const;
export type DismissReason = (typeof DISMISS_REASONS)[number];

// ---------------------------------------------------------------------------
// Personas. The demo has no login: a cookie says who you are.
// Production would use SSO with role-based permissions.
// ---------------------------------------------------------------------------

export type PersonaId = "dana" | "sam";
export type Team = "compliance" | "marketing";

export const PERSONAS: Record<PersonaId, { name: string; team: Team; title: string }> = {
  dana: { name: "Dana Whitfield", team: "compliance", title: "Marketing Compliance Analyst" },
  sam: { name: "Sam Ortiz", team: "marketing", title: "Growth Marketing Manager" },
};

export function homePath(persona: PersonaId): string {
  return persona === "dana" ? "/queue" : "/submissions";
}

// Affiliates are not users. Sam's team brings in their content and tags the partner.
export const PARTNERS = ["MoneyMaven (TikTok creator)", "RateRadar (comparison site)", "The Frugal Desk (blog)"] as const;

// ---------------------------------------------------------------------------
// ClearPath's current product terms (fictional). In production compliance owns
// this table and edits it as rates change; every claim in an ad is checked
// against it.
// ---------------------------------------------------------------------------

export const COMPANY = {
  legalName: "ClearPath Financial, Inc.",
  address: "100 Market Street, Suite 400, Denver, CO 80202",
  nmls: "NMLS #9990001",
};

export const PRODUCT_FACTS = {
  personal_loan: {
    name: "ClearPath Personal Loan",
    aprMin: 7.99,
    aprMax: 35.99,
    amountMin: 2000,
    amountMax: 50000,
    termsMonths: [24, 36, 48, 60],
    lines: [
      "APR: 7.99% to 35.99%, based on credit",
      "Loan amounts: $2,000 to $50,000",
      "Terms: 24, 36, 48 or 60 months",
      "Origination fee: 0% to 8% of the loan amount",
      "Checking your rate is a soft credit inquiry and does not affect your credit score. Applying results in a hard inquiry.",
      "Not everyone is approved. Approval depends on credit, income and other factors.",
      "Funding: as soon as the next business day after approval",
      "Representative example: a $10,000 loan over 36 months at 17.99% APR has 36 monthly payments of $361.48.",
      "No time-limited offers are running.",
    ],
  },
  credit_card: {
    name: "ClearPath Cash Card",
    introApr: 0,
    introMonths: 15,
    goToAprMin: 19.24,
    goToAprMax: 29.99,
    annualFee: 0,
    lines: [
      "Intro APR: 0% on purchases and balance transfers for 15 months",
      "After that: 19.24% to 29.99% variable APR, based on credit",
      "Annual fee: $0",
      "Balance transfer fee: 3% of each transfer (minimum $5)",
      "Rewards: 1.5% cash back on every purchase",
      "Not everyone is approved.",
      "No time-limited offers are running.",
    ],
  },
  mortgage: {
    name: "ClearPath Home Loan prequalification",
    lines: [
      "ClearPath offers prequalification, not preapproval.",
      "Prequalification is an estimate based on information you provide and a soft credit inquiry. It is not a loan approval or a commitment to lend.",
      "Rates change daily; ads should not promise a specific rate.",
      "ClearPath is not a government agency and has no government-backed programs.",
      `Every mortgage ad must show "${COMPANY.nmls}" and "Equal Housing Lender".`,
    ],
  },
} as const;

export const REPRESENTATIVE_EXAMPLE =
  "Example: a $10,000 loan over 36 months at 17.99% APR has 36 monthly payments of $361.48. APRs range from 7.99% to 35.99%.";

export const CARD_PROMO_TEXT =
  "0% intro APR for 15 months on purchases and balance transfers, then 19.24% to 29.99% variable APR";

export function submissionRef(id: number): string {
  return `CP-${1000 + id}`;
}
