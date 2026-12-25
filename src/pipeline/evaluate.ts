import { resolveAgentMode, runShadowAgent } from "@/agent";
import { loadPolicies } from "@/core/policy-loader";
import { loadSampleTickets } from "@/data/load-tickets";
import { classifyDiff } from "@/diff/diff-engine";
import { buildScorecards, buildSummary } from "@/scorecard/scorecard";
import type { AgentProposal, EvaluationReport, TicketDiff } from "@/types";

export async function runEvaluation(): Promise<EvaluationReport> {
  const policies = loadPolicies();
  const tickets = loadSampleTickets();
  const agentMode = resolveAgentMode();
  const proposals: AgentProposal[] = [];
  const diffs: TicketDiff[] = [];

  for (const ticket of tickets) {
    const run = await runShadowAgent(ticket, policies, agentMode);
    proposals.push(run.proposal);
    diffs.push(
      classifyDiff(
        ticket,
        ticket.humanOutcome,
        run.proposal.proposedAction,
        run.policy,
        policies,
      ),
    );
  }

  const scorecards = buildScorecards(tickets, diffs, policies);
  const model = proposals[0]?.model ?? "shadowgate-mock-v1";
  const effectiveMode = proposals.every((item) => item.agentMode === "mock")
    ? "mock"
    : agentMode;

  return {
    generatedAt: new Date().toISOString(),
    agentMode: effectiveMode,
    model,
    tickets,
    proposals,
    diffs,
    scorecards,
    summary: buildSummary(diffs, scorecards, policies.minutesPerTicket),
  };
}
