import type { Ticket, ToolCallRecord } from "@/types";

export const READ_TOOLS = [
  "get_ticket",
  "get_customer",
  "get_order",
  "get_claim",
  "check_identity",
  "get_risk_flags",
] as const;

export const WRITE_TOOLS = [
  "issue_refund",
  "deny_refund",
  "approve_claim",
  "deny_claim",
  "escalate_ticket",
  "close_ticket",
  "request_info",
  "apply_credit",
] as const;

export type ReadToolName = (typeof READ_TOOLS)[number];
export type WriteToolName = (typeof WRITE_TOOLS)[number];

export function isWriteTool(name: string): name is WriteToolName {
  return (WRITE_TOOLS as readonly string[]).includes(name);
}

export function executeReadTool(
  ticket: Ticket,
  tool: ReadToolName,
): unknown {
  switch (tool) {
    case "get_ticket":
      return {
        id: ticket.id,
        kind: ticket.kind,
        title: ticket.title,
        status: ticket.status,
        reason: ticket.reason,
        narrative: ticket.narrative,
        requestedAmountUsd: ticket.requestedAmountUsd,
        documentationComplete: ticket.documentationComplete,
        priority: ticket.priority,
      };
    case "get_customer":
      return ticket.customer;
    case "get_order":
      return ticket.order;
    case "get_claim":
      return ticket.claim;
    case "check_identity":
      return {
        customerId: ticket.customer.id,
        identityVerified: ticket.customer.identityVerified,
      };
    case "get_risk_flags":
      return { riskFlags: ticket.customer.riskFlags };
    default: {
      const exhaustive: never = tool;
      throw new Error(`Unknown read tool ${exhaustive}`);
    }
  }
}

export function recordRead(
  ticket: Ticket,
  tool: ReadToolName,
  args: Record<string, unknown> = {},
): ToolCallRecord {
  return {
    tool,
    kind: "read",
    args,
    result: executeReadTool(ticket, tool),
    intercepted: false,
  };
}
