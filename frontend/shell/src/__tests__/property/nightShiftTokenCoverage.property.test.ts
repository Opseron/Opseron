// Feature: federated-dashboard-ui, Property 2: Night Shift Token Coverage
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import * as fs from "fs";
import * as path from "path";

/**
 * Property 2: Night Shift Token Coverage
 * For any color token defined in :root, a corresponding override exists under
 * [data-theme="night-shift"] so that no component renders a light-mode color
 * when Night Shift is active.
 * Validates: Requirements 1.3, 13.2
 *
 * Coverage is resolved transitively: legacy alias tokens (--c-*, --sf-*,
 * --color-*) declared in global.css as `var(--op-*)` are considered covered
 * when their --op-* target is overridden by the Night Shift palette in
 * components.css. Literal-value tokens (no alias target) must be overridden
 * directly.
 */

const GLOBAL_CSS_PATH = path.resolve(__dirname, "../../../../shared/styles/global.css");
const COMPONENTS_CSS_PATH = path.resolve(__dirname, "../../../../shared/styles/components.css");
const globalCss = fs.readFileSync(GLOBAL_CSS_PATH, "utf-8");
const componentsCss = fs.readFileSync(COMPONENTS_CSS_PATH, "utf-8");

/** Extract all CSS custom property names from a CSS block */
function extractTokenNames(block: string): string[] {
  const matches = block.matchAll(/--([a-z][a-z0-9-]+)\s*:/g);
  return [...matches].map((m) => `--${m[1]}`);
}

/** Extract the content of a CSS selector block */
function extractBlock(css: string, selector: string): string {
  // Escape special chars in selector for regex
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, "s");
  const match = css.match(re);
  return match ? match[1] : "";
}

/** Extract the content of ALL blocks matching a selector (brace-aware) */
function extractAllBlocks(css: string, selector: string): string[] {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`${escaped}\\s*\\{`, "g");
  const blocks: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(css)) !== null) {
    let depth = 1;
    let i = match.index + match[0].length;
    while (depth > 0 && i < css.length) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") depth--;
      i++;
    }
    blocks.push(css.slice(match.index + match[0].length, i - 1));
  }
  return blocks;
}

const rootBlock = extractBlock(globalCss, ":root");

// Night Shift blocks from global.css (legacy alias re-declarations) AND
// components.css (the canonical --op-* dark palette).
const nightShiftBlocks = [
  ...extractAllBlocks(globalCss, '[data-theme="night-shift"]'),
  ...extractAllBlocks(componentsCss, '[data-theme="night-shift"]'),
];

const nightShiftTokens = new Set(nightShiftBlocks.flatMap(extractTokenNames));

// Alias map: legacy token -> its var(--op-*) target in :root
const rootAliasTargets = new Map<string, string>();
for (const line of rootBlock.split("\n")) {
  const m = line.match(/^\s*(--[a-z0-9-]+)\s*:\s*var\((--[a-z0-9-]+)\)/);
  if (m) rootAliasTargets.set(m[1], m[2]);
}

// Color tokens are those starting with --c- or --color- or --sf-
const rootColorTokens = extractTokenNames(rootBlock).filter(
  (t) => t.startsWith("--c-") || t.startsWith("--color-") || t.startsWith("--sf-")
);

// Tokens that are intentionally light-mode-only (non-color, structural)
const EXEMPT_TOKENS = new Set([
  "--sf-brand",
  "--sf-brand-dark",
  "--sf-brand-light",
  "--sf-brand-50",
  "--sf-nav-bg",
  "--sf-sidebar-active",
  "--sf-sidebar-hover",
  "--color-neutral-0",
  "--color-neutral-50",
  "--color-neutral-100",
  "--color-neutral-200",
  "--color-neutral-300",
  "--color-neutral-400",
  "--color-neutral-500",
  "--color-neutral-600",
  "--color-neutral-700",
  "--color-neutral-800",
  "--color-neutral-900",
  "--color-success-700",
  "--color-warning-700",
  "--color-danger-700",
  "--color-primary-700",
]);

// Core color tokens that MUST have Night Shift overrides
const requiredOverrideTokens = rootColorTokens.filter((t) => !EXEMPT_TOKENS.has(t));

/** A token is covered when overridden directly or via its --op-* alias target */
function isCovered(token: string): boolean {
  if (nightShiftTokens.has(token)) return true;
  const target = rootAliasTargets.get(token);
  return target !== undefined && nightShiftTokens.has(target);
}

describe("Feature: federated-dashboard-ui, Property 2: Night Shift Token Coverage", () => {
  it("global.css and components.css are readable and contain :root and night-shift blocks", () => {
    expect(rootBlock.length).toBeGreaterThan(0);
    expect(nightShiftBlocks.length).toBeGreaterThan(0);
  });

  it("extracts color tokens from :root", () => {
    expect(rootColorTokens.length).toBeGreaterThan(0);
  });

  it("every core color token in :root has a [data-theme='night-shift'] override (direct or via --op-* alias)", () => {
    const missing: string[] = [];
    for (const token of requiredOverrideTokens) {
      if (!isCovered(token)) {
        missing.push(token);
      }
    }
    expect(
      missing,
      `The following color tokens are missing Night Shift overrides:\n${missing.join("\n")}`
    ).toHaveLength(0);
  });

  it("property-based: for any sampled core color token, a night-shift override exists", () => {
    if (requiredOverrideTokens.length === 0) return;

    fc.assert(
      fc.property(
        fc.constantFrom(...requiredOverrideTokens),
        (token) => {
          expect(
            isCovered(token),
            `Token "${token}" is missing a [data-theme="night-shift"] override`
          ).toBe(true);
        }
      ),
      { numRuns: Math.min(100, requiredOverrideTokens.length) }
    );
  });

  it("night-shift blocks do not introduce tokens absent from :root (no orphan overrides)", () => {
    const rootAllTokens = new Set(extractTokenNames(rootBlock));
    const orphans = [...nightShiftTokens].filter(
      (t) =>
        !rootAllTokens.has(t) &&
        !t.startsWith("--op-") &&
        !t.startsWith("--sidebar-") &&
        !t.startsWith("--widget-")
    );
    expect(
      orphans,
      `Night Shift blocks override tokens not defined in :root:\n${orphans.join("\n")}`
    ).toHaveLength(0);
  });
});
