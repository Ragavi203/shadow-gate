import { readFileSync } from "node:fs";
import path from "node:path";
import { runShadowAgent } from "../src/agent";
import { loadPolicies } from "../src/core/policy-loader";
import { classifyDiff } from "../src/diff/diff-engine";
import type { GoldenCase } from "../src/types";

export interface RegressionResult {
  ticketId: string;
  previous: string;
  current: string;
  matchedHuman: boolean;
  policyViolation: boolean;
  agentError: string | null;
}

function defaultGoldenPath(): string {
  return path.join(process.cwd(), "docs", "sample-golden-overrides.jsonl");
}

export function loadGoldenCases(filePath = defaultGoldenPath()): GoldenCase[] {
  const raw = readFileSync(filePath, "utf8").trim();
  if (!raw) {
    return [];
  }
  return raw.split("\n").map((line) => JSON.parse(line) as GoldenCase);
}

export async function runRegression(
  filePath = defaultGoldenPath(),
): Promise<RegressionResult[]> {
  const policies = loadPolicies();
  const cases = loadGoldenCases(filePath);
  const results: RegressionResult[] = [];

  for (const golden of cases) {
    const outcome = await runShadowAgent(golden.ticket, policies);
    if (outcome.status === "agent_error") {
      results.push({
        ticketId: golden.ticketId,
        previous: golden.classification,
        current: "agent_error",
        matchedHuman: false,
        policyViolation: false,
        agentError: outcome.error,
      });
      continue;
    }

    const diff = classifyDiff(
      golden.ticket,
      golden.human,
      outcome.run.proposal.proposedAction,
      outcome.run.policy,
      policies,
    );
    results.push({
      ticketId: golden.ticketId,
      previous: golden.classification,
      current: diff.classification,
      matchedHuman: diff.classification === "exact_match",
      policyViolation: diff.classification === "policy_violation",
      agentError: null,
    });
  }

  return results;
}

async function main(): Promise<void> {
  const filePath = process.argv[2] ?? defaultGoldenPath();
  const results = await runRegression(filePath);
  const matched = results.filter((item) => item.matchedHuman).length;
  const violations = results.filter((item) => item.policyViolation).length;
  const errors = results.filter((item) => item.agentError).length;

  for (const result of results) {
    console.log(
      `${result.ticketId}: ${result.previous} -> ${result.current}${
        result.agentError ? ` (${result.agentError})` : ""
      }`,
    );
  }
  console.log(
    `Regression scored ${results.length} golden cases: ${matched} now match human, ${violations} policy violations, ${errors} agent errors`,
  );

  if (violations > 0 || errors > 0) {
    process.exitCode = 1;
  }
}

if (process.argv[1]?.includes("regress")) {
  void main();
}
