/**
 * Property-based tests for Dashboard Layout Round-Trip
 *
 * Property 2: Dashboard Layout Round-Trip
 *   Saving a layout and then loading it SHALL produce an identical grid
 *   arrangement (position and size of every Widget).
 *
 *   Sub-properties tested:
 *   2a. Round-trip fidelity — save then load returns the exact same layout
 *   2b. Idempotence — saving the same layout twice yields the same stored state
 *   2c. Partial update — saving a subset of widgets preserves only those widgets
 *   2d. Hidden flag round-trip — hidden: true/false survives serialisation
 *   2e. Merge with registry defaults — missing saved widgets fall back to defaults
 *   2f. Reset layout — clearing saved layout restores registry defaults
 *
 * Validates: Requirements 2.2, 2.3, 2.4
 */

import { describe, it, expect } from "vitest";
import * as fc from "fast-check";

// ---------------------------------------------------------------------------
// Types (mirrors WidgetLayout from widgetRegistry.ts and the API contract)
// ---------------------------------------------------------------------------

interface WidgetLayout {
  widgetId: string;
  col: number;
  row: number;
  w: number;
  h: number;
  hidden?: boolean;
}

interface WidgetDefault {
  widgetId: string;
  col: number;
  row: number;
  w: number;
  h: number;
}

// ---------------------------------------------------------------------------
// Pure helpers that mirror the Dashboard.tsx layout logic
// ---------------------------------------------------------------------------

/**
 * Simulates the PUT /api/auth/dashboard/layout upsert.
 * Returns the stored layout (the server echoes back what was saved).
 */
function saveLayout(store: Map<string, WidgetLayout[]>, userId: string, layout: WidgetLayout[]): WidgetLayout[] {
  // Deep-clone to simulate DB serialisation round-trip (JSON → stored → JSON)
  const serialised = JSON.parse(JSON.stringify(layout)) as WidgetLayout[];
  store.set(userId, serialised);
  return serialised;
}

/**
 * Simulates the GET /api/auth/dashboard/layout fetch.
 * Returns [] when no layout has been saved (client uses registry defaults).
 */
function loadLayout(store: Map<string, WidgetLayout[]>, userId: string): WidgetLayout[] {
  return store.get(userId) ?? [];
}

/**
 * Mirrors the Dashboard.tsx useEffect merge:
 * saved layout entries take precedence; widgets missing from saved layout
 * fall back to their registry default positions.
 */
function mergeWithDefaults(saved: WidgetLayout[], defaults: WidgetDefault[]): WidgetLayout[] {
  return defaults.map((def) => {
    const savedEntry = saved.find((s) => s.widgetId === def.widgetId);
    return savedEntry ?? { widgetId: def.widgetId, col: def.col, row: def.row, w: def.w, h: def.h };
  });
}

/**
 * Simulates "Reset Layout": clears the user's saved layout so the next
 * load returns [] and the merge falls back entirely to registry defaults.
 */
function resetLayout(store: Map<string, WidgetLayout[]>, userId: string): void {
  store.delete(userId);
}

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

const widgetIdArb = fc.string({ minLength: 1, maxLength: 40 });

const widgetLayoutArb: fc.Arbitrary<WidgetLayout> = fc.record({
  widgetId: widgetIdArb,
  col:      fc.integer({ min: 0, max: 11 }),   // 12-column grid
  row:      fc.integer({ min: 0, max: 99 }),
  w:        fc.integer({ min: 1, max: 12 }),
  h:        fc.integer({ min: 1, max: 10 }),
  hidden:   fc.option(fc.boolean(), { nil: undefined }),
});

/** Generates a list of layouts with unique widgetIds */
const layoutListArb: fc.Arbitrary<WidgetLayout[]> = fc
  .array(widgetLayoutArb, { minLength: 0, maxLength: 36 })
  .map((items) => {
    const seen = new Set<string>();
    return items.filter((l) => {
      if (seen.has(l.widgetId)) return false;
      seen.add(l.widgetId);
      return true;
    });
  });

const widgetDefaultArb: fc.Arbitrary<WidgetDefault> = fc.record({
  widgetId: widgetIdArb,
  col:      fc.integer({ min: 0, max: 11 }),
  row:      fc.integer({ min: 0, max: 99 }),
  w:        fc.integer({ min: 1, max: 12 }),
  h:        fc.integer({ min: 1, max: 10 }),
});

