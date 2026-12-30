import type { EvaluationReport } from "@/types";

const runs = new Map<string, EvaluationReport>();
let latestRunId: string | null = null;

export function cacheEvaluation(report: EvaluationReport): void {
  runs.set(report.runId, report);
  latestRunId = report.runId;
}

export function getCachedEvaluation(runId: string): EvaluationReport | null {
  return runs.get(runId) ?? null;
}

export function getLatestEvaluation(): EvaluationReport | null {
  return latestRunId ? (runs.get(latestRunId) ?? null) : null;
}

export function clearEvaluationCache(): void {
  runs.clear();
  latestRunId = null;
}
