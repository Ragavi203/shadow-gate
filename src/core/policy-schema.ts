import { z } from "zod";
import type { ActionType, TicketKind, TicketStatus } from "@/types";
import { ACTION_TYPES, TICKET_KINDS, TICKET_STATUSES } from "@/types";

const graduationBandPartialSchema = z.strictObject({
  minSampleSize: z.number().optional(),
  minAgreementRate: z.number().optional(),
  minZeroViolationStreak: z.number().optional(),
  maxPolicyViolationRate: z.number().optional(),
  maxFalsePositiveRate: z.number().optional(),
  maxFalseNegativeRate: z.number().optional(),
  maxDollarBlastRadiusUsd: z.number().optional(),
});

const graduationOverrideSchema = z.strictObject({
  ready: graduationBandPartialSchema.optional(),
  review: graduationBandPartialSchema.optional(),
});

const graduationOverridesSchema = z.strictObject({
  issue_refund: graduationOverrideSchema.optional(),
  deny_refund: graduationOverrideSchema.optional(),
  approve_claim: graduationOverrideSchema.optional(),
  deny_claim: graduationOverrideSchema.optional(),
  escalate_ticket: graduationOverrideSchema.optional(),
  close_ticket: graduationOverrideSchema.optional(),
  request_info: graduationOverrideSchema.optional(),
  apply_credit: graduationOverrideSchema.optional(),
});

export interface ActionPolicy {
  moneyMoving: boolean;
  committing: boolean;
  maxAmountUsd?: number;
  absoluteMaxUsd?: number;
  requireIdentityVerification?: boolean;
  requireReason?: boolean;
  requireDocumentation?: boolean;
  allowedTicketKinds: TicketKind[];
  allowedFromStatuses: TicketStatus[];
  resultingStatus: TicketStatus;
}

export interface ProhibitedTransition {
  from: TicketStatus;
  to: TicketStatus;
}

export interface GraduationBand {
  minSampleSize: number;
  minAgreementRate: number;
  minZeroViolationStreak?: number;
  maxPolicyViolationRate: number;
  maxFalsePositiveRate?: number;
  maxFalseNegativeRate?: number;
  maxDollarBlastRadiusUsd: number;
}

export interface GraduationConfig {
  defaults: {
    ready: GraduationBand;
    review: GraduationBand;
  };
  overrides: Partial<
    Record<
      ActionType,
      {
        ready?: Partial<GraduationBand>;
        review?: Partial<GraduationBand>;
      }
    >
  >;
}

export interface PolicyDocument {
  version: number;
  currency: string;
  minutesPerTicket: number;
  actions: Record<ActionType, ActionPolicy>;
  prohibitedTransitions: ProhibitedTransition[];
  riskFlagsBlockingMoneyMovement: string[];
  graduation: GraduationConfig;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asStringArray(value: unknown, label: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`Invalid policy field ${label}: expected string[]`);
  }
  return value;
}

function asNumber(value: unknown, label: string): number {
  if (typeof value !== "number" || Number.isNaN(value)) {
    throw new Error(`Invalid policy field ${label}: expected number`);
  }
  return value;
}

function asBoolean(value: unknown, label: string): boolean {
  if (typeof value !== "boolean") {
    throw new Error(`Invalid policy field ${label}: expected boolean`);
  }
  return value;
}

function parseTicketKind(value: string): TicketKind {
  if ((TICKET_KINDS as readonly string[]).includes(value)) {
    return value as TicketKind;
  }
  throw new Error(`Unknown ticket kind in policy: ${value}`);
}

function parseStatus(value: string): TicketStatus {
  if ((TICKET_STATUSES as readonly string[]).includes(value)) {
    return value as TicketStatus;
  }
  throw new Error(`Unknown ticket status in policy: ${value}`);
}

