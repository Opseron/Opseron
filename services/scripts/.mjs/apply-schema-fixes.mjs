/**
 * apply-schema-fixes.mjs
 *
 * Adds columns that exist in service schemas but are missing from tables
 * that were created by the original migrate-all.mjs before those columns
 * were added to the schema definitions.
 *
 * Safe to re-run — all statements use ADD COLUMN IF NOT EXISTS.
 *
 * Run: node services/scripts/apply-schema-fixes.mjs
 */
import pg from 'pg';
const { Pool } = pg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('neon') ? { rejectUnauthorized: false } : false,
});

const fixes = [
  // ── reports_definitions ────────────────────────────────────────────────
  // Schema has: description, source_object, fields, aggregates, group_by,
  //             order_by, limit_rows — none present in the original table
  `ALTER TABLE reports_definitions
     ADD COLUMN IF NOT EXISTS description        TEXT,
     ADD COLUMN IF NOT EXISTS source_object      TEXT,
     ADD COLUMN IF NOT EXISTS fields             JSONB,
     ADD COLUMN IF NOT EXISTS aggregates         JSONB,
     ADD COLUMN IF NOT EXISTS group_by           JSONB,
     ADD COLUMN IF NOT EXISTS order_by           JSONB,
     ADD COLUMN IF NOT EXISTS limit_rows         INTEGER DEFAULT 1000`,

  // ── integration_pipeline_runs ──────────────────────────────────────────
  // Schema has: pipeline_definition_id, output
  `ALTER TABLE integration_pipeline_runs
     ADD COLUMN IF NOT EXISTS pipeline_definition_id UUID,
     ADD COLUMN IF NOT EXISTS output                 JSONB`,

  // ── opportunities ──────────────────────────────────────────────────────
  // lead-service migration 0000 defines forecast_category and close_probability
  // but the table was created by migrate-all.mjs without them
  `DO $$ BEGIN
     IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'forecast_category') THEN
       CREATE TYPE forecast_category AS ENUM('pipeline','best_case','commit','closed_won','closed_lost');
     END IF;
   END $$`,

  `ALTER TABLE opportunities
     ADD COLUMN IF NOT EXISTS forecast_category  forecast_category DEFAULT 'pipeline',
     ADD COLUMN IF NOT EXISTS close_probability  INTEGER DEFAULT 10`,

  // ── knowledge_articles ─────────────────────────────────────────────────
  // search_vector was added by searchInfra.ts — already present, but
  // ensure the GIN index exists for full-text search performance
  `CREATE INDEX IF NOT EXISTS knowledge_articles_search_vector_gin_idx
     ON knowledge_articles USING GIN (search_vector)
     WHERE search_vector IS NOT NULL`,

  // ── collab_activity_logs ───────────────────────────────────────────────
  // Schema uses commentable_type enum for resource_type; the migrate-all
  // version used TEXT. Ensure the column accepts the enum values (TEXT is fine).
  // Nothing to add — already correct.

  // ── workflow_runs ──────────────────────────────────────────────────────
  // Schema has input_json, output_json, error_message — already present.
  // Nothing to add.

  // ── notification_preferences ───────────────────────────────────────────
  // Already has all columns per audit. Nothing to add.
];

async function run() {
  const client = await pool.connect();
  let passed = 0;
  let failed = 0;

  try {
    for (const sql of fixes) {
      const label = sql.trim().split('\n')[0].slice(0, 80);
      try {
        await client.query(sql);
        console.log(`  ✓ ${label}`);
        passed++;
      } catch (err) {
        const msg = err.message || '';
        // Tolerate "already exists" errors
        if (
          msg.includes('already exists') ||
          msg.includes('42701') ||
          msg.includes('42P07') ||
          msg.includes('42710')
        ) {
          console.log(`  ~ ${label} (already exists, skipped)`);
          passed++;
        } else {
          console.error(`  ✗ ${label}`);
          console.error(`    ${msg}`);
          failed++;
        }
      }
    }
  } finally {
    client.release();
    await pool.end();
  }

  console.log(`\n${failed === 0 ? '✅' : '⚠'} Schema fixes — ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run().catch(err => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
