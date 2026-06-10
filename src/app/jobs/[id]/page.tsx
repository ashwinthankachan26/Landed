import Link from "next/link";
import { notFound } from "next/navigation";
import { getJobDetail } from "@/lib/queries";
import { DecisionBadge, ScoreBadge } from "../badges";
import { EvaluateButton, StatusSelect } from "./controls";

export const dynamic = "force-dynamic";

const STRENGTH_STYLES: Record<string, string> = {
  strong: "text-emerald-300",
  partial: "text-amber-300",
  adjacent: "text-sky-300",
  missing: "text-rose-300",
};

const SPONSORSHIP_STYLES: Record<string, string> = {
  supportive: "border-emerald-800 bg-emerald-950/40 text-emerald-300",
  unclear: "border-zinc-700 bg-zinc-900 text-zinc-300",
  risky: "border-amber-800 bg-amber-950/40 text-amber-300",
  hard_block: "border-rose-800 bg-rose-950/40 text-rose-300",
};

export default async function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const jobId = Number(id);
  if (!Number.isInteger(jobId)) notFound();

  const detail = await getJobDetail(jobId);
  if (!detail) notFound();
  const { job, reports, application } = detail;
  const report = reports[0] ?? null;

  return (
    <div className="space-y-8">
      <div>
        <Link href="/jobs" className="text-sm text-zinc-500 hover:text-zinc-300">
          ← All jobs
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{job.title}</h1>
            <p className="mt-1 text-zinc-400">
              {job.company}
              {job.location ? ` · ${job.location}` : ""} ·{" "}
              <a href={job.url} target="_blank" rel="noreferrer" className="text-amber-400 hover:underline">
                original posting ↗
              </a>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <StatusSelect jobId={job.id} current={application?.status ?? ""} />
            <EvaluateButton jobId={job.id} hasReport={Boolean(report)} />
          </div>
        </div>
      </div>

      {report ? (
        <section className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <DecisionBadge decision={report.decision} />
            <ScoreBadge score={report.overallScore} stage={report.stage} />
            <span className="text-xs text-zinc-500">
              {report.stage === "deep" ? `Deep evaluation (${report.model})` : "Pre-filter only — no LLM call"} ·{" "}
              {report.createdAt.toLocaleString()}
            </span>
          </div>

          {report.blockers.length > 0 && (
            <div className="mt-4 rounded-md border border-rose-800 bg-rose-950/40 px-4 py-3">
              <h3 className="text-sm font-semibold text-rose-300">Blockers</h3>
              <ul className="mt-1 list-inside list-disc text-sm text-rose-200">
                {report.blockers.map((blocker, i) => (
                  <li key={i}>{blocker}</li>
                ))}
              </ul>
            </div>
          )}

          {report.sponsorship && (
            <div className={`mt-4 rounded-md border px-4 py-3 ${SPONSORSHIP_STYLES[report.sponsorship.status]}`}>
              <h3 className="text-sm font-semibold">
                Sponsorship: {report.sponsorship.status.replace("_", " ")}
              </h3>
              <p className="mt-1 text-sm opacity-90">{report.sponsorship.reason}</p>
              {report.sponsorship.signals.length > 0 && (
                <p className="mt-1 text-xs opacity-70">Signals: {report.sponsorship.signals.join(" · ")}</p>
              )}
            </div>
          )}

          {report.dimensions && (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Object.entries(report.dimensions).map(([key, value]) => (
                <div key={key} className="rounded-md border border-zinc-800 bg-zinc-950/60 px-3 py-2">
                  <div className="text-xs uppercase tracking-wide text-zinc-500">
                    {key.replace(/Fit$/, " fit")}
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <div className="h-1.5 grow rounded bg-zinc-800">
                      <div
                        className="h-1.5 rounded bg-amber-400"
                        style={{ width: `${Math.round(value * 100)}%` }}
                      />
                    </div>
                    <span className="text-xs tabular-nums text-zinc-400">{Math.round(value * 100)}%</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-4">
            <h3 className="text-sm font-semibold text-zinc-300">Why</h3>
            <ul className="mt-1 list-inside list-disc space-y-1 text-sm text-zinc-400">
              {report.reasons.map((reason, i) => (
                <li key={i}>{reason}</li>
              ))}
            </ul>
          </div>

          {report.evidenceMap && report.evidenceMap.length > 0 && (
            <div className="mt-6">
              <h3 className="text-sm font-semibold text-zinc-300">Requirement-by-requirement evidence</h3>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-zinc-800 text-xs uppercase tracking-wide text-zinc-500">
                      <th className="py-2 pr-4">Requirement</th>
                      <th className="py-2 pr-4">Strength</th>
                      <th className="py-2 pr-4">Your evidence</th>
                      <th className="py-2">Guidance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60 align-top">
                    {report.evidenceMap.map((item, i) => (
                      <tr key={i}>
                        <td className="py-2 pr-4 text-zinc-300">
                          {item.requirement}
                          {item.importance === "core" && (
                            <span className="ml-1.5 rounded bg-zinc-800 px-1 py-0.5 text-[10px] uppercase text-zinc-400">
                              core
                            </span>
                          )}
                        </td>
                        <td className={`py-2 pr-4 font-medium ${STRENGTH_STYLES[item.strength]}`}>{item.strength}</td>
                        <td className="py-2 pr-4 text-zinc-400">
                          {item.evidence.length > 0 ? (
                            <ul className="space-y-1">
                              {item.evidence.map((line, j) => (
                                <li key={j} className="border-l-2 border-zinc-700 pl-2 italic">
                                  {line}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <span className="text-zinc-600">—</span>
                          )}
                        </td>
                        <td className="py-2 text-zinc-400">{item.guidance}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-lg border border-dashed border-zinc-800 px-6 py-10 text-center text-sm text-zinc-500">
          This job hasn&apos;t been evaluated yet.
        </section>
      )}

      <section>
        <h2 className="text-lg font-semibold">Job description</h2>
        <div className="mt-3 whitespace-pre-wrap rounded-lg border border-zinc-800 bg-zinc-900/30 p-5 text-sm leading-relaxed text-zinc-300">
          {job.descriptionMd ?? "No description captured."}
        </div>
      </section>
    </div>
  );
}
