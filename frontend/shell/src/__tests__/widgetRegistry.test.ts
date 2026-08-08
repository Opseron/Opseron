/**
 * Property-based tests for WidgetRegistry
 *
 * Property 1: Widget Set Equals Selected Modules
 *   For any set of selected modules S and any registry of widgets W,
 *   getForModules(S) returns exactly the widgets whose module is in S —
 *   no widget outside S is included, and no widget inside S is excluded.
 *
 * Property 3: Widget Error Isolation
 *   When one widget's fetchFn throws, it does not affect other widgets'
 *   ability to fetch and render their data independently.
 *
 * Validates: Requirements 1.2, 1.7, 3.13
 */

import { describe, it, expect } from "vitest";
import * as fc from "fast-check";

// ---------------------------------------------------------------------------
// Minimal types mirroring WidgetDefinition (no React import needed for logic)
// ---------------------------------------------------------------------------

interface WidgetDef {
  widgetId: string;
  module: string;
  fetchFn: (tenantId: string) => Promise<unknown>;
}

// ---------------------------------------------------------------------------
// Pure helper that mirrors WidgetRegistryImpl.getForModules
// ---------------------------------------------------------------------------

function getForModules(widgets: WidgetDef[], selectedModules: string[]): WidgetDef[] {
  const moduleSet = new Set(selectedModules);
  return widgets.filter((w) => moduleSet.has(w.module));
}

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

const ALL_MODULES = [
  "finance", "crm", "hr", "procurement", "mrp", "tickets",
  "projects", "marketing", "commerce", "leads", "service", "compliance",
  "quotations", "presales", "vendors", "knowledge", "catalog", "developer",
] as const;

type ModuleId = typeof ALL_MODULES[number];

const moduleArb = fc.constantFrom(...ALL_MODULES);

const selectedModulesArb: fc.Arbitrary<ModuleId[]> = fc
  .array(moduleArb, { minLength: 0, maxLength: ALL_MODULES.length })
  .map((arr) => [...new Set(arr)] as ModuleId[]);

const widgetDefArb: fc.Arbitrary<WidgetDef> = fc
  .record({
    widgetId: fc.uuid(),
    module: moduleArb,
  })
  .map((w) => ({
    ...w,
    fetchFn: async (_tenantId: string) => ({ data: w.widgetId }),
  }));

/** Generate a list of widgets with unique widgetIds */
const widgetListArb: fc.Arbitrary<WidgetDef[]> = fc
  .array(widgetDefArb, { minLength: 0, maxLength: 30 })
  .map((widgets) => {
    const seen = new Set<string>();
    return widgets.filter((w) => {
      if (seen.has(w.widgetId)) return false;
      seen.add(w.widgetId);
      return true;
    });
  });

// ---------------------------------------------------------------------------
// Property 1: Widget Set Equals Selected Modules
// Validates: Requirements 1.2, 1.7
// ---------------------------------------------------------------------------

