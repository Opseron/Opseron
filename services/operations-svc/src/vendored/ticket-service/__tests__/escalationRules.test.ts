/**
 * Pure unit tests for the ticket auto-escalation rules (P3.6.6 gap 3, wave-2).
 * Imports only the DB-free escalationRules module — no database required.
 */
import { describe, it, expect } from "vitest";
import {
  ticketAgeHours,
  ruleMatchesTicket,
  parseEscalationActions,
  VALID_PRIORITIES,
} from "../escalationRules.js";

describe("ticketAgeHours", () => {
  it("returns ~0 for a ticket created now", () => {
    expect(ticketAgeHours(new Date())).toBeCloseTo(0, 3);
  });

  it("returns ~1 for a ticket created one hour ago", () => {
    const created = new Date(Date.now() - 3_600_000);
    expect(ticketAgeHours(created)).toBeCloseTo(1, 2);
  });

  it("returns a negative age for future timestamps", () => {
    const created = new Date(Date.now() + 3_600_000);
    expect(ticketAgeHours(created)).toBeLessThan(0);
  });
});

describe("ruleMatchesTicket", () => {
  const ticket = {
    createdAt: new Date(Date.now() - 2 * 3_600_000),
    priority: "high",
    slaBreached: true,
  };

  it("rejects when conditions are empty/malformed", () => {
    expect(ruleMatchesTicket(ticket, [])).toBe(false);
    expect(ruleMatchesTicket(ticket, null)).toBe(false);
    expect(ruleMatchesTicket(ticket, "garbage")).toBe(false);
  });

  it("matches priority eq", () => {
    expect(ruleMatchesTicket(ticket, [{ field: "priority", operator: "eq", value: "high" }])).toBe(true);
    expect(ruleMatchesTicket(ticket, [{ field: "priority", operator: "eq", value: "low" }])).toBe(false);
    expect(ruleMatchesTicket(ticket, [{ field: "priority", operator: "ne", value: "high" }])).toBe(false);
  });

  it("matches sla_breached true/false", () => {
    expect(ruleMatchesTicket(ticket, [{ field: "sla_breached", operator: "eq", value: "true" }])).toBe(true);
    expect(ruleMatchesTicket(ticket, [{ field: "sla_breached", operator: "eq", value: "1" }])).toBe(true);
    expect(ruleMatchesTicket(ticket, [{ field: "sla_breached", operator: "eq", value: "false" }])).toBe(false);
  });

  it("matches age_hours with gt", () => {
    const young = { ...ticket, createdAt: new Date(Date.now() - 3_600_000) };
    const old = { ...ticket, createdAt: new Date(Date.now() - 5 * 3_600_000) };
    expect(ruleMatchesTicket(young, [{ field: "age_hours", operator: "gt", value: "2" }])).toBe(false);
    expect(ruleMatchesTicket(old, [{ field: "age_hours", operator: "gt", value: "2" }])).toBe(true);
  });

  it("matches age_hours with lt", () => {
    const young = { ...ticket, createdAt: new Date(Date.now() - 3_600_000) };
    const old = { ...ticket, createdAt: new Date(Date.now() - 5 * 3_600_000) };
    expect(ruleMatchesTicket(young, [{ field: "age_hours", operator: "lt", value: "4" }])).toBe(true);
    expect(ruleMatchesTicket(old, [{ field: "age_hours", operator: "lt", value: "4" }])).toBe(false);
  });

  it("matches age_hours eq within a one-minute window (wave-2)", () => {
    const created = new Date(Date.now() - 2 * 3_600_000);
    const ticket = { createdAt: created, priority: "high", slaBreached: false };
    expect(ruleMatchesTicket(ticket, [{ field: "age_hours", operator: "eq", value: "2" }])).toBe(true);
  });

  it("rejects non-numeric age_hours values", () => {
    expect(ruleMatchesTicket(ticket, [{ field: "age_hours", operator: "gt", value: "abc" }])).toBe(false);
  });

  it("rejects unknown fields/operators", () => {
    expect(ruleMatchesTicket(ticket, [{ field: "category", operator: "eq", value: "billing" }])).toBe(false);
    expect(ruleMatchesTicket(ticket, [{ field: "age_hours", operator: "between", value: "1" }])).toBe(false);
  });

  it("ANDs multiple conditions", () => {
    const conditions = [
      { field: "priority", operator: "eq", value: "high" },
      { field: "sla_breached", operator: "eq", value: "true" },
      { field: "age_hours", operator: "gt", value: "1" },
    ];
    expect(ruleMatchesTicket(ticket, conditions)).toBe(true);
    expect(ruleMatchesTicket({ ...ticket, slaBreached: false }, conditions)).toBe(false);
  });
});

describe("parseEscalationActions", () => {
  it("parses change_priority with a valid priority", () => {
    expect(parseEscalationActions([{ type: "change_priority", priority: "critical" }])).toEqual({
      newPriority: "critical",
      reassignedTo: null,
      escalatedToId: null,
    });
  });

  it("ignores invalid priorities", () => {
    expect(parseEscalationActions([{ type: "change_priority", priority: "urgent" }])).toEqual({
      newPriority: undefined,
      reassignedTo: null,
      escalatedToId: null,
    });
  });

  it("parses reassign and derives escalatedToId", () => {
    const result = parseEscalationActions([
      { type: "reassign", assignedToId: "a-b-c" },
      { type: "notify", userId: "x-y-z" },
    ]);
    expect(result.reassignedTo).toBe("a-b-c");
    expect(result.escalatedToId).toBe("a-b-c");
  });

  it("uses notify userId when no reassign exists", () => {
    const result = parseEscalationActions([{ type: "notify", userId: "x-y-z" }]);
    expect(result.escalatedToId).toBe("x-y-z");
    expect(result.reassignedTo).toBeNull();
  });

  it("tolerates malformed actions", () => {
    expect(parseEscalationActions(null)).toEqual({ newPriority: undefined, reassignedTo: null, escalatedToId: null });
    expect(parseEscalationActions([{ type: "explode" }])).toEqual({ newPriority: undefined, reassignedTo: null, escalatedToId: null });
  });
});

describe("VALID_PRIORITIES", () => {
  it("contains the four ticket priorities", () => {
    expect([...VALID_PRIORITIES]).toEqual(["low", "medium", "high", "critical"]);
  });
});
