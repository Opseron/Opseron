/**
 * Unit tests for registerModuleWidgets and createWidgetDef
 * Validates: Requirements 7.2, 14.5
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type React from "react";
import type { WidgetDefinition, WidgetRenderProps } from "../../lib/widgetRegistry";

// ---------------------------------------------------------------------------
// We test against a local registry instance to avoid polluting the singleton.
// The logic under test is extracted and mirrored here so tests are hermetic.
// ---------------------------------------------------------------------------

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
// Helpers
// ---------------------------------------------------------------------------

const noop = (() => null) as unknown as React.ComponentType<WidgetRenderProps>;

function makeDef(overrides: Partial<WidgetDefinition> = {}): WidgetDefinition {
  return {
    widgetId: "test-widget",
    module: "finance",
    title: "Test Widget",
    type: "kpi",
    defaultPosition: { col: 1, row: 1, w: 3, h: 2 },
    fetchFn: vi.fn().mockResolvedValue({ value: 42 }),
    RenderComponent: noop,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// registerModuleWidgets unit tests
// ---------------------------------------------------------------------------

describe("registerModuleWidgets", () => {
  let registry: TestRegistry;
  let registerModuleWidgets: ReturnType<typeof makeRegisterModuleWidgets>;

  beforeEach(() => {
    registry = new TestRegistry();
    registerModuleWidgets = makeRegisterModuleWidgets(registry);
  });

  it("registers a single widget definition", () => {
    const def = makeDef({ widgetId: "finance-revenue", module: "finance" });
    registerModuleWidgets("finance", [def]);

    const result = registry.getForModules(["finance"]);
    expect(result).toHaveLength(1);
    expect(result[0]!.widgetId).toBe("finance-revenue");
  });

  it("registers multiple widget definitions for the same module", () => {
    const defs = [
      makeDef({ widgetId: "finance-revenue", module: "finance" }),
      makeDef({ widgetId: "finance-expenses", module: "finance" }),
      makeDef({ widgetId: "finance-net-income", module: "finance" }),
    ];
    registerModuleWidgets("finance", defs);

    const result = registry.getForModules(["finance"]);
    expect(result).toHaveLength(3);
    const ids = result.map(w => w.widgetId);
    expect(ids).toContain("finance-revenue");
    expect(ids).toContain("finance-expenses");
    expect(ids).toContain("finance-net-income");
  });

  it("overrides the module field with the provided module argument", () => {
    // Even if def.module says "crm", registerModuleWidgets("finance", ...) wins
    const def = makeDef({ widgetId: "finance-revenue", module: "crm" });
    registerModuleWidgets("finance", [def]);

    const result = registry.getForModules(["finance"]);
    expect(result).toHaveLength(1);
    expect(result[0]!.module).toBe("finance");

    // Should NOT appear under "crm"
    expect(registry.getForModules(["crm"])).toHaveLength(0);
  });

  it("duplicate widgetId registration overwrites the previous entry", () => {
    const fetchFnV1 = vi.fn().mockResolvedValue({ version: 1 });
    const fetchFnV2 = vi.fn().mockResolvedValue({ version: 2 });

    registerModuleWidgets("finance", [
      makeDef({ widgetId: "finance-revenue", fetchFn: fetchFnV1 }),
    ]);
    registerModuleWidgets("finance", [
      makeDef({ widgetId: "finance-revenue", fetchFn: fetchFnV2 }),
    ]);

    const result = registry.getForModules(["finance"]);
    // Only one entry — the second registration wins
    expect(result).toHaveLength(1);
    expect(result[0]!.fetchFn).toBe(fetchFnV2);
  });

  it("duplicate widgetId across different registerModuleWidgets calls overwrites", () => {
    registerModuleWidgets("finance", [
      makeDef({ widgetId: "shared-widget", title: "First" }),
    ]);
    registerModuleWidgets("finance", [
      makeDef({ widgetId: "shared-widget", title: "Second" }),
    ]);

    const all = registry.getAll();
    const found = all.filter(w => w.widgetId === "shared-widget");
    expect(found).toHaveLength(1);
    expect(found[0]!.title).toBe("Second");
  });

  it("registering an empty array is a no-op", () => {
    registerModuleWidgets("finance", []);
    expect(registry.getAll()).toHaveLength(0);
  });

  it("widgets from different modules are stored independently", () => {
    registerModuleWidgets("finance", [makeDef({ widgetId: "finance-revenue", module: "finance" })]);
    registerModuleWidgets("hr", [makeDef({ widgetId: "hr-headcount", module: "hr" })]);

    expect(registry.getForModules(["finance"])).toHaveLength(1);
    expect(registry.getForModules(["hr"])).toHaveLength(1);
    expect(registry.getForModules(["finance", "hr"])).toHaveLength(2);
  });

  it("preserves fetchFn and RenderComponent references exactly", () => {
    const fetchFn = vi.fn().mockResolvedValue({});
    const RenderComponent = vi.fn(() => null) as unknown as React.ComponentType<WidgetRenderProps>;
    const def = makeDef({ widgetId: "finance-revenue", fetchFn, RenderComponent });

    registerModuleWidgets("finance", [def]);

    const result = registry.getForModules(["finance"]);
    expect(result[0]!.fetchFn).toBe(fetchFn);
    expect(result[0]!.RenderComponent).toBe(RenderComponent);
  });
});

// ---------------------------------------------------------------------------
// createWidgetDef unit tests
// ---------------------------------------------------------------------------

// We import createWidgetDef directly from the source file.
// In tests, import.meta.env.DEV is true by default in vitest.
import { createWidgetDef } from "../../lib/createWidgetDef";

describe("createWidgetDef", () => {
  it("returns the definition unchanged when all fields are valid", () => {
    const def = makeDef();
    const result = createWidgetDef(def);
    expect(result).toBe(def); // identity — same reference
  });

  it("throws a descriptive error when widgetId is missing", () => {
    const def = makeDef({ widgetId: "" });
    expect(() => createWidgetDef(def)).toThrow(/widgetId/);
    expect(() => createWidgetDef(def)).toThrow(/required/);
  });

  it("throws a descriptive error when widgetId is whitespace-only", () => {
    const def = makeDef({ widgetId: "   " });
    expect(() => createWidgetDef(def)).toThrow(/widgetId/);
  });

  it("throws a descriptive error when module is missing", () => {
    const def = makeDef({ module: "" });
    expect(() => createWidgetDef(def)).toThrow(/module/);
    expect(() => createWidgetDef(def)).toThrow(/required/);
  });

  it("throws a descriptive error when fetchFn is missing", () => {
    const def = { ...makeDef(), fetchFn: undefined as unknown as WidgetDefinition["fetchFn"] };
    expect(() => createWidgetDef(def)).toThrow(/fetchFn/);
    expect(() => createWidgetDef(def)).toThrow(/required/);
  });

  it("throws a descriptive error when fetchFn is not a function", () => {
    const def = { ...makeDef(), fetchFn: "not-a-function" as unknown as WidgetDefinition["fetchFn"] };
    expect(() => createWidgetDef(def)).toThrow(/fetchFn/);
  });

  it("throws a descriptive error when RenderComponent is missing", () => {
    const def = { ...makeDef(), RenderComponent: undefined as unknown as WidgetDefinition["RenderComponent"] };
    expect(() => createWidgetDef(def)).toThrow(/RenderComponent/);
    expect(() => createWidgetDef(def)).toThrow(/required/);
  });

  it("throws a descriptive error when title is missing", () => {
    const def = makeDef({ title: "" });
    expect(() => createWidgetDef(def)).toThrow(/title/);
    expect(() => createWidgetDef(def)).toThrow(/required/);
  });

  it("throws a descriptive error when defaultPosition is malformed", () => {
    const def = {
      ...makeDef(),
      defaultPosition: { col: "1", row: 1, w: 3, h: 2 } as unknown as WidgetDefinition["defaultPosition"],
    };
    expect(() => createWidgetDef(def)).toThrow(/defaultPosition/);
  });

  it("error message includes the widgetId for easy debugging", () => {
    const def = makeDef({ widgetId: "finance-revenue", module: "" });
    expect(() => createWidgetDef(def)).toThrow(/finance-revenue/);
  });

  it("accepts optional requiredRoles and requiredPermissions without throwing", () => {
    const def = makeDef({
      requiredRoles: ["admin", "finance_manager"],
      requiredPermissions: ["finance:read"],
    });
    expect(() => createWidgetDef(def)).not.toThrow();
    expect(createWidgetDef(def)).toBe(def);
  });

  it("accepts a definition without optional fields without throwing", () => {
    const def = makeDef();
    delete (def as Partial<WidgetDefinition>).requiredRoles;
    delete (def as Partial<WidgetDefinition>).requiredPermissions;
    expect(() => createWidgetDef(def)).not.toThrow();
  });
});
