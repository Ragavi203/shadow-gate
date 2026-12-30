import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isOverride } from "@/diff/diff-engine";
import type {
  EvaluationReport,
  GoldenCase,
  Ticket,
  TicketDiff,
} from "@/types";

export function redactTicketForExport(ticket: Ticket): Ticket {
  return {
    ...ticket,
    customer: {
      ...ticket.customer,
      name: "[redacted]",
      email: "[redacted]",
      lifetimeValueUsd: 0,
    },
  };
}

export function goldenExportPath(): string {
  return path.join(process.cwd(), "data", "golden-overrides.jsonl");
}

export function buildGoldenCases(
  tickets: Ticket[],
  diffs: TicketDiff[],
  exportedAt = new Date().toISOString(),
): GoldenCase[] {
  const ticketsById = new Map(tickets.map((ticket) => [ticket.id, ticket]));
  const cases: GoldenCase[] = [];

  for (const diff of diffs) {
    if (!isOverride(diff.classification) || diff.classification === "agent_error") {
      continue;
    }
    const ticket = ticketsById.get(diff.ticketId);
    if (!ticket) {
      continue;
    }
    cases.push({
      id: `golden-${diff.ticketId}`,
      ticketId: diff.ticketId,
      classification: diff.classification,
      exportedAt,
      ticket: redactTicketForExport(ticket),
      human: diff.human,
      agent: diff.agent,
      policy: diff.policy,
      parameterDiffs: diff.parameterDiffs,
      notes: diff.notes,
    });
  }

  return cases;
}

export function toJsonl(cases: GoldenCase[]): string {
  return cases.map((item) => JSON.stringify(item)).join("\n") + (cases.length ? "\n" : "");
}

export function exportGoldenJsonl(report: EvaluationReport): {
  count: number;
  jsonl: string;
} {
  const cases = buildGoldenCases(report.tickets, report.diffs, report.generatedAt);
  return { count: cases.length, jsonl: toJsonl(cases) };
}

export function writeGoldenCases(
  report: EvaluationReport,
  filePath = goldenExportPath(),
): { path: string; count: number; jsonl: string } {
  const exported = exportGoldenJsonl(report);
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, exported.jsonl, "utf8");
  return { path: filePath, ...exported };
}
