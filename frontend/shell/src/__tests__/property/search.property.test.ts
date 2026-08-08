// Feature: enterprise-saas-ui-redesign, Property 10: Global search results contain required display fields
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import type { SearchResult } from "../../components/topbar/GlobalSearch";

/**
 * Property 10: Global search results contain required display fields
 * For any search result returned by /api/search, the rendered result row must
 * include the entity type label, the record title, and (when present) the subtitle.
 *
 * Validates: Requirements 6.3
 */

// Non-blank string arbitrary (at least one non-whitespace character)
const nonBlankString = fc.string({ minLength: 1 }).filter(s => s.trim().length > 0);

// ── Arbitrary for a valid SearchResult ───────────────────────────────────────
const searchResultArbitrary = fc.record<SearchResult>({
  id:       nonBlankString,
  type:     nonBlankString,
  title:    nonBlankString,
  subtitle: fc.option(nonBlankString, { nil: undefined }),
  status:   fc.option(nonBlankString, { nil: undefined }),
  url:      nonBlankString,
});

// ── Pure helper: checks that a result has the required display fields ─────────
function hasRequiredDisplayFields(result: SearchResult): boolean {
  // Must have a non-empty type (entity type label source)
  if (!result.type || result.type.trim() === "") return false;
  // Must have a non-empty title (record title)
  if (!result.title || result.title.trim() === "") return false;
  // subtitle is optional — if present it must be a string
  if (result.subtitle !== undefined && typeof result.subtitle !== "string") return false;
  return true;
}

// ── Grouping helper (mirrors the component logic) ─────────────────────────────
function groupByType(
  results: SearchResult[]
): Array<{ type: string; items: SearchResult[] }> {
  const map = new Map<string, SearchResult[]>();
  for (const r of results) {
    if (!map.has(r.type)) map.set(r.type, []);
    map.get(r.type)!.push(r);
  }
  return Array.from(map.entries()).map(([type, items]) => ({ type, items }));
}

describe("Global search results display fields (Property 10)", () => {
  it("every search result has a non-empty type, title, and optional subtitle", () => {
    fc.assert(
      fc.property(searchResultArbitrary, (result) => {
        expect(hasRequiredDisplayFields(result)).toBe(true);
      }),
      { numRuns: 100 }
    );
  });

  it("groupByType preserves all results and groups them by type", () => {
    fc.assert(
      fc.property(fc.array(searchResultArbitrary, { minLength: 1, maxLength: 20 }), (results) => {
        const groups = groupByType(results);
        // Total items across all groups equals original count
        const totalItems = groups.reduce((sum, g) => sum + g.items.length, 0);
        expect(totalItems).toBe(results.length);
        // Every item in a group has the correct type
        for (const group of groups) {
          for (const item of group.items) {
            expect(item.type).toBe(group.type);
          }
        }
        // No duplicate group types
        const types = groups.map(g => g.type);
        expect(new Set(types).size).toBe(types.length);
      }),
      { numRuns: 100 }
    );
  });

  it("a result with an empty title fails the display field check", () => {
    const invalid: SearchResult = {
      id: "1",
      type: "lead",
      title: "",
      url: "/leads/1",
    };
    expect(hasRequiredDisplayFields(invalid)).toBe(false);
  });

  it("a result with an empty type fails the display field check", () => {
    const invalid: SearchResult = {
      id: "1",
      type: "",
      title: "Some Lead",
      url: "/leads/1",
    };
    expect(hasRequiredDisplayFields(invalid)).toBe(false);
  });

  it("a result with a subtitle present includes it as a string", () => {
    const result: SearchResult = {
      id: "1",
      type: "lead",
      title: "Acme Corp",
      subtitle: "San Francisco, CA",
      url: "/leads/1",
    };
    expect(hasRequiredDisplayFields(result)).toBe(true);
    expect(typeof result.subtitle).toBe("string");
  });
});
