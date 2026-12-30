import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { exportGoldenJsonl } from "../src/diff/golden-export";
import { runEvaluation } from "../src/pipeline/evaluate";

async function main(): Promise<void> {
  process.env.SHADOWGATE_AGENT = "mock";
  const report = await runEvaluation();
  const docsDir = path.join(process.cwd(), "docs");
  mkdirSync(docsDir, { recursive: true });

  const scorecardPath = path.join(docsDir, "sample-scorecard.json");
  writeFileSync(
    scorecardPath,
    `${JSON.stringify(
      {
        generatedAt: report.generatedAt,
        agentMode: report.agentMode,
        model: report.model,
        modeSummary: report.modeSummary,
        summary: report.summary,
        scorecards: report.scorecards,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  const golden = exportGoldenJsonl(report);
  const goldenPath = path.join(docsDir, "sample-golden-overrides.jsonl");
  writeFileSync(goldenPath, golden.jsonl, "utf8");

  console.log(`Wrote ${scorecardPath}`);
  console.log(`Wrote ${goldenPath} (${golden.count} cases)`);
}

void main();
