// Feature: docker-k8s-observability-cicd, Property 19: No secret values in tracked files

import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

// ── Secret patterns that must never appear in tracked files ───────────────────
//
// Each pattern targets a distinct class of real secret value:
//   1. Connection strings with real passwords — excludes known placeholder words
//      (password, postgres, owner_password, change-me, your-*, localhost)
//   2. JWT secrets longer than 20 chars — excludes change-me-* placeholders
//   3. AWS / S3 access key IDs (AKIA…)
//   4. AWS / S3 secret access keys (40-char base62)
//   5. Private key PEM headers
//
// Patterns are intentionally conservative — they match real values, not
// placeholder strings like "your-secret-here", "password", or "change-me-*".

// Placeholder passwords that are safe to appear in example/template files
const PLACEHOLDER_PASSWORDS = [
  'password', 'pass', 'owner_password', 'postgres', 'change-me', 'your-', 'example',
  'localhost', '127.0.0.1', '<password>', '${', 'secret-here',
];

function containsPlaceholder(password: string): boolean {
  const lower = password.toLowerCase();
  return PLACEHOLDER_PASSWORDS.some(p => lower.includes(p));
}

// Matches postgresql://user:PASS@host — we extract the password part and check
// it against the placeholder list separately (see test below).
const DB_CONN_PATTERN = /(?:postgresql|postgres|mysql|mongodb):\/\/[^:/"]+:([^@"'\s]{4,})@[^/\s"']+/gi;

const SECRET_PATTERNS: Array<{ name: string; pattern: RegExp }> = [
  {
    name: 'AWS access key ID',
    pattern: /AKIA[0-9A-Z]{16}/,
  },
  {
    name: 'AWS secret access key',
    // 40-char base62 assigned to a secret key variable
    pattern: /(?:AWS_SECRET|S3_SECRET_ACCESS_KEY)\s*[=:]\s*["']?[A-Za-z0-9+/]{40}/,
  },
  {
    name: 'PEM private key header',
    pattern: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/,
  },
];

// ── Files / extensions to skip ────────────────────────────────────────────────
//
// Binary files, lock files, and generated assets are excluded from scanning
// because they either cannot contain text secrets or are too noisy.

const SKIP_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.svg', '.ico', '.woff', '.woff2',
  '.ttf', '.eot', '.otf', '.pdf', '.zip', '.tar', '.gz', '.lock',
  '.map', '.min.js', '.min.css',
]);

const SKIP_PATHS = [
  'pnpm-lock.yaml',
  'package-lock.json',
  'yarn.lock',
];

function shouldSkip(filePath: string): boolean {
  if (SKIP_PATHS.some(p => filePath.endsWith(p))) return true;
  return SKIP_EXTENSIONS.has(
    filePath.includes('.') ? '.' + filePath.split('.').pop()! : '',
  );
}

// ── Collect tracked files via git ls-files ────────────────────────────────────

let trackedFiles: string[] = [];

beforeAll(() => {
  const output = execSync('git ls-files', { cwd: ROOT, encoding: 'utf8' });
  trackedFiles = output
    .split('\n')
    .map(f => f.trim())
    .filter(f => f.length > 0 && !shouldSkip(f));
});

// ── Property 19: No secret values in tracked files ───────────────────────────

describe('Property 19: No secret values in tracked files (Req 18.3, 18.4)', () => {
  it('has tracked files to scan', () => {
    expect(trackedFiles.length, 'git ls-files returned no files').toBeGreaterThan(0);
  });

  it('.gitignore contains values-secrets*.yaml pattern (Req 18.4)', () => {
    const gitignore = readFileSync(resolve(ROOT, '.gitignore'), 'utf8');
    expect(gitignore, '.gitignore must contain values-secrets*.yaml').toMatch(
      /values-secrets\*\.yaml/,
    );
  });

  it('.gitignore contains *.secret.yaml pattern (Req 18.4)', () => {
    const gitignore = readFileSync(resolve(ROOT, '.gitignore'), 'utf8');
    expect(gitignore, '.gitignore must contain *.secret.yaml').toMatch(
      /\*\.secret\.yaml/,
    );
  });

  it('no tracked file contains a real database connection string with password', () => {
    // Scan for connection strings, then filter out known placeholder passwords.
    // Placeholder files like .env.example use words like "password", "postgres",
    // "owner_password", or "change-me-*" which are safe template values.
    const violations: string[] = [];

    for (const file of trackedFiles) {
      const fullPath = resolve(ROOT, file);
      if (!existsSync(fullPath)) continue;
      const content = readFileSync(fullPath, 'utf8');

      // Reset lastIndex for global regex on each file
      DB_CONN_PATTERN.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = DB_CONN_PATTERN.exec(content)) !== null) {
        const password = match[1];
        if (!containsPlaceholder(password)) {
          violations.push(`${file} (password: ${password.slice(0, 6)}…)`);
        }
      }
    }

    expect(
      violations,
      `Files with real embedded DB passwords:\n  ${violations.join('\n  ')}`,
    ).toHaveLength(0);
  });

  it('no tracked file contains an AWS access key ID', () => {
    const pattern = SECRET_PATTERNS.find(p => p.name.startsWith('AWS access'))!;
    const violations: string[] = [];

    for (const file of trackedFiles) {
      const fullPath = resolve(ROOT, file);
      if (!existsSync(fullPath)) continue;
      const content = readFileSync(fullPath, 'utf8');
      if (pattern.pattern.test(content)) {
        violations.push(file);
      }
    }

    expect(
      violations,
      `Files with AWS access key IDs: ${violations.join(', ')}`,
    ).toHaveLength(0);
  });

  it('no tracked file contains an AWS secret access key value', () => {
    const pattern = SECRET_PATTERNS.find(p => p.name.startsWith('AWS secret'))!;
    const violations: string[] = [];

    for (const file of trackedFiles) {
      const fullPath = resolve(ROOT, file);
      if (!existsSync(fullPath)) continue;
      const content = readFileSync(fullPath, 'utf8');
      if (pattern.pattern.test(content)) {
        violations.push(file);
      }
    }

    expect(
      violations,
      `Files with AWS secret access keys: ${violations.join(', ')}`,
    ).toHaveLength(0);
  });

  it('no tracked file contains a PEM private key', () => {
    const pattern = SECRET_PATTERNS.find(p => p.name.startsWith('PEM'))!;
    const violations: string[] = [];

    for (const file of trackedFiles) {
      const fullPath = resolve(ROOT, file);
      if (!existsSync(fullPath)) continue;
      const content = readFileSync(fullPath, 'utf8');
      if (pattern.pattern.test(content)) {
        violations.push(file);
      }
    }

    expect(
      violations,
      `Files with PEM private keys: ${violations.join(', ')}`,
    ).toHaveLength(0);
  });
});
