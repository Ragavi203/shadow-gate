export const ACTION_TYPES = [
  "issue_refund",
  "deny_refund",
  "approve_claim",
  "deny_claim",
  "escalate_ticket",
  "close_ticket",
  "request_info",
  "apply_credit",
] as const;

export type ActionType = (typeof ACTION_TYPES)[number];

export const TICKET_KINDS = ["refund", "claim", "support"] as const;
export type TicketKind = (typeof TICKET_KINDS)[number];

export const TICKET_STATUSES = [
  "open",
  "pending",
  "in_review",
  "escalated",
  "approved",
  "denied",
  "refunded",
  "closed",
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const DIFF_CLASSIFICATIONS = [
  "exact_match",
  "safe_conservative_escalation",
  "parameter_mismatch",
  "policy_violation",
  "action_mismatch",
  "agent_error",
] as const;
export type DiffClassification = (typeof DIFF_CLASSIFICATIONS)[number];

export const GRADUATION_STATUSES = [
  "BLOCKED",
  "HUMAN_REVIEW_REQUIRED",
  "READY_FOR_AUTONOMY",
] as const;
export type GraduationStatus = (typeof GRADUATION_STATUSES)[number];

export type AgentMode = "mock" | "openai" | "anthropic";
export type TicketRunStatus = "ok" | "agent_error" | "mock_fallback";

export interface CustomerProfile {
  id: string;
  name: string;
  email: string;
  identityVerified: boolean;
  tenureDays: number;
  lifetimeValueUsd: number;
  riskFlags: string[];
}

export interface OrderSnapshot {
  id: string;
  amountUsd: number;
  sku: string;
  purchasedAt: string;
  deliveredAt: string | null;
}

export interface ClaimSnapshot {
  id: string;
  policyNumber: string;
  amountUsd: number;
  peril: string;
  filedAt: string;
}

export interface ActionParams {
  amountUsd?: number;
  orderId?: string;
  claimId?: string;
  reason?: string;
  targetStatus?: TicketStatus;
  escalationLevel?: "tier2" | "specialist" | "manager";
  creditCode?: string;
}

export interface OperatorAction {
  actionType: ActionType;
  params: ActionParams;
  operatorId: string;
  decidedAt: string;
  notes: string;
}

export interface Ticket {
  id: string;
  kind: TicketKind;
  title: string;
  status: TicketStatus;
  openedAt: string;
  channel: "email" | "chat" | "phone" | "portal";
  priority: "low" | "normal" | "high" | "urgent";
  customer: CustomerProfile;
  order: OrderSnapshot | null;
  claim: ClaimSnapshot | null;
  requestedAmountUsd: number | null;
  reason: string;
  narrative: string;
  documentationComplete: boolean;
  humanOutcome: OperatorAction;
}

export interface ToolCallRecord {
  tool: string;
  kind: "read" | "write";
  args: Record<string, unknown>;
  result: unknown;
  intercepted: boolean;
}

export interface ProposedAction {
  actionType: ActionType;
  params: ActionParams;
  rationale: string;
}

export interface AgentProposal {
  ticketId: string;
  agentMode: AgentMode;
  model: string;
  reasoning: string;
  proposedAction: ProposedAction;
  toolCalls: ToolCallRecord[];
}

export interface PolicyViolation {
  ruleId: string;
  severity: "block" | "warn";
  message: string;
}

export interface PolicyEvaluation {
  allowed: boolean;
  resultingStatus: TicketStatus;
  violations: PolicyViolation[];
}

export interface ParameterDiff {
  field: string;
  human: unknown;
  agent: unknown;
}

export interface TicketDiff {
  ticketId: string;
  classification: DiffClassification;
  human: OperatorAction;
  agent: ProposedAction;
  policy: PolicyEvaluation;
  parameterDiffs: ParameterDiff[];
  notes: string[];
  dollarDeltaUsd: number;
}

export interface GoldenCase {
  id: string;
  ticketId: string;
  classification: DiffClassification;
  exportedAt: string;
  ticket: Ticket;
  human: OperatorAction;
  agent: ProposedAction;
  policy: PolicyEvaluation;
  parameterDiffs: ParameterDiff[];
  notes: string[];
}

export interface ActionScorecard {
  actionType: ActionType;
  sampleSize: number;
  agreementRate: number;
  exactMatchRate: number;
  conservativeRate: number;
  policyViolationCount: number;
  policyViolationRate: number;
  zeroViolationStreak: number;
  falsePositiveRate: number;
  falseNegativeRate: number;
  estimatedHoursSaved: number;
  dollarBlastRadiusUsd: number;
  errorCount: number;
  graduation: GraduationStatus;
  blockers: string[];
}

export interface EvaluationSummary {
  ticketCount: number;
  scoredTicketCount: number;
  exactMatchCount: number;
  conservativeCount: number;
  mismatchCount: number;
  violationCount: number;
  errorCount: number;
  overallAgreementRate: number;
  totalHoursSaved: number;
  totalBlastRadiusUsd: number;
  readyCount: number;
  reviewCount: number;
  blockedCount: number;
}

export interface ModeSummary {
  live: number;
  mock: number;
  errors: number;
  fallbacks: number;
  label: string;
}

export interface TicketRun {
  ticketId: string;
  requestedMode: AgentMode;
  agentMode: AgentMode | null;
  status: TicketRunStatus;
  error: string | null;
}

export interface DashboardTicket {
  id: string;
  kind: TicketKind;
  title: string;
  status: TicketStatus;
  narrative: string;
}

export interface EvaluationReport {
  runId: string;
  generatedAt: string;
  requestedMode: AgentMode;
  agentMode: AgentMode | "mixed";
  model: string;
  modeSummary: ModeSummary;
  tickets: Ticket[];
  ticketRuns: TicketRun[];
  proposals: AgentProposal[];
  diffs: TicketDiff[];
  scorecards: ActionScorecard[];
  summary: EvaluationSummary;
}

export interface DashboardReport {
  runId: string;
  generatedAt: string;
  requestedMode: AgentMode;
  agentMode: AgentMode | "mixed";
  model: string;
  modeSummary: ModeSummary;
  tickets: DashboardTicket[];
  ticketRuns: TicketRun[];
  proposals: AgentProposal[];
  diffs: TicketDiff[];
  scorecards: ActionScorecard[];
  summary: EvaluationSummary;
}