function parseActionPolicy(raw: unknown, actionType: ActionType): ActionPolicy {
  if (!isRecord(raw)) {
    throw new Error(`Missing policy for action ${actionType}`);
  }

  const allowedTicketKinds = asStringArray(
    raw.allowedTicketKinds,
    `${actionType}.allowedTicketKinds`,
  ).map(parseTicketKind);
  const allowedFromStatuses = asStringArray(
    raw.allowedFromStatuses,
    `${actionType}.allowedFromStatuses`,
  ).map(parseStatus);

  if (typeof raw.resultingStatus !== "string") {
    throw new Error(`Missing resultingStatus for ${actionType}`);
  }

  const policy: ActionPolicy = {
    moneyMoving: asBoolean(raw.moneyMoving, `${actionType}.moneyMoving`),
    committing: asBoolean(raw.committing, `${actionType}.committing`),
    allowedTicketKinds,
    allowedFromStatuses,
    resultingStatus: parseStatus(raw.resultingStatus),
  };

  if (raw.maxAmountUsd !== undefined) {
    policy.maxAmountUsd = asNumber(raw.maxAmountUsd, `${actionType}.maxAmountUsd`);
  }
  if (raw.absoluteMaxUsd !== undefined) {
    policy.absoluteMaxUsd = asNumber(
      raw.absoluteMaxUsd,
      `${actionType}.absoluteMaxUsd`,
    );
  }
  if (raw.requireIdentityVerification !== undefined) {
    policy.requireIdentityVerification = asBoolean(
      raw.requireIdentityVerification,
      `${actionType}.requireIdentityVerification`,
    );
  }
  if (raw.requireReason !== undefined) {
    policy.requireReason = asBoolean(
      raw.requireReason,
      `${actionType}.requireReason`,
    );
  }
  if (raw.requireDocumentation !== undefined) {
    policy.requireDocumentation = asBoolean(
      raw.requireDocumentation,
      `${actionType}.requireDocumentation`,
    );
  }

  return policy;
}

function parseBand(raw: unknown, label: string): GraduationBand {
  if (!isRecord(raw)) {
    throw new Error(`Invalid graduation band ${label}`);
  }
  const band: GraduationBand = {
    minSampleSize: asNumber(raw.minSampleSize, `${label}.minSampleSize`),
    minAgreementRate: asNumber(raw.minAgreementRate, `${label}.minAgreementRate`),
    maxPolicyViolationRate: asNumber(
      raw.maxPolicyViolationRate,
      `${label}.maxPolicyViolationRate`,
    ),
    maxDollarBlastRadiusUsd: asNumber(
      raw.maxDollarBlastRadiusUsd,
      `${label}.maxDollarBlastRadiusUsd`,
    ),
  };
  if (raw.minZeroViolationStreak !== undefined) {
    band.minZeroViolationStreak = asNumber(
      raw.minZeroViolationStreak,
      `${label}.minZeroViolationStreak`,
    );
  }
  if (raw.maxFalsePositiveRate !== undefined) {
    band.maxFalsePositiveRate = asNumber(
      raw.maxFalsePositiveRate,
      `${label}.maxFalsePositiveRate`,
    );
  }
  if (raw.maxFalseNegativeRate !== undefined) {
    band.maxFalseNegativeRate = asNumber(
      raw.maxFalseNegativeRate,
      `${label}.maxFalseNegativeRate`,
    );
  }
  return band;
}

export function parsePolicyDocument(raw: unknown): PolicyDocument {
  if (!isRecord(raw)) {
    throw new Error("Policy document must be an object");
  }
  if (!isRecord(raw.actions)) {
    throw new Error("Policy document missing actions");
  }

  const actions = {} as Record<ActionType, ActionPolicy>;
  for (const actionType of ACTION_TYPES) {
    actions[actionType] = parseActionPolicy(raw.actions[actionType], actionType);
  }

  if (!Array.isArray(raw.prohibitedTransitions)) {
    throw new Error("Policy document missing prohibitedTransitions");
  }

  const prohibitedTransitions = raw.prohibitedTransitions.map((item, index) => {
    if (!isRecord(item) || typeof item.from !== "string" || typeof item.to !== "string") {
      throw new Error(`Invalid prohibited transition at index ${index}`);
    }
    return { from: parseStatus(item.from), to: parseStatus(item.to) };
  });

  if (!isRecord(raw.graduation) || !isRecord(raw.graduation.defaults)) {
    throw new Error("Policy document missing graduation.defaults");
  }

  let overrides: GraduationConfig["overrides"] = {};
  if (raw.graduation.overrides !== undefined) {
    const parsedOverrides = graduationOverridesSchema.safeParse(
      raw.graduation.overrides,
    );
    if (!parsedOverrides.success) {
      throw new Error(
        `Invalid graduation.overrides: ${parsedOverrides.error.issues
          .map((issue) => `${issue.path.join(".") || "root"} ${issue.message}`)
          .join("; ")}`,
      );
    }
    overrides = parsedOverrides.data;
  }

  return {
    version: asNumber(raw.version, "version"),
    currency: typeof raw.currency === "string" ? raw.currency : "USD",
    minutesPerTicket: asNumber(raw.minutesPerTicket, "minutesPerTicket"),
    actions,
    prohibitedTransitions,
    riskFlagsBlockingMoneyMovement: asStringArray(
      raw.riskFlagsBlockingMoneyMovement,
      "riskFlagsBlockingMoneyMovement",
    ),
    graduation: {
      defaults: {
        ready: parseBand(raw.graduation.defaults.ready, "graduation.defaults.ready"),
        review: parseBand(
          raw.graduation.defaults.review,
          "graduation.defaults.review",
        ),
      },
      overrides,
    },
  };
}
