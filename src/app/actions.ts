"use server";

import { desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { evaluateJob } from "@/lib/fit/engine";
import { IngestError } from "@/lib/ingest/boards";
import { ingestJobUrl } from "@/lib/ingest/job-url";
import { addJobSource, scanAllSources } from "@/lib/ingest/scan";

export type ActionState = { ok: boolean; message: string };

function splitList(value: FormDataEntryValue | null): string[] {
  return String(value ?? "")
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export async function saveOnboarding(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const resumeMd = String(formData.get("resume") ?? "").trim();
  if (!name || !email) return { ok: false, message: "Name and email are required." };
  if (resumeMd.length < 200) {
    return { ok: false, message: "Please paste your full resume (it looks too short to evaluate against)." };
  }

  const values = {
    name,
    email,
    location: String(formData.get("location") ?? "").trim() || null,
    graduation: String(formData.get("graduation") ?? "").trim() || null,
    workAuthorization: String(formData.get("workAuthorization") ?? "").trim() || null,
    sponsorship: {
      futureNeeded: formData.get("sponsorshipNeeded") === "on",
      applyIfUnclear: formData.get("applyIfUnclear") === "on",
      rejectExplicitNo: true,
    },
    targetRoles: splitList(formData.get("targetRoles")),
    avoidRoles: splitList(formData.get("avoidRoles")),
    preferredLocations: splitList(formData.get("preferredLocations")),
    experienceYears: Number(formData.get("experienceYears") ?? 0) || 0,
    narrative: String(formData.get("narrative") ?? "").trim() || null,
    dealBreakers: splitList(formData.get("dealBreakers")),
    updatedAt: new Date(),
  };

  const existing = await db.query.profiles.findFirst({ orderBy: desc(schema.profiles.id) });
  let profileId: number;
  if (existing) {
    await db.update(schema.profiles).set(values).where(eq(schema.profiles.id, existing.id));
    profileId = existing.id;
  } else {
    const [created] = await db.insert(schema.profiles).values(values).returning();
    profileId = created.id;
  }

  const existingResume = await db.query.resumes.findFirst({ where: eq(schema.resumes.profileId, profileId) });
  if (existingResume) {
    await db
      .update(schema.resumes)
      .set({ contentMd: resumeMd, updatedAt: new Date() })
      .where(eq(schema.resumes.id, existingResume.id));
  } else {
    await db.insert(schema.resumes).values({ profileId, contentMd: resumeMd, isPrimary: true });
  }

  revalidatePath("/");
  redirect("/jobs");
}

export async function addSourceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const url = String(formData.get("url") ?? "").trim();
  const company = String(formData.get("company") ?? "").trim();
  if (!url) return { ok: false, message: "Paste a board URL." };
  try {
    const source = await addJobSource(url, company || undefined);
    revalidatePath("/jobs");
    return { ok: true, message: `Added ${source.company} (${source.type}).` };
  } catch (error) {
    return { ok: false, message: error instanceof IngestError ? error.message : "Could not add this board." };
  }
}

export async function scanSourcesAction(): Promise<ActionState> {
  const results = await scanAllSources();
  revalidatePath("/jobs");
  const imported = results.reduce((sum, r) => sum + r.imported, 0);
  const closed = results.reduce((sum, r) => sum + r.closed, 0);
  const failures = results.filter((r) => !r.ok);
  const parts = [`${imported} new`, `${closed} closed`];
  if (failures.length) parts.push(`${failures.length} board(s) failed: ${failures.map((f) => f.company).join(", ")}`);
  return { ok: failures.length === 0, message: `Scan finished — ${parts.join(", ")}.` };
}

export async function ingestUrlAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const url = String(formData.get("url") ?? "").trim();
  if (!url) return { ok: false, message: "Paste a job URL." };
  let jobId: number;
  try {
    const job = await ingestJobUrl(url);
    jobId = job.id;
    await evaluateJob(job.id);
  } catch (error) {
    return {
      ok: false,
      message: error instanceof IngestError ? error.message : `Evaluation failed: ${(error as Error).message}`,
    };
  }
  revalidatePath("/jobs");
  redirect(`/jobs/${jobId}`);
}

export async function evaluateJobAction(jobId: number): Promise<ActionState> {
  try {
    await evaluateJob(jobId);
  } catch (error) {
    return { ok: false, message: `Evaluation failed: ${(error as Error).message}` };
  }
  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
  return { ok: true, message: "Evaluation complete." };
}

export async function evaluateAllPendingAction(): Promise<ActionState> {
  const jobs = await db.query.jobs.findMany({ where: eq(schema.jobs.status, "active"), limit: 500 });
  const evaluated = await db.select({ jobId: schema.fitReports.jobId }).from(schema.fitReports);
  const done = new Set(evaluated.map((r) => r.jobId));
  let count = 0;
  let failures = 0;
  for (const job of jobs) {
    if (done.has(job.id)) continue;
    try {
      await evaluateJob(job.id);
      count += 1;
    } catch {
      failures += 1;
    }
  }
  revalidatePath("/jobs");
  return {
    ok: failures === 0,
    message: `Evaluated ${count} job(s)${failures ? `, ${failures} failed` : ""}.`,
  };
}

export async function setApplicationStatusAction(jobId: number, status: string): Promise<ActionState> {
  const validStatuses = ["saved", "applied", "responded", "interview", "offer", "rejected", "discarded"] as const;
  type AppStatus = (typeof validStatuses)[number];
  if (!validStatuses.includes(status as AppStatus)) return { ok: false, message: "Invalid status." };

  const profile = await db.query.profiles.findFirst({ orderBy: desc(schema.profiles.id) });
  if (!profile) return { ok: false, message: "No profile yet." };

  const existing = await db.query.applications.findFirst({ where: eq(schema.applications.jobId, jobId) });
  if (existing) {
    await db
      .update(schema.applications)
      .set({
        status: status as AppStatus,
        appliedAt: status === "applied" && !existing.appliedAt ? new Date() : existing.appliedAt,
        updatedAt: new Date(),
      })
      .where(eq(schema.applications.id, existing.id));
  } else {
    await db.insert(schema.applications).values({
      jobId,
      profileId: profile.id,
      status: status as AppStatus,
      appliedAt: status === "applied" ? new Date() : null,
    });
  }
  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
  return { ok: true, message: `Marked as ${status}.` };
}
