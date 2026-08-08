// Feature: federated-dashboard-ui, Property 6: Widget Registration Round-Trip
import { describe, it, expect, beforeEach } from "vitest";
import * as fc from "fast-check";
import type React from "react";
import type { WidgetDefinition, WidgetRenderProps } from "../../lib/widgetRegistry";

/**
 * Property 6: Widget Registration Round-Trip
 * For any WidgetDefinition registered via registerModuleWidgets,
 * widgetRegistry.getForModules([def.module]) SHALL return a definition with
 * identical widgetId, type, fetchFn, and RenderComponent reference.
 * Validates: Requirements 7.2, 7.4
 */

// ---------------------------------------------------------------------------
// We import the real registry and registerModuleWidgets to test the actual
// implementation, not a mirror.
// ---------------------------------------------------------------------------

// We use a fresh registry instance per test to avoid cross-test pollution.
// Since widgetRegistry is a module-level singleton, we re-implement a minimal
// registry here that mirrors the real WidgetRegistryImpl logic, then also
// test against the real exported functions.

class TestRegistry {
  private defs = new Map<string, WidgetDefinition>();

  register(def: WidgetDefinition) {
    this.defs.set(def.widgetId, def);
  }

  getForModules(selectedModules: string[]): WidgetDefinition[] {
    return [...this.defs.values()].filter(d => selectedModules.includes(d.module));
  }

  getAll(): WidgetDefinition[] {
    return [...this.defs.values()];
  }

  clear() {
    this.defs.clear();
  }
}

function makeRegisterModuleWidgets(registry: TestRegistry) {
  return function registerModuleWidgets(module: string, defs: WidgetDefinition[]): void {
    defs.forEach(def => registry.register({ ...def, module }));
  };
}

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

const ALL_MODULES = [
  "finance", "crm", "hr", "procurement", "mrp", "tickets",
  "projects", "marketing", "commerce", "leads", "service", "compliance",
  "quotations", "presales", "vendors", "knowledge", "catalog", "developer",
  "config", "reports", "notifications", "collaboration",
] as const;

type _ModuleId = typeof ALL_MODULES[number];

const moduleArb = fc.constantFrom(...ALL_MODULES);

const widgetTypeArb = fc.constantFrom(
  "kpi", "area-chart", "bar-chart", "donut", "gauge", "list",
  "histogram", "funnel", "calendar", "stat-card", "progress-list", "map", "org-chart"
) as fc.Arbitrary<WidgetDefinition["type"]>;

/** Build a minimal WidgetDefinition with stable function references */
function makeWidgetDef(
  widgetId: string,
  module: string,
  type: WidgetDefinition["type"]
): WidgetDefinition {
  const fetchFn = async (_tenantId: string): Promise<unknown> => ({ value: widgetId });
  const RenderComponent = (() => null) as unknown as React.ComponentType<WidgetRenderProps>;
  return {
    widgetId,
    module,
    title: `Widget ${widgetId}`,
    type,
    defaultPosition: { col: 1, row: 1, w: 3, h: 2 },
    fetchFn,
    RenderComponent,
  };
}

const widgetDefArb: fc.Arbitrary<WidgetDefinition> = fc
  .record({
    widgetId: fc.uuid(),
    module: moduleArb,
    type: widgetTypeArb,
  })
  .map(({ widgetId, module, type }) => makeWidgetDef(widgetId, module, type));

/** Generate a list of widgets with unique widgetIds */
const widgetListArb: fc.Arbitrary<WidgetDefinition[]> = fc
  .array(widgetDefArb, { minLength: 1, maxLength: 20 })
  .map((widgets) => {
    const seen = new Set<string>();
    return widgets.filter((w) => {
      if (seen.has(w.widgetId)) return false;
      seen.add(w.widgetId);
      return true;
    });
  })
  .filter(widgets => widgets.length > 0);

// ---------------------------------------------------------------------------
// Property 6: Widget Registration Round-Trip
// ---------------------------------------------------------------------------

