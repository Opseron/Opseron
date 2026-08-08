#!/usr/bin/env node
/**
 * apply-db-migrations.mjs — Schema migration runner for docker/postgres/migrations
 *
 * Applies docker/postgres/migrations/*.sql in version order (001_*, 002_*, ...)
 * with a schema_migrations ledger table and SHA-256 checksums.
 *
 * Usage:
 *   node scripts/apply-db-migrations.mjs            apply all pending migrations
 *   node scripts/apply-db-migrations.mjs --status   list applied/pending (no writes)
 *   node scripts/apply-db-migrations.mjs --down 003 rollback migration 003 (its DOWN section)
 *
 * Conventions:
 *   - Version = leading 3 digits of the filename (e.g. 001_rls_tenant_isolation.sql -> 001).
 *   - Files are applied in lexicographic order of filename.
 *   - UP/DOWN sections are delimited by a comment line whose trimmed content is
 *     exactly "-- DOWN" (see migrations/001-006). Everything after that marker
 *     is the DOWN section; everything before it is the UP section.
 *   - Each file runs inside a single transaction: BEGIN; <file>; INSERT INTO
 *     schema_migrations; COMMIT. On failure the transaction is rolled back and
 *     the script exits non-zero naming the failing file.
 *   - Checksums are SHA-256 of the raw file bytes. A re-applied file whose
 *     content changed after apply is flagged by --status as a checksum drift.
 *
 * Requires pg (resolved from the services/scripts workspace package) and a
 * DATABASE_URL env var (or --url <connstring>). Uses ssl only when the URL
 * opts in via sslmode= / ?ssl=, so local docker Postgres works without TLS.
 */

import { createRequire } from "module";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import crypto from "crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const MIGRATIONS_DIR = path.join(REPO_ROOT, "docker", "postgres", "migrations");

// Resolve pg from a workspace package that declares it (pnpm)
const require = createRequire(path.join(REPO_ROOT, "services", "scripts", "package.json"));
const { Pool } = require("pg");

const DOWN_MARKER = "-- DOWN";

// ── CLI args ─────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i !== -1 ? args[i + 1] : undefined;
};
const has = (name) => args.includes(name);

const STATUS = has("--status");
const DOWN_VERSION = flag("--down");
const URL_FLAG = flag("--url");

if (has("--help") || has("-h")) {
  console.log(`Usage:
  node scripts/apply-db-migrations.mjs            apply all pending migrations
  node scripts/apply-db-migrations.mjs --status   list applied/pending (no writes)
  node scripts/apply-db-migrations.mjs --down <NNN> rollback migration <NNN> via its DOWN section
  node scripts/apply-db-migrations.mjs --url <connstring>`);
  process.exit(0);
}

// ── Config: DATABASE_URL ─────────────────────────────────────────────────────
if (!process.env.DATABASE_URL && URL_FLAG) process.env.DATABASE_URL = URL_FLAG;

if (!process.env.DATABASE_URL) {
  const envFile = path.join(REPO_ROOT, ".env");
  if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, "utf8").split("\n")) {
      const m = line.match(/^([A-Z_][A-Z0-9_]*)=["']?(.+?)["']?\s*$/);
      if (m) process.env[m[1]] = m[2];
    }
  }
}

const REDACTED_URL = (process.env.DATABASE_URL || "").replace(/:\/\/[^@/]+@/, "://***@");

if (!process.env.DATABASE_URL) {
  console.error("ERROR: DATABASE_URL is not set (and no --url flag was provided).");
  console.error("Set DATABASE_URL (or add it to .env) and re-run, e.g.:");
  console.error("  DATABASE_URL=postgres://postgres:postgres@localhost:5432/vadflow node scripts/apply-db-migrations.mjs");
  process.exit(1);
}

// ── Migration file helpers ───────────────────────────────────────────────────
const VERSION_RE = /^(\d{3})_/;

