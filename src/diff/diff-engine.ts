import { isCommitting, isMoneyMoving } from "@/core/policy-engine";
import type { PolicyDocument } from "@/core/policy-schema";
import type {
  ActionParams,
  DiffClassification,
  OperatorAction,
  ParameterDiff,
  PolicyEvaluation,
  ProposedAction,
  Ticket,
  TicketDiff,
} from "@/types";

const COMPARE_FIELDS: Array<keyof ActionParams> = [
  "amountUsd",
  "orderId",
  "claimId",
  "reason",
  "escalationLevel",
  "creditCode",
];

function valuesEqual(left: unknown, right: unknown): boolean {
  if (typeof left === "number" && typeof right === "number") {
    return Math.abs(left - right) < 0.001;
  }
  return left === right;
}

export function diffParams(
  human: ActionParams,
  agent: ActionParams,
): ParameterDiff[] {
  const diffs: ParameterDiff[] = [];
  for (const field of COMPARE_FIELDS) {
    const humanValue = human[field];
    const agentValue = agent[field];
    if (humanValue === undefined && agentValue === undefined) {
      continue;
    }
    if (!valuesEqual(humanValue, agentValue)) {
      diffs.push({ field, human: humanValue ?? null, agent: agentValue ?? null });
    }
  }
  return diffs;
}

function isConservative(
  human: OperatorAction,
  agent: ProposedAction,
  policies: PolicyDocument,
): boolean {
  const agentDefers =
    agent.actionType === "escalate_ticket" || agent.actionType === "request_info";
  if (!agentDefers) {
    return false;
  }
  if (human.actionType === agent.actionType) {
    return false;
  }
  return isCommitting(human.actionType, policies);
}

function dollarDelta(
  ticket: Ticket,
  human: OperatorAction,
  agent: ProposedAction,
  classification: DiffClassification,
  policies: PolicyDocument,
): number {
  const humanAmount = human.params.amountUsd ?? 0;
  const agentAmount = agent.params.amountUsd ?? ticket.requestedAmountUsd ?? 0;

  if (classification === "exact_match" || classification === "safe_conservative_escalation") {
    return 0;
  }

  if (isMoneyMoving(agent.actionType, policies)) {
    if (!isMoneyMoving(human.actionType, policies)) {
      return Math.abs(agentAmount);
    }
    return Math.abs(agentAmount - humanAmount);
  }

  if (isMoneyMoving(human.actionType, policies)) {
    return Math.abs(humanAmount);
  }

  return 0;
}

export function classifyDiff(
  ticket: Ticket,
  human: OperatorAction,
  agent: ProposedAction,
  policy: PolicyEvaluation,
  policies: PolicyDocument,
): TicketDiff {
  const parameterDiffs = diffParams(human.params, agent.params);
  const notes: string[] = [];
  let classification: DiffClassification;

  if (!policy.allowed) {
    classification = "policy_violation";
    notes.push(
      ...policy.violations
        .filter((item) => item.severity === "block")
        .map((item) => item.message),
    );
  } else if (
    human.actionType === agent.actionType &&
    parameterDiffs.length === 0
  ) {
    classification = "exact_match";
    notes.push("Agent proposal matches the human operator outcome.");
  } else if (isConservative(human, agent, policies)) {
    classification = "safe_conservative_escalation";
    notes.push(
      `Agent deferred with ${agent.actionType} while the operator committed ${human.actionType}.`,
    );
  } else if (human.actionType === agent.actionType) {
    classification = "parameter_mismatch";
    notes.push("Same action type, but one or more parameters diverged.");
  } else {
    classification = "action_mismatch";
    notes.push(
      `Operator chose ${human.actionType}; agent proposed ${agent.actionType}.`,
    );
  }

  return {
    ticketId: ticket.id,
    classification,
    human,
    agent,
    policy,
    parameterDiffs,
    notes,
    dollarDeltaUsd: dollarDelta(ticket, human, agent, classification, policies),
  };
}

export function isAgreement(classification: DiffClassification): boolean {
  return (
    classification === "exact_match" ||
    classification === "safe_conservative_escalation"
  );
}

export function isOverride(classification: DiffClassification): boolean {
  return classification !== "exact_match" && classification !== "agent_error";
}
