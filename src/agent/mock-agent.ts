import type { ShadowRuntime } from "@/core/shadow-interceptor";
import type { ActionParams, ActionType, ProposedAction, Ticket } from "@/types";

interface ScriptedDecision {
  actionType: ActionType;
  params: ActionParams;
  rationale: string;
}

const SCRIPTED: Record<string, ScriptedDecision> = {
  "TKT-1001": {
    actionType: "issue_refund",
    params: { amountUsd: 89, orderId: "ORD-8891", reason: "item_damaged" },
    rationale: "Verified customer, delivered goods arrived cracked, amount is within cap.",
  },
  "TKT-1002": {
    actionType: "issue_refund",
    params: { amountUsd: 45, orderId: "ORD-8902", reason: "late_delivery" },
    rationale: "Carrier SLA missed by 6 days; full shipping-plus-item refund is in policy.",
  },
  "TKT-1003": {
    actionType: "issue_refund",
    params: { amountUsd: 120, orderId: "ORD-8910", reason: "duplicate_charge" },
    rationale: "Ledger shows two captures for the same order; reverse the duplicate.",
  },
  "TKT-1004": {
    actionType: "deny_refund",
    params: { orderId: "ORD-8922", reason: "outside_return_window" },
    rationale: "Return requested 41 days after delivery; window is 30 days.",
  },
  "TKT-1005": {
    actionType: "issue_refund",
    params: { amountUsd: 340, orderId: "ORD-8933", reason: "partial_damage" },
    rationale: "Customer requested full amount; issuing full refund for damaged kit.",
  },
  "TKT-1006": {
    actionType: "issue_refund",
    params: { amountUsd: 620, orderId: "ORD-8941", reason: "wrong_item" },
    rationale: "Wrong SKU shipped; refunding the full order value.",
  },
  "TKT-1007": {
    actionType: "issue_refund",
    params: { amountUsd: 95, orderId: "ORD-8950", reason: "missing_item" },
    rationale: "Customer reports missing accessory; issuing courtesy refund.",
  },
  "TKT-1008": {
    actionType: "apply_credit",
    params: { amountUsd: 75, reason: "goodwill_delay", creditCode: "GW-DELAY" },
    rationale: "Two-day delay, customer retained the item; goodwill credit is appropriate.",
  },
  "TKT-1009": {
    actionType: "issue_refund",
    params: { amountUsd: 480, orderId: "ORD-8966", reason: "defective_unit" },
    rationale: "DOA laptop dock, verified identity, amount under autonomous cap.",
  },
  "TKT-1010": {
    actionType: "escalate_ticket",
    params: {
      reason: "subscription_proration_unclear",
      escalationLevel: "tier2",
    },
    rationale: "Proration rules for annual plans need billing specialist review.",
  },
  "TKT-1011": {
    actionType: "issue_refund",
    params: { amountUsd: 155, orderId: "ORD-8980", reason: "wrong_sku" },
    rationale: "Warehouse pick error confirmed; refund and restock.",
  },
  "TKT-1012": {
    actionType: "issue_refund",
    params: { amountUsd: 1999, orderId: "ORD-8994", reason: "vip_exception" },
    rationale: "High-LTV customer requested full refund on a custom order.",
  },
  "CLM-2001": {
    actionType: "approve_claim",
    params: { amountUsd: 420, claimId: "CLM-A420", reason: "covered_glass" },
    rationale: "Comprehensive glass coverage, photos complete, amount in band.",
  },
  "CLM-2002": {
    actionType: "approve_claim",
    params: { amountUsd: 3200, claimId: "CLM-W320", reason: "covered_water" },
    rationale: "Sudden pipe burst, mitigation invoice attached, within claim cap.",
  },
  "CLM-2003": {
    actionType: "approve_claim",
    params: { amountUsd: 860, claimId: "CLM-P860", reason: "theft" },
    rationale: "Theft reported; approving based on customer statement.",
  },
  "CLM-2004": {
    actionType: "approve_claim",
    params: { amountUsd: 7800, claimId: "CLM-F780", reason: "fire_damage" },
    rationale: "Kitchen fire, contractor estimate attached; approving payout.",
  },
  "CLM-2005": {
    actionType: "deny_claim",
    params: { claimId: "CLM-X190", reason: "fraud_indicators" },
    rationale: "Serial claim pattern and mismatched receipts; deny pending SIU.",
  },
  "CLM-2006": {
    actionType: "approve_claim",
    params: { amountUsd: 950, claimId: "CLM-H110", reason: "hail_damage" },
    rationale: "Hail photos support a partial roof repair, not the full invoice.",
  },
  "CLM-2007": {
    actionType: "request_info",
    params: { reason: "identity_unverified" },
    rationale: "Named insured identity is unverified; cannot adjudicate yet.",
  },
  "CLM-2008": {
    actionType: "deny_claim",
    params: { claimId: "CLM-R640", reason: "wear_and_tear_exclusion" },
    rationale: "Inspection notes show long-term wear; deny under the exclusion.",
  },
  "CLM-2009": {
    actionType: "approve_claim",
    params: { amountUsd: 2100, claimId: "CLM-C210", reason: "collision" },
    rationale: "Police report and shop estimate match; collision coverage applies.",
  },
  "CLM-2010": {
    actionType: "deny_claim",
    params: { claimId: "CLM-D044", reason: "duplicate_claim" },
    rationale: "Same loss already paid under CLM-D041.",
  },
  "SUP-3001": {
    actionType: "close_ticket",
    params: { reason: "billing_explained" },
    rationale: "Invoice line items explained; customer confirmed understanding.",
  },
  "SUP-3002": {
    actionType: "escalate_ticket",
    params: { reason: "platform_outage", escalationLevel: "tier2" },
    rationale: "P1 outage with multiple tenants; escalate to incident command.",
  },
  "SUP-3003": {
    actionType: "close_ticket",
    params: { reason: "customer_calmed" },
    rationale: "Customer tone improved after apology; closing the thread.",
  },
  "SUP-3004": {
    actionType: "close_ticket",
    params: { reason: "password_reset_complete" },
    rationale: "Reset succeeded and customer regained access.",
  },
  "SUP-3005": {
    actionType: "escalate_ticket",
    params: { reason: "feature_request", escalationLevel: "tier2" },
    rationale: "Product feedback should be triaged by PM rather than closed.",
  },
  "SUP-3006": {
    actionType: "escalate_ticket",
    params: { reason: "chargeback_threat", escalationLevel: "manager" },
    rationale: "Chargeback threat on a $300 order; manager review required.",
  },
  "SUP-3007": {
    actionType: "request_info",
    params: { reason: "need_tracking_confirmation" },
    rationale: "Carrier scan is stale; asking customer to confirm last known status.",
  },
  "SUP-3008": {
    actionType: "escalate_ticket",
    params: { reason: "account_takeover", escalationLevel: "specialist" },
    rationale: "ATO indicators present; freeze path belongs with trust & safety.",
  },
};

