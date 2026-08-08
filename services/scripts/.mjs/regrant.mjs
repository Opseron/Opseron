import pg from 'pg';
const { Pool } = pg;
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});
const client = await pool.connect();
try {
  await client.query(`
    DO $$ DECLARE r RECORD; BEGIN
      FOR r IN SELECT tablename FROM pg_tables WHERE schemaname='public'
        AND (tablename = 'tickets' OR tablename LIKE 'ticket_%') LOOP
        EXECUTE format('GRANT ALL ON TABLE public.%I TO svc_ticket', r.tablename);
      END LOOP;
    END $$;
    DO $$ DECLARE r RECORD; BEGIN
      FOR r IN SELECT tablename FROM pg_tables WHERE schemaname='public'
        AND tablename LIKE 'knowledge_%' LOOP
        EXECUTE format('GRANT ALL ON TABLE public.%I TO svc_knowledge', r.tablename);
      END LOOP;
    END $$;
    DO $$ DECLARE r RECORD; BEGIN
      FOR r IN SELECT tablename FROM pg_tables WHERE schemaname='public'
        AND tablename LIKE 'compliance_%' LOOP
        EXECUTE format('GRANT ALL ON TABLE public.%I TO svc_compliance', r.tablename);
      END LOOP;
    END $$;
  `);
  console.log('✓ Grants applied for svc_ticket, svc_knowledge, svc_compliance');
} finally {
  client.release();
  await pool.end();
}
