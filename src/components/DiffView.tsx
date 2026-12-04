import { diffWordsWithSpace } from "diff";

// Word-level changes between two versions: added text in green, removed struck out.
export function DiffView({ before, after }: { before: string; after: string }) {
  const parts = diffWordsWithSpace(before, after);
  return (
    <div className="whitespace-pre-wrap break-words text-[15px] leading-7 text-zinc-900">
      {parts.map((p, i) =>
        p.added ? (
          <ins key={i} className="rounded-sm bg-emerald-100 text-emerald-900 no-underline">
            {p.value}
          </ins>
        ) : p.removed ? (
          <del key={i} className="rounded-sm bg-red-50 text-red-700/80">
            {p.value}
          </del>
        ) : (
          <span key={i}>{p.value}</span>
        ),
      )}
    </div>
  );
}
