import { NextResponse } from "next/server";
import { scanAllSources } from "@/lib/ingest/scan";

export async function POST() {
  const results = await scanAllSources();
  return NextResponse.json({ results });
}
