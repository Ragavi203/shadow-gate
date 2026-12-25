import { describe, expect, it } from "vitest";
import { evaluateWrite } from "@/core/policy-engine";
import { loadSampleTickets } from "@/data/load-tickets";
import { classifyDiff } from "@/diff/diff-engine";
import { runEvaluation } from "@/pipeline/evaluate";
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
  });
});
