/**
 * apply-schemas.mjs — Apply all service schema.sql files to Neon via pg
 * Usage: node scripts/apply-schemas.mjs
 */
import pg from 'pg';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const SERVICES_DIR = path.join(REPO_ROOT, 'services');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 1,
});

let pass = 0, fail = 0, skip = 0;
const failed = [];

const services = fs.readdirSync(SERVICES_DIR).filter(s =>
  fs.statSync(path.join(SERVICES_DIR, s)).isDirectory() && s !== 'scripts' && s !== 'shared'
);

const client = await pool.connect();
for (const svc of services) {
  const schemaFile = path.join(SERVICES_DIR, svc, 'schema.sql');
  if (!fs.existsSync(schemaFile)) { console.log(`  SKIP  ${svc}`); skip++; continue; }
  try {
    const sql = fs.readFileSync(schemaFile, 'utf8');
    await client.query(sql);
    console.log(`  OK    ${svc}`);
    pass++;
  } catch (err) {
    console.error(`  FAIL  ${svc}: ${err.message}`);
    failed.push(svc);
    fail++;
  }
}
client.release();
await pool.end();

console.log(`\n=== Results: ${pass} OK, ${fail} FAILED, ${skip} SKIPPED ===`);
if (failed.length) { console.log('Failed:', failed.join(', ')); process.exit(1); }
