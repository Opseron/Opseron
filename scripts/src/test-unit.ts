#!/usr/bin/env node

/**
 * Monorepo unit test runner.
 * Runs `go test` on Go services and `vitest --run` on pnpm workspaces.
 *
 * Usage: node scripts/src/test-unit.ts [--go-only | --ts-only]
 */

import { execSync } from 'node:child_process';
import { readdirSync, existsSync } from 'node:fs';
import { resolve, basename } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');
const SERVICES = resolve(ROOT, 'services');
const args = process.argv.slice(2);
const goOnly = args.includes('--go-only');
const tsOnly = args.includes('--ts-only');
let exitCode = 0;

function run(label: string, cmd: string, cwd: string): boolean {
  try {
    console.log(`\n── ${label} ──`);
    execSync(cmd, { cwd, stdio: 'inherit', timeout: 120_000 });
    return true;
  } catch (e: unknown) {
    const status = e instanceof Error && 'status' in e ? String((e as { status?: unknown }).status ?? 'signal') : 'signal';
    console.error(`FAILED: ${label} (exit ${status})`);
    return false;
  }
}

function hasGoMod(dir: string): boolean {
  return existsSync(resolve(dir, 'go.mod'));
}

function hasTsTestFiles(dir: string): boolean {
  const walk = (current: string): boolean => {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return false;
    }
    for (const e of entries) {
      if (e.isDirectory()) {
        if (e.name === 'node_modules' || e.name === 'dist' || e.name === '.git' || e.name === 'build') continue;
        if (walk(resolve(current, e.name))) return true;
      } else if (/\.(test|spec)\.(ts|mts|cts|tsx)$/.test(e.name)) {
        return true;
      }
    }
    return false;
  };
  return walk(dir);
}

function hasTestFiles(dir: string): boolean {
  const entries = readdirSync(dir, { withFileTypes: true });
  return entries.some(e => e.isFile() && e.name.endsWith('_test.go'));
}

function findGoServices(): string[] {
  const dirs = readdirSync(SERVICES, { withFileTypes: true });
  return dirs
    .filter(d => d.isDirectory() && hasGoMod(resolve(SERVICES, d.name)))
    .map(d => resolve(SERVICES, d.name));
}

// ── Go tests ──────────────────────────────────────────────────────────────
if (!tsOnly) {
  console.log('\n══════════════════════════════════════════');
  console.log('  Go Unit Tests');
  console.log('══════════════════════════════════════════');

  const goServices = findGoServices();
  for (const svc of goServices) {
    const name = basename(svc);
    if (!hasTestFiles(svc)) {
      console.log(`  [SKIP] ${name} — no *_test.go files`);
      continue;
    }
    if (!run(`${name} (go test -short)`, 'go test -short -count=1 ./...', svc)) {
      exitCode = 1;
    }
  }
}

// ── TypeScript tests ──────────────────────────────────────────────────────
if (!goOnly) {
  console.log('\n══════════════════════════════════════════');
  console.log('  TypeScript Unit Tests');
  console.log('══════════════════════════════════════════');

  // Run vitest in services/shared
  const sharedDir = resolve(SERVICES, 'shared');
  if (existsSync(resolve(sharedDir, 'vitest.config.ts'))) {
    if (!run('services/shared (vitest)', 'pnpm exec vitest --run', sharedDir)) {
      exitCode = 1;
    }
  }

  // Run vitest in other workspaces that have vitest configs
  const dirs = readdirSync(SERVICES, { withFileTypes: true });
  for (const d of dirs) {
    if (!d.isDirectory()) continue;
    const svcDir = resolve(SERVICES, d.name);
    const vitestConfig = ['vitest.config.ts', 'vitest.config.mts', 'vitest.config.js']
      .find(f => existsSync(resolve(svcDir, f)));
    if (!vitestConfig) continue;
    if (d.name === 'shared') continue; // already ran

    // Skip workspaces whose vitest config matches zero test files — running
    // them makes vitest exit 1 ("No test files found") and turns the whole
    // TS run red. Sync with `passWithNoTests` in each service's config.
    const testRoot = existsSync(resolve(svcDir, 'src')) ? resolve(svcDir, 'src') : svcDir;
    if (!hasTsTestFiles(testRoot)) {
      console.log(`  [SKIP] ${d.name} — no *.test|*.spec files`);
      continue;
    }

    const pkgJson = resolve(svcDir, 'package.json');
    if (!existsSync(pkgJson)) continue;

    const hasTestScript = execSync(`node -e "const p=require('${pkgJson.replace(/\\/g, '\\\\')}');console.log(!!p.scripts?.test)"`, { encoding: 'utf-8' }).trim();
    if (hasTestScript === 'true') {
      if (!run(`${d.name} (pnpm test)`, 'pnpm test', svcDir)) {
        exitCode = 1;
      }
    } else {
      if (!run(`${d.name} (vitest --run)`, 'pnpm exec vitest --run', svcDir)) {
        exitCode = 1;
      }
    }
  }
}

console.log(`\nExit code: ${exitCode}`);
process.exit(exitCode);
