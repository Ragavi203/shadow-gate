import { runLlmAgent } from "@/agent/llm-agent";
import { runMockAgent } from "@/agent/mock-agent";
import {
  createShadowRuntime,
  finalizeShadowRun,
  type ShadowRunResult,
} from "@/core/shadow-interceptor";
import type { PolicyDocument } from "@/core/policy-schema";
import type { AgentMode, Ticket } from "@/types";

export function resolveAgentMode(): AgentMode {
  const requested = process.env.SHADOWGATE_AGENT;
  if (requested === "openai" && process.env.OPENAI_API_KEY) {
    return "openai";
  }
  if (requested === "anthropic" && process.env.ANTHROPIC_API_KEY) {
    return "anthropic";
  }
  return "mock";
}

export async function runShadowAgent(
  ticket: Ticket,
  policies: PolicyDocument,
  mode: AgentMode = resolveAgentMode(),
): Promise<ShadowRunResult> {
  const runtime = createShadowRuntime(ticket, policies);

  if (mode === "mock") {
    const result = await runMockAgent(ticket, runtime);
    return finalizeShadowRun(
      ticket,
      policies,
      "mock",
      "shadowgate-mock-v1",
      result.reasoning,
      runtime,
    );
  }

  try {
    const result = await runLlmAgent(ticket, runtime, mode);
    return finalizeShadowRun(
      ticket,
      policies,
      mode,
      result.model,
      result.reasoning,
      runtime,
    );
  } catch {
    const fallbackRuntime = createShadowRuntime(ticket, policies);
    const fallback = await runMockAgent(ticket, fallbackRuntime);
    return finalizeShadowRun(
      ticket,
      policies,
      "mock",
      "shadowgate-mock-v1",
      `LLM unavailable; mock fallback. ${fallback.reasoning}`,
      fallbackRuntime,
    );
  }
}