function listMigrations() {
  if (!fs.existsSync(MIGRATIONS_DIR)) {
    console.error(`ERROR: migrations directory not found: ${MIGRATIONS_DIR}`);
    process.exit(1);
  }
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d{3}_.+\.sql$/.test(f))
    .sort()
    .map((file) => {
      const raw = fs.readFileSync(path.join(MIGRATIONS_DIR, file));
      const version = file.match(VERSION_RE)[1];
      const text = raw.toString("utf8");
      const lines = text.split("\n");
      const downIdx = lines.findIndex((l) => l.trim() === DOWN_MARKER);
      return {
        file,
        version,
        checksum: crypto.createHash("sha256").update(raw).digest("hex"),
        up: downIdx === -1 ? text : lines.slice(0, downIdx).join("\n"),
        down: downIdx === -1 ? null : lines.slice(downIdx + 1).join("\n"),
      };
    });
}

function showStatus(migs, appliedMap) {
  console.log(`${"VERSION".padEnd(8)} ${"APPLIED".padEnd(9)} CHECKSUM-DRIFT  MIGRATION FILE`);
  let nApplied = 0;
  for (const m of migs) {
    const row = appliedMap.get(m.version);
    const drift = row && row.checksum !== m.checksum ? "  YES  " : "  no   ";
    if (row) nApplied++;
    console.log(
      `${m.version.padEnd(8)} ${(row ? "yes" : "PENDING").padEnd(9)} ${drift}  ${m.file}`,
    );
  }
  console.log(`\n${nApplied} applied, ${migs.length - nApplied} pending (of ${migs.length} migration files).`);
}

// ── Main ─────────────────────────────────────────────────────────────────────
const migs = listMigrations();

if (DOWN_VERSION && !migs.some((m) => m.version === DOWN_VERSION)) {
  console.error(`ERROR: no migration file found for version '${DOWN_VERSION}' in ${MIGRATIONS_DIR}`);
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
});

let client;
try {
  client = await pool.connect();
} catch (err) {
  console.error(`ERROR: could not connect to Postgres (${REDACTED_URL}): ${err.message}`);
  await pool.end().catch(() => {});
  process.exit(1);
}

try {
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version    TEXT PRIMARY KEY,
    checksum   TEXT NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);

  const { rows: appliedRows } = await client.query(
    "SELECT version, checksum FROM schema_migrations ORDER BY version",
  );
  const appliedMap = new Map(appliedRows.map((r) => [r.version, r]));

  if (STATUS) {
    showStatus(migs, appliedMap);
    process.exit(0);
  }

  if (DOWN_VERSION) {
    const mig = migs.find((m) => m.version === DOWN_VERSION);
    if (!mig) {
      console.error(`ERROR: no migration file found for version '${DOWN_VERSION}' in ${MIGRATIONS_DIR}`);
      process.exit(1);
    }
    if (!appliedMap.has(mig.version)) {
      console.error(`ERROR: migration ${mig.version} (${mig.file}) is not applied — nothing to roll back.`);
      process.exit(1);
    }
    if (!mig.down || mig.down.trim() === "") {
      console.error(`ERROR: migration ${mig.version} (${mig.file}) has no DOWN section (no '${DOWN_MARKER}' marker).`);
      process.exit(1);
    }
    console.log(`Rolling back migration ${mig.version} (${mig.file})...`);
    try {
      await client.query("BEGIN");
      await client.query(mig.down);
      await client.query("DELETE FROM schema_migrations WHERE version = $1", [mig.version]);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      console.error(`ERROR: rollback of migration ${mig.version} (${mig.file}) failed: ${err.message}`);
      console.error("Transaction rolled back — schema_migrations row untouched.");
      process.exit(1);
    }
    console.log(`OK    rollback of migration ${mig.version} (${mig.file}) complete.`);
    process.exit(0);
  }

  const pending = migs.filter((m) => !appliedMap.has(m.version));
  if (pending.length === 0) {
    console.log("No pending migrations — schema is up to date.");
    process.exit(0);
  }

  let ok = 0;
  for (const m of pending) {
    console.log(`Applying migration ${m.version} (${m.file})...`);
    try {
      await client.query("BEGIN");
      await client.query(m.up);
      await client.query(
        "INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)",
        [m.version, m.checksum],
      );
      await client.query("COMMIT");
      ok++;
    } catch (err) {
      await client.query("ROLLBACK");
      console.error(`ERROR: migration ${m.version} (${m.file}) FAILED: ${err.message}`);
      console.error("Transaction rolled back — no partial changes from this file were kept.");
      process.exit(1);
    }
  }

  console.log(`\n=== Result: ${ok}/${pending.length} migrations applied. ===`);
} finally {
  client.release();
  await pool.end();
}
