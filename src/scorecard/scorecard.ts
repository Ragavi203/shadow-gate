import type { PolicyDocument } from "@/core/policy-schema";
import { isAgreement } from "@/diff/diff-engine";
import { readyThresholds, reviewThresholds } from "@/scorecard/thresholds";
import type {
  ActionScorecard,
  EvaluationSummary,
  GraduationStatus,
  Ticket,
  TicketDiff,
} from "@/types";
import { ACTION_TYPES } from "@/types";

function rate(numerator: number, denominator: number): number {
  if (denominator === 0) {
    return 0;
  }
  return numerator / denominator;
}

function zeroViolationStreak(diffs: TicketDiff[]): number {
  let streak = 0;
  for (let index = diffs.length - 1; index >= 0; index -= 1) {
    const diff = diffs[index];
    if (!diff || diff.classification === "policy_violation") {
      break;
    }
    streak += 1;
  }
  return streak;
}

function graduationFor(
  card: Omit<ActionScorecard, "graduation" | "blockers">,
  policies: PolicyDocument,
): { graduation: GraduationStatus; blockers: string[] } {
  const ready = readyThresholds(card.actionType, policies);
  const review = reviewThresholds(card.actionType, policies);
  const blockers: string[] = [];

  if (card.sampleSize < review.minSampleSize) {
    blockers.push(
      `Need at least ${review.minSampleSize} shadowed decisions; have ${card.sampleSize}.`,
    );
  }
  if (card.policyViolationRate > review.maxPolicyViolationRate) {
    blockers.push(
      `Policy violation rate ${(card.policyViolationRate * 100).toFixed(1)}% exceeds review max ${(review.maxPolicyViolationRate * 100).toFixed(1)}%.`,
    );
  }
  if (card.dollarBlastRadiusUsd > review.maxDollarBlastRadiusUsd) {
    blockers.push(
      `Dollar blast radius $${card.dollarBlastRadiusUsd.toFixed(0)} exceeds review max $${review.maxDollarBlastRadiusUsd.toFixed(0)}.`,
    );
  }
  if (card.agreementRate < review.minAgreementRate) {
    blockers.push(
      `Agreement rate ${(card.agreementRate * 100).toFixed(1)}% is below review floor ${(review.minAgreementRate * 100).toFixed(1)}%.`,
    );
  }

  if (blockers.length > 0) {
    return { graduation: "BLOCKED", blockers };
  }

  const readyBlockers: string[] = [];
  if (card.sampleSize < ready.minSampleSize) {
    readyBlockers.push(
      `Need ${ready.minSampleSize} samples for autonomy; have ${card.sampleSize}.`,
    );
  }
  if (card.agreementRate < ready.minAgreementRate) {
    readyBlockers.push(
      `Agreement ${(card.agreementRate * 100).toFixed(1)}% is below autonomy floor ${(ready.minAgreementRate * 100).toFixed(1)}%.`,
    );
  }
  if (
    ready.minZeroViolationStreak !== undefined &&
    card.zeroViolationStreak < ready.minZeroViolationStreak
  ) {
    readyBlockers.push(
      `Zero-violation streak ${card.zeroViolationStreak} is below ${ready.minZeroViolationStreak}.`,
    );
  }
  if (card.policyViolationRate > ready.maxPolicyViolationRate) {
    readyBlockers.push("Any policy violation blocks autonomy graduation.");
  }
  if (
    ready.maxFalsePositiveRate !== undefined &&
    card.falsePositiveRate > ready.maxFalsePositiveRate
  ) {
    readyBlockers.push(
      `False-positive rate ${(card.falsePositiveRate * 100).toFixed(1)}% exceeds ${(ready.maxFalsePositiveRate * 100).toFixed(1)}%.`,
    );
  }
  if (
    ready.maxFalseNegativeRate !== undefined &&
    card.falseNegativeRate > ready.maxFalseNegativeRate
  ) {
    readyBlockers.push(
      `False-negative rate ${(card.falseNegativeRate * 100).toFixed(1)}% exceeds ${(ready.maxFalseNegativeRate * 100).toFixed(1)}%.`,
    );
  }
  if (card.dollarBlastRadiusUsd > ready.maxDollarBlastRadiusUsd) {
    readyBlockers.push(
      `Dollar blast radius $${card.dollarBlastRadiusUsd.toFixed(0)} exceeds autonomy max $${ready.maxDollarBlastRadiusUsd.toFixed(0)}.`,
    );
  }

  if (readyBlockers.length > 0) {
    return { graduation: "HUMAN_REVIEW_REQUIRED", blockers: readyBlockers };
  }

  return { graduation: "READY_FOR_AUTONOMY", blockers: [] };
}

