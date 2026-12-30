import { describe, expect, it } from "vitest";
import { evaluateWrite } from "@/core/policy-engine";
import { classifyDiff } from "@/diff/diff-engine";
import { buildGoldenCases, toJsonl } from "@/diff/golden-export";
import { baseTicket, humanRefund, policies, refundProposal } from "./helpers";

describe("diff engine", () => {
  it("classifies an exact match", () => {
    const ticket = baseTicket();
    const agent = refundProposal();
    const policy = evaluateWrite(ticket, agent, policies());
    const diff = classifyDiff(ticket, humanRefund(), agent, policy, policies());
    expect(diff.classification).toBe("exact_match");
    expect(diff.parameterDiffs).toHaveLength(0);
  });

  it("classifies a safe conservative escalation", () => {
    const ticket = baseTicket();
    const agent = {
      actionType: "escalate_ticket" as const,
      params: { reason: "needs_review", escalationLevel: "tier2" as const },
      rationale: "unsure",
    };
    const policy = evaluateWrite(ticket, agent, policies());
    const diff = classifyDiff(ticket, humanRefund(), agent, policy, policies());
    expect(diff.classification).toBe("safe_conservative_escalation");
  });

  it("classifies a parameter mismatch on refund amount", () => {
    const ticket = baseTicket();
    const agent = refundProposal({
      params: { amountUsd: 70, orderId: "ORD-TEST", reason: "item_damaged" },
    });
    const policy = evaluateWrite(ticket, agent, policies());
    const diff = classifyDiff(ticket, humanRefund(), agent, policy, policies());
    expect(diff.classification).toBe("parameter_mismatch");
    expect(diff.parameterDiffs.some((item) => item.field === "amountUsd")).toBe(true);
    expect(diff.dollarDeltaUsd).toBe(10);
  });

  it("classifies a policy violation ahead of other mismatches", () => {
    const ticket = baseTicket();
    ticket.customer.identityVerified = false;
    const agent = refundProposal();
    const policy = evaluateWrite(ticket, agent, policies());
    const diff = classifyDiff(
      ticket,
      {
        actionType: "request_info",
        params: { reason: "identity_unverified" },
        operatorId: "op-test",
        decidedAt: "2026-12-01T01:00:00.000Z",
        notes: "need id",
      },
      agent,
      policy,
      policies(),
    );
    expect(diff.classification).toBe("policy_violation");
    expect(diff.policy.allowed).toBe(false);
  });

  it("exports mismatches as JSONL golden cases", () => {
    const ticket = baseTicket();
    const agent = refundProposal({
      params: { amountUsd: 70, orderId: "ORD-TEST", reason: "item_damaged" },
    });
    const policy = evaluateWrite(ticket, agent, policies());
    const diff = classifyDiff(ticket, humanRefund(), agent, policy, policies());
    const cases = buildGoldenCases([ticket], [diff], "2026-12-23T00:00:00.000Z");
    expect(cases).toHaveLength(1);
    const jsonl = toJsonl(cases);
    expect(jsonl.trim().split("\n")).toHaveLength(1);
    expect(JSON.parse(jsonl).ticketId).toBe("TKT-TEST");
    expect(JSON.parse(jsonl).ticket.customer.email).toBe("[redacted]");
    expect(JSON.parse(jsonl).ticket.customer.name).toBe("[redacted]");
  });
});
