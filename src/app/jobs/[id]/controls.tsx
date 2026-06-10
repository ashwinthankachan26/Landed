"use client";

import { useState, useTransition } from "react";
import { evaluateJobAction, setApplicationStatusAction } from "@/app/actions";

export function EvaluateButton({ jobId, hasReport }: { jobId: number; hasReport: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await evaluateJobAction(jobId);
            setError(result.ok ? null : result.message);
          })
        }
        className="rounded-md bg-amber-400 px-4 py-2 text-sm font-semibold text-zinc-950 transition-colors hover:bg-amber-300 disabled:opacity-50"
      >
        {pending ? "Evaluating…" : hasReport ? "Re-evaluate" : "Evaluate fit"}
      </button>
      {error && <span className="max-w-xs text-right text-xs text-rose-400">{error}</span>}
    </div>
  );
}

const STATUSES = ["saved", "applied", "responded", "interview", "offer", "rejected", "discarded"];

export function StatusSelect({ jobId, current }: { jobId: number; current: string }) {
  const [pending, startTransition] = useTransition();

  return (
    <select
      defaultValue={current}
      disabled={pending}
      onChange={(event) => {
        const value = event.target.value;
        if (value) startTransition(async () => void (await setApplicationStatusAction(jobId, value)));
      }}
      className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:border-amber-400 focus:outline-none"
    >
      <option value="" disabled>
        Track status…
      </option>
      {STATUSES.map((status) => (
        <option key={status} value={status}>
          {status}
        </option>
      ))}
    </select>
  );
}
