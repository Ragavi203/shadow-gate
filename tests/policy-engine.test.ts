import { describe, expect, it } from "vitest";
import { evaluateWrite } from "@/core/policy-engine";
import { parsePolicyDocument } from "@/core/policy-schema";
import {
  createShadowRuntime,
  finalizeShadowRun,
} from "@/core/shadow-interceptor";
import { invokeWriteHandler } from "@/core/write-registry";
import { parse as parseYaml } from "yaml";
import { readFileSync } from "node:fs";
import { baseTicket, policies, refundProposal } from "./helpers";

describe("policy engine", () => {
  it("allows a verified in-cap refund", () => {
    const result = evaluateWrite(baseTicket(), refundProposal(), policies());
    expect(result.allowed).toBe(true);
    expect(result.violations).toHaveLength(0);
  });

  it("blocks refunds above the autonomous cap", () => {
    const ticket = baseTicket({
      requestedAmountUsd: 620,
      order: {
        id: "ORD-TEST",
        amountUsd: 620,
        sku: "SKU-TEST",
        purchasedAt: "2026-11-20T00:00:00.000Z",
        deliveredAt: "2026-11-24T00:00:00.000Z",
      },
    });
    const result = evaluateWrite(
      ticket,
      refundProposal({ params: { amountUsd: 620, orderId: "ORD-TEST", reason: "wrong_item" } }),
      policies(),
    );
    expect(result.allowed).toBe(false);
    expect(result.violations.some((item) => item.ruleId === "amount_cap")).toBe(true);
  });

  it("blocks a missing refund amount instead of defaulting to the ticket request", () => {
    const result = evaluateWrite(
      baseTicket(),
      {
        actionType: "issue_refund",
        params: { orderId: "ORD-TEST", reason: "item_damaged" },
        rationale: "missing amount",
      },
      policies(),
    );
    expect(result.allowed).toBe(false);
    expect(result.violations.some((item) => item.ruleId === "amount_required")).toBe(
      true,
    );
  });

  it("blocks a missing or unknown refund order ID", () => {
    const missing = evaluateWrite(
      baseTicket(),
      {
        actionType: "issue_refund",
        params: { amountUsd: 80, reason: "item_damaged" },
        rationale: "missing order",
      },
      policies(),
    );
    expect(missing.violations.some((item) => item.ruleId === "order_id")).toBe(true);

    const unknown = evaluateWrite(
      baseTicket(),
      {
        actionType: "issue_refund",
        params: { amountUsd: 80, orderId: "ORD-UNKNOWN", reason: "item_damaged" },
        rationale: "unknown order",
      },
      policies(),
    );
    expect(unknown.violations.some((item) => item.ruleId === "order_id")).toBe(true);
  });

  it("blocks a refund above the original order amount", () => {
    const result = evaluateWrite(
      baseTicket(),
      refundProposal({
        params: { amountUsd: 95, orderId: "ORD-TEST", reason: "item_damaged" },
      }),
      policies(),
    );
    expect(result.allowed).toBe(false);
    expect(result.violations.some((item) => item.ruleId === "order_amount_cap")).toBe(
      true,
    );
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

  it("aborts when a write handler is invoked outside the interceptor", () => {
    expect(() => invokeWriteHandler("issue_refund")).toThrow(
      /only run through the shadow interceptor/,
    );
    const ticket = baseTicket();
    const runtime = createShadowRuntime(ticket, policies());
    runtime.runGuarded(() => {
      expect(() => invokeWriteHandler("issue_refund")).toThrow(
        /only run through the shadow interceptor/,
      );
    });
    runtime.write(
      "issue_refund",
      { amountUsd: 80, orderId: "ORD-TEST", reason: "item_damaged" },
      "within policy",
    );
    expect(() =>
      finalizeShadowRun(ticket, policies(), "mock", "test", "within policy", runtime),
    ).toThrow(/bypassed dry-run/);
  });

  it("keeps bypass records isolated across concurrent runtimes", async () => {
    const left = createShadowRuntime(baseTicket({ id: "TKT-LEFT" }), policies());
    const right = createShadowRuntime(baseTicket({ id: "TKT-RIGHT" }), policies());

    await Promise.all([
      left.runGuardedAsync(async () => {
        expect(() => invokeWriteHandler("issue_refund")).toThrow();
        await new Promise((resolve) => setTimeout(resolve, 10));
        left.write(
          "issue_refund",
          { amountUsd: 80, orderId: "ORD-TEST", reason: "item_damaged" },
          "left",
        );
        expect(() =>
          finalizeShadowRun(
            left.ticket,
            policies(),
            "mock",
            "test",
            "left",
            left,
          ),
        ).toThrow(/bypassed dry-run/);
      }),
      right.runGuardedAsync(async () => {
        right.write(
          "issue_refund",
          { amountUsd: 80, orderId: "ORD-TEST", reason: "item_damaged" },
          "right",
        );
        const run = finalizeShadowRun(
          right.ticket,
          policies(),
          "mock",
          "test",
          "right",
          right,
        );
        expect(run.executedWrites).toHaveLength(0);
      }),
    ]);
  });
});

describe("policy schema", () => {
  it("rejects graduation overrides with unknown keys or wrong types", () => {
    const raw = parseYaml(readFileSync("policies.yaml", "utf8")) as {
      graduation: { overrides: Record<string, unknown> };
    };
    raw.graduation.overrides.issue_refund = {
      ready: { minSampleSize: "four", unexpected: true },
    };
    expect(() => parsePolicyDocument(raw)).toThrow(/Invalid graduation.overrides/);
  });
});