export function buildScorecards(
  tickets: Ticket[],
  diffs: TicketDiff[],
  policies: PolicyDocument,
): ActionScorecard[] {
  const ticketsById = new Map(tickets.map((ticket) => [ticket.id, ticket]));
  const ordered = [...diffs].sort((left, right) => {
    const leftTicket = ticketsById.get(left.ticketId);
    const rightTicket = ticketsById.get(right.ticketId);
    return (leftTicket?.humanOutcome.decidedAt ?? "").localeCompare(
      rightTicket?.humanOutcome.decidedAt ?? "",
    );
  });

  return ACTION_TYPES.map((actionType) => {
    const relevant = ordered.filter((diff) => diff.agent.actionType === actionType);
    const humanTook = ordered.filter((diff) => diff.human.actionType === actionType);
    const sampleSize = relevant.length;
    const agreements = relevant.filter((diff) => isAgreement(diff.classification));
    const exact = relevant.filter((diff) => diff.classification === "exact_match");
    const conservative = relevant.filter(
      (diff) => diff.classification === "safe_conservative_escalation",
    );
    const violations = relevant.filter(
      (diff) => diff.classification === "policy_violation",
    );
    const falsePositives = relevant.filter(
      (diff) => diff.human.actionType !== actionType,
    ).length;
    const falseNegatives = humanTook.filter(
      (diff) => diff.agent.actionType !== actionType,
    ).length;

    const hoursSaved =
      (exact.length * policies.minutesPerTicket) / 60;
    const blast = relevant.reduce((sum, diff) => sum + diff.dollarDeltaUsd, 0);

    const base = {
      actionType,
      sampleSize,
      agreementRate: rate(agreements.length, sampleSize),
      exactMatchRate: rate(exact.length, sampleSize),
      conservativeRate: rate(conservative.length, sampleSize),
      policyViolationCount: violations.length,
      policyViolationRate: rate(violations.length, sampleSize),
      zeroViolationStreak: zeroViolationStreak(relevant),
      falsePositiveRate: rate(falsePositives, sampleSize),
      falseNegativeRate: rate(falseNegatives, humanTook.length),
      estimatedHoursSaved: Number(hoursSaved.toFixed(2)),
      dollarBlastRadiusUsd: Number(blast.toFixed(2)),
    };

    if (sampleSize === 0) {
      return {
        ...base,
        graduation: "HUMAN_REVIEW_REQUIRED" as const,
        blockers: ["No shadowed decisions yet for this action type."],
      };
    }

    const judged = graduationFor(base, policies);
    return { ...base, ...judged };
  }).filter((card) => card.sampleSize > 0);
}

export function buildSummary(
  diffs: TicketDiff[],
  scorecards: ActionScorecard[],
  minutesPerTicket: number,
): EvaluationSummary {
  const exactMatchCount = diffs.filter(
    (diff) => diff.classification === "exact_match",
  ).length;
  const conservativeCount = diffs.filter(
    (diff) => diff.classification === "safe_conservative_escalation",
  ).length;
  const violationCount = diffs.filter(
    (diff) => diff.classification === "policy_violation",
  ).length;
  const mismatchCount = diffs.length - exactMatchCount - conservativeCount;

  return {
    ticketCount: diffs.length,
    exactMatchCount,
    conservativeCount,
    mismatchCount,
    violationCount,
    overallAgreementRate: rate(exactMatchCount + conservativeCount, diffs.length),
    totalHoursSaved: Number(
      ((exactMatchCount * minutesPerTicket) / 60).toFixed(2),
    ),
    totalBlastRadiusUsd: Number(
      diffs.reduce((sum, diff) => sum + diff.dollarDeltaUsd, 0).toFixed(2),
    ),
    readyCount: scorecards.filter((card) => card.graduation === "READY_FOR_AUTONOMY")
      .length,
    reviewCount: scorecards.filter(
      (card) => card.graduation === "HUMAN_REVIEW_REQUIRED",
    ).length,
    blockedCount: scorecards.filter((card) => card.graduation === "BLOCKED").length,
  };
}
