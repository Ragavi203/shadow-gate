import { readFileSync } from "node:fs";
import path from "node:path";
import type { Ticket } from "@/types";
import { ACTION_TYPES, TICKET_KINDS, TICKET_STATUSES } from "@/types";

interface TicketFile {
  tickets: Ticket[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertTicket(value: unknown, index: number): Ticket {
  if (!isRecord(value)) {
    throw new Error(`Ticket at index ${index} is not an object`);
  }
  if (typeof value.id !== "string") {
    throw new Error(`Ticket at index ${index} missing id`);
  }
  if (
    typeof value.kind !== "string" ||
    !(TICKET_KINDS as readonly string[]).includes(value.kind)
  ) {
    throw new Error(`Ticket ${value.id} has invalid kind`);
  }
  if (
    typeof value.status !== "string" ||
    !(TICKET_STATUSES as readonly string[]).includes(value.status)
  ) {
    throw new Error(`Ticket ${value.id} has invalid status`);
  }
  if (!isRecord(value.humanOutcome)) {
    throw new Error(`Ticket ${value.id} missing humanOutcome`);
  }
  if (
    typeof value.humanOutcome.actionType !== "string" ||
    !(ACTION_TYPES as readonly string[]).includes(value.humanOutcome.actionType)
  ) {
    throw new Error(`Ticket ${value.id} has invalid human action`);
  }
  return value as unknown as Ticket;
}

export function sampleTicketsPath(): string {
  return path.join(process.cwd(), "data", "sample-tickets.json");
}

export function loadSampleTickets(filePath = sampleTicketsPath()): Ticket[] {
  const parsed = JSON.parse(readFileSync(filePath, "utf8")) as unknown;
  if (!isRecord(parsed) || !Array.isArray(parsed.tickets)) {
    throw new Error("sample-tickets.json must contain a tickets array");
  }
  const tickets = parsed.tickets.map((ticket, index) =>
    assertTicket(ticket, index),
  );
  if (tickets.length < 30) {
    throw new Error(`Expected at least 30 seed tickets, found ${tickets.length}`);
  }
  return tickets;
}

export type { TicketFile };
