import { Badge, Card, PageTitle } from "@/components/ui";
import { CHANNEL_LABELS, COMPANY, PRODUCT_FACTS, PRODUCT_LABELS } from "@/lib/domain";
import { PROMPT_VERSION, MODEL } from "@/lib/ai/review";
import { RULES, RULE_IDS } from "@/lib/rules/catalog";

const METHOD: Record<string, { label: string; tone: "zinc" | "indigo" | "sky" }> = {
  pattern: { label: "Pattern check", tone: "zinc" },
  both: { label: "Pattern + AI", tone: "indigo" },
  ai: { label: "AI review", tone: "indigo" },
  reviewer: { label: "Reviewer only", tone: "sky" },
};

export default function RulesPage() {
  return (
    <>
      <PageTitle
        title="Rules & product terms"
        subtitle="The rulebook behind every flag, and the product terms ads are checked against. Compliance owns both; marketers can read them. Here they're versioned in code."
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-zinc-200 text-left text-xs text-zinc-500">
              <tr>
                <th className="px-4 py-2 font-medium">Rule</th>
                <th className="px-4 py-2 font-medium">Checked by</th>
                <th className="px-4 py-2 font-medium">Applies to</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {RULE_IDS.map((id) => {
                const r = RULES[id];
                return (
                  <tr key={id} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-medium">{r.title}</p>
                      <p className="mt-0.5 text-zinc-600">{r.guidance}</p>
                      <p className="mt-1 text-xs text-zinc-400">
                        {r.citation} · <span className="font-mono">{id}</span> · {r.severity} severity
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={METHOD[r.method].tone}>{METHOD[r.method].label}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-600">
                      {r.products.length === 3 ? "All products" : r.products.map((p) => PRODUCT_LABELS[p]).join(", ")}
                      {r.channels ? <span className="block">{r.channels.map((c) => CHANNEL_LABELS[c]).join(", ")} only</span> : null}
                      {r.affiliateOnly ? <span className="block">Affiliate content only</span> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
        <div className="space-y-4">
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            ClearPath is fictional, so these product terms, the address and the NMLS number are made up. They&apos;re realistic so the
            checks have something to compare ads against. The citations on the left are real law, except rules marked ClearPath
            policy, which go beyond it.
          </p>
          {(Object.keys(PRODUCT_FACTS) as (keyof typeof PRODUCT_FACTS)[]).map((p) => (
            <Card key={p} className="p-4">
              <h2 className="text-sm font-semibold">{PRODUCT_FACTS[p].name}</h2>
              <ul className="mt-2 space-y-1 text-sm text-zinc-700">
                {PRODUCT_FACTS[p].lines.map((l) => (
                  <li key={l}>· {l}</li>
                ))}
              </ul>
            </Card>
          ))}
          <Card className="p-4 text-sm text-zinc-600">
            <p>
              {COMPANY.legalName}, {COMPANY.address}. {COMPANY.nmls}.
            </p>
            <p className="mt-2 text-xs text-zinc-500">
              AI review: {MODEL}, prompt version {PROMPT_VERSION}. Both are saved on every AI flag.
            </p>
          </Card>
        </div>
      </div>
      <p className="mt-4 text-xs text-zinc-500">
        Citations were checked against the regulations and statutes themselves (docs/research/citations.md in the repo). Where a
        rule goes beyond the law, it says &ldquo;ClearPath policy&rdquo;. Not legal advice.
      </p>
    </>
  );
}