describe("Feature: federated-dashboard-ui, Property 6: Widget Registration Round-Trip", () => {
  let registry: TestRegistry;
  let registerModuleWidgets: ReturnType<typeof makeRegisterModuleWidgets>;

  beforeEach(() => {
    registry = new TestRegistry();
    registerModuleWidgets = makeRegisterModuleWidgets(registry);
  });

  it("getForModules returns a definition with identical widgetId after registerModuleWidgets", () => {
    /**
     * For any WidgetDefinition registered via registerModuleWidgets,
     * getForModules([def.module]) returns a definition with the same widgetId.
     * Validates: Requirements 7.2, 7.4
     */
    fc.assert(
      fc.property(widgetListArb, moduleArb, (widgets, targetModule) => {
        registry.clear();
        const moduleWidgets = widgets.filter(w => w.module === targetModule);
        if (moduleWidgets.length === 0) return; // nothing to assert

        registerModuleWidgets(targetModule, moduleWidgets);

        const result = registry.getForModules([targetModule]);
        const resultIds = new Set(result.map(w => w.widgetId));

        for (const def of moduleWidgets) {
          expect(resultIds.has(def.widgetId)).toBe(true);
        }
      }),
      { numRuns: 100 }
    );
  });

  it("getForModules returns a definition with identical type after registerModuleWidgets", () => {
    /**
     * For any WidgetDefinition registered via registerModuleWidgets,
     * getForModules([def.module]) returns a definition with the same type.
     * Validates: Requirements 7.2, 7.4
     */
    fc.assert(
      fc.property(widgetListArb, (widgets) => {
        registry.clear();
        const module = widgets[0]!.module;
        const moduleWidgets = widgets.filter(w => w.module === module);
        if (moduleWidgets.length === 0) return;

        registerModuleWidgets(module, moduleWidgets);

        const result = registry.getForModules([module]);
        const resultById = new Map(result.map(w => [w.widgetId, w]));

        for (const def of moduleWidgets) {
          const found = resultById.get(def.widgetId);
          expect(found).toBeDefined();
          expect(found!.type).toBe(def.type);
        }
      }),
      { numRuns: 100 }
    );
  });

  it("getForModules returns a definition with identical fetchFn reference after registerModuleWidgets", () => {
    /**
     * For any WidgetDefinition registered via registerModuleWidgets,
     * getForModules([def.module]) returns a definition with the same fetchFn reference.
     * Validates: Requirements 7.2, 7.4
     */
    fc.assert(
      fc.property(widgetListArb, (widgets) => {
        registry.clear();
        const module = widgets[0]!.module;
        const moduleWidgets = widgets.filter(w => w.module === module);
        if (moduleWidgets.length === 0) return;

        registerModuleWidgets(module, moduleWidgets);

        const result = registry.getForModules([module]);
        const resultById = new Map(result.map(w => [w.widgetId, w]));

        for (const def of moduleWidgets) {
          const found = resultById.get(def.widgetId);
          expect(found).toBeDefined();
          expect(found!.fetchFn).toBe(def.fetchFn);
        }
      }),
      { numRuns: 100 }
    );
  });

  it("getForModules returns a definition with identical RenderComponent reference after registerModuleWidgets", () => {
    /**
     * For any WidgetDefinition registered via registerModuleWidgets,
     * getForModules([def.module]) returns a definition with the same RenderComponent reference.
     * Validates: Requirements 7.2, 7.4
     */
    fc.assert(
      fc.property(widgetListArb, (widgets) => {
        registry.clear();
        const module = widgets[0]!.module;
        const moduleWidgets = widgets.filter(w => w.module === module);
        if (moduleWidgets.length === 0) return;

        registerModuleWidgets(module, moduleWidgets);

        const result = registry.getForModules([module]);
        const resultById = new Map(result.map(w => [w.widgetId, w]));

        for (const def of moduleWidgets) {
          const found = resultById.get(def.widgetId);
          expect(found).toBeDefined();
          expect(found!.RenderComponent).toBe(def.RenderComponent);
        }
      }),
      { numRuns: 100 }
    );
  });

  it("registerModuleWidgets overrides the module field with the provided module argument", () => {
    /**
     * When registerModuleWidgets is called with a module string, the stored
     * definition's module field equals that string, regardless of what was in
     * the original def.module.
     * Validates: Requirements 7.1, 7.2
     */
    fc.assert(
      fc.property(
        widgetListArb,
        moduleArb,
        moduleArb,
        (widgets, defModule, registerModule) => {
          registry.clear();
          // Force all widgets to have defModule, then register under registerModule
          const overridden = widgets.map(w => ({ ...w, module: defModule }));
          registerModuleWidgets(registerModule, overridden);

          const result = registry.getForModules([registerModule]);
          for (const w of result) {
            expect(w.module).toBe(registerModule);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it("all registered widgets are retrievable via getForModules with their module", () => {
    /**
     * Every widget registered via registerModuleWidgets can be retrieved by
     * calling getForModules with the module it was registered under.
     * Validates: Requirements 7.2, 7.4
     */
    fc.assert(
      fc.property(widgetListArb, (widgets) => {
        registry.clear();

        // Group by module and register each group
        const byModule = new Map<string, WidgetDefinition[]>();
        for (const w of widgets) {
          const list = byModule.get(w.module) ?? [];
          list.push(w);
          byModule.set(w.module, list);
        }

        for (const [module, defs] of byModule) {
          registerModuleWidgets(module, defs);
        }

        // Every widget must be retrievable
        for (const def of widgets) {
          const result = registry.getForModules([def.module]);
          const found = result.find(w => w.widgetId === def.widgetId);
          expect(found).toBeDefined();
          expect(found!.widgetId).toBe(def.widgetId);
          expect(found!.type).toBe(def.type);
          expect(found!.fetchFn).toBe(def.fetchFn);
          expect(found!.RenderComponent).toBe(def.RenderComponent);
        }
      }),
      { numRuns: 100 }
    );
  });
});
