import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isOverride } from "@/diff/diff-engine";
import type { EvaluationReport, GoldenCase, Ticket, TicketDiff } from "@/types";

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
    if (!isOverride(diff.classification)) {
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
      ticket,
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

export function exportGoldenCases(report: EvaluationReport): {
  path: string;
  count: number;
  jsonl: string;
} {
  const cases = buildGoldenCases(report.tickets, report.diffs, report.generatedAt);
  const jsonl = toJsonl(cases);
  const filePath = goldenExportPath();
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, jsonl, "utf8");
  return { path: filePath, count: cases.length, jsonl };
}
