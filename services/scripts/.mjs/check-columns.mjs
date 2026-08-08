import pg from 'pg';
const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
const { rows } = await pool.query(
  `SELECT column_name FROM information_schema.columns WHERE table_name = 'finance_journal_entries' ORDER BY ordinal_position`
);
console.log('finance_journal_entries columns:', rows.map(r => r.column_name).join(', '));
await pool.end();
