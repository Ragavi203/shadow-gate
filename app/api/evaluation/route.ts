import { NextResponse } from "next/server";
import { ApiGuardError, assertApiAccess } from "@/api/guard";
import { toDashboardReport } from "@/pipeline/dashboard-report";
import { runEvaluation } from "@/pipeline/evaluate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    assertApiAccess(request);
    const report = await runEvaluation();
    return NextResponse.json(toDashboardReport(report));
  } catch (error) {
    if (error instanceof ApiGuardError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : "Evaluation failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
