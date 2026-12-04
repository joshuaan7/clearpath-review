import type { Channel, Product } from "@/lib/domain";

// Starting points on the submit form, so trying the tool takes one click.
export const SAMPLES: { label: string; title: string; product: Product; channel: Channel; partner: string; body: string }[] = [
  {
    label: "Personal loan email (has problems)",
    title: "Summer personal loan email",
    product: "personal_loan",
    channel: "email",
    partner: "",
    body: `Subject: Your summer, funded

Get up to $60,000 at rates from 6.99%. Guaranteed approval for homeowners!

Apply now. It won't affect your credit score.

[Apply now]`,
  },
  {
    label: "Credit card social post (has problems)",
    title: "Cash Card grad season post",
    product: "credit_card",
    channel: "social",
    partner: "",
    body: "Zero interest until 2028 on the ClearPath Cash Card! Perfect for college grads just starting out. Offer ends Sunday.",
  },
  {
    label: "Affiliate blog paragraph (has problems)",
    title: "The Frugal Desk card review paragraph",
    product: "credit_card",
    channel: "landing_page",
    partner: "The Frugal Desk (blog)",
    body: "I've tried a lot of cards, and the ClearPath Cash Card is my go-to: 1.5% cash back on everything and no annual fee. Get approved instantly with my link!",
  },
  {
    label: "Mortgage prequal email (clean)",
    title: "Prequal reminder email",
    product: "mortgage",
    channel: "email",
    partner: "",
    body: `Subject: See what you can afford

Prequalify for a home loan in minutes with no impact to your credit score. Prequalification is an estimate, not a loan approval.

[Prequalify now]

ClearPath Financial, Inc. NMLS #9990001. Equal Housing Lender.

Unsubscribe anytime. ClearPath Financial, Inc., 100 Market Street, Suite 400, Denver, CO 80202.`,
  },
];
