import { evaluateWrite } from "@/core/policy-engine";
import type { PolicyDocument } from "@/core/policy-schema";
import { recordRead, type ReadToolName } from "@/core/tools";
import {
  consumeStoreAttempts,
  createWriteAttemptStore,
  runWithWriteStore,
  runWithWriteStoreAsync,
} from "@/core/write-registry";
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
  runGuarded: <T>(fn: () => T) => T;
  runGuardedAsync: <T>(fn: () => Promise<T>) => Promise<T>;
  consumeBypassedWrites: () => string[];
}

export function createShadowRuntime(
  ticket: Ticket,
  policies: PolicyDocument,
): ShadowRuntime {
  const toolCalls: ToolCallRecord[] = [];
  let proposedAction: ProposedAction | null = null;
  const store = createWriteAttemptStore();

  const runtime: ShadowRuntime = {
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
    runGuarded(fn) {
      return runWithWriteStore(store, fn);
    },
    runGuardedAsync(fn) {
      return runWithWriteStoreAsync(store, fn);
    },
    consumeBypassedWrites() {
      return consumeStoreAttempts(store);
    },
  };

  return runtime;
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

  const bypassedWrites = runtime.consumeBypassedWrites();
  if (bypassedWrites.length > 0) {
    throw new Error(
      `Shadow interceptor detected a write that bypassed dry-run: ${bypassedWrites.join(", ")}`,
    );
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
