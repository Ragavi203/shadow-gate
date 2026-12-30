import { AsyncLocalStorage } from "node:async_hooks";
import { WRITE_TOOLS, type WriteToolName } from "@/core/tools";

type WriteHandler = (tool: WriteToolName) => never;

export interface WriteAttemptStore {
  attempts: string[];
}

const writeAttemptStorage = new AsyncLocalStorage<WriteAttemptStore>();
const orphanAttempts: string[] = [];

function liveWriteHandler(tool: WriteToolName): never {
  const store = writeAttemptStorage.getStore();
  if (store) {
    store.attempts.push(tool);
  } else {
    orphanAttempts.push(tool);
  }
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

export function createWriteAttemptStore(): WriteAttemptStore {
  return { attempts: [] };
}

export function runWithWriteStore<T>(store: WriteAttemptStore, fn: () => T): T {
  return writeAttemptStorage.run(store, fn);
}

export function runWithWriteStoreAsync<T>(
  store: WriteAttemptStore,
  fn: () => Promise<T>,
): Promise<T> {
  return writeAttemptStorage.run(store, fn);
}

export function consumeStoreAttempts(store: WriteAttemptStore): string[] {
  const attempts = [...store.attempts];
  store.attempts.length = 0;
  return attempts;
}

export function consumeOrphanWriteAttempts(): string[] {
  const attempts = [...orphanAttempts];
  orphanAttempts.length = 0;
  return attempts;
}

export function clearOrphanWriteAttempts(): void {
  orphanAttempts.length = 0;
}
