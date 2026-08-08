// Feature: federated-dashboard-ui, Property 1: Design Token Propagation
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { tokens } from "@shared/src/tokens";

/**
 * Property 1: Design Token Propagation
 * For any token name in tokens.ts, the string value is a valid `var(--…)` reference.
 * Validates: Requirements 1.2, 1.5
 */

/** Flatten a nested tokens object into a flat array of [path, value] pairs */
function flattenTokens(obj: Record<string, unknown>, prefix = ""): [string, string][] {
  const result: [string, string][] = [];
  for (const [key, val] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof val === "string") {
      result.push([path, val]);
    } else if (typeof val === "object" && val !== null) {
      result.push(...flattenTokens(val as Record<string, unknown>, path));
    }
  }
  return result;
}

const VAR_PATTERN = /^var\(--[a-z][a-z0-9-]*\)$/;

const allTokenEntries = flattenTokens(tokens as unknown as Record<string, unknown>);

describe("Feature: federated-dashboard-ui, Property 1: Design Token Propagation", () => {
  it("every token value is a valid var(--…) CSS custom property reference", () => {
    // Verify we have tokens to test
    expect(allTokenEntries.length).toBeGreaterThan(0);

    for (const [path, value] of allTokenEntries) {
      expect(value, `Token "${path}" has value "${value}" which is not a valid var(--…) reference`)
        .toMatch(VAR_PATTERN);
    }
  });

  it("property-based: for any token path, the value matches var(--…) pattern", () => {
    const tokenPaths = allTokenEntries.map(([path]) => path);

    fc.assert(
      fc.property(
        fc.constantFrom(...tokenPaths),
        (path) => {
          const entry = allTokenEntries.find(([p]) => p === path);
          expect(entry).toBeDefined();
          const [, value] = entry!;
          expect(value).toMatch(VAR_PATTERN);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("no token value contains a hardcoded hex color literal", () => {
    const HEX_PATTERN = /#[0-9a-fA-F]{3,8}\b/;
    for (const [path, value] of allTokenEntries) {
      expect(value, `Token "${path}" contains a hardcoded hex literal: "${value}"`)
        .not.toMatch(HEX_PATTERN);
    }
  });

  it("no token value contains a hardcoded rgb/rgba literal", () => {
    const RGB_PATTERN = /rgba?\s*\(/;
    for (const [path, value] of allTokenEntries) {
      expect(value, `Token "${path}" contains a hardcoded rgb/rgba literal: "${value}"`)
        .not.toMatch(RGB_PATTERN);
    }
  });
});
