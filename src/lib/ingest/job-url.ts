import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { htmlToMarkdown, decodeEntities } from "./html";
import { IngestError, scanBoard, type IngestedJob } from "./boards";

const FETCH_TIMEOUT_MS = 20_000;
const USER_AGENT = "landed/1.0 (job search assistant)";
// A real JD is never this short. Below this we assume we fetched a shell page
// or an error page and refuse to evaluate it.
const MIN_DESCRIPTION_CHARS = 400;

const NOT_FOUND_MARKERS = [
  "page not found",
  "job not found",
  "no longer open",
  "no longer available",
  "position has been filled",
  "this job is not available",
  "404",
];

/** Ingest a single pasted job URL into the jobs table. Throws IngestError with a human-readable reason. */
export async function ingestJobUrl(rawUrl: string): Promise<typeof schema.jobs.$inferSelect> {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new IngestError("That doesn't look like a valid URL.");
  }

  const existing = await db.query.jobs.findFirst({ where: eq(schema.jobs.url, url.href) });

  const listing = await fetchSingleJob(url);
  validateListing(listing);

  if (existing) {
    const [updated] = await db
      .update(schema.jobs)
      .set({
        title: listing.title,
        company: listing.company,
        location: listing.location,
        descriptionMd: listing.descriptionMd,
        status: "active",
        lastSeenAt: new Date(),
      })
      .where(eq(schema.jobs.id, existing.id))
      .returning();
    return updated;
  }

  const [inserted] = await db
    .insert(schema.jobs)
    .values({
      externalId: listing.externalId,
      company: listing.company,
      title: listing.title,
      location: listing.location,
      url: url.href,
      descriptionMd: listing.descriptionMd,
      status: "active",
      postedAt: listing.postedAt,
    })
    .returning();
  return inserted;
}

function validateListing(listing: IngestedJob) {
  const description = listing.descriptionMd ?? "";
  const lowerTitle = listing.title.toLowerCase();
  if (NOT_FOUND_MARKERS.some((marker) => lowerTitle.includes(marker))) {
    throw new IngestError(`This posting appears to be closed or missing (title: "${listing.title}").`);
  }
  if (description.length < MIN_DESCRIPTION_CHARS) {
    throw new IngestError(
      `Could not extract a full job description (got ${description.length} chars). ` +
        "The posting may be closed, or the page requires JavaScript. Try pasting the JD text directly.",
    );
  }
}

async function fetchSingleJob(url: URL): Promise<IngestedJob> {
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);

  if (host.includes("greenhouse.io")) {
    const token = segments[0];
    const jobsIdx = segments.indexOf("jobs");
    const jobId = jobsIdx >= 0 ? segments[jobsIdx + 1] : undefined;
    if (token && jobId && /^\d+$/.test(jobId)) {
      return fetchGreenhouseJob(token, jobId, url.href);
    }
  }

  if (host.includes("lever.co")) {
    const [token, jobId] = segments;
    if (token && jobId) return fetchLeverJob(token, jobId);
  }

  if (host.includes("ashbyhq.com")) {
    const [token, jobId] = segments;
    if (token && jobId) {
      // Ashby has no public per-job endpoint; pull the board and match.
      const jobs = await scanBoard("ashby", token, token);
      const match = jobs.find((job) => job.externalId === `ashby:${jobId}` || job.url.includes(jobId));
      if (!match) throw new IngestError("This Ashby posting is not on the company's public board — it may be closed.");
      return match;
    }
  }

  return fetchGenericJobPage(url);
}

const greenhouseJobSchema = z.object({
  id: z.coerce.number(),
  title: z.string().min(1),
  absolute_url: z.string().url(),
  location: z.object({ name: z.string() }).nullish(),
  content: z.string().min(1),
  company_name: z.string().nullish(),
  updated_at: z.string().nullish(),
});

async function fetchGreenhouseJob(token: string, jobId: string, originalUrl: string): Promise<IngestedJob> {
  const res = await safeFetch(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs/${jobId}`,
  );
  if (res.status === 404) throw new IngestError("Greenhouse says this job no longer exists (404). It's likely closed.");
  if (!res.ok) throw new IngestError(`Greenhouse API returned HTTP ${res.status}.`);
  const parsed = greenhouseJobSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new IngestError("Greenhouse returned an unexpected response for this job.");
  const job = parsed.data;
  return {
    externalId: `greenhouse:${job.id}`,
    company: job.company_name?.trim() || token,
    title: job.title.trim(),
    location: job.location?.name?.trim() || null,
    url: job.absolute_url || originalUrl,
    descriptionMd: htmlToMarkdown(decodeEntities(job.content)),
    postedAt: job.updated_at ? new Date(job.updated_at) : null,
  };
}

const leverJobSchema = z.object({
  id: z.string(),
  text: z.string().min(1),
  hostedUrl: z.string().url(),
  categories: z.object({ location: z.string().nullish() }).nullish(),
  description: z.string().nullish(),
  descriptionPlain: z.string().nullish(),
  lists: z.array(z.object({ text: z.string(), content: z.string() })).nullish(),
  createdAt: z.number().nullish(),
});

async function fetchLeverJob(token: string, jobId: string): Promise<IngestedJob> {
  const res = await safeFetch(
    `https://api.lever.co/v0/postings/${encodeURIComponent(token)}/${encodeURIComponent(jobId)}`,
  );
  if (res.status === 404) throw new IngestError("Lever says this job no longer exists (404). It's likely closed.");
  if (!res.ok) throw new IngestError(`Lever API returned HTTP ${res.status}.`);
  const parsed = leverJobSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new IngestError("Lever returned an unexpected response for this job.");
  const job = parsed.data;
  const listsMd = (job.lists ?? []).map((l) => `## ${l.text}\n${htmlToMarkdown(l.content)}`).join("\n\n");
  return {
    externalId: `lever:${job.id}`,
    company: token,
    title: job.text.trim(),
    location: job.categories?.location?.trim() || null,
    url: job.hostedUrl,
    descriptionMd: [job.descriptionPlain?.trim(), listsMd].filter(Boolean).join("\n\n") || null,
    postedAt: job.createdAt ? new Date(job.createdAt) : null,
  };
}

async function fetchGenericJobPage(url: URL): Promise<IngestedJob> {
  const res = await safeFetch(url.href, "text/html");
  if (res.status === 404) throw new IngestError("This page returned 404 — the posting is gone.");
  if (!res.ok) throw new IngestError(`The page returned HTTP ${res.status}.`);
  const html = await res.text();

  const titleMatch =
    html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i) ?? html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1]).trim() : "";
  if (!title) throw new IngestError("Could not find a job title on this page.");

  const body = htmlToMarkdown(html);
  return {
    externalId: null as unknown as string,
    company: url.hostname.replace(/^www\./, "").split(".")[0],
    title,
    location: null,
    url: url.href,
    descriptionMd: body,
    postedAt: null,
  };
}

async function safeFetch(url: string, accept = "application/json"): Promise<Response> {
  try {
    return await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: accept },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    throw new IngestError(`Network error fetching ${url}`, error);
  }
}
