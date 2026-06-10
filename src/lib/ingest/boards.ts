import { z } from "zod";
import { htmlToMarkdown } from "./html";

export type AtsType = "greenhouse" | "lever" | "ashby";

export type IngestedJob = {
  externalId: string;
  company: string;
  title: string;
  location: string | null;
  url: string;
  descriptionMd: string | null;
  postedAt: Date | null;
};

const FETCH_TIMEOUT_MS = 20_000;
const USER_AGENT = "landed/1.0 (job search assistant; respectful scanner)";

export class IngestError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message);
    this.name = "IngestError";
  }
}

/** Identify which ATS a board URL belongs to, and its board token. */
export function parseBoardUrl(rawUrl: string): { type: AtsType; token: string } {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new IngestError(`Not a valid URL: ${rawUrl}`);
  }
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);

  if (host.includes("greenhouse.io")) {
    // https://boards.greenhouse.io/{token} or https://job-boards.greenhouse.io/{token}
    const token = segments[0];
    if (!token) throw new IngestError("Greenhouse URL is missing the board token (e.g. boards.greenhouse.io/acme).");
    return { type: "greenhouse", token };
  }
  if (host.includes("lever.co")) {
    const token = segments[0];
    if (!token) throw new IngestError("Lever URL is missing the company token (e.g. jobs.lever.co/acme).");
    return { type: "lever", token };
  }
  if (host.includes("ashbyhq.com")) {
    const token = segments[0];
    if (!token) throw new IngestError("Ashby URL is missing the company token (e.g. jobs.ashbyhq.com/acme).");
    return { type: "ashby", token };
  }
  throw new IngestError(
    "Unsupported job board. Supported: Greenhouse (boards.greenhouse.io/...), Lever (jobs.lever.co/...), Ashby (jobs.ashbyhq.com/...).",
  );
}

async function fetchJson(url: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    throw new IngestError(`Network error fetching ${url}`, error);
  }
  if (res.status === 404) {
    throw new IngestError("Board not found (404) — check the company token in the URL.");
  }
  if (!res.ok) {
    throw new IngestError(`Board API returned HTTP ${res.status}.`);
  }
  try {
    return await res.json();
  } catch (error) {
    throw new IngestError("Board API did not return valid JSON.", error);
  }
}

// --- Greenhouse ---------------------------------------------------------

const greenhouseSchema = z.object({
  jobs: z.array(
    z.object({
      id: z.coerce.number(),
      title: z.string().min(1),
      absolute_url: z.string().url(),
      location: z.object({ name: z.string() }).nullish(),
      updated_at: z.string().nullish(),
      content: z.string().nullish(),
    }),
  ),
});

async function scanGreenhouse(token: string, company: string): Promise<IngestedJob[]> {
  const payload = await fetchJson(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs?content=true`,
  );
  const parsed = greenhouseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new IngestError("Greenhouse response did not match the expected shape — refusing to import.");
  }
  return parsed.data.jobs.map((job) => ({
    externalId: `greenhouse:${job.id}`,
    company,
    title: job.title.trim(),
    location: job.location?.name?.trim() || null,
    url: job.absolute_url,
    descriptionMd: job.content ? htmlToMarkdown(job.content) : null,
    postedAt: job.updated_at ? new Date(job.updated_at) : null,
  }));
}

// --- Lever --------------------------------------------------------------

const leverSchema = z.array(
  z.object({
    id: z.string().min(1),
    text: z.string().min(1),
    hostedUrl: z.string().url(),
    categories: z
      .object({
        location: z.string().nullish(),
        team: z.string().nullish(),
        commitment: z.string().nullish(),
      })
      .nullish(),
    descriptionPlain: z.string().nullish(),
    lists: z
      .array(z.object({ text: z.string(), content: z.string() }))
      .nullish(),
    createdAt: z.number().nullish(),
  }),
);

async function scanLever(token: string, company: string): Promise<IngestedJob[]> {
  const payload = await fetchJson(`https://api.lever.co/v0/postings/${encodeURIComponent(token)}?mode=json`);
  const parsed = leverSchema.safeParse(payload);
  if (!parsed.success) {
    throw new IngestError("Lever response did not match the expected shape — refusing to import.");
  }
  return parsed.data.map((job) => {
    const listsMd = (job.lists ?? [])
      .map((list) => `## ${list.text}\n${htmlToMarkdown(list.content)}`)
      .join("\n\n");
    const description = [job.descriptionPlain?.trim(), listsMd].filter(Boolean).join("\n\n");
    return {
      externalId: `lever:${job.id}`,
      company,
      title: job.text.trim(),
      location: job.categories?.location?.trim() || null,
      url: job.hostedUrl,
      descriptionMd: description || null,
      postedAt: job.createdAt ? new Date(job.createdAt) : null,
    };
  });
}

// --- Ashby ---------------------------------------------------------------

const ashbySchema = z.object({
  jobs: z.array(
    z.object({
      id: z.string().min(1),
      title: z.string().min(1),
      location: z.string().nullish(),
      jobUrl: z.string().url(),
      descriptionHtml: z.string().nullish(),
      isListed: z.boolean().nullish(),
      publishedAt: z.string().nullish(),
    }),
  ),
});

async function scanAshby(token: string, company: string): Promise<IngestedJob[]> {
  const payload = await fetchJson(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(token)}?includeCompensation=true`,
  );
  const parsed = ashbySchema.safeParse(payload);
  if (!parsed.success) {
    throw new IngestError("Ashby response did not match the expected shape — refusing to import.");
  }
  return parsed.data.jobs
    .filter((job) => job.isListed !== false)
    .map((job) => ({
      externalId: `ashby:${job.id}`,
      company,
      title: job.title.trim(),
      location: job.location?.trim() || null,
      url: job.jobUrl,
      descriptionMd: job.descriptionHtml ? htmlToMarkdown(job.descriptionHtml) : null,
      postedAt: job.publishedAt ? new Date(job.publishedAt) : null,
    }));
}

// --- Entry point ----------------------------------------------------------

export async function scanBoard(type: AtsType, token: string, company: string): Promise<IngestedJob[]> {
  const jobs =
    type === "greenhouse"
      ? await scanGreenhouse(token, company)
      : type === "lever"
        ? await scanLever(token, company)
        : await scanAshby(token, company);

  // Final integrity gate: never let an empty-title or bogus-URL row through.
  return jobs.filter((job) => job.title.length > 0 && job.url.startsWith("http"));
}
