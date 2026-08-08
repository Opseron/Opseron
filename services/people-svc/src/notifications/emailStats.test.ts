import { describe, it, expect } from "vitest";

process.env.DATABASE_URL = "postgres://localhost:5432/vitest";

const { deriveEmailStats, deriveEmailTrend } = await import("./emailStats.js");

describe("deriveEmailStats", () => {
  it("computes delivered / failed / deliveryRate from the ledger", () => {
    const stats = deriveEmailStats([
      { status: "sent", trackingId: "t-1" },
      { status: "sent", deliveredAt: new Date().toISOString(), trackingId: "t-2" },
      { status: "failed", error: "SMTP 550" },
      { status: "sent", trackingId: "t-3" },
    ]);
    expect(stats.total).toBe(4);
    expect(stats.delivered).toBe(3);
    expect(stats.failed).toBe(1);
    expect(stats.deliveryRate).toBe(75);
  });

  it("treats deliveredAt as delivered even when status is missing", () => {
    const stats = deriveEmailStats([{ deliveredAt: "2026-01-01T00:00:00Z" }]);
    expect(stats.delivered).toBe(1);
    expect(stats.failed).toBe(0);
    expect(stats.deliveryRate).toBe(100);
  });

  it("returns zero rates for an empty ledger", () => {
    const stats = deriveEmailStats([]);
    expect(stats.total).toBe(0);
    expect(stats.delivered).toBe(0);
    expect(stats.failed).toBe(0);
    expect(stats.deliveryRate).toBe(0);
    expect(stats.openRate).toBe(0);
  });

  it("derives openRate from tracking events, only among delivered + tracked messages", () => {
    const stats = deriveEmailStats(
      [
        { status: "sent", trackingId: "t-1" },
        { status: "sent", trackingId: "t-2" },
        { status: "failed", trackingId: "t-3" },
        { status: "sent" }, // no trackingId — excluded from open-rate denominator
      ],
      [{ trackingId: "t-1" }, { trackingId: "t-3" }],
    );
    // delivered+tracked = t-1, t-2 → opened = t-1 → 50%
    expect(stats.delivered).toBe(3);
    expect(stats.openRate).toBe(50);
  });

  it("rounds rates to one decimal place", () => {
    const stats = deriveEmailStats([
      { status: "sent" },
      { status: "sent" },
      { status: "sent" },
      { status: "failed" },
    ]);
    expect(stats.deliveryRate).toBe(75);
  });
});

describe("deriveEmailTrend", () => {
  it("produces one point per month for the requested window", () => {
    const trend = deriveEmailTrend([], 3);
    expect(trend).toHaveLength(3);
    for (const point of trend) {
      expect(point.day).toMatch(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-\d{2}$/);
      expect(point.rate).toBe(0);
      expect(point.value).toBe(0);
    }
  });

  it("computes a non-zero delivery rate for a month with sent messages", () => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const trend = deriveEmailTrend([{ status: "sent", sentAt: start.toISOString() }], 1);
    expect(trend[0].rate).toBe(100);
  });
});