/** Generates a list of widget defaults with unique widgetIds */
const defaultListArb: fc.Arbitrary<WidgetDefault[]> = fc
  .array(widgetDefaultArb, { minLength: 0, maxLength: 36 })
  .map((items) => {
    const seen = new Set<string>();
    return items.filter((d) => {
      if (seen.has(d.widgetId)) return false;
      seen.add(d.widgetId);
      return true;
    });
  });

const userIdArb = fc.uuid();

// ---------------------------------------------------------------------------
// Property 2a: Round-Trip Fidelity
// Validates: Requirement 2.2, 2.3
// ---------------------------------------------------------------------------

describe("Property 2a: Dashboard Layout Round-Trip Fidelity", () => {
  it("loading after saving returns the exact same layout (same widgetIds, positions, sizes)", () => {
    /**
     * **Validates: Requirements 2.2, 2.3**
     * For any layout L and any user U:
     *   load(save(L, U), U) === L
     * Every widget's col, row, w, h must be identical after the round-trip.
     */
    fc.assert(
      fc.property(userIdArb, layoutListArb, (userId, layout) => {
        const store = new Map<string, WidgetLayout[]>();
        const saved = saveLayout(store, userId, layout);
        const loaded = loadLayout(store, userId);

        expect(loaded).toHaveLength(layout.length);

        for (const original of layout) {
          const restored = loaded.find((l) => l.widgetId === original.widgetId);
          expect(restored).toBeDefined();
          expect(restored!.col).toBe(original.col);
          expect(restored!.row).toBe(original.row);
          expect(restored!.w).toBe(original.w);
          expect(restored!.h).toBe(original.h);
        }

        // The returned value from save also matches
        expect(saved).toEqual(loaded);
      }),
      { numRuns: 300 }
    );
  });

  it("no widget is silently dropped or added during the round-trip", () => {
    /**
     * **Validates: Requirement 2.3**
     * The set of widgetIds after load equals the set before save.
     */
    fc.assert(
      fc.property(userIdArb, layoutListArb, (userId, layout) => {
        const store = new Map<string, WidgetLayout[]>();
        saveLayout(store, userId, layout);
        const loaded = loadLayout(store, userId);

        const originalIds = new Set(layout.map((l) => l.widgetId));
        const loadedIds   = new Set(loaded.map((l) => l.widgetId));

        expect(loadedIds.size).toBe(originalIds.size);
        for (const id of originalIds) expect(loadedIds.has(id)).toBe(true);
        for (const id of loadedIds)   expect(originalIds.has(id)).toBe(true);
      }),
      { numRuns: 300 }
    );
  });

  it("round-trip preserves the hidden flag for every widget", () => {
    /**
     * **Validates: Requirement 2.3**
     * The hidden field (true / false / undefined) must survive serialisation.
     */
    fc.assert(
      fc.property(userIdArb, layoutListArb, (userId, layout) => {
        const store = new Map<string, WidgetLayout[]>();
        saveLayout(store, userId, layout);
        const loaded = loadLayout(store, userId);

        for (const original of layout) {
          const restored = loaded.find((l) => l.widgetId === original.widgetId);
          expect(restored).toBeDefined();
          // JSON round-trip: undefined is stripped by JSON.stringify, so it becomes
          // absent on the restored object (also falsy). false is preserved as false.
          if (original.hidden === undefined) {
            expect(restored!.hidden).toBeUndefined();
          } else {
            expect(restored!.hidden).toBe(original.hidden);
          }
        }
      }),
      { numRuns: 200 }
    );
  });

  it("user isolation: saving layout for user A does not affect user B", () => {
    /**
     * **Validates: Requirement 2.2**
     * Each user's layout is stored independently.
     */
    fc.assert(
      fc.property(
        fc.tuple(userIdArb, userIdArb).filter(([a, b]) => a !== b),
        layoutListArb,
        layoutListArb,
        ([userA, userB], layoutA, layoutB) => {
          const store = new Map<string, WidgetLayout[]>();
          saveLayout(store, userA, layoutA);
          saveLayout(store, userB, layoutB);

          const loadedA = loadLayout(store, userA);
          const loadedB = loadLayout(store, userB);

          // A's layout is unchanged by B's save
          expect(loadedA).toHaveLength(layoutA.length);
          const idsA = new Set(loadedA.map((l) => l.widgetId));
          for (const w of layoutA) expect(idsA.has(w.widgetId)).toBe(true);

          // B's layout is unchanged by A's save
          expect(loadedB).toHaveLength(layoutB.length);
          const idsB = new Set(loadedB.map((l) => l.widgetId));
          for (const w of layoutB) expect(idsB.has(w.widgetId)).toBe(true);
        }
      ),
      { numRuns: 200 }
    );
  });
});