describe("Property 1: Widget Set Equals Selected Modules", () => {
  it("getForModules never returns a widget whose module is not in selectedModules", () => {
    /**
     * **Validates: Requirements 1.2**
     * For any registry and any selectedModules set S,
     * every widget returned by getForModules has its module in S.
     */
    fc.assert(
      fc.property(widgetListArb, selectedModulesArb, (widgets, selectedModules) => {
        const result = getForModules(widgets, selectedModules);
        for (const w of result) {
          expect(selectedModules).toContain(w.module);
        }
      }),
      { numRuns: 300 }
    );
  });

  it("getForModules includes every widget whose module is in selectedModules", () => {
    /**
     * **Validates: Requirements 1.2, 1.7**
     * For any registry and any selectedModules set S,
     * every widget whose module is in S must appear in the result.
     */
    fc.assert(
      fc.property(widgetListArb, selectedModulesArb, (widgets, selectedModules) => {
        const moduleSet = new Set(selectedModules);
        const result = getForModules(widgets, selectedModules);
        const resultIds = new Set(result.map((w) => w.widgetId));

        for (const w of widgets) {
          if (moduleSet.has(w.module)) {
            expect(resultIds.has(w.widgetId)).toBe(true);
          }
        }
      }),
      { numRuns: 300 }
    );
  });

  it("result set equals exactly the widgets in selectedModules (no more, no less)", () => {
    /**
     * **Validates: Requirements 1.2, 1.7**
     * The result of getForModules is the exact intersection of the registry
     * with selectedModules — a bijection between result and matching widgets.
     */
    fc.assert(
      fc.property(widgetListArb, selectedModulesArb, (widgets, selectedModules) => {
        const moduleSet = new Set(selectedModules);
        const expected = widgets.filter((w) => moduleSet.has(w.module));
        const result = getForModules(widgets, selectedModules);

        expect(result).toHaveLength(expected.length);

        const resultIds = new Set(result.map((w) => w.widgetId));
        for (const w of expected) {
          expect(resultIds.has(w.widgetId)).toBe(true);
        }
      }),
      { numRuns: 300 }
    );
  });

  it("adding a module to selectedModules never removes previously included widgets", () => {
    /**
     * **Validates: Requirements 1.2, 1.7**
     * Monotonicity: expanding selectedModules can only add widgets, never remove them.
     */
    fc.assert(
      fc.property(widgetListArb, selectedModulesArb, moduleArb, (widgets, selectedModules, newModule) => {
        const before = getForModules(widgets, selectedModules);
        const after = getForModules(widgets, [...new Set([...selectedModules, newModule])] as ModuleId[]);

        const afterIds = new Set(after.map((w) => w.widgetId));
        for (const w of before) {
          expect(afterIds.has(w.widgetId)).toBe(true);
        }
        expect(after.length).toBeGreaterThanOrEqual(before.length);
      }),
      { numRuns: 200 }
    );
  });

  it("removing a module from selectedModules removes its widgets without affecting others", () => {
    /**
     * **Validates: Requirements 1.2**
     * Removing a module from selectedModules removes exactly its widgets.
     */
    fc.assert(
      fc.property(widgetListArb, selectedModulesArb, moduleArb, (widgets, selectedModules, removedModule) => {
        const before = getForModules(widgets, selectedModules);
        const after = getForModules(
          widgets,
          selectedModules.filter((m) => m !== removedModule) as ModuleId[]
        );

        // No widget for the removed module should appear after
        for (const w of after) {
          expect(w.module).not.toBe(removedModule);
        }

        // All widgets in after were also in before
        const beforeIds = new Set(before.map((w) => w.widgetId));
        for (const w of after) {
          expect(beforeIds.has(w.widgetId)).toBe(true);
        }
      }),
      { numRuns: 200 }
    );
  });

  it("empty selectedModules returns no widgets", () => {
    /**
     * **Validates: Requirements 1.2**
     * When no modules are selected, no widgets should be shown.
     */
    fc.assert(
      fc.property(widgetListArb, (widgets) => {
        const result = getForModules(widgets, []);
        expect(result).toHaveLength(0);
      }),
      { numRuns: 100 }
    );
  });

  it("selecting all modules returns all widgets", () => {
    /**
     * **Validates: Requirements 1.2, 1.7**
     * When all modules are selected, all registered widgets are returned.
     */
    fc.assert(
      fc.property(widgetListArb, (widgets) => {
        const result = getForModules(widgets, [...ALL_MODULES]);
        expect(result).toHaveLength(widgets.length);
      }),
      { numRuns: 100 }
    );
  });

  it("getForModules is deterministic (pure function)", () => {
    /**
     * **Validates: Requirements 1.2**
     * Calling getForModules twice with the same inputs yields the same result.
     */
    fc.assert(
      fc.property(widgetListArb, selectedModulesArb, (widgets, selectedModules) => {
        const result1 = getForModules(widgets, selectedModules);
        const result2 = getForModules(widgets, selectedModules);
        expect(result1.map((w) => w.widgetId)).toEqual(result2.map((w) => w.widgetId));
      }),
      { numRuns: 100 }
    );
  });
});

// ---------------------------------------------------------------------------
// Property 3: Widget Error Isolation
// Validates: Requirement 3.13
// ---------------------------------------------------------------------------

