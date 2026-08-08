#!/usr/bin/env node
/**
 * Frontend Typecheck Guard — CI check that every frontend package typechecks.
 *
 * P0 Architecture Freeze: CI previously typechecked only shared + config,
 * leaving shell + all modules unguarded. This script enumerates every
 * package under frontend/ with a tsconfig.json (shell, shared, auth, and
 * every module) and runs `tsc --noEmit` against each one sequentially.
 *
 * Usage:  node scripts/typecheck-frontend.mjs
 * Exit 0 = all packages clean, 1 = one or more packages failed
 */

import { readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = resolve(import.meta.dirname, "..");
const FRONTEND_DIR = join(ROOT, "frontend");

// ── Helpers ─────────────────────────────────────────────────────────────────
function countTscErrors(output) {
  return (output.match(/error TS\d+/g) ?? []).length;
}

// ── Main ────────────────────────────────────────────────────────────────────
console.log("\n\x1b[36m════════════════════════════════════════════\x1b[0m");
console.log("\x1b[36m  Frontend Typecheck Guard (all packages)    \x1b[0m");
console.log("\x1b[36m════════════════════════════════════════════\x1b[0m\n");

const results = [];
let scanned = 0;
let skipped = 0;

for (const entry of readdirSync(FRONTEND_DIR, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const pkgDir = join(FRONTEND_DIR, entry.name);
  const tsconfigPath = join(pkgDir, "tsconfig.json");

  if (!statSync(tsconfigPath, { throwIfNoEntry: false })) {
    console.log(`\x1b[33m- skip\x1b[0m  ${entry.name.padEnd(16)} no tsconfig.json`);
    skipped++;
    continue;
  }

  const start = Date.now();
  const result = spawnSync("pnpm", ["exec", "tsc", "--noEmit", "-p", `frontend/${entry.name}/tsconfig.json`], {
    cwd: ROOT,
    encoding: "utf-8",
    // Windows requires a shell to run the pnpm.cmd shim; POSIX runs the bin directly.
    shell: process.platform === "win32",
  });
  const elapsed = ((Date.now() - start) / 1000).toFixed(1);
  scanned++;

  if (result.error) {
    results.push({ dir: entry.name, status: 1, errorCount: 1, elapsed, output: `spawn failed: ${result.error.message}` });
    console.log(`\x1b[31m✖ FAIL\x1b[0m  ${entry.name.padEnd(16)} spawn error (${elapsed}s)`);
    continue;
  }

  const output = [result.stdout, result.stderr].filter(Boolean).join("\n");
  const errorCount = countTscErrors(output);

  results.push({ dir: entry.name, status: result.status, errorCount, elapsed, output });

  if (result.status === 0) {
    console.log(`\x1b[32m✓ PASS\x1b[0m  ${entry.name.padEnd(16)} ${errorCount} errors (${elapsed}s)`);
  } else {
    console.log(`\x1b[31m✖ FAIL\x1b[0m  ${entry.name.padEnd(16)} ${errorCount} errors (${elapsed}s)`);
  }
}

// ── Failure output ──────────────────────────────────────────────────────────
const failures = results.filter((r) => r.status !== 0);
if (failures.length > 0) {
  console.log("\n\x1b[31m════════════════════════════════════════════\x1b[0m");
  console.log("\x1b[31m  FAILURE DETAILS                             \x1b[0m");
  console.log("\x1b[31m════════════════════════════════════════════\x1b[0m\n");
  for (const failure of failures) {
    console.log(`\x1b[31m── ${failure.dir} (${failure.errorCount} errors) ──\x1b[0m`);
    const lines = failure.output.split("\n");
    console.log(lines.slice(-400).join("\n"));
    console.log("");
  }
}

// ── Summary ─────────────────────────────────────────────────────────────────
console.log("\x1b[36m════════════════════════════════════════════\x1b[0m");
console.log("\x1b[36m  SUMMARY                                    \x1b[0m");
console.log("\x1b[36m════════════════════════════════════════════\x1b[0m");
console.log(`${"PACKAGE".padEnd(18)} ${"STATUS".padEnd(7)} ERRORS  TIME`);
for (const r of results) {
  const ok = r.status === 0;
  const status = ok ? "PASS" : "FAIL";
  console.log(
    `${r.dir.padEnd(18)} ${(ok ? "\x1b[32m" : "\x1b[31m") + status.padEnd(7) + "\x1b[0m"} ${String(r.errorCount).padStart(6)}  ${r.elapsed}s`,
  );
}
console.log(`\n${scanned} package(s) typechecked, ${skipped} skipped (no tsconfig.json)`);
if (failures.length === 0) {
  console.log(`\x1b[32m✓ All frontend packages pass typecheck\x1b[0m`);
} else {
  const totalErrors = failures.reduce((sum, f) => sum + f.errorCount, 0);
  console.log(`\x1b[31m✖ ${failures.length} package(s) failed typecheck (${totalErrors} errors total)\x1b[0m`);
}

process.exit(failures.length > 0 ? 1 : 0);