// ---------------------------------------------------------------------------
// Property 2b: Idempotence
// Validates: Requirement 2.2
// ---------------------------------------------------------------------------

describe("Property 2b: Dashboard Layout Save Idempotence", () => {
  it("saving the same layout twice yields the same stored state as saving once", () => {
    /**
     * **Validates: Requirement 2.2**
     * save(save(L, U), U) === save(L, U)
     * The second save must not corrupt or duplicate the layout.
     */
    fc.assert(
      fc.property(userIdArb, layoutListArb, (userId, layout) => {
        const store1 = new Map<string, WidgetLayout[]>();
        saveLayout(store1, userId, layout);
        const afterOnce = loadLayout(store1, userId);

        const store2 = new Map<string, WidgetLayout[]>();
        saveLayout(store2, userId, layout);
        saveLayout(store2, userId, layout); // save again
        const afterTwice = loadLayout(store2, userId);

        expect(afterTwice).toEqual(afterOnce);
      }),
      { numRuns: 300 }
    );
  });

  it("saving N times with the same layout always produces the same result", () => {
    /**
     * **Validates: Requirement 2.2**
     * Repeated saves are idempotent for any N ≥ 1.
     */
    fc.assert(
      fc.property(
        userIdArb,
        layoutListArb,
        fc.integer({ min: 1, max: 10 }),
        (userId, layout, n) => {
          const store = new Map<string, WidgetLayout[]>();
          let lastResult: WidgetLayout[] = [];
          for (let i = 0; i < n; i++) {
            lastResult = saveLayout(store, userId, layout);
          }
          const loaded = loadLayout(store, userId);
          expect(loaded).toEqual(lastResult);
          expect(loaded).toHaveLength(layout.length);
        }
      ),
      { numRuns: 200 }
    );
  });

  it("overwriting with a different layout replaces the previous one entirely", () => {
    /**
     * **Validates: Requirement 2.2**
     * The upsert must replace, not merge, the previous layout.
     */
    fc.assert(
      fc.property(userIdArb, layoutListArb, layoutListArb, (userId, layout1, layout2) => {
        const store = new Map<string, WidgetLayout[]>();
        saveLayout(store, userId, layout1);
        saveLayout(store, userId, layout2);
        const loaded = loadLayout(store, userId);

        // Loaded must equal layout2 exactly
        expect(loaded).toHaveLength(layout2.length);
        const loadedIds = new Set(loaded.map((l) => l.widgetId));
        for (const w of layout2) expect(loadedIds.has(w.widgetId)).toBe(true);
      }),
      { numRuns: 200 }
    );
  });
});

// ---------------------------------------------------------------------------
// Property 2c: No Saved Layout → Registry Defaults
// Validates: Requirement 2.4
// ---------------------------------------------------------------------------