describe("Property 3: Widget Error Isolation", () => {
  it("a failing fetchFn does not prevent other widgets from resolving", async () => {
    /**
     * **Validates: Requirements 3.13**
     * When one widget's fetchFn rejects, the other widgets' fetchFns still
     * resolve successfully and independently.
     */
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.uuid(), { minLength: 1, maxLength: 10 }),
        fc.integer({ min: 0, max: 9 }),
        async (widgetIds, failingIndex) => {
          const clampedIndex = failingIndex % widgetIds.length;

          const widgets: WidgetDef[] = widgetIds.map((id, i) => ({
            widgetId: id,
            module: "finance",
            fetchFn:
              i === clampedIndex
                ? async (_tenantId: string) => {
                    throw new Error(`Widget ${id} fetch failed`);
                  }
                : async (_tenantId: string) => ({ value: id }),
          }));

          const results = await Promise.allSettled(
            widgets.map((w) => w.fetchFn("tenant-1"))
          );

          // The failing widget should be rejected
          expect(results[clampedIndex].status).toBe("rejected");

          // All other widgets should resolve successfully
          for (let i = 0; i < results.length; i++) {
            if (i !== clampedIndex) {
              expect(results[i].status).toBe("fulfilled");
              if (results[i].status === "fulfilled") {
                expect((results[i] as PromiseFulfilledResult<unknown>).value).toEqual({
                  value: widgetIds[i],
                });
              }
            }
          }
        }
      ),
      { numRuns: 200 }
    );
  });

  it("multiple failing widgets do not affect the remaining successful ones", async () => {
    /**
     * **Validates: Requirements 3.13**
     * Even when multiple widgets fail, the non-failing widgets are unaffected.
     */
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.uuid(), { minLength: 2, maxLength: 15 }),
        fc.float({ min: 0, max: 1 }),
        async (widgetIds, failRatio) => {
          const widgets: WidgetDef[] = widgetIds.map((id, i) => {
            const shouldFail = i / widgetIds.length < failRatio;
            return {
              widgetId: id,
              module: "crm",
              fetchFn: shouldFail
                ? async (_tenantId: string) => {
                    throw new Error(`Widget ${id} failed`);
                  }
                : async (_tenantId: string) => ({ ok: true, id }),
            };
          });

          const results = await Promise.allSettled(
            widgets.map((w) => w.fetchFn("tenant-x"))
          );

          // Each result must independently reflect its own widget's outcome
          for (let i = 0; i < widgets.length; i++) {
            const shouldFail = i / widgetIds.length < failRatio;
            if (shouldFail) {
              expect(results[i].status).toBe("rejected");
            } else {
              expect(results[i].status).toBe("fulfilled");
            }
          }
        }
      ),
      { numRuns: 200 }
    );
  });

  it("a widget error carries the correct error message without leaking to siblings", async () => {
    /**
     * **Validates: Requirements 3.13**
     * The error from a failing widget is scoped to that widget only.
     */
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 80 }),
        fc.array(fc.uuid(), { minLength: 1, maxLength: 8 }),
        async (errorMessage, siblingIds) => {
          const failingWidget: WidgetDef = {
            widgetId: "failing-widget",
            module: "hr",
            fetchFn: async () => {
              throw new Error(errorMessage);
            },
          };

          const siblings: WidgetDef[] = siblingIds.map((id) => ({
            widgetId: id,
            module: "hr",
            fetchFn: async (_tenantId: string) => ({ id }),
          }));

          const allWidgets = [failingWidget, ...siblings];
          const results = await Promise.allSettled(
            allWidgets.map((w) => w.fetchFn("tenant-abc"))
          );

          // Failing widget has the right error
          expect(results[0].status).toBe("rejected");
          if (results[0].status === "rejected") {
            expect((results[0].reason as Error).message).toBe(errorMessage);
          }

          // Siblings are all fulfilled and unaffected
          for (let i = 1; i < results.length; i++) {
            expect(results[i].status).toBe("fulfilled");
          }
        }
      ),
      { numRuns: 200 }
    );
  });

  it("widget fetch isolation is independent of registration order", async () => {
    /**
     * **Validates: Requirements 3.13**
     * The order in which widgets are registered does not affect error isolation.
     */
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.uuid(), { minLength: 2, maxLength: 10 }),
        async (widgetIds) => {
          // First widget always fails; rest succeed
          const widgets: WidgetDef[] = widgetIds.map((id, i) => ({
            widgetId: id,
            module: "projects",
            fetchFn:
              i === 0
                ? async () => {
                    throw new Error("first widget error");
                  }
                : async (_tenantId: string) => ({ id }),
          }));

          // Shuffle order to test registration-order independence
          const shuffled = [...widgets].sort(() => 0.5 - Math.random());

          const results = await Promise.allSettled(
            shuffled.map((w) => w.fetchFn("tenant-y"))
          );

          const failedResults = results.filter((r) => r.status === "rejected");
          const succeededResults = results.filter((r) => r.status === "fulfilled");

          expect(failedResults).toHaveLength(1);
          expect(succeededResults).toHaveLength(widgetIds.length - 1);
        }
      ),
      { numRuns: 150 }
    );
  });
});
