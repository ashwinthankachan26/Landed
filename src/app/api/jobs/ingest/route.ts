import { NextResponse } from "next/server";
import { evaluateJob } from "@/lib/fit/engine";
import { IngestError } from "@/lib/ingest/boards";
import { ingestJobUrl } from "@/lib/ingest/job-url";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const url = typeof body?.url === "string" ? body.url : "";
  if (!url) return NextResponse.json({ error: "url is required" }, { status: 400 });
  try {
    const job = await ingestJobUrl(url);
    const report = await evaluateJob(job.id);
    return NextResponse.json({ job, report });
  } catch (error) {
    if (error instanceof IngestError) {
      return NextResponse.json({ error: error.message }, { status: 422 });
    }
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