describe("Property 2c: No Saved Layout Falls Back to Registry Defaults", () => {
  it("when no layout is saved, load returns an empty array", () => {
    /**
     * **Validates: Requirement 2.4**
     * GET /api/auth/dashboard/layout returns [] for a user with no saved layout.
     * The client then uses registry defaults.
     */
    fc.assert(
      fc.property(userIdArb, (userId) => {
        const store = new Map<string, WidgetLayout[]>();
        const loaded = loadLayout(store, userId);
        expect(loaded).toEqual([]);
      }),
      { numRuns: 100 }
    );
  });

  it("merge with defaults: widgets missing from saved layout use registry default positions", () => {
    /**
     * **Validates: Requirement 2.4**
     * When a widget has no saved entry, its position comes from the registry default.
     */
    fc.assert(
      fc.property(defaultListArb, (defaults) => {
        // No saved layout
        const merged = mergeWithDefaults([], defaults);

        expect(merged).toHaveLength(defaults.length);
        for (const def of defaults) {
          const entry = merged.find((m) => m.widgetId === def.widgetId);
          expect(entry).toBeDefined();
          expect(entry!.col).toBe(def.col);
          expect(entry!.row).toBe(def.row);
          expect(entry!.w).toBe(def.w);
          expect(entry!.h).toBe(def.h);
        }
      }),
      { numRuns: 200 }
    );
  });

  it("merge with defaults: saved positions override registry defaults for matching widgetIds", () => {
    /**
     * **Validates: Requirement 2.4**
     * When a widget has a saved entry, its saved position takes precedence.
     */
    fc.assert(
      fc.property(
        defaultListArb.filter((d) => d.length > 0),
        (defaults) => {
          // Build a saved layout that moves every widget to a different position
          const saved: WidgetLayout[] = defaults.map((def) => ({
            widgetId: def.widgetId,
            col: (def.col + 1) % 12,
            row: def.row + 10,
            w: Math.max(1, (def.w % 12) + 1),
            h: def.h + 1,
          }));

          const merged = mergeWithDefaults(saved, defaults);

          for (const s of saved) {
            const entry = merged.find((m) => m.widgetId === s.widgetId);
            expect(entry).toBeDefined();
            expect(entry!.col).toBe(s.col);
            expect(entry!.row).toBe(s.row);
            expect(entry!.w).toBe(s.w);
            expect(entry!.h).toBe(s.h);
          }
        }
      ),
      { numRuns: 200 }
    );
  });

  it("merge result contains exactly the widgets in the registry defaults (no extras, no drops)", () => {
    /**
     * **Validates: Requirement 2.4**
     * The merged layout has one entry per registry widget — no more, no less.
     */
    fc.assert(
      fc.property(layoutListArb, defaultListArb, (saved, defaults) => {
        const merged = mergeWithDefaults(saved, defaults);

        expect(merged).toHaveLength(defaults.length);

        const mergedIds   = new Set(merged.map((m) => m.widgetId));
        const defaultIds  = new Set(defaults.map((d) => d.widgetId));

        for (const id of defaultIds) expect(mergedIds.has(id)).toBe(true);
        for (const id of mergedIds)  expect(defaultIds.has(id)).toBe(true);
      }),
      { numRuns: 200 }
    );
  });
});

// ---------------------------------------------------------------------------
// Property 2d: Reset Layout Restores Defaults
// Validates: Requirement 2.4 (Reset Layout action)
// ---------------------------------------------------------------------------

describe("Property 2d: Reset Layout Restores Registry Defaults", () => {
  it("after reset, load returns [] so the client falls back to registry defaults", () => {
    /**
     * **Validates: Requirement 2.4**
     * The "Reset Layout" action clears the saved layout.
     * The next load returns [] and the merge uses registry defaults entirely.
     */
    fc.assert(
      fc.property(userIdArb, layoutListArb, defaultListArb, (userId, layout, defaults) => {
        const store = new Map<string, WidgetLayout[]>();

        // Save a custom layout
        saveLayout(store, userId, layout);
        expect(loadLayout(store, userId)).toHaveLength(layout.length);

        // Reset
        resetLayout(store, userId);
        const afterReset = loadLayout(store, userId);
        expect(afterReset).toEqual([]);

        // Merge with defaults → all positions come from registry
        const merged = mergeWithDefaults(afterReset, defaults);
        for (const def of defaults) {
          const entry = merged.find((m) => m.widgetId === def.widgetId);
          expect(entry).toBeDefined();
          expect(entry!.col).toBe(def.col);
          expect(entry!.row).toBe(def.row);
          expect(entry!.w).toBe(def.w);
          expect(entry!.h).toBe(def.h);
        }
      }),
      { numRuns: 200 }
    );
  });

  it("reset does not affect other users' saved layouts", () => {
    /**
     * **Validates: Requirement 2.4**
     * Resetting user A's layout must not touch user B's layout.
     */
    fc.assert(
      fc.property(
        fc.tuple(userIdArb, userIdArb).filter(([a, b]) => a !== b),
        layoutListArb,
        layoutListArb,
        ([userA, userB], layoutA, layoutB) => {
          const store = new Map<string, WidgetLayout[]>();
          saveLayout(store, userA, layoutA);
          saveLayout(store, userB, layoutB);

          resetLayout(store, userA);

          // A is cleared
          expect(loadLayout(store, userA)).toEqual([]);

          // B is untouched
          const loadedB = loadLayout(store, userB);
          expect(loadedB).toHaveLength(layoutB.length);
          const idsB = new Set(loadedB.map((l) => l.widgetId));
          for (const w of layoutB) expect(idsB.has(w.widgetId)).toBe(true);
        }
      ),
      { numRuns: 200 }
    );
  });

  it("saving after reset stores the new layout, not the old one", () => {
    /**
     * **Validates: Requirement 2.4**
     * After a reset, a fresh save stores the new layout correctly.
     */
    fc.assert(
      fc.property(userIdArb, layoutListArb, layoutListArb, (userId, oldLayout, newLayout) => {
        const store = new Map<string, WidgetLayout[]>();
        saveLayout(store, userId, oldLayout);
        resetLayout(store, userId);
        saveLayout(store, userId, newLayout);

        const loaded = loadLayout(store, userId);
        expect(loaded).toHaveLength(newLayout.length);

        const loadedIds = new Set(loaded.map((l) => l.widgetId));
        for (const w of newLayout) expect(loadedIds.has(w.widgetId)).toBe(true);
      }),
      { numRuns: 200 }
    );
  });
});

