/**
 * split-locales.mjs
 *
 * Splits each monolithic locales/<lang>.json into per-section namespace files
 * under locales/<lang>/<section>.json.
 *
 * Rules:
 *  - Every top-level key in the JSON becomes its own file.
 *  - Files that already exist in locales/<lang>/ are NOT overwritten
 *    (dashboard.json and widgets.json were hand-crafted — skip them).
 *  - The original flat files are left untouched.
 *
 * Usage:
 *   node frontend/shared/scripts/split-locales.mjs
 *
 * Or from the frontend/shared directory:
 *   node scripts/split-locales.mjs
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

// Resolve the locales directory relative to this script
const LOCALES_DIR = resolve(__dirname, "../locales");

const { log, warn } = globalThis.console;

const LANGUAGES = ["en", "ar", "fr", "es", "de", "zh"];

// Sections to skip — already hand-crafted as separate namespace files
const SKIP_SECTIONS = new Set(["dashboard", "widgets"]);

let totalCreated = 0;
let totalSkipped = 0;

for (const lang of LANGUAGES) {
  const flatFile = resolve(LOCALES_DIR, `${lang}.json`);

  if (!existsSync(flatFile)) {
    warn(`⚠  Skipping ${lang}: ${flatFile} not found`);
    continue;
  }

  const flat = JSON.parse(readFileSync(flatFile, "utf8"));
  const langDir = resolve(LOCALES_DIR, lang);

  // Ensure the language subdirectory exists
  mkdirSync(langDir, { recursive: true });

  for (const [section, content] of Object.entries(flat)) {
    if (SKIP_SECTIONS.has(section)) {
      log(`  ⏭  [${lang}] Skipping '${section}' (hand-crafted)`);
      totalSkipped++;
      continue;
    }

    const outFile = resolve(langDir, `${section}.json`);

    if (existsSync(outFile)) {
      log(`  ⏭  [${lang}] Skipping '${section}' (already exists)`);
      totalSkipped++;
      continue;
    }

    writeFileSync(outFile, JSON.stringify(content, null, 2) + "\n", "utf8");
    log(`  ✓  [${lang}] Created ${section}.json`);
    totalCreated++;
  }
}

log(`\nDone. Created: ${totalCreated}, Skipped: ${totalSkipped}`);
