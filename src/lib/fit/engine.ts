import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { FitReport, Job } from "@/db/schema";
import { runPrefilter } from "./prefilter";
import { fitModel, hasApiKey, runDeepEvaluation } from "./deep";

// Orchestrates the two-stage evaluation and persists a fit report.
// prefilter-only reports are clearly marked so the UI can say
// "add an API key for deep evaluation".

export async function evaluateJob(jobId: number): Promise<FitReport> {
  const job = await db.query.jobs.findFirst({ where: eq(schema.jobs.id, jobId) });
  if (!job) throw new Error(`Job ${jobId} not found`);

  const profile = await db.query.profiles.findFirst({ orderBy: desc(schema.profiles.id) });
  if (!profile) throw new Error("No profile configured — complete onboarding first.");

  const resume = await db.query.resumes.findFirst({
    where: eq(schema.resumes.profileId, profile.id),
    orderBy: desc(schema.resumes.isPrimary),
  });

  const prefilter = runPrefilter(job, profile);

  if (prefilter.decision === "skip" || !hasApiKey() || !resume) {
    return savePrefilterReport(job, profile.id, resume?.id ?? null, prefilter);
  }

  const evaluation = await runDeepEvaluation({ job, profile, resume, prefilter });

  const [report] = await db
    .insert(schema.fitReports)
    .values({
      jobId: job.id,
      profileId: profile.id,
      resumeId: resume.id,
      stage: "deep",
      decision: evaluation.decision,
      overallScore: evaluation.overallScore,
      dimensions: evaluation.dimensions,
      sponsorship: evaluation.sponsorship,
      evidenceMap: evaluation.requirements,
      reasons: evaluation.reasons,
      blockers: evaluation.blockers,
      model: fitModel(),
    })
    .returning();
  return report;
}

async function savePrefilterReport(
  job: Job,
  profileId: number,
  resumeId: number | null,
  prefilter: ReturnType<typeof runPrefilter>,
): Promise<FitReport> {
  const decision = prefilter.decision === "skip" ? "skip" : "maybe";
  const reasons = [...prefilter.reasons];
  if (prefilter.decision === "proceed" && !hasApiKey()) {
    reasons.push("Deep evaluation unavailable: no ANTHROPIC_API_KEY configured. Score is a coarse pre-filter estimate.");
  }
  if (prefilter.decision === "proceed" && !resumeId) {
    reasons.push("Deep evaluation needs a resume — add one in onboarding.");
  }

  const [report] = await db
    .insert(schema.fitReports)
    .values({
      jobId: job.id,
      profileId,
      resumeId,
      stage: "prefilter",
      decision,
      overallScore: Number((prefilter.score * 5).toFixed(2)),
      dimensions: null,
      sponsorship: prefilter.sponsorship,
      evidenceMap: null,
      reasons,
      blockers: prefilter.blockers,
      model: null,
    })
    .returning();
  return report;
}

/** Latest report per job, used by the board view. */
export async function latestReportForJob(jobId: number): Promise<FitReport | undefined> {
  return db.query.fitReports.findFirst({
    where: eq(schema.fitReports.jobId, jobId),
    orderBy: desc(schema.fitReports.createdAt),
  });
}
