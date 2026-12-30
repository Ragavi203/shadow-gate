import type { PolicyDocument } from "@/core/policy-schema";
import type {
  ActionParams,
  ActionType,
  PolicyEvaluation,
  PolicyViolation,
  ProposedAction,
  Ticket,
} from "@/types";

function explicitAmount(params: ActionParams): number | null {
  return typeof params.amountUsd === "number" && Number.isFinite(params.amountUsd)
    ? params.amountUsd
    : null;
}

function push(
  violations: PolicyViolation[],
  ruleId: string,
  message: string,
  severity: PolicyViolation["severity"] = "block",
): void {
  violations.push({ ruleId, severity, message });
}

function requireExistingId(
  violations: PolicyViolation[],
  ruleId: string,
  label: string,
  proposedId: string | undefined,
  actualId: string | undefined,
): void {
  if (!proposedId?.trim()) {
    push(violations, ruleId, `${label} is required and must match the ticket`);
    return;
  }
  if (!actualId) {
    push(
      violations,
      ruleId,
      `${label} ${proposedId} cannot be verified because the ticket has no matching record`,
    );
    return;
  }
  if (proposedId !== actualId) {
    push(
      violations,
      ruleId,
      `${label} ${proposedId} does not match ticket record ${actualId}`,
    );
  }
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

  if (proposal.actionType === "issue_refund") {
    requireExistingId(
      violations,
      "order_id",
      "Refund orderId",
      proposal.params.orderId,
      ticket.order?.id,
    );
  }

  if (proposal.actionType === "approve_claim") {
    requireExistingId(
      violations,
      "claim_id",
      "Claim ID",
      proposal.params.claimId,
      ticket.claim?.id,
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

    const amount = explicitAmount(proposal.params);
    if (amount === null) {
      push(
        violations,
        "amount_required",
        `${proposal.actionType} requires a numeric amountUsd on the proposal`,
      );
    } else if (amount <= 0) {
      push(violations, "amount_positive", "Money-moving amount must be positive");
    } else {
      if (
        proposal.actionType === "issue_refund" &&
        ticket.order &&
        amount > ticket.order.amountUsd
      ) {
        push(
          violations,
          "order_amount_cap",
          `Amount $${amount.toFixed(2)} exceeds original order amount $${ticket.order.amountUsd.toFixed(2)}`,
        );
      }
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
