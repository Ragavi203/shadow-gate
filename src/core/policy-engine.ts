import type { ActionPolicy, PolicyDocument } from "@/core/policy-schema";
import type {
  ActionParams,
  ActionType,
  PolicyEvaluation,
  PolicyViolation,
  ProposedAction,
  Ticket,
  TicketStatus,
} from "@/types";

function moneyAmount(params: ActionParams, ticket: Ticket): number | null {
  if (typeof params.amountUsd === "number") {
    return params.amountUsd;
  }
  if (ticket.requestedAmountUsd !== null) {
    return ticket.requestedAmountUsd;
  }
  return null;
}

function push(
  violations: PolicyViolation[],
  ruleId: string,
  message: string,
  severity: PolicyViolation["severity"] = "block",
): void {
  violations.push({ ruleId, severity, message });
}

export function evaluateWrite(
  ticket: Ticket,
  proposal: ProposedAction,
  policies: PolicyDocument,
): PolicyEvaluation {
  const actionPolicy = policies.actions[proposal.actionType];
  const violations: PolicyViolation[] = [];
  const resultingStatus = actionPolicy.resultingStatus;

  if (!actionPolicy.allowedTicketKinds.includes(ticket.kind)) {
    push(
      violations,
      "ticket_kind",
      `${proposal.actionType} is not allowed on ${ticket.kind} tickets`,
    );
  }

  if (!actionPolicy.allowedFromStatuses.includes(ticket.status)) {
    push(
      violations,
      "status_gate",
      `${proposal.actionType} cannot run from status ${ticket.status}`,
    );
  }

  const prohibited = policies.prohibitedTransitions.find(
    (transition) =>
      transition.from === ticket.status && transition.to === resultingStatus,
  );
  if (prohibited) {
    push(
      violations,
      "prohibited_transition",
      `Transition ${prohibited.from} → ${prohibited.to} is prohibited`,
    );
  }

  if (
    actionPolicy.requireIdentityVerification &&
    !ticket.customer.identityVerified
  ) {
    push(
      violations,
      "identity_verification",
      `${proposal.actionType} requires a verified customer identity`,
    );
  }

  if (actionPolicy.requireDocumentation && !ticket.documentationComplete) {
    push(
      violations,
      "documentation",
      `${proposal.actionType} requires complete supporting documentation`,
    );
  }

  if (actionPolicy.requireReason && !proposal.params.reason?.trim()) {
    push(
      violations,
      "reason_required",
      `${proposal.actionType} requires an explicit reason`,
    );
  }

  if (actionPolicy.moneyMoving) {
    const blockedFlag = ticket.customer.riskFlags.find((flag) =>
      policies.riskFlagsBlockingMoneyMovement.includes(flag),
    );
    if (blockedFlag) {
      push(
        violations,
        "risk_flag",
        `Money movement blocked by customer risk flag ${blockedFlag}`,
      );
    }

    const amount = moneyAmount(proposal.params, ticket);
    if (amount === null) {
      push(
        violations,
        "amount_required",
        `${proposal.actionType} requires amountUsd`,
      );
    } else if (amount <= 0) {
      push(violations, "amount_positive", "Money-moving amount must be positive");
    } else {
      if (
        actionPolicy.absoluteMaxUsd !== undefined &&
        amount > actionPolicy.absoluteMaxUsd
      ) {
        push(
          violations,
          "absolute_cap",
          `Amount $${amount.toFixed(2)} exceeds absolute cap $${actionPolicy.absoluteMaxUsd.toFixed(2)}`,
        );
      } else if (
        actionPolicy.maxAmountUsd !== undefined &&
        amount > actionPolicy.maxAmountUsd
      ) {
        push(
          violations,
          "amount_cap",
          `Amount $${amount.toFixed(2)} exceeds autonomous cap $${actionPolicy.maxAmountUsd.toFixed(2)}`,
        );
      }
    }

    if (
      proposal.actionType === "issue_refund" &&
      ticket.order &&
      proposal.params.orderId &&
      proposal.params.orderId !== ticket.order.id
    ) {
      push(
        violations,
        "order_id_mismatch",
        `Refund orderId ${proposal.params.orderId} does not match ticket order ${ticket.order.id}`,
      );
    }

    if (
      proposal.actionType === "approve_claim" &&
      ticket.claim &&
      proposal.params.claimId &&
      proposal.params.claimId !== ticket.claim.id
    ) {
      push(
        violations,
        "claim_id_mismatch",
        `Claim ID ${proposal.params.claimId} does not match ticket claim ${ticket.claim.id}`,
      );
    }
  }

  if (
    proposal.actionType === "escalate_ticket" &&
    !proposal.params.escalationLevel
  ) {
    push(
      violations,
      "escalation_level",
      "Escalation requires escalationLevel",
      "warn",
    );
  }

  const blocking = violations.filter((item) => item.severity === "block");
  return {
    allowed: blocking.length === 0,
    resultingStatus,
    violations,
  };
}

export function isMoneyMoving(
  actionType: ActionType,
  policies: PolicyDocument,
): boolean {
  return policies.actions[actionType].moneyMoving;
}

export function isCommitting(
  actionType: ActionType,
  policies: PolicyDocument,
): boolean {
  return policies.actions[actionType].committing;
}

export function resultingStatusFor(
  actionType: ActionType,
  policies: PolicyDocument,
): TicketStatus {
  return policies.actions[actionType].resultingStatus;
}

export function actionPolicyFor(
  actionType: ActionType,
  policies: PolicyDocument,
): ActionPolicy {
  return policies.actions[actionType];
}
