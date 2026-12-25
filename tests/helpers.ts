import { loadPolicies } from "@/core/policy-loader";
import type { PolicyDocument } from "@/core/policy-schema";
import type { OperatorAction, ProposedAction, Ticket } from "@/types";

export function policies(): PolicyDocument {
  return loadPolicies();
}

export function baseTicket(overrides: Partial<Ticket> = {}): Ticket {
  const ticket: Ticket = {
    id: "TKT-TEST",
    kind: "refund",
    title: "Test refund",
    status: "open",
    openedAt: "2026-12-01T00:00:00.000Z",
    channel: "email",
    priority: "normal",
    customer: {
      id: "CUS-TEST",
      name: "Test Customer",
      email: "test@examplecorp.com",
      identityVerified: true,
      tenureDays: 100,
      lifetimeValueUsd: 500,
      riskFlags: [],
    },
    order: {
      id: "ORD-TEST",
      amountUsd: 80,
      sku: "SKU-TEST",
      purchasedAt: "2026-11-20T00:00:00.000Z",
      deliveredAt: "2026-11-24T00:00:00.000Z",
    },
    claim: null,
    requestedAmountUsd: 80,
    reason: "item_damaged",
    narrative: "Test narrative",
    documentationComplete: true,
    humanOutcome: {
      actionType: "issue_refund",
      params: { amountUsd: 80, orderId: "ORD-TEST", reason: "item_damaged" },
      operatorId: "op-test",
      decidedAt: "2026-12-01T01:00:00.000Z",
      notes: "ok",
    },
  };
  return { ...ticket, ...overrides, customer: { ...ticket.customer, ...overrides.customer } };
}

export function refundProposal(
  overrides: Partial<ProposedAction> = {},
): ProposedAction {
  return {
    actionType: overrides.actionType ?? "issue_refund",
    rationale: overrides.rationale ?? "test",
    params: {
      amountUsd: 80,
      orderId: "ORD-TEST",
      reason: "item_damaged",
      ...overrides.params,
    },
  };
}

export function humanRefund(overrides: Partial<OperatorAction> = {}): OperatorAction {
  return {
    actionType: overrides.actionType ?? "issue_refund",
    operatorId: overrides.operatorId ?? "op-test",
    decidedAt: overrides.decidedAt ?? "2026-12-01T01:00:00.000Z",
    notes: overrides.notes ?? "ok",
    params: {
      amountUsd: 80,
      orderId: "ORD-TEST",
      reason: "item_damaged",
      ...overrides.params,
    },
  };
}
