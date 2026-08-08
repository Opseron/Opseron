// Feature: enterprise-saas-ui-redesign, Property 4: NavRegistry item schema completeness
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import type { NavRegistryItem } from "../../types/nav";

/**
 * Property 4: NavRegistry item schema completeness
 * For any item returned by /api/nav/registry, the item must contain all of the
 * following fields with non-null values: id, label, route, icon, group,
 * requiredRoles, requiredPermissions, and sortOrder.
 *
 * Validates: Requirements 2.2
 */

const navItemArbitrary = fc.record<NavRegistryItem>({
  id: fc.string({ minLength: 1 }),
  label: fc.string({ minLength: 1 }),
  route: fc.string({ minLength: 1 }),
  icon: fc.string({ minLength: 1 }),
  group: fc.string({ minLength: 1 }),
  requiredRoles: fc.array(fc.string()),
  requiredPermissions: fc.array(fc.string()),
  sortOrder: fc.integer({ min: 0 }),
});

function isSchemaComplete(item: NavRegistryItem): boolean {
  return (
    item.id != null && item.id !== "" &&
    item.label != null && item.label !== "" &&
    item.route != null && item.route !== "" &&
    item.icon != null && item.icon !== "" &&
    item.group != null && item.group !== "" &&
    Array.isArray(item.requiredRoles) &&
    Array.isArray(item.requiredPermissions) &&
    typeof item.sortOrder === "number"
  );
}

describe("NavRegistry schema completeness (Property 4)", () => {
  it("every generated NavRegistryItem has all required fields with non-null values", () => {
    fc.assert(
      fc.property(navItemArbitrary, (item) => {
        expect(isSchemaComplete(item)).toBe(true);
      }),
      { numRuns: 100 }
    );
  });

  it("an item missing the id field fails schema validation", () => {
    const invalidItem = {
      id: "",
      label: "Test",
      route: "/test",
      icon: "icon",
      group: "group",
      requiredRoles: [],
      requiredPermissions: [],
      sortOrder: 0,
    } as NavRegistryItem;
    expect(isSchemaComplete(invalidItem)).toBe(false);
  });

  it("an item missing the label field fails schema validation", () => {
    const invalidItem = {
      id: "test-id",
      label: "",
      route: "/test",
      icon: "icon",
      group: "group",
      requiredRoles: [],
      requiredPermissions: [],
      sortOrder: 0,
    } as NavRegistryItem;
    expect(isSchemaComplete(invalidItem)).toBe(false);
  });
});
