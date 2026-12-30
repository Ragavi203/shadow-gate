import { writeGoldenCases } from "../src/diff/golden-export";
import { runEvaluation } from "../src/pipeline/evaluate";

async function main(): Promise<void> {
  const report = await runEvaluation();
  const exported = writeGoldenCases(report);
  console.log(`Wrote ${exported.count} cases to ${exported.path}`);
}

void main();
