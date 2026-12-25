import { NextResponse } from "next/server";
import { exportGoldenCases } from "@/diff/golden-export";
import { runEvaluation } from "@/pipeline/evaluate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(): Promise<NextResponse> {
  try {
    const report = await runEvaluation();
    const exported = exportGoldenCases(report);
    return new NextResponse(exported.jsonl, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Content-Disposition": 'attachment; filename="golden-overrides.jsonl"',
        "X-Shadowgate-Export-Count": String(exported.count),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Export failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
