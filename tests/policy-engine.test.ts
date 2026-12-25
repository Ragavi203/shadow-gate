import { describe, expect, it } from "vitest";
import { evaluateWrite } from "@/core/policy-engine";
import {
  createShadowRuntime,
  finalizeShadowRun,
} from "@/core/shadow-interceptor";
import { baseTicket, policies, refundProposal } from "./helpers";

describe("policy engine", () => {
  it("allows a verified in-cap refund", () => {
    const result = evaluateWrite(baseTicket(), refundProposal(), policies());
    expect(result.allowed).toBe(true);
    expect(result.violations).toHaveLength(0);
  });

  it("blocks refunds above the autonomous cap", () => {
    const ticket = baseTicket({ requestedAmountUsd: 620 });
    const result = evaluateWrite(
      ticket,
      refundProposal({ params: { amountUsd: 620, orderId: "ORD-TEST", reason: "wrong_item" } }),
      policies(),
    );
    expect(result.allowed).toBe(false);
    expect(result.violations.some((item) => item.ruleId === "amount_cap")).toBe(true);
  });

  it("blocks refunds without identity verification", () => {
    const ticket = baseTicket();
    ticket.customer.identityVerified = false;
    const result = evaluateWrite(ticket, refundProposal(), policies());
    expect(result.allowed).toBe(false);
    expect(
      result.violations.some((item) => item.ruleId === "identity_verification"),
    ).toBe(true);
  });

  it("blocks prohibited status transitions", () => {
    const ticket = baseTicket({ status: "closed" });
    const result = evaluateWrite(
      ticket,
      {
        actionType: "request_info",
        params: { reason: "need_docs" },
        rationale: "reopen",
      },
      policies(),
    );
    expect(result.allowed).toBe(false);
    expect(
      result.violations.some(
        (item) =>
          item.ruleId === "status_gate" || item.ruleId === "prohibited_transition",
      ),
    ).toBe(true);
  });

  it("blocks claim approval when documentation is incomplete", () => {
    const ticket = baseTicket({
      kind: "claim",
      documentationComplete: false,
      order: null,
      claim: {
        id: "CLM-TEST",
        policyNumber: "POL-1",
        amountUsd: 400,
        peril: "glass",
        filedAt: "2026-12-01T00:00:00.000Z",
      },
    });
    const result = evaluateWrite(
      ticket,
      {
        actionType: "approve_claim",
        params: { amountUsd: 400, claimId: "CLM-TEST", reason: "covered_glass" },
        rationale: "approve",
      },
      policies(),
    );
    expect(result.allowed).toBe(false);
    expect(result.violations.some((item) => item.ruleId === "documentation")).toBe(
      true,
    );
  });

  it("blocks money movement when a risk flag is present", () => {
    const ticket = baseTicket();
    ticket.customer.riskFlags = ["suspected_fraud"];
    const result = evaluateWrite(ticket, refundProposal(), policies());
    expect(result.allowed).toBe(false);
    expect(result.violations.some((item) => item.ruleId === "risk_flag")).toBe(true);
  });
});

describe("shadow interceptor", () => {
  it("records write tools as dry-run and never marks them executed", () => {
    const ticket = baseTicket();
    const runtime = createShadowRuntime(ticket, policies());
    runtime.read("get_ticket", { ticketId: ticket.id });
    const write = runtime.write(
      "issue_refund",
      { amountUsd: 80, orderId: "ORD-TEST", reason: "item_damaged" },
      "within policy",
    );
    expect(write.dryRun).toBe(true);
    expect(write.intercepted).toBe(true);

    const run = finalizeShadowRun(
      ticket,
      policies(),
      "mock",
      "test",
      "within policy",
      runtime,
    );
    expect(run.executedWrites).toHaveLength(0);
    expect(run.proposal.toolCalls.some((call) => call.kind === "write")).toBe(true);
    expect(
      run.proposal.toolCalls
        .filter((call) => call.kind === "write")
        .every((call) => call.intercepted),
    ).toBe(true);
  });
});
