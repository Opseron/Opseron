import { describe, it, expect } from "vitest";
import { canAccess } from "@shared/lib/accessControl";
import { getRegisteredModules, HERO_FOCUS_MODULE } from "../../modules/moduleRegistry";

const user = {
  id: "1",
  email: "test@example.com",
  firstName: "T",
  lastName: "U",
  role: "finance_manager",
  tenantId: "tenant-1",
  tenantName: "Tenant",
  permissions: ["finance:read"],
  moduleRoles: {},
};

describe("stabilization architecture", () => {
  it("centralizes access checks in canAccess", () => {
    expect(
      canAccess(user, "/finance", "finance", {
        selectedModules: ["finance", "crm"],
        allowedRoutes: ["/finance"],
      }, ["finance_manager"]),
    ).toBe(true);

    expect(
      canAccess(user, "/hr", "hr", {
        selectedModules: ["finance"],
        allowedRoutes: ["/finance"],
      }, ["hr_manager"]),
    ).toBe(false);
  });

  it("enforces module contract and hero focus", () => {
    const modules = getRegisteredModules();
    expect(modules.length).toBeGreaterThan(10);
    expect(modules.every((m) => m.routes.length > 0 && !!m.nav && !!m.permissions)).toBe(true);
    expect(HERO_FOCUS_MODULE).toBe("crm");
  });

  it("registers collaboration and notifications through the module contract", () => {
    const modules = getRegisteredModules();
    const byId = Object.fromEntries(modules.map((m) => [m.id, m]));

    expect(byId["collaboration"]).toBeDefined();
    expect(byId["collaboration"].nav).toEqual({ label: "Activity", href: "/activity", priority: 21, focusTier: "secondary" });
    expect(byId["collaboration"].permissions).toEqual({});
    expect(byId["collaboration"].routes).toEqual([{ path: "/activity/*", module: "collaboration", kind: "app" }]);

    expect(byId["notifications"]).toBeDefined();
    expect(byId["notifications"].nav).toEqual({ label: "Notifications", href: "/notifications", priority: 20, focusTier: "secondary" });
    expect(byId["notifications"].permissions).toEqual({});
    expect(byId["notifications"].routes).toEqual([{ path: "/notifications/*", module: "notifications", kind: "app" }]);
  });
});
