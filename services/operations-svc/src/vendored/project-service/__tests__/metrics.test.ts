/**
 * Tests for routes/metrics.ts — P3.6.4 wave-2 KPI helpers.
 *
 * Covers the pure project metrics that drive gantt percentComplete, health
 * score, budget utilization, on-time delivery, resource utilization, and the
 * burn-snapshot writer — all previously hardcoded or COUNT(*) placeholders.
 */

import { describe, it, expect } from "vitest";
import {
  taskWeight,
  taskPercentComplete,
  computeProjectProgress,
  computeProjectHealthScore,
  computeBudgetUtilization,
  sumCostAmounts,
  computeOnTimeDelivery,
  computeResourceUtilization,
  buildBurnSnapshot,
} from "../routes/metrics.js";

describe("taskWeight", () => {
  it("uses estimatedHours when present and finite", () => {
    expect(taskWeight({ estimatedHours: 8 })).toBe(8);
  });

  it("falls back to 1 when no estimate or a non-finite value", () => {
    expect(taskWeight({})).toBe(1);
    expect(taskWeight({ estimatedHours: null })).toBe(1);
    expect(taskWeight({ estimatedHours: 0 })).toBe(1);
  });
});

describe("taskPercentComplete", () => {
  it("returns 100 for done tasks or any task with a completedAt", () => {
    expect(taskPercentComplete({ status: "done" })).toBe(100);
    expect(taskPercentComplete({ status: "todo", completedAt: new Date() })).toBe(100);
  });

  it("returns 50 for in-progress / review tasks", () => {
    expect(taskPercentComplete({ status: "in_progress" })).toBe(50);
    expect(taskPercentComplete({ status: "review" })).toBe(50);
  });

  it("returns 0 for todo / blocked / unset", () => {
    expect(taskPercentComplete({ status: "todo" })).toBe(0);
    expect(taskPercentComplete({ status: "blocked" })).toBe(0);
    expect(taskPercentComplete({})).toBe(0);
  });
});

describe("computeProjectProgress", () => {
  it("returns 0 for an empty task list", () => {
    expect(computeProjectProgress([])).toBe(0);
  });

  it("weights completion by estimated hours (not just count)", () => {
    // Two tasks: 8h in_progress (50%) + 2h done (100%).
    const progress = computeProjectProgress([
      { status: "in_progress", estimatedHours: 8 },
      { status: "done", estimatedHours: 2 },
    ]);
    // earned = 0.5*8 + 1.0*2 = 6 over weight 10 → 60%
    expect(progress).toBe(60);
  });

  it("treats unestimated tasks as weight 1", () => {
    expect(computeProjectProgress([{ status: "done" }])).toBe(100);
  });
});

describe("computeProjectHealthScore", () => {
  it("scores completed projects 100 and cancelled projects 0", () => {
    expect(computeProjectHealthScore({ status: "completed" })).toBe(100);
    expect(computeProjectHealthScore({ status: "cancelled" })).toBe(0);
  });

  it("decays active projects past their target date by 5/day", () => {
    const now = new Date("2026-01-10T00:00:00Z");
    const threeDaysLate = new Date("2026-01-07T00:00:00Z");
    const score = computeProjectHealthScore(
      { status: "active", targetEndDate: threeDaysLate },
      now,
    );
    // 60 + (-3)*5 = 45
    expect(score).toBe(45);
  });

  it("returns 60 when the target date is missing", () => {
    expect(computeProjectHealthScore({ status: "active" })).toBe(60);
  });

  it("returns 90 when comfortably ahead of target", () => {
    const now = new Date("2026-01-10T00:00:00Z");
    const inTenDays = new Date("2026-01-20T00:00:00Z");
    expect(computeProjectHealthScore({ status: "active", targetEndDate: inTenDays }, now)).toBe(90);
  });
});

describe("computeBudgetUtilization", () => {
  it("computes % from real spend over total budget", () => {
    expect(computeBudgetUtilization({ totalBudget: "1000" }, 250)).toBe(25);
  });

  it("returns 0 for a missing or zero budget", () => {
    expect(computeBudgetUtilization(null, 10)).toBe(0);
    expect(computeBudgetUtilization({ totalBudget: "0" }, 10)).toBe(0);
  });
});

describe("sumCostAmounts", () => {
  it("sums real cost-entry amounts, ignoring non-finite values", () => {
    expect(sumCostAmounts([{ amount: "10.5" }, { amount: 20 }, { amount: null }])).toBeCloseTo(30.5);
    expect(sumCostAmounts([])).toBe(0);
  });
});

describe("computeOnTimeDelivery", () => {
  it("returns 0 when no completed/active projects exist", () => {
    expect(computeOnTimeDelivery([{ status: "planning" }])).toBe(0);
  });

  it("counts completed projects with actualEndDate <= targetEndDate", () => {
    const rate = computeOnTimeDelivery([
      { status: "completed", targetEndDate: "2026-01-10", actualEndDate: "2026-01-05" },
      { status: "completed", targetEndDate: "2026-01-10", actualEndDate: "2026-01-15" },
    ]);
    expect(rate).toBe(50);
  });
});

describe("computeResourceUtilization", () => {
  it("computes booked hours over assignee capacity, saturating at 100", () => {
    // 2 assignees × 40h = 80h capacity; 120h booked → min(100, 150) = 100
    expect(computeResourceUtilization(
      [{ estimatedHours: 60 }, { estimatedHours: 60 }],
      ["u1", "u2"],
    )).toBe(100);
    // 20h booked / 80h capacity → 25%
    expect(computeResourceUtilization(
      [{ estimatedHours: 20 }],
      ["u1", "u2"],
    )).toBe(25);
  });

  it("returns 0 with no assignees", () => {
    expect(computeResourceUtilization([{ estimatedHours: 20 }], [])).toBe(0);
  });
});

describe("buildBurnSnapshot", () => {
  it("derives snapshot inputs from live rows", () => {
    const snapshot = buildBurnSnapshot(
      { totalBudget: "1000" },
      [{ amount: "200" }, { amount: "50" }],
      [
        { status: "done", estimatedHours: 8 },
        { status: "in_progress", estimatedHours: 8 },
      ],
      [{ hours: "5" }, { hours: "3" }],
    );
    expect(snapshot.budgetTotal).toBe(1000);
    expect(snapshot.budgetConsumed).toBe(250);
    expect(snapshot.hoursPlanned).toBe(16);
    expect(snapshot.hoursLogged).toBe(8);
    expect(snapshot.tasksTotal).toBe(2);
    expect(snapshot.tasksCompleted).toBe(1);
  });
});
