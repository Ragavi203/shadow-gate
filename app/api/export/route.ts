import { NextResponse } from "next/server";
import { ApiGuardError, assertApiAccess } from "@/api/guard";
import { exportGoldenJsonl } from "@/diff/golden-export";
import { getCachedEvaluation } from "@/pipeline/run-cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    assertApiAccess(request);
    const body = (await request.json().catch(() => null)) as
      | { runId?: unknown }
      | null;
    const runId = typeof body?.runId === "string" ? body.runId : null;
    if (!runId) {
      return NextResponse.json(
        { error: "Export requires the runId currently displayed in the dashboard" },
        { status: 400 },
      );
    }

    const report = getCachedEvaluation(runId);
    if (!report) {
      return NextResponse.json(
        { error: `No cached evaluation found for run ${runId}` },
        { status: 404 },
      );
    }

    const exported = exportGoldenJsonl(report);
    return new NextResponse(exported.jsonl, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Content-Disposition": 'attachment; filename="golden-overrides.jsonl"',
        "X-Shadowgate-Export-Count": String(exported.count),
        "X-Shadowgate-Run-Id": report.runId,
      },
    });
  } catch (error) {
    if (error instanceof ApiGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : "Export failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
