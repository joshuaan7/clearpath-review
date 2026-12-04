import { createHash } from "node:crypto";
import { count, eq, gt } from "drizzle-orm";
import { MODEL, PROMPT_VERSION, reviewWithAi, type AiResult } from "@/lib/ai/review";
import { db, t } from "@/lib/db";
import { mergeFindings, type DraftFinding } from "@/lib/findings";
import { runFixedChecks, type CheckInput } from "@/lib/rules/fixed";

// Runs both checks on a piece of copy: pattern checks always, the AI pass when it's
// available and under the hourly cap. If the AI is down, the reviewer still gets the
// pattern checks and a banner saying the AI didn't run.

export const AI_CALLS_PER_HOUR = 40;

export type Analysis = {
  findings: DraftFinding[];
  ai: Omit<AiResult, "findings">;
};

// For copy the AI is deliberately not asked about (compliance's own edits).
export const AI_SKIPPED: Analysis["ai"] = { status: "skipped", dropped: 0, model: "", promptVersion: "" };

function cacheKey(input: CheckInput): string {
  return createHash("sha256")
    .update(JSON.stringify([PROMPT_VERSION, MODEL, input.product, input.channel, input.partner, input.body]))
    .digest("hex");
}

async function cachedAi(input: CheckInput): Promise<AiResult> {
  const key = cacheKey(input);
  const hit = await db().select().from(t.analysisCache).where(eq(t.analysisCache.key, key)).limit(1);
  if (hit.length) return hit[0].result as AiResult;

  // Every call counts toward the cap, including failures. (Two requests arriving at
  // the same moment can both pass the check; fine for a spend guard on a demo.)
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const [{ n }] = await db().select({ n: count() }).from(t.aiCalls).where(gt(t.aiCalls.createdAt, hourAgo));
  if (n >= AI_CALLS_PER_HOUR) {
    return {
      status: "limited",
      findings: [],
      dropped: 0,
      error: "Hourly AI limit reached for this demo",
      model: MODEL,
      promptVersion: PROMPT_VERSION,
    };
  }

  await db().insert(t.aiCalls).values({});
  const result = await reviewWithAi(input);
  if (result.status === "ok") {
    await db().insert(t.analysisCache).values({ key, result }).onConflictDoNothing();
  }
  return result;
}

export async function analyze(input: CheckInput): Promise<Analysis> {
  const pattern = runFixedChecks(input);
  const { findings: aiFindings, ...ai } = await cachedAi(input);
  return { findings: mergeFindings(pattern, aiFindings), ai };
}

export function aiNote(ai: Analysis["ai"]): string | null {
  if (ai.status === "skipped") return null;
  if (ai.status === "ok") {
    return ai.dropped ? `${ai.dropped} AI flag(s) discarded: the quote wasn't in the copy, or the rule doesn't apply here` : null;
  }
  if (ai.status === "limited") return "AI review paused (hourly demo limit). Pattern checks only.";
  if (ai.status === "refused") return "The AI declined to review this copy. Pattern checks only.";
  return `AI review unavailable${ai.error ? ` (${ai.error})` : ""}. Pattern checks only.`;
}
