import { runLlmAgent } from "@/agent/llm-agent";
import { runMockAgent } from "@/agent/mock-agent";
import {
  createShadowRuntime,
  finalizeShadowRun,
  type ShadowRunResult,
} from "@/core/shadow-interceptor";
import type { PolicyDocument } from "@/core/policy-schema";
import type { AgentMode, Ticket, TicketRunStatus } from "@/types";

export interface ShadowAgentSuccess {
  status: "ok" | "mock_fallback";
  run: ShadowRunResult;
  error: string | null;
}

export interface ShadowAgentFailure {
  status: "agent_error";
  ticketId: string;
  requestedMode: AgentMode;
  error: string;
}

export type ShadowAgentOutcome = ShadowAgentSuccess | ShadowAgentFailure;

export function resolveAgentMode(): AgentMode {
  const requested = process.env.SHADOWGATE_AGENT;
  if (!requested || requested === "mock") {
    return "mock";
  }
  if (requested === "openai") {
    if (!process.env.OPENAI_API_KEY) {
      throw new Error("SHADOWGATE_AGENT=openai requires OPENAI_API_KEY");
    }
    return "openai";
  }
  if (requested === "anthropic") {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error("SHADOWGATE_AGENT=anthropic requires ANTHROPIC_API_KEY");
    }
    return "anthropic";
  }
  throw new Error(`Unknown SHADOWGATE_AGENT value: ${requested}`);
}

export function allowMockFallback(): boolean {
  return process.env.ALLOW_MOCK_FALLBACK === "true";
}

export async function runShadowAgent(
  ticket: Ticket,
  policies: PolicyDocument,
  mode: AgentMode = resolveAgentMode(),
): Promise<ShadowAgentOutcome> {
  const runtime = createShadowRuntime(ticket, policies);

  return runtime.runGuardedAsync(async () => {
    if (mode === "mock") {
      const result = await runMockAgent(ticket, runtime);
      return {
        status: "ok",
        error: null,
        run: finalizeShadowRun(
          ticket,
          policies,
          "mock",
          "shadowgate-mock-v1",
          result.reasoning,
          runtime,
        ),
      };
    }

    try {
      const result = await runLlmAgent(ticket, runtime, mode);
      return {
        status: "ok",
        error: null,
        run: finalizeShadowRun(
          ticket,
          policies,
          mode,
          result.model,
          result.reasoning,
          runtime,
        ),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Live agent failed";
      if (!allowMockFallback()) {
        return {
          status: "agent_error",
          ticketId: ticket.id,
          requestedMode: mode,
          error: message,
        };
      }

      const fallbackRuntime = createShadowRuntime(ticket, policies);
      return fallbackRuntime.runGuardedAsync(async () => {
        const fallback = await runMockAgent(ticket, fallbackRuntime);
        return {
          status: "mock_fallback",
          error: message,
          run: finalizeShadowRun(
            ticket,
            policies,
            "mock",
            "shadowgate-mock-v1",
            `LLM unavailable; explicit mock fallback. ${fallback.reasoning}`,
            fallbackRuntime,
          ),
        };
      });
    }
  });
}

export type { TicketRunStatus };
