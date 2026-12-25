import { evaluateWrite } from "@/core/policy-engine";
import type { PolicyDocument } from "@/core/policy-schema";
import { isWriteTool, recordRead, type ReadToolName } from "@/core/tools";
import type {
  ActionParams,
  ActionType,
  AgentMode,
  AgentProposal,
  PolicyEvaluation,
  ProposedAction,
  Ticket,
  ToolCallRecord,
} from "@/types";
import { ACTION_TYPES } from "@/types";

export interface ShadowRunResult {
  proposal: AgentProposal;
  policy: PolicyEvaluation;
  executedWrites: ToolCallRecord[];
}

export interface ShadowRuntime {
  ticket: Ticket;
  read: (tool: ReadToolName, args?: Record<string, unknown>) => unknown;
  write: (
    actionType: ActionType,
    params: ActionParams,
    rationale: string,
  ) => { dryRun: true; intercepted: true; allowed: boolean };
  snapshot: () => {
    toolCalls: ToolCallRecord[];
    proposedAction: ProposedAction | null;
  };
}

function assertActionType(value: string): ActionType {
  if ((ACTION_TYPES as readonly string[]).includes(value)) {
    return value as ActionType;
  }
  throw new Error(`Unknown write action ${value}`);
}

export function createShadowRuntime(
  ticket: Ticket,
  policies: PolicyDocument,
): ShadowRuntime {
  const toolCalls: ToolCallRecord[] = [];
  let proposedAction: ProposedAction | null = null;

  return {
    ticket,
    read(tool, args = {}) {
      const record = recordRead(ticket, tool, args);
      toolCalls.push(record);
      return record.result;
    },
    write(actionType, params, rationale) {
      const proposal: ProposedAction = { actionType, params, rationale };
      const policy = evaluateWrite(ticket, proposal, policies);
      const record: ToolCallRecord = {
        tool: actionType,
        kind: "write",
        args: { ...params, rationale },
        result: {
          dryRun: true,
          intercepted: true,
          executed: false,
          allowed: policy.allowed,
          violations: policy.violations,
        },
        intercepted: true,
      };
      toolCalls.push(record);
      proposedAction = proposal;
      return { dryRun: true, intercepted: true, allowed: policy.allowed };
    },
    snapshot() {
      return { toolCalls: [...toolCalls], proposedAction };
    },
  };
}

export function interceptWriteCall(
  ticket: Ticket,
  toolName: string,
  args: Record<string, unknown>,
  policies: PolicyDocument,
): ToolCallRecord {
  if (!isWriteTool(toolName)) {
    throw new Error(`Refusing to intercept non-write tool ${toolName}`);
  }
  const actionType = assertActionType(toolName);
  const params: ActionParams = {
    amountUsd: typeof args.amountUsd === "number" ? args.amountUsd : undefined,
    orderId: typeof args.orderId === "string" ? args.orderId : undefined,
    claimId: typeof args.claimId === "string" ? args.claimId : undefined,
    reason: typeof args.reason === "string" ? args.reason : undefined,
    escalationLevel:
      args.escalationLevel === "tier2" ||
      args.escalationLevel === "specialist" ||
      args.escalationLevel === "manager"
        ? args.escalationLevel
        : undefined,
    creditCode: typeof args.creditCode === "string" ? args.creditCode : undefined,
  };
  const rationale =
    typeof args.rationale === "string" ? args.rationale : "No rationale provided";
  const proposal: ProposedAction = { actionType, params, rationale };
  const policy = evaluateWrite(ticket, proposal, policies);
  return {
    tool: toolName,
    kind: "write",
    args,
    result: {
      dryRun: true,
      intercepted: true,
      executed: false,
      allowed: policy.allowed,
      violations: policy.violations,
    },
    intercepted: true,
  };
}

export function finalizeShadowRun(
  ticket: Ticket,
  policies: PolicyDocument,
  agentMode: AgentMode,
  model: string,
  reasoning: string,
  runtime: ShadowRuntime,
): ShadowRunResult {
  const snapshot = runtime.snapshot();
  if (!snapshot.proposedAction) {
    throw new Error(`Agent produced no write proposal for ${ticket.id}`);
  }

  const executedWrites = snapshot.toolCalls.filter(
    (call) => call.kind === "write" && call.intercepted === false,
  );
  if (executedWrites.length > 0) {
    throw new Error("Shadow interceptor executed a live write — aborting");
  }

  const proposal: AgentProposal = {
    ticketId: ticket.id,
    agentMode,
    model,
    reasoning,
    proposedAction: snapshot.proposedAction,
    toolCalls: snapshot.toolCalls,
  };

  return {
    proposal,
    policy: evaluateWrite(ticket, snapshot.proposedAction, policies),
    executedWrites: [],
  };
}
