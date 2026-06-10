import { NextResponse } from "next/server";
import { IngestError } from "@/lib/ingest/boards";
import { addJobSource } from "@/lib/ingest/scan";
import { listSources } from "@/lib/queries";

export async function GET() {
  return NextResponse.json({ sources: await listSources() });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const url = typeof body?.url === "string" ? body.url : "";
  const company = typeof body?.company === "string" ? body.company : undefined;
  if (!url) return NextResponse.json({ error: "url is required" }, { status: 400 });
  try {
    const source = await addJobSource(url, company);
    return NextResponse.json({ source });
  } catch (error) {
    if (error instanceof IngestError) {
      return NextResponse.json({ error: error.message }, { status: 422 });
    }
    throw error;
  }
}
