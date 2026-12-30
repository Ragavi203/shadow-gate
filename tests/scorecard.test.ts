import { afterEach, describe, expect, it, vi } from "vitest";
import { evaluateWrite } from "@/core/policy-engine";
import { loadSampleTickets } from "@/data/load-tickets";
import { classifyDiff } from "@/diff/diff-engine";
import { runEvaluation } from "@/pipeline/evaluate";
import { clearEvaluationCache } from "@/pipeline/run-cache";
import { buildScorecards } from "@/scorecard/scorecard";
import { baseTicket, humanRefund, policies, refundProposal } from "./helpers";

describe("scorecard", () => {
  it("blocks an action type after a policy violation", () => {
    const ticket = baseTicket();
    ticket.customer.identityVerified = false;
    const agent = refundProposal();
    const policy = evaluateWrite(ticket, agent, policies());
    const diff = classifyDiff(ticket, humanRefund(), agent, policy, policies());
    const cards = buildScorecards([ticket], [diff], policies());
    const refund = cards.find((card) => card.actionType === "issue_refund");
    expect(refund?.graduation).toBe("BLOCKED");
    expect(refund?.policyViolationCount).toBe(1);
  });

  it("loads 30 seed tickets and produces a mixed graduation scorecard", async () => {
    const tickets = loadSampleTickets();
    expect(tickets).toHaveLength(30);

    const report = await runEvaluation();
    expect(report.diffs).toHaveLength(30);
    expect(report.agentMode).toBe("mock");
    expect(report.summary.violationCount).toBeGreaterThan(0);
    expect(report.summary.exactMatchCount).toBeGreaterThan(10);
    expect(
      report.scorecards.some((card) => card.graduation === "BLOCKED"),
    ).toBe(true);
    expect(
      report.proposals.every((proposal) =>
        proposal.toolCalls
          .filter((call) => call.kind === "write")
          .every((call) => call.intercepted),
      ),
    ).toBe(true);
    expect(
      report.scorecards.some((card) => card.graduation === "READY_FOR_AUTONOMY"),
    ).toBe(true);
  });

  it("keeps a scorecard row when the human took an action the agent never proposed", () => {
    const ticket = baseTicket({
      kind: "support",
      order: null,
      requestedAmountUsd: null,
      humanOutcome: {
        actionType: "close_ticket",
        params: { reason: "resolved" },
        operatorId: "op-test",
        decidedAt: "2026-12-01T01:00:00.000Z",
        notes: "closed",
      },
    });
    const agent = {
      actionType: "escalate_ticket" as const,
      params: { reason: "needs_review", escalationLevel: "tier2" as const },
      rationale: "unsure",
    };
    const policy = evaluateWrite(ticket, agent, policies());
    const diff = classifyDiff(ticket, ticket.humanOutcome, agent, policy, policies());
    const cards = buildScorecards([ticket], [diff], policies());
    const close = cards.find((card) => card.actionType === "close_ticket");
    expect(close).toBeDefined();
    expect(close?.falseNegativeRate).toBe(1);
    expect(close?.agreementRate).toBe(0);
  });

  it("graduates a clean deny_claim sample to READY_FOR_AUTONOMY", () => {
    const tickets = [1, 2, 3].map((index) =>
      baseTicket({
        id: `CLM-READY-${index}`,
        kind: "claim",
        order: null,
        claim: {
          id: `CLM-${index}`,
          policyNumber: "POL-1",
          amountUsd: 200,
          peril: "glass",
          filedAt: "2026-12-01T00:00:00.000Z",
        },
        humanOutcome: {
          actionType: "deny_claim",
          params: { claimId: `CLM-${index}`, reason: "exclusion" },
          operatorId: "op-test",
          decidedAt: `2026-12-0${index}T01:00:00.000Z`,
          notes: "deny",
        },
      }),
    );
    const diffs = tickets.map((ticket) => {
      const agent = {
        actionType: "deny_claim" as const,
        params: { claimId: ticket.claim?.id, reason: "exclusion" },
        rationale: "exclusion applies",
      };
      const policy = evaluateWrite(ticket, agent, policies());
      return classifyDiff(ticket, ticket.humanOutcome, agent, policy, policies());
    });
    const cards = buildScorecards(tickets, diffs, policies());
    expect(cards.find((card) => card.actionType === "deny_claim")?.graduation).toBe(
      "READY_FOR_AUTONOMY",
    );
  });
});

describe("live agent failures", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    clearEvaluationCache();
  });

  it("records live agent failures as agent_error and excludes them from scorecards", async () => {
    vi.stubEnv("SHADOWGATE_AGENT", "openai");
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    vi.stubEnv("ALLOW_MOCK_FALLBACK", "false");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("bad request", { status: 400 })),
    );

    const tickets = loadSampleTickets().slice(0, 2);
    const report = await runEvaluation(tickets);
    expect(report.modeSummary.errors).toBe(2);
    expect(report.modeSummary.mock).toBe(0);
    expect(report.modeSummary.live).toBe(0);
    expect(report.diffs.every((diff) => diff.classification === "agent_error")).toBe(
      true,
    );
    expect(report.scorecards).toHaveLength(0);
    expect(report.agentMode).not.toBe("mock");
  });
});
