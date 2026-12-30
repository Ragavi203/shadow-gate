import { randomUUID } from "node:crypto";
import { resolveAgentMode, runShadowAgent } from "@/agent";
import { loadPolicies } from "@/core/policy-loader";
import { loadSampleTickets } from "@/data/load-tickets";
import { classifyDiff } from "@/diff/diff-engine";
import { mapWithConcurrency } from "@/pipeline/concurrency";
import { cacheEvaluation } from "@/pipeline/run-cache";
import { buildScorecards, buildSummary } from "@/scorecard/scorecard";
import type {
  AgentMode,
  AgentProposal,
  EvaluationReport,
  ModeSummary,
  Ticket,
  TicketDiff,
  TicketRun,
} from "@/types";

const EVALUATION_CONCURRENCY = 4;
let evaluationInvocations = 0;

export function getEvaluationInvocations(): number {
  return evaluationInvocations;
}

export function resetEvaluationInvocations(): void {
  evaluationInvocations = 0;
}

function errorDiff(ticket: Ticket, error: string): TicketDiff {
  return {
    ticketId: ticket.id,
    classification: "agent_error",
    human: ticket.humanOutcome,
    agent: {
      actionType: ticket.humanOutcome.actionType,
      params: {},
      rationale: error,
    },
    policy: {
      allowed: false,
      resultingStatus: ticket.status,
      violations: [
        {
          ruleId: "agent_error",
          severity: "block",
          message: error,
        },
      ],
    },
    parameterDiffs: [],
    notes: [`Agent error: ${error}`],
    dollarDeltaUsd: 0,
  };
}

function buildModeSummary(runs: TicketRun[]): ModeSummary {
  const live = runs.filter(
    (run) =>
      run.status === "ok" &&
      (run.agentMode === "openai" || run.agentMode === "anthropic"),
  ).length;
  const mock = runs.filter(
    (run) => run.agentMode === "mock" || run.status === "mock_fallback",
  ).length;
  const errors = runs.filter((run) => run.status === "agent_error").length;
  const fallbacks = runs.filter((run) => run.status === "mock_fallback").length;
  return {
    live,
    mock,
    errors,
    fallbacks,
    label: `${live} live, ${errors} errors, ${mock} mock`,
  };
}

function effectiveMode(
  requestedMode: AgentMode,
  summary: ModeSummary,
): AgentMode | "mixed" {
  if (summary.mock > 0 && summary.live > 0) {
    return "mixed";
  }
  if (summary.mock > 0) {
    return "mock";
  }
  if (summary.live > 0) {
    return requestedMode;
  }
  return requestedMode;
}

export async function runEvaluation(
  tickets: Ticket[] = loadSampleTickets(),
): Promise<EvaluationReport> {
  evaluationInvocations += 1;
  const policies = loadPolicies();
  const requestedMode = resolveAgentMode();
  const outcomes = await mapWithConcurrency(
    tickets,
    EVALUATION_CONCURRENCY,
    async (ticket) => ({
      ticket,
      outcome: await runShadowAgent(ticket, policies, requestedMode),
    }),
  );

  const proposals: AgentProposal[] = [];
  const diffs: TicketDiff[] = [];
  const ticketRuns: TicketRun[] = [];
  const scoredTickets: Ticket[] = [];
  const scoredDiffs: TicketDiff[] = [];

  for (const { ticket, outcome } of outcomes) {
    if (outcome.status === "agent_error") {
      ticketRuns.push({
        ticketId: ticket.id,
        requestedMode,
        agentMode: null,
        status: "agent_error",
        error: outcome.error,
      });
      diffs.push(errorDiff(ticket, outcome.error));
      continue;
    }

    ticketRuns.push({
      ticketId: ticket.id,
      requestedMode,
      agentMode: outcome.run.proposal.agentMode,
      status: outcome.status,
      error: outcome.error,
    });
    proposals.push(outcome.run.proposal);
    const diff = classifyDiff(
      ticket,
      ticket.humanOutcome,
      outcome.run.proposal.proposedAction,
      outcome.run.policy,
      policies,
    );
    diffs.push(diff);
    scoredTickets.push(ticket);
    scoredDiffs.push(diff);
  }

  const scorecards = buildScorecards(scoredTickets, scoredDiffs, policies);
  const modeSummary = buildModeSummary(ticketRuns);
  const model =
    proposals.find((item) => item.agentMode !== "mock")?.model ??
    proposals[0]?.model ??
    "none";

  const report: EvaluationReport = {
    runId: randomUUID(),
    generatedAt: new Date().toISOString(),
    requestedMode,
    agentMode: effectiveMode(requestedMode, modeSummary),
    model,
    modeSummary,
    tickets,
    ticketRuns,
    proposals,
    diffs,
    scorecards,
    summary: buildSummary(
      scoredDiffs,
      scorecards,
      policies.minutesPerTicket,
      tickets.length,
      ticketRuns.filter((run) => run.status === "agent_error").length,
    ),
  };

  cacheEvaluation(report);
  return report;
}
