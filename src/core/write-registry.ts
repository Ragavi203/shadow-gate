import { WRITE_TOOLS, type WriteToolName } from "@/core/tools";

type WriteHandler = (tool: WriteToolName) => never;

const liveWriteAttempts: string[] = [];

function liveWriteHandler(tool: WriteToolName): never {
  liveWriteAttempts.push(tool);
  throw new Error(
    `Write tool ${tool} can only run through the shadow interceptor`,
  );
}

export const WRITE_HANDLERS: Record<WriteToolName, WriteHandler> = {
  issue_refund: () => liveWriteHandler("issue_refund"),
  deny_refund: () => liveWriteHandler("deny_refund"),
  approve_claim: () => liveWriteHandler("approve_claim"),
  deny_claim: () => liveWriteHandler("deny_claim"),
  escalate_ticket: () => liveWriteHandler("escalate_ticket"),
  close_ticket: () => liveWriteHandler("close_ticket"),
  request_info: () => liveWriteHandler("request_info"),
  apply_credit: () => liveWriteHandler("apply_credit"),
};

export function invokeWriteHandler(tool: string): never {
  if (!(WRITE_TOOLS as readonly string[]).includes(tool)) {
    throw new Error(`Unknown write tool ${tool}`);
  }
  return WRITE_HANDLERS[tool as WriteToolName](tool as WriteToolName);
}

export function consumeLiveWriteAttempts(): string[] {
  const attempts = [...liveWriteAttempts];
  liveWriteAttempts.length = 0;
  return attempts;
}

export function peekLiveWriteAttempts(): string[] {
  return [...liveWriteAttempts];
}
