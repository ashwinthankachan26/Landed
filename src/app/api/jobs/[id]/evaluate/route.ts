import { NextResponse } from "next/server";
import { evaluateJob } from "@/lib/fit/engine";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const jobId = Number(id);
  if (!Number.isInteger(jobId)) return NextResponse.json({ error: "invalid job id" }, { status: 400 });
  try {
    const report = await evaluateJob(jobId);
    return NextResponse.json({ report });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 422 });
  }
}
