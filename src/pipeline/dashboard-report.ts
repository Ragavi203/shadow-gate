import type { DashboardReport, EvaluationReport } from "@/types";

export function toDashboardReport(report: EvaluationReport): DashboardReport {
  return {
    runId: report.runId,
    generatedAt: report.generatedAt,
    requestedMode: report.requestedMode,
    agentMode: report.agentMode,
    model: report.model,
    modeSummary: report.modeSummary,
    tickets: report.tickets.map((ticket) => ({
      id: ticket.id,
      kind: ticket.kind,
      title: ticket.title,
      status: ticket.status,
      narrative: ticket.narrative,
    })),
    ticketRuns: report.ticketRuns,
    proposals: report.proposals.map((proposal) => ({
      ...proposal,
      toolCalls: proposal.toolCalls.map((call) => ({
        tool: call.tool,
        kind: call.kind,
        args: call.args,
        intercepted: call.intercepted,
        result:
          call.kind === "write"
            ? call.result
            : { recorded: true },
      })),
    })),
    diffs: report.diffs,
    scorecards: report.scorecards,
    summary: report.summary,
  };
}
