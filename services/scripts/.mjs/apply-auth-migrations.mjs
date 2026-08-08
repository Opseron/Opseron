/**
 * Applies pending auth-service migrations to an existing database.
 * Fixes accounts created before the onboarding columns were added.
 *
 * Run: node services/scripts/apply-auth-migrations.mjs
 */
import pg from 'pg';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const { Pool } = pg;
const __dirname = dirname(fileURLToPath(import.meta.url));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('neon') ? { rejectUnauthorized: false } : false,
});

const migrations = [
  '0000_add_user_favorites.sql',
  '0001_add_viewer_role.sql',
  '0002_add_permission_policies.sql',
  '0003_add_platform_events.sql',
  '0004_add_user_language_locale.sql',
  '0005_add_tenant_onboarding.sql',
  '0006_add_audit_log_content_hash.sql',
];

const migrationsDir = join(__dirname, '../auth-service/drizzle');

async function run() {
  const client = await pool.connect();
  try {
    for (const file of migrations) {
      const sql = readFileSync(join(migrationsDir, file), 'utf8');
      console.log(`Applying ${file}...`);
      await client.query(sql);
      console.log(`  ✓ ${file}`);
    }
    console.log('\n✅ All auth migrations applied successfully.');
  } catch (err) {
    console.error('❌ Migration failed:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

run();
