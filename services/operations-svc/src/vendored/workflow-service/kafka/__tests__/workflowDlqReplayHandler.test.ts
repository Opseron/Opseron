/**
 * DLQ replay tests for the workflow consumer.
 *
 * R30 — Cross-Service Event Integrity: a DLQ replay must re-run the SAME entry
 * point as the live consumer (`processWorkflowMessage`) so that:
 *   - the kafka_processed_events pre-check suppresses a re-dispatch of an event
 *     that already succeeded downstream (replay idempotency);
 *   - `markProcessed` is written only after a successful dispatch, so a genuinely
 *     failed event CAN be re-dispatched on replay.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../db.js", () => ({
  db: {
    query: {
      workflowsTable: { findMany: vi.fn().mockResolvedValue([]) },
    },
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([]),
      }),
    }),
    update: vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(undefined),
      }),
    }),
  },
}));

vi.mock("@Opseron/shared/kafkaIdempotency.js", () => ({
  isAlreadyProcessed: vi.fn().mockResolvedValue(false),
  markProcessed: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@Opseron/shared/kafkaDlqHelper.js", () => ({
  withDlqFallback: vi.fn(async (dispatch: (p: Record<string, unknown>) => Promise<void>) => {
    await dispatch({});
  }),
}));

import type { KafkaDlqEntry } from "../../schema/kafkaDlq.js";
import { handleWorkflowDlqReplay } from "../workflowDlqReplayHandler.js";
import {
  isAlreadyProcessed,
  markProcessed,
} from "@Opseron/shared/kafkaIdempotency.js";
import { withDlqFallback } from "@Opseron/shared/kafkaDlqHelper.js";

const mockedIsAlreadyProcessed = vi.mocked(isAlreadyProcessed);
const mockedMarkProcessed = vi.mocked(markProcessed);
const mockedWithDlqFallback = vi.mocked(withDlqFallback);

function makeEntry(overrides: Partial<KafkaDlqEntry> = {}): KafkaDlqEntry {
  return {
    id: "dlq-1",
    tenantId: "tenant-1",
    eventId: "evt-1",
    topic: "tickets",
    partition: 0,
    offset: 12,
    key: null,
    payload: JSON.stringify({ eventType: "ticket.created" }),
    value: null,
    errorMessage: "boom",
    retryCount: 2,
    failedAt: new Date(),
    replayedAt: null,
    resolved: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedIsAlreadyProcessed.mockResolvedValue(false);
});

describe("handleWorkflowDlqReplay", () => {
  it("re-runs the real consumer entry point for the replayed event", async () => {
    await handleWorkflowDlqReplay(makeEntry());

    expect(mockedWithDlqFallback).toHaveBeenCalledOnce();
    expect(mockedIsAlreadyProcessed).toHaveBeenCalledWith(
      expect.anything(),
      "evt-1",
      "workflow-service-consumer:tickets",
    );
    expect(mockedMarkProcessed).toHaveBeenCalledWith(
      expect.anything(),
      "evt-1",
      "workflow-service-consumer:tickets",
    );
  });

  it("is idempotent — skips re-dispatch when the event already succeeded", async () => {
    mockedIsAlreadyProcessed.mockResolvedValue(true);

    await handleWorkflowDlqReplay(makeEntry());

    expect(mockedIsAlreadyProcessed).toHaveBeenCalledOnce();
    expect(mockedWithDlqFallback).not.toHaveBeenCalled();
    expect(mockedMarkProcessed).not.toHaveBeenCalled();
  });

  it("passes the DLQ row eventId to the pre-check (replay keyed by original event)", async () => {
    await handleWorkflowDlqReplay(makeEntry({ eventId: "evt-orig" }));

    expect(mockedIsAlreadyProcessed).toHaveBeenCalledWith(
      expect.anything(),
      "evt-orig",
      "workflow-service-consumer:tickets",
    );
  });

  it("throws when the DLQ payload is not valid JSON", async () => {
    await expect(
      handleWorkflowDlqReplay(makeEntry({ payload: "not-json" })),
    ).rejects.toThrow(/Invalid JSON payload/);
  });

  it("throws when the DLQ payload is missing", async () => {
    await expect(
      handleWorkflowDlqReplay(makeEntry({ payload: null })),
    ).rejects.toThrow(/no payload/);
  });
});
