import { desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { FitReport, Job } from "@/db/schema";

export type JobWithReport = Job & { report: FitReport | null };

export async function getProfile() {
  return db.query.profiles.findFirst({ orderBy: desc(schema.profiles.id) });
}

export async function getPrimaryResume(profileId: number) {
  return db.query.resumes.findFirst({
    where: eq(schema.resumes.profileId, profileId),
    orderBy: desc(schema.resumes.isPrimary),
  });
}

export async function listSources() {
  return db.query.jobSources.findMany({ orderBy: desc(schema.jobSources.createdAt) });
}

export async function listJobsWithReports(): Promise<JobWithReport[]> {
  const jobs = await db.query.jobs.findMany({
    orderBy: [desc(schema.jobs.lastSeenAt)],
    limit: 500,
  });
  if (jobs.length === 0) return [];

  // Latest report per job in one query.
  const reports = await db
    .select()
    .from(schema.fitReports)
    .where(
      sql`${schema.fitReports.id} IN (
        SELECT MAX(id) FROM fit_reports GROUP BY job_id
      )`,
    );
  const byJob = new Map(reports.map((report) => [report.jobId, report]));
  return jobs.map((job) => ({ ...job, report: byJob.get(job.id) ?? null }));
}

export async function getJobDetail(jobId: number) {
  const job = await db.query.jobs.findFirst({ where: eq(schema.jobs.id, jobId) });
  if (!job) return null;
  const reports = await db.query.fitReports.findMany({
    where: eq(schema.fitReports.jobId, jobId),
    orderBy: desc(schema.fitReports.createdAt),
  });
  const application = await db.query.applications.findFirst({ where: eq(schema.applications.jobId, jobId) });
  return { job, reports, application };
}
