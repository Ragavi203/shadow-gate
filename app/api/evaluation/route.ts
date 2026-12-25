import { NextResponse } from "next/server";
import { runEvaluation } from "@/pipeline/evaluate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  try {
    const report = await runEvaluation();
    return NextResponse.json(report);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Evaluation failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
