// npm run demo:freeze : runs the real AI pass once on every marketing version in the
// demo queue and saves the results to src/lib/demo/ai-fixture.json. The seed reads
// that file, so resetting the demo never calls the API.
import "./env";
import { writeFileSync } from "node:fs";
import { reviewWithAi } from "@/lib/ai/review";
import { DEMO_PIECES } from "@/lib/demo/pieces";
import type { FixtureEntry } from "@/lib/seed";

async function main() {
  const out: Record<string, FixtureEntry> = {};
  for (const piece of DEMO_PIECES) {
    for (let i = 0; i < piece.versions.length; i++) {
      const v = piece.versions[i];
      if (v.author !== "sam") continue;
      const result = await reviewWithAi({
        body: v.body,
        product: piece.product,
        channel: piece.channel,
        partner: piece.partner ?? null,
      });
      if (result.status !== "ok") throw new Error(`${piece.key} v${i + 1}: AI ${result.status} ${result.error ?? ""}`);
      out[`${piece.key}:v${i + 1}`] = {
        model: result.model,
        promptVersion: result.promptVersion,
        findings: result.findings.map((f) => ({
          ruleId: f.ruleId,
          quote: f.quote ?? "",
          explanation: f.explanation,
          suggestion: f.fix ? f.fix.text : null,
        })),
      };
      console.log(`${piece.key} v${i + 1}: ${result.findings.map((f) => f.ruleId).join(", ") || "no AI flags"}`);
    }
  }
  writeFileSync("src/lib/demo/ai-fixture.json", `${JSON.stringify(out, null, 2)}\n`);
  console.log("Wrote src/lib/demo/ai-fixture.json");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
