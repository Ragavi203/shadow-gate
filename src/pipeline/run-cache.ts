import type { EvaluationReport } from "@/types";

const MAX_CACHED_RUNS = 8;
const RUN_TTL_MS = 30 * 60 * 1000;

interface CachedRun {
  report: EvaluationReport;
  cachedAt: number;
}

const runs = new Map<string, CachedRun>();
let latestRunId: string | null = null;

function pruneExpired(now = Date.now()): void {
  for (const [runId, entry] of runs) {
    if (now - entry.cachedAt > RUN_TTL_MS) {
      runs.delete(runId);
      if (latestRunId === runId) {
        latestRunId = null;
      }
    }
  }
}

function pruneOverflow(): void {
  while (runs.size > MAX_CACHED_RUNS) {
    const oldest = runs.keys().next().value;
    if (!oldest) {
      break;
    }
    runs.delete(oldest);
    if (latestRunId === oldest) {
      latestRunId = null;
    }
  }
}

export function cacheEvaluation(report: EvaluationReport): void {
  pruneExpired();
  runs.set(report.runId, { report, cachedAt: Date.now() });
  latestRunId = report.runId;
  pruneOverflow();
}

export function getCachedEvaluation(runId: string): EvaluationReport | null {
  pruneExpired();
  return runs.get(runId)?.report ?? null;
}

export function getLatestEvaluation(): EvaluationReport | null {
  pruneExpired();
  return latestRunId ? (runs.get(latestRunId)?.report ?? null) : null;
}

export function getCachedRunCount(): number {
  pruneExpired();
  return runs.size;
}

export function clearEvaluationCache(): void {
  runs.clear();
  latestRunId = null;
}

export const RUN_CACHE_LIMITS = {
  maxRuns: MAX_CACHED_RUNS,
  ttlMs: RUN_TTL_MS,
};
