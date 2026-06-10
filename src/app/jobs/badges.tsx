const DECISION_STYLES: Record<string, string> = {
  apply: "bg-emerald-950/70 text-emerald-300 border-emerald-800",
  maybe: "bg-amber-950/70 text-amber-300 border-amber-800",
  skip: "bg-rose-950/70 text-rose-300 border-rose-800",
};

export function DecisionBadge({ decision }: { decision: string }) {
  return (
    <span
      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${
        DECISION_STYLES[decision] ?? "border-zinc-700 bg-zinc-900 text-zinc-300"
      }`}
    >
      {decision}
    </span>
  );
}

export function ScoreBadge({ score, stage }: { score: number; stage: string }) {
  return (
    <span className="text-sm tabular-nums text-zinc-300" title={stage === "prefilter" ? "Pre-filter estimate (no LLM)" : "Deep evaluation"}>
      {score.toFixed(1)}
      <span className="text-zinc-500">/5</span>
      {stage === "prefilter" && <span className="ml-1 text-[10px] text-zinc-500">est.</span>}
    </span>
  );
}
