import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadGoldenCases, runRegression } from "../scripts/regress";
import { loadSampleTickets } from "@/data/load-tickets";

describe("regression command", () => {
  it("loads golden JSONL cases and scores the current agent against them", async () => {
    const ticket = loadSampleTickets().find((item) => item.id === "TKT-1005");
    expect(ticket).toBeDefined();
    if (!ticket) {
      return;
    }

    const dir = mkdtempSync(path.join(tmpdir(), "shadowgate-regress-"));
    const filePath = path.join(dir, "golden.jsonl");
    writeFileSync(
      filePath,
      `${JSON.stringify({
        id: "golden-TKT-1005",
        ticketId: ticket.id,
        classification: "parameter_mismatch",
        exportedAt: "2026-12-23T00:00:00.000Z",
        ticket,
        human: ticket.humanOutcome,
        agent: {
          actionType: "issue_refund",
          params: { amountUsd: 340, orderId: "ORD-8933", reason: "partial_damage" },
          rationale: "full refund",
        },
        policy: { allowed: true, resultingStatus: "refunded", violations: [] },
        parameterDiffs: [],
        notes: [],
      })}\n`,
      "utf8",
    );

    expect(loadGoldenCases(filePath)).toHaveLength(1);
    const results = await runRegression(filePath);
    expect(results).toHaveLength(1);
    expect(results[0]?.ticketId).toBe("TKT-1005");
    expect(results[0]?.current).toBe("parameter_mismatch");
    expect(results[0]?.matchedHuman).toBe(false);
  });
});
