#!/usr/bin/env node
/**
 * Token, Hex & Legacy CSS Class Guard — CI check for design-system hygiene.
 *
 * Checks:
 *   1. No `var(--c-*)` legacy token references outside allowlist
 *   2. No hardcoded 6-digit hex colors outside token/allowlist files
 *   3. No legacy CSS class names in .tsx/.jsx className attributes
 *      (use op-* equivalents instead)
 *
 * Usage:  node scripts/check-token-usage.mjs
 * Exit 0 = clean, 1 = violations found
 */

import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");

// ── Config ──────────────────────────────────────────────────────────────────
const EXCLUDED_DIRS = new Set([
  "node_modules", "dist", ".git", "coverage", "__pycache__", ".next",
]);

const ALLOWED_HEX_FILES_PREFIX = [
  "frontend" + sep + "shared" + sep + "ui-kit" + sep + "tokens",
  "frontend" + sep + "shared" + sep + "styles",
];

const ALLOWED_HEX_FILES_EXACT = new Set([
  "frontend/shared/ui-kit/tokens/index.css",
  "frontend/shared/ui-kit/tokens/colors.css",
  "frontend/shared/styles/slds-tokens.css",
  "frontend/shared/styles/components.css",
  "frontend/shared/styles/global.css",
  "frontend/shared/styles/utilities.css",
  "frontend/website/src/styles/tokens.css",
].map(f => f.replace(/\//g, sep)));

const ALLOWED_LEGACY_PREFIX = [
  "frontend" + sep + "shared" + sep + "styles",
  "frontend" + sep + "shared" + sep + "ui-kit" + sep + "tokens",
];

const ALLOWED_LEGACY_EXACT = new Set([
  "frontend/shared/styles/slds-tokens.css",
].map(f => f.replace(/\//g, sep)));

// Patterns that let a line pass the hex check
const HEX_SAFE_PATTERNS = [
  /d\s*=\s*["']M/,                // SVG path data
  /fill\s*=\s*"#[0-9a-fA-F]{6}["'\s/>]/,  // SVG brand colors (icons)
  /^\s*\/\//,                      // JS comment
  /^\s*\*/,                        // block comment line
  /^\s*\/\*/,                      // block comment start
  /var\(--[a-zA-Z0-9-]+,\s*#/,  // CSS var() fallback
];

const HEX6_RE = /#[0-9a-fA-F]{6}\b/g;
const C_VAR_RE = /var\(--c-[a-zA-Z0-9-]+\)/g;

const VALID_EXT = new Set([".tsx", ".ts", ".css", ".jsx", ".js"]);

// ── File walker (no external deps) ──────────────────────────────────────────
function* walk(dir) {
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!EXCLUDED_DIRS.has(entry.name)) yield* walk(full);
    } else if (entry.isFile()) {
      const ext = full.slice(full.lastIndexOf(".")).toLowerCase();
      if (VALID_EXT.has(ext)) yield full;
    }
  }
}

// Legacy CSS class names (must NOT appear inside className="..." in app code)
// Uses (?<![a-zA-Z-]) / (?![a-zA-Z-]) lookarounds instead of \b to avoid
// matching inside compound class names like "form-label-required" or "crm-form-actions"
const LEGACY_CLASS_PATTERNS = [
  // No collision risk — op-* equivalents use different naming
  { re: /(?<=className="[^"]*)(?<![a-zA-Z-])section-header(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-section-card__header" },
  { re: /(?<=className="[^"]*)(?<![a-zA-Z-])section-title(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-section-card__title" },
  { re: /(?<=className="[^"]*)(?<![a-zA-Z-])empty-state-title(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-empty-state__title" },
  { re: /(?<=className="[^"]*)(?<![a-zA-Z-])empty-state-description(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-empty-state__description" },
  { re: /(?<=className="[^"]*)(?<![a-zA-Z-])empty-state-icon(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-empty-state__icon" },
  { re: /(?<=className="[^"]*)(?<![a-zA-Z-])detail-label(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-detail-grid__label" },
  { re: /(?<=className="[^"]*)(?<![a-zA-Z-])detail-value(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-detail-grid__value" },
  // Collision-safe: negative lookbehind avoids op-* prefix
  { re: /(?<=className="[^"]*)(?<!op-)(?<![a-zA-Z-])form-label(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-form-label" },
  { re: /(?<=className="[^"]*)(?<!op-)(?<![a-zA-Z-])form-error(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-form-error" },
  { re: /(?<=className="[^"]*)(?<!op-)(?<![a-zA-Z-])form-actions(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-form-actions" },
  { re: /(?<=className="[^"]*)(?<!op-)(?<![a-zA-Z-])empty-state(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-empty-state" },
  { re: /(?<=className="[^"]*)(?<!op-)(?<![a-zA-Z-])filter-bar(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-filter-bar" },
  { re: /(?<=className="[^"]*)(?<!op-)(?<![a-zA-Z-])detail-grid(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-detail-grid" },
  { re: /(?<=className="[^"]*)(?<!op-)(?<![a-zA-Z-])loading-spinner(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-spinner" },
  { re: /(?<=className="[^"]*)(?<!op-)(?<![a-zA-Z-])skeleton(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-skeleton" },
  { re: /(?<=className="[^"]*)(?<!op-)(?<![a-zA-Z-])data-table(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-data-table" },
  { re: /(?<=className="[^"]*)(?<!op-)(?<![a-zA-Z-])table-container(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-table-container" },
  // form-card — remove (redundant with op-section-card)
  { re: /(?<=className="[^"]*)(?<![a-zA-Z-])form-card(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ remove (redundant)" },
  // breadcrumb-trail
  { re: /(?<=className="[^"]*)(?<![a-zA-Z-])breadcrumb-trail(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-breadcrumb" },
  { re: /(?<=className="[^"]*)(?<![a-zA-Z-])breadcrumb-trail__segment(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-breadcrumb__segment" },
  { re: /(?<=className="[^"]*)(?<![a-zA-Z-])breadcrumb-trail__sep(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-breadcrumb__sep" },
  { re: /(?<=className="[^"]*)(?<![a-zA-Z-])breadcrumb-trail__link(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-breadcrumb__link" },
  { re: /(?<=className="[^"]*)(?<![a-zA-Z-])breadcrumb-trail__current(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-breadcrumb__current" },
  // record-header
  { re: /(?<=className="[^"]*)(?<![a-zA-Z-])record-header-eyebrow(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-record-header__eyebrow" },
  { re: /(?<=className="[^"]*)(?<![a-zA-Z-])record-header-title(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-record-header__title" },
  { re: /(?<=className="[^"]*)(?<![a-zA-Z-])record-header-meta(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-record-header__meta" },
  { re: /(?<=className="[^"]*)(?<![a-zA-Z-])record-header-actions(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-record-header__actions" },
  { re: /(?<=className="[^"]*)(?<!op-)(?<![a-zA-Z-])record-header(?![a-zA-Z-])(?=[^"]*")/gm, hint: "→ op-record-header" },
];

// ── Helpers ─────────────────────────────────────────────────────────────────
function relPath(file) {
  return relative(ROOT, file);
}

function isHexAllowed(file) {
  const rp = relPath(file);
  for (const prefix of ALLOWED_HEX_FILES_PREFIX) {
    if (rp.startsWith(prefix)) return true;
  }
  return ALLOWED_HEX_FILES_EXACT.has(rp);
}

function isLegacyAllowed(file) {
  const rp = relPath(file);
  for (const prefix of ALLOWED_LEGACY_PREFIX) {
    if (rp.startsWith(prefix)) return true;
  }
  return ALLOWED_LEGACY_EXACT.has(rp);
}

function isHexLineSafe(line) {
  const trimmed = line.trim();
  for (const re of HEX_SAFE_PATTERNS) {
    if (re.test(trimmed)) return true;
  }
  return false;
}

// ── Main ────────────────────────────────────────────────────────────────────
let violations = 0;
let fileCount = 0;

console.log("\n\x1b[36m════════════════════════════════════════════\x1b[0m");
console.log("\x1b[36m  Token & Hex Usage Guard                    \x1b[0m");
console.log("\x1b[36m════════════════════════════════════════════\x1b[0m\n");

for (const file of walk(join(ROOT, "frontend"))) {
  fileCount++;
  const content = readFileSync(file, "utf-8");
  const lines = content.split("\n");
  const rp = relPath(file);

  // ── Rule 1: No hardcoded hex outside allowlist ─────────────────────────
  if (!isHexAllowed(file)) {
    for (let i = 0; i < lines.length; i++) {
      if (isHexLineSafe(lines[i])) continue;
      if (HEX6_RE.test(lines[i])) {
        const match = lines[i].match(HEX6_RE);
        console.log(`\x1b[31m✖ HEX\x1b[0m  ${rp}:${i + 1}  ${match[0]}  ${lines[i].trim().slice(0, 120)}`);
        violations++;
      }
    }
  }

  // ── Rule 2: No var(--c-*) outside allowlist ───────────────────────────
  if (!isLegacyAllowed(file)) {
    for (let i = 0; i < lines.length; i++) {
      if (C_VAR_RE.test(lines[i])) {
        const match = lines[i].match(C_VAR_RE);
        console.log(`\x1b[33m⚠ VAR\x1b[0m  ${rp}:${i + 1}  ${match[0]}  ${lines[i].trim().slice(0, 120)}`);
        violations++;
      }
    }
  }

  // ── Rule 3: No legacy CSS class names in app code ─────────────────────
  for (const pattern of LEGACY_CLASS_PATTERNS) {
    pattern.re.lastIndex = 0;
    let match;
    while ((match = pattern.re.exec(content)) !== null) {
      const lineNum = content.slice(0, match.index).split("\n").length;
      console.log(`\x1b[31m✖ LEGACY\x1b[0m  ${rp}:${lineNum}  "${match[0]}" ${pattern.hint}  ${lines[lineNum - 1]?.trim().slice(0, 100)}`);
      violations++;
    }
  }
}

// ── Summary ────────────────────────────────────────────────────────────────
console.log("");
if (violations === 0) {
  console.log(`\x1b[32m✓ All checks passed (%d files scanned)\x1b[0m`, fileCount);
} else {
  console.log(`\x1b[31m✖ %d violations found across %d files\x1b[0m`, violations, fileCount);
  console.log(`\x1b[33m  HEX    → replace with var(--op-*) token from tokens.css\x1b[0m`);
  console.log(`\x1b[33m  VAR    → replace var(--c-*) with var(--op-*) equivalent\x1b[0m`);
  console.log(`\x1b[33m  LEGACY → replace with op-* class from components.css\x1b[0m`);
}

process.exit(violations > 0 ? 1 : 0);
