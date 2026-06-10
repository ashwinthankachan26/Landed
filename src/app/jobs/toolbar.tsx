"use client";

import { useActionState, useState, useTransition } from "react";
import {
  addSourceAction,
  evaluateAllPendingAction,
  ingestUrlAction,
  scanSourcesAction,
  type ActionState,
} from "@/app/actions";
import type { JobSource } from "@/db/schema";

const inputClass =
  "rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none";
const buttonClass =
  "rounded-md bg-zinc-800 px-4 py-2 text-sm font-medium text-zinc-100 transition-colors hover:bg-zinc-700 disabled:opacity-50";
const primaryButtonClass =
  "rounded-md bg-amber-400 px-4 py-2 text-sm font-semibold text-zinc-950 transition-colors hover:bg-amber-300 disabled:opacity-50";

export function JobsToolbar({ sources }: { sources: JobSource[] }) {
  const [message, setMessage] = useState<ActionState | null>(null);
  const [scanning, startScan] = useTransition();
  const [evaluating, startEvaluate] = useTransition();

  const [addState, addAction, adding] = useActionState<ActionState, FormData>(addSourceAction, {
    ok: true,
    message: "",
  });
  const [ingestState, ingestAction, ingesting] = useActionState<ActionState, FormData>(ingestUrlAction, {
    ok: true,
    message: "",
  });

  const banner = message ?? (addState.message ? addState : null) ?? (ingestState.message ? ingestState : null);

  return (
    <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-4">
      <div className="flex flex-wrap items-end gap-3">
        <form action={ingestAction} className="flex min-w-0 grow items-end gap-2">
          <div className="min-w-0 grow">
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-zinc-500">
              Evaluate a single job
            </label>
            <input
              name="url"
              placeholder="Paste a job posting URL (Greenhouse, Lever, Ashby, or any page)"
              className={`${inputClass} w-full`}
            />
          </div>
          <button type="submit" disabled={ingesting} className={primaryButtonClass}>
            {ingesting ? "Evaluating…" : "Evaluate"}
          </button>
        </form>
      </div>

      <div className="flex flex-wrap items-end gap-3 border-t border-zinc-800 pt-3">
        <form action={addAction} className="flex min-w-0 grow items-end gap-2">
          <div className="min-w-0 grow">
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-zinc-500">
              Track a company board ({sources.length} tracked)
            </label>
            <input
              name="url"
              placeholder="e.g. https://boards.greenhouse.io/stripe or https://jobs.lever.co/plaid"
              className={`${inputClass} w-full`}
            />
          </div>
          <input name="company" placeholder="Company (optional)" className={`${inputClass} w-36`} />
          <button type="submit" disabled={adding} className={buttonClass}>
            {adding ? "Adding…" : "Add board"}
          </button>
        </form>
        <button
          type="button"
          disabled={scanning || sources.length === 0}
          className={buttonClass}
          onClick={() => startScan(async () => setMessage(await scanSourcesAction()))}
        >
          {scanning ? "Scanning…" : "Scan boards"}
        </button>
        <button
          type="button"
          disabled={evaluating}
          className={buttonClass}
          onClick={() => startEvaluate(async () => setMessage(await evaluateAllPendingAction()))}
          title="Run the fit engine on every job that hasn't been evaluated yet"
        >
          {evaluating ? "Evaluating…" : "Evaluate new"}
        </button>
      </div>

      {sources.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs text-zinc-500">
          {sources.map((source) => (
            <span
              key={source.id}
              className={`rounded-full border px-2 py-0.5 ${
                source.status === "error" ? "border-rose-800 text-rose-400" : "border-zinc-800"
              }`}
              title={source.lastError ?? source.url}
            >
              {source.company} · {source.type}
            </span>
          ))}
        </div>
      )}

      {banner && banner.message && (
        <p
          className={`rounded-md px-3 py-2 text-sm ${
            banner.ok
              ? "border border-emerald-800 bg-emerald-950/40 text-emerald-300"
              : "border border-rose-800 bg-rose-950/40 text-rose-300"
          }`}
        >
          {banner.message}
        </p>
      )}
    </div>
  );
}
