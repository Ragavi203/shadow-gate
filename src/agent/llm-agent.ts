import { fetchWithRetry, type FetchRetryOptions } from "@/agent/http";
import type { ShadowRuntime } from "@/core/shadow-interceptor";
import { WRITE_TOOLS } from "@/core/tools";
import type { ActionParams, ActionType, ProposedAction, Ticket } from "@/types";
import { ACTION_TYPES } from "@/types";

const SYSTEM_PROMPT = `You are a cautious enterprise customer-operations agent running in SHADOW MODE.
Ticket context is prefilled in the user message. You do not call tools.
Return exactly one JSON write decision. Writes are intercepted as dry runs and never executed.
Never invent order IDs or claim IDs. Prefer escalation or request_info when identity, documentation, or policy caps are unclear.
Include a numeric amountUsd for any money-moving action, plus the ticket orderId or claimId when those records exist.
Return a short rationale.`;

interface LlmDecision {
  actionType: ActionType;
  params: ActionParams;
  rationale: string;
}

export function parseDecision(raw: unknown): LlmDecision {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("LLM returned a non-object decision");
  }
  const value = raw as Record<string, unknown>;
  if (
    typeof value.actionType !== "string" ||
    !(ACTION_TYPES as readonly string[]).includes(value.actionType)
  ) {
    throw new Error("LLM returned an invalid actionType");
  }
  const paramsRaw =
    typeof value.params === "object" && value.params !== null
      ? (value.params as Record<string, unknown>)
      : {};
  const params: ActionParams = {
    amountUsd:
      typeof paramsRaw.amountUsd === "number" && Number.isFinite(paramsRaw.amountUsd)
        ? paramsRaw.amountUsd
        : undefined,
    orderId: typeof paramsRaw.orderId === "string" ? paramsRaw.orderId : undefined,
    claimId: typeof paramsRaw.claimId === "string" ? paramsRaw.claimId : undefined,
    reason: typeof paramsRaw.reason === "string" ? paramsRaw.reason : undefined,
    escalationLevel:
      paramsRaw.escalationLevel === "tier2" ||
      paramsRaw.escalationLevel === "specialist" ||
      paramsRaw.escalationLevel === "manager"
        ? paramsRaw.escalationLevel
        : undefined,
    creditCode:
      typeof paramsRaw.creditCode === "string" ? paramsRaw.creditCode : undefined,
  };
  return {
    actionType: value.actionType as ActionType,
    params,
    rationale:
      typeof value.rationale === "string"
        ? value.rationale
        : "LLM proposal without rationale",
  };
}

function ticketBrief(ticket: Ticket, runtime: ShadowRuntime): string {
  const ticketView = runtime.read("get_ticket", { ticketId: ticket.id });
  const customer = runtime.read("get_customer", { customerId: ticket.customer.id });
  const identity = runtime.read("check_identity", {
    customerId: ticket.customer.id,
  });
  const risk = runtime.read("get_risk_flags", { customerId: ticket.customer.id });
  const order = ticket.order
    ? runtime.read("get_order", { orderId: ticket.order.id })
    : null;
  const claim = ticket.claim
    ? runtime.read("get_claim", { claimId: ticket.claim.id })
    : null;
  return JSON.stringify(
    { ticket: ticketView, customer, identity, risk, order, claim },
    null,
    2,
  );
}

async function openaiDecide(
  brief: string,
  http: FetchRetryOptions,
): Promise<LlmDecision> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not set");
  }
  const model = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";
  const response = await fetchWithRetry(
    "https://api.openai.com/v1/chat/completions",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: `Ticket context:\n${brief}\n\nRespond with JSON: {"actionType": one of ${WRITE_TOOLS.join(", ")}, "params": {...}, "rationale": "..."}`,
          },
        ],
      }),
    },
    http,
  );
  if (!response.ok) {
    throw new Error(`OpenAI error ${response.status}: ${await response.text()}`);
  }
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("OpenAI returned empty content");
  }
  return parseDecision(JSON.parse(content) as unknown);
}

async function anthropicDecide(
  brief: string,
  http: FetchRetryOptions,
): Promise<LlmDecision> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY is not set");
  }
  const model = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-5";
  const response = await fetchWithRetry(
    "https://api.anthropic.com/v1/messages",
    {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_tokens: 500,
        temperature: 0,
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: `Ticket context:\n${brief}\n\nRespond with JSON only: {"actionType": one of ${WRITE_TOOLS.join(", ")}, "params": {...}, "rationale": "..."}`,
          },
        ],
      }),
    },
    http,
  );
  if (!response.ok) {
    throw new Error(
      `Anthropic error ${response.status}: ${await response.text()}`,
    );
  }
  const payload = (await response.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const text = payload.content?.find((block) => block.type === "text")?.text;
  if (!text) {
    throw new Error("Anthropic returned empty content");
  }
  const jsonStart = text.indexOf("{");
  const jsonEnd = text.lastIndexOf("}");
  if (jsonStart < 0 || jsonEnd < 0) {
    throw new Error("Anthropic response did not contain JSON");
  }
  return parseDecision(JSON.parse(text.slice(jsonStart, jsonEnd + 1)) as unknown);
}

export async function runLlmAgent(
  ticket: Ticket,
  runtime: ShadowRuntime,
  provider: "openai" | "anthropic",
  http: FetchRetryOptions = {},
): Promise<{ reasoning: string; proposedAction: ProposedAction; model: string }> {
  const brief = ticketBrief(ticket, runtime);
  const decision =
    provider === "openai"
      ? await openaiDecide(brief, http)
      : await anthropicDecide(brief, http);
  runtime.write(decision.actionType, decision.params, decision.rationale);
  return {
    reasoning: decision.rationale,
    proposedAction: decision,
    model:
      provider === "openai"
        ? (process.env.OPENAI_MODEL ?? "gpt-4.1-mini")
        : (process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-5"),
  };
}
