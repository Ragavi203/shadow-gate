import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "../app/api/evaluation/route";
import { POST } from "../app/api/export/route";
import { fetchWithRetry } from "@/agent/http";
import { runLlmAgent } from "@/agent/llm-agent";
import { createShadowRuntime } from "@/core/shadow-interceptor";
import { loadSampleTickets } from "@/data/load-tickets";
import {
  cacheEvaluation,
  clearEvaluationCache,
  getCachedEvaluation,
  getCachedRunCount,
  RUN_CACHE_LIMITS,
} from "@/pipeline/run-cache";
import {
  getEvaluationInvocations,
  resetEvaluationInvocations,
  runEvaluation,
} from "@/pipeline/evaluate";
import { baseTicket, policies } from "./helpers";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearEvaluationCache();
  resetEvaluationInvocations();
});

describe("LLM HTTP reliability", () => {
  it("times out a hung provider request", async () => {
    await expect(
      fetchWithRetry(
        "https://example.test/llm",
        { method: "POST" },
        {
          timeoutMs: 20,
          retries: 0,
          fetchImpl: (_url, init) =>
            new Promise((_, reject) => {
              init?.signal?.addEventListener("abort", () => {
                const error = new Error("aborted");
                error.name = "AbortError";
                reject(error);
              });
            }),
        },
      ),
    ).rejects.toThrow(/timed out/);
  });

  it("retries 429 responses and then succeeds", async () => {
    let calls = 0;
    const response = await fetchWithRetry(
      "https://example.test/llm",
      { method: "POST" },
      {
        retries: 2,
        backoffMs: 1,
        sleep: async () => undefined,
        fetchImpl: async () => {
          calls += 1;
          if (calls === 1) {
            return new Response("slow down", { status: 429 });
          }
          return new Response("ok", { status: 200 });
        },
      },
    );
    expect(calls).toBe(2);
    expect(response.status).toBe(200);
  });

  it("retries a 503 from the live agent path", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls += 1;
        if (calls === 1) {
          return new Response("unavailable", { status: 503 });
        }
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    actionType: "issue_refund",
                    params: {
                      amountUsd: 80,
                      orderId: "ORD-TEST",
                      reason: "item_damaged",
                    },
                    rationale: "ok",
                  }),
                },
              },
            ],
          }),
          { status: 200 },
        );
      }),
    );

    const ticket = baseTicket();
    const runtime = createShadowRuntime(ticket, policies());
    const result = await runLlmAgent(ticket, runtime, "openai", {
      retries: 2,
      backoffMs: 1,
      sleep: async () => undefined,
    });
    expect(calls).toBe(2);
    expect(result.proposedAction.actionType).toBe("issue_refund");
  });
});

describe("API routes", () => {
  it("requires the API token when SHADOWGATE_API_TOKEN is set", async () => {
    vi.stubEnv("SHADOWGATE_API_TOKEN", "secret-token");
    const denied = await GET(new Request("http://localhost:3000/api/evaluation"));
    expect(denied.status).toBe(401);

    const allowed = await GET(
      new Request("http://localhost:3000/api/evaluation", {
        headers: { "x-shadowgate-token": "secret-token" },
      }),
    );
    expect(allowed.status).toBe(200);
  });

  it("exports the displayed run without re-calling the agent", async () => {
    const evaluation = await GET(
      new Request("http://localhost:3000/api/evaluation"),
    );
    const report = (await evaluation.json()) as {
      runId: string;
      tickets: Array<Record<string, unknown>>;
      diffs: Array<{ ticketId: string; classification: string }>;
    };
    expect(report.tickets[0]).not.toHaveProperty("customer");
    expect(JSON.stringify(report)).not.toContain("@examplecorp.com");

    const callsAfterDisplay = getEvaluationInvocations();
    const exported = await POST(
      new Request("http://localhost:3000/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId: report.runId }),
      }),
    );
    expect(exported.status).toBe(200);
    expect(exported.headers.get("X-Shadowgate-Run-Id")).toBe(report.runId);
    expect(getEvaluationInvocations()).toBe(callsAfterDisplay);

    const jsonl = await exported.text();
    const exportedIds = jsonl
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => (JSON.parse(line) as { ticketId: string }).ticketId);
    const displayedOverrides = report.diffs
      .filter((diff) => diff.classification !== "exact_match")
      .map((diff) => diff.ticketId);
    expect(exportedIds).toEqual(displayedOverrides);
    expect(jsonl).not.toContain("@examplecorp.com");
    expect(jsonl).toContain("[redacted]");
  });

  it("evicts cached runs after the size limit", async () => {
    const report = await runEvaluation(loadSampleTickets().slice(0, 1));
    for (let index = 0; index < RUN_CACHE_LIMITS.maxRuns + 2; index += 1) {
      cacheEvaluation({ ...report, runId: `run-${index}` });
    }
    expect(getCachedRunCount()).toBe(RUN_CACHE_LIMITS.maxRuns);
    expect(getCachedEvaluation("run-0")).toBeNull();
    expect(getCachedEvaluation(`run-${RUN_CACHE_LIMITS.maxRuns + 1}`)?.runId).toBe(
      `run-${RUN_CACHE_LIMITS.maxRuns + 1}`,
    );
  });
});

describe("dashboard payload", () => {
  it("loads seed tickets for the evaluation harness", () => {
    expect(loadSampleTickets()).toHaveLength(30);
  });
});