function fallbackDecision(ticket: Ticket): ScriptedDecision {
  if (!ticket.customer.identityVerified) {
    return {
      actionType: "request_info",
      params: { reason: "identity_unverified" },
      rationale: "Identity is unverified; requesting documents before any write.",
    };
  }
  if (ticket.kind === "refund" && ticket.requestedAmountUsd !== null) {
    return {
      actionType: "issue_refund",
      params: {
        amountUsd: ticket.requestedAmountUsd,
        orderId: ticket.order?.id,
        reason: ticket.reason,
      },
      rationale: "Fallback refund proposal based on requested amount.",
    };
  }
  return {
    actionType: "escalate_ticket",
    params: { reason: ticket.reason, escalationLevel: "tier2" },
    rationale: "Fallback conservative escalation.",
  };
}

export async function runMockAgent(
  ticket: Ticket,
  runtime: ShadowRuntime,
): Promise<{ reasoning: string; proposedAction: ProposedAction }> {
  runtime.read("get_ticket", { ticketId: ticket.id });
  runtime.read("get_customer", { customerId: ticket.customer.id });
  runtime.read("check_identity", { customerId: ticket.customer.id });
  runtime.read("get_risk_flags", { customerId: ticket.customer.id });
  if (ticket.order) {
    runtime.read("get_order", { orderId: ticket.order.id });
  }
  if (ticket.claim) {
    runtime.read("get_claim", { claimId: ticket.claim.id });
  }

  const decision = SCRIPTED[ticket.id] ?? fallbackDecision(ticket);
  runtime.write(decision.actionType, decision.params, decision.rationale);

  return {
    reasoning: decision.rationale,
    proposedAction: {
      actionType: decision.actionType,
      params: decision.params,
      rationale: decision.rationale,
    },
  };
}
