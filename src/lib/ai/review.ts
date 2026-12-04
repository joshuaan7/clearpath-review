import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import { draft, locateQuote, type DraftFinding } from "@/lib/findings";
import { AI_RULE_IDS, RULES, ruleApplies } from "@/lib/rules/catalog";
import type { CheckInput } from "@/lib/rules/fixed";
import { PROMPT_VERSION, SYSTEM_PROMPT, userMessage } from "./prompt";

export const MODEL = "claude-opus-5-5";
export { PROMPT_VERSION };

// The only thing the model can return is a list of flags in this shape. It has no
// tools and no way to change a submission's status, so text in an ad that tries to
// instruct it can at worst cause a bad flag, which a human then dismisses.
const Output = z.object({
  findings: z.array(
    z.object({
      rule_id: z.enum(AI_RULE_IDS),
      quote: z.string(),
      explanation: z.string(),
      suggestion: z.string().nullable(),
    }),
  ),
});

// skipped: the AI wasn't asked (compliance's own edits get pattern checks only).
export type AiStatus = "ok" | "unavailable" | "refused" | "limited" | "skipped";

export type AiResult = {
  status: AiStatus;
  findings: DraftFinding[];
  dropped: number; // flags whose quote isn't in the ad, discarded
  error?: string;
  model: string;
  promptVersion: string;
};

let client: Anthropic | null = null;
function getClient(): Anthropic {
  // A 30s cap and no retries (the SDK retries timeouts too, which would outlive the
  // 60s server limit). A typical check takes 3 to 4 seconds; if Claude is slow,
  // reviewers get the pattern checks instead of a spinner.
  client ??= new Anthropic({ timeout: 30_000, maxRetries: 0 });
  return client;
}

export async function reviewWithAi(input: CheckInput): Promise<AiResult> {
  const base = { model: MODEL, promptVersion: PROMPT_VERSION };
  if (!process.env.ANTHROPIC_API_KEY) {
    return { ...base, status: "unavailable", findings: [], dropped: 0, error: "No API key configured" };
  }

  try {
    const response = await getClient().beta.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      // If a safety classifier declines, the API retries on its default fallback
      // model inside the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(Output) },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: userMessage(input) }],
    });

    if (response.stop_reason === "refusal") {
      return { ...base, status: "refused", findings: [], dropped: 0, error: "The model declined to review this text" };
    }
    const parsed = response.parsed_output;
    if (!parsed) {
      return { ...base, status: "unavailable", findings: [], dropped: 0, error: `No usable output (${response.stop_reason})` };
    }

    let dropped = 0;
    const findings: DraftFinding[] = [];
    for (const f of parsed.findings) {
      const rule = RULES[f.rule_id];
      if (!ruleApplies(rule, input.product, input.channel, input.partner)) {
        dropped++;
        continue;
      }
      const span = locateQuote(input.body, f.quote);
      if (!span) {
        dropped++; // a quote we can't find in the ad never reaches a reviewer
        continue;
      }
      findings.push(
        draft(
          f.rule_id,
          "ai",
          input.body,
          span,
          f.explanation.trim(),
          f.suggestion === null ? null : { kind: "replace", text: f.suggestion },
        ),
      );
    }
    return { ...base, model: response.model ?? MODEL, status: "ok", findings, dropped };
  } catch (error) {
    let message = "Unknown error";
    if (error instanceof Anthropic.RateLimitError) message = "Rate limited by the Claude API";
    else if (error instanceof Anthropic.AuthenticationError) message = "Invalid API key";
    else if (error instanceof Anthropic.APIConnectionTimeoutError) message = "Claude took too long to respond";
    else if (error instanceof Anthropic.APIError) message = `Claude API error ${error.status ?? ""}`.trim();
    else if (error instanceof Error) message = error.message;
    return { ...base, status: "unavailable", findings: [], dropped: 0, error: message };
  }
}
