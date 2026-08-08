// Feature: federated-dashboard-ui, Property 3: Density Multiplier Consistency
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import * as fs from "fs";
import * as path from "path";

/**
 * Property 3: Density Multiplier Consistency
 * compact overrides ≤ 0.75× default and comfortable overrides ≥ 1.25× default
 * for all spacing and font-size tokens.
 * Validates: Requirements 1.4, 13.4
 */

const CSS_PATH = path.resolve(__dirname, "../../../../shared/styles/global.css");
const cssContent = fs.readFileSync(CSS_PATH, "utf-8");

/** Parse rem value to a number (strips "rem" suffix) */
function parseRem(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed.endsWith("rem")) {
    const num = parseFloat(trimmed);
    return isNaN(num) ? null : num;
  }
  return null;
}

/** Extract token→value map from a CSS block (rem values only) */
function extractRemTokens(block: string): Map<string, number> {
  const map = new Map<string, number>();
  const matches = block.matchAll(/--([a-z][a-z0-9-]+)\s*:\s*([^;]+);/g);
  for (const m of matches) {
    const name = `--${m[1]}`;
    const val = parseRem(m[2]);
    if (val !== null) {
      map.set(name, val);
    }
  }
  return map;
}

/** Extract the content of a CSS selector block */
function extractBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, "s");
  const match = css.match(re);
  return match ? match[1] : "";
}

const rootBlock       = extractBlock(cssContent, ":root");
const compactBlock    = extractBlock(cssContent, '[data-density="compact"]');
const comfortBlock    = extractBlock(cssContent, '[data-density="comfortable"]');

const rootTokens    = extractRemTokens(rootBlock);
const compactTokens = extractRemTokens(compactBlock);
const comfortTokens = extractRemTokens(comfortBlock);

// Spacing and font-size tokens that should be overridden by density
const DENSITY_TOKEN_PREFIXES = ["--space-", "--text-"];

function isDensityToken(name: string): boolean {
  return DENSITY_TOKEN_PREFIXES.some((p) => name.startsWith(p));
}

const densityRootTokens = [...rootTokens.entries()].filter(([name]) => isDensityToken(name));

const COMPACT_MAX_RATIO    = 0.75;
const COMFORTABLE_MIN_RATIO = 1.25;
// Allow a small floating-point tolerance
const TOLERANCE = 0.001;

describe("Feature: federated-dashboard-ui, Property 3: Density Multiplier Consistency", () => {
  it("global.css contains compact and comfortable density blocks", () => {
    expect(compactBlock.length).toBeGreaterThan(0);
    expect(comfortBlock.length).toBeGreaterThan(0);
  });

  it("compact density block overrides spacing/font-size tokens", () => {
    expect(compactTokens.size).toBeGreaterThan(0);
  });

  it("comfortable density block overrides spacing/font-size tokens", () => {
    expect(comfortTokens.size).toBeGreaterThan(0);
  });

  it("every compact override is ≤ 0.75× the :root default value", () => {
    const violations: string[] = [];
    for (const [name, compactVal] of compactTokens) {
      if (!isDensityToken(name)) continue;
      const rootVal = rootTokens.get(name);
      if (rootVal == null || rootVal === 0) continue;
      const ratio = compactVal / rootVal;
      if (ratio > COMPACT_MAX_RATIO + TOLERANCE) {
        violations.push(
          `${name}: compact=${compactVal}rem, root=${rootVal}rem, ratio=${ratio.toFixed(4)} > 0.75`
        );
      }
    }
    expect(
      violations,
      `Compact overrides exceed 0.75× multiplier:\n${violations.join("\n")}`
    ).toHaveLength(0);
  });

  it("every comfortable override is ≥ 1.25× the :root default value", () => {
    const violations: string[] = [];
    for (const [name, comfortVal] of comfortTokens) {
      if (!isDensityToken(name)) continue;
      const rootVal = rootTokens.get(name);
      if (rootVal == null || rootVal === 0) continue;
      const ratio = comfortVal / rootVal;
      if (ratio < COMFORTABLE_MIN_RATIO - TOLERANCE) {
        violations.push(
          `${name}: comfortable=${comfortVal}rem, root=${rootVal}rem, ratio=${ratio.toFixed(4)} < 1.25`
        );
      }
    }
    expect(
      violations,
      `Comfortable overrides fall below 1.25× multiplier:\n${violations.join("\n")}`
    ).toHaveLength(0);
  });

  it("property-based: for any sampled density token, compact ≤ 0.75× root", () => {
    const compactDensityTokens = [...compactTokens.entries()].filter(([name]) =>
      isDensityToken(name) && rootTokens.has(name) && rootTokens.get(name)! > 0
    );
    if (compactDensityTokens.length === 0) return;

    fc.assert(
      fc.property(
        fc.constantFrom(...compactDensityTokens.map(([name]) => name)),
        (tokenName) => {
          const compactVal = compactTokens.get(tokenName)!;
          const rootVal    = rootTokens.get(tokenName)!;
          const ratio      = compactVal / rootVal;
          expect(ratio).toBeLessThanOrEqual(COMPACT_MAX_RATIO + TOLERANCE);
        }
      ),
      { numRuns: Math.min(100, compactDensityTokens.length) }
    );
  });

  it("property-based: for any sampled density token, comfortable ≥ 1.25× root", () => {
    const comfortDensityTokens = [...comfortTokens.entries()].filter(([name]) =>
      isDensityToken(name) && rootTokens.has(name) && rootTokens.get(name)! > 0
    );
    if (comfortDensityTokens.length === 0) return;

    fc.assert(
      fc.property(
        fc.constantFrom(...comfortDensityTokens.map(([name]) => name)),
        (tokenName) => {
          const comfortVal = comfortTokens.get(tokenName)!;
          const rootVal    = rootTokens.get(tokenName)!;
          const ratio      = comfortVal / rootVal;
          expect(ratio).toBeGreaterThanOrEqual(COMFORTABLE_MIN_RATIO - TOLERANCE);
        }
      ),
      { numRuns: Math.min(100, comfortDensityTokens.length) }
    );
  });

  it("all density-relevant :root tokens have both compact and comfortable overrides", () => {
    const missingCompact: string[]  = [];
    const missingComfort: string[]  = [];
    for (const [name] of densityRootTokens) {
      if (!compactTokens.has(name)) missingCompact.push(name);
      if (!comfortTokens.has(name)) missingComfort.push(name);
    }
    expect(
      missingCompact,
      `Tokens missing compact override:\n${missingCompact.join("\n")}`
    ).toHaveLength(0);
    expect(
      missingComfort,
      `Tokens missing comfortable override:\n${missingComfort.join("\n")}`
    ).toHaveLength(0);
  });
});
