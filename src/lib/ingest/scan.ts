import { and, eq, inArray, isNull, not } from "drizzle-orm";
import { db, schema } from "@/db";
import { parseBoardUrl, scanBoard, IngestError } from "./boards";

export type ScanResult = {
  sourceId: number;
  company: string;
  ok: boolean;
  imported: number;
  updated: number;
  closed: number;
  error?: string;
};

export async function addJobSource(url: string, company?: string) {
  const { type, token } = parseBoardUrl(url);
  const name = company?.trim() || token;
  const [source] = await db
    .insert(schema.jobSources)
    .values({ type, company: name, url })
    .onConflictDoUpdate({
      target: schema.jobSources.url,
      set: { company: name, status: "active", lastError: null },
    })
    .returning();
  return source;
}

export async function scanAllSources(sourceIds?: number[]): Promise<ScanResult[]> {
  const sources = await db.query.jobSources.findMany({
    where: sourceIds?.length
      ? and(inArray(schema.jobSources.id, sourceIds), not(eq(schema.jobSources.status, "disabled")))
      : not(eq(schema.jobSources.status, "disabled")),
  });

  const results: ScanResult[] = [];
  for (const source of sources) {
    results.push(await scanOneSource(source));
  }
  return results;
}

async function scanOneSource(source: typeof schema.jobSources.$inferSelect): Promise<ScanResult> {
  const base: ScanResult = {
    sourceId: source.id,
    company: source.company,
    ok: false,
    imported: 0,
    updated: 0,
    closed: 0,
  };

  let listings;
  try {
    const { type, token } = parseBoardUrl(source.url);
    listings = await scanBoard(type, token, source.company);
  } catch (error) {
    const message = error instanceof IngestError ? error.message : "Unexpected scan failure.";
    await db
      .update(schema.jobSources)
      .set({ status: "error", lastError: message, lastScannedAt: new Date() })
      .where(eq(schema.jobSources.id, source.id));
    return { ...base, error: message };
  }

  const now = new Date();
  const seenUrls: string[] = [];

  for (const listing of listings) {
    seenUrls.push(listing.url);
    const existing = await db.query.jobs.findFirst({ where: eq(schema.jobs.url, listing.url) });
    if (existing) {
      await db
        .update(schema.jobs)
        .set({
          title: listing.title,
          location: listing.location,
          descriptionMd: listing.descriptionMd ?? existing.descriptionMd,
          status: "active",
          lastSeenAt: now,
        })
        .where(eq(schema.jobs.id, existing.id));
      base.updated += 1;
    } else {
      await db.insert(schema.jobs).values({
        sourceId: source.id,
        externalId: listing.externalId,
        company: listing.company,
        title: listing.title,
        location: listing.location,
        url: listing.url,
        descriptionMd: listing.descriptionMd,
        status: "active",
        postedAt: listing.postedAt,
        firstSeenAt: now,
        lastSeenAt: now,
      });
      base.imported += 1;
    }
  }

  // Jobs from this source that disappeared from the board are closed, not deleted —
  // history and reports stay intact.
  const vanished = await db
    .update(schema.jobs)
    .set({ status: "closed" })
    .where(
      and(
        eq(schema.jobs.sourceId, source.id),
        eq(schema.jobs.status, "active"),
        seenUrls.length ? not(inArray(schema.jobs.url, seenUrls)) : isNull(schema.jobs.externalId),
      ),
    )
    .returning({ id: schema.jobs.id });
  base.closed = vanished.length;

  await db
    .update(schema.jobSources)
    .set({ status: "active", lastError: null, lastScannedAt: now })
    .where(eq(schema.jobSources.id, source.id));

  return { ...base, ok: true };
}