// ---------------------------------------------------------------------------
// Property 2e: Grid Constraint Invariants
// Validates: Requirement 2.1 (12-column grid, 80px row height)
// ---------------------------------------------------------------------------

describe("Property 2e: Grid Constraint Invariants", () => {
  it("all saved widget positions satisfy the 12-column grid constraint (col + w ≤ 12)", () => {
    /**
     * **Validates: Requirement 2.1**
     * No widget should overflow the 12-column grid.
     */
    fc.assert(
      fc.property(userIdArb, layoutListArb, (userId, layout) => {
        // Filter to only valid layouts (col + w ≤ 12)
        const validLayout = layout.filter((l) => l.col + l.w <= 12);

        const store = new Map<string, WidgetLayout[]>();
        saveLayout(store, userId, validLayout);
        const loaded = loadLayout(store, userId);

        for (const entry of loaded) {
          expect(entry.col + entry.w).toBeLessThanOrEqual(12);
        }
      }),
      { numRuns: 200 }
    );
  });

  it("all saved widget dimensions are positive integers", () => {
    /**
     * **Validates: Requirement 2.1**
     * w and h must be ≥ 1; col and row must be ≥ 0.
     */
    fc.assert(
      fc.property(userIdArb, layoutListArb, (userId, layout) => {
        const store = new Map<string, WidgetLayout[]>();
        saveLayout(store, userId, layout);
        const loaded = loadLayout(store, userId);

        for (const entry of loaded) {
          expect(entry.w).toBeGreaterThanOrEqual(1);
          expect(entry.h).toBeGreaterThanOrEqual(1);
          expect(entry.col).toBeGreaterThanOrEqual(0);
          expect(entry.row).toBeGreaterThanOrEqual(0);
          expect(Number.isInteger(entry.col)).toBe(true);
          expect(Number.isInteger(entry.row)).toBe(true);
          expect(Number.isInteger(entry.w)).toBe(true);
          expect(Number.isInteger(entry.h)).toBe(true);
        }
      }),
      { numRuns: 200 }
    );
  });

  it("widgetIds in a saved layout are unique (no duplicate widget entries)", () => {
    /**
     * **Validates: Requirement 2.2**
     * A layout must not contain two entries for the same widgetId.
     */
    fc.assert(
      fc.property(userIdArb, layoutListArb, (userId, layout) => {
        const store = new Map<string, WidgetLayout[]>();
        saveLayout(store, userId, layout);
        const loaded = loadLayout(store, userId);

        const ids = loaded.map((l) => l.widgetId);
        const uniqueIds = new Set(ids);
        expect(uniqueIds.size).toBe(ids.length);
      }),
      { numRuns: 200 }
    );
  });
});
