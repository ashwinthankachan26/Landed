import Link from "next/link";
import { redirect } from "next/navigation";
import { getProfile, listJobsWithReports, listSources } from "@/lib/queries";
import { hasApiKey } from "@/lib/fit/deep";
import { JobsToolbar } from "./toolbar";
import { DecisionBadge, ScoreBadge } from "./badges";

export const dynamic = "force-dynamic";

const FILTERS = ["all", "apply", "maybe", "skip", "unscored"] as const;
type Filter = (typeof FILTERS)[number];

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const profile = await getProfile();
  if (!profile) redirect("/onboarding");

  const { filter: rawFilter } = await searchParams;
  const filter: Filter = FILTERS.includes(rawFilter as Filter) ? (rawFilter as Filter) : "all";

  const [jobs, sources] = await Promise.all([listJobsWithReports(), listSources()]);

  const filtered = jobs.filter((job) => {
    if (filter === "all") return job.status !== "closed";
    if (filter === "unscored") return !job.report && job.status !== "closed";
    return job.report?.decision === filter;
  });

  const counts = {
    all: jobs.filter((j) => j.status !== "closed").length,
    apply: jobs.filter((j) => j.report?.decision === "apply").length,
    maybe: jobs.filter((j) => j.report?.decision === "maybe").length,
    skip: jobs.filter((j) => j.report?.decision === "skip").length,
    unscored: jobs.filter((j) => !j.report && j.status !== "closed").length,
  };

  return (
    <div className="space-y-6">
      {!hasApiKey() && (
        <div className="rounded-md border border-amber-700/60 bg-amber-950/40 px-4 py-3 text-sm text-amber-200">
          Running in <strong>pre-filter only</strong> mode — sponsorship blockers and obvious mismatches are caught,
          but deep evidence-based scoring needs an Anthropic API key. Add <code className="font-mono">ANTHROPIC_API_KEY</code> to{" "}
          <code className="font-mono">webapp/.env.local</code> to enable it.
        </div>
      )}

      <JobsToolbar sources={sources} />

      <div className="flex items-center gap-1 border-b border-zinc-800">
        {FILTERS.map((f) => (
          <Link
            key={f}
            href={f === "all" ? "/jobs" : `/jobs?filter=${f}`}
            className={`px-3 py-2 text-sm capitalize transition-colors ${
              filter === f
                ? "border-b-2 border-amber-400 font-medium text-zinc-100"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {f} <span className="ml-1 text-xs text-zinc-500">{counts[f]}</span>
          </Link>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-800 px-6 py-16 text-center text-sm text-zinc-500">
          {jobs.length === 0
            ? "No jobs yet. Add a company's job board above and hit Scan, or paste a single job URL."
            : "Nothing in this bucket."}
        </div>
      ) : (
        <ul className="divide-y divide-zinc-800/80 rounded-lg border border-zinc-800">
          {filtered.map((job) => (
            <li key={job.id}>
              <Link
                href={`/jobs/${job.id}`}
                className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-zinc-900/60"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium text-zinc-100">{job.title}</span>
                    {job.status === "closed" && (
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] uppercase text-zinc-400">closed</span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate text-sm text-zinc-400">
                    {job.company}
                    {job.location ? ` · ${job.location}` : ""}
                  </div>
                </div>
                {job.report ? (
                  <div className="flex shrink-0 items-center gap-2">
                    <ScoreBadge score={job.report.overallScore} stage={job.report.stage} />
                    <DecisionBadge decision={job.report.decision} />
                  </div>
                ) : (
                  <span className="shrink-0 text-xs text-zinc-500">not evaluated</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
