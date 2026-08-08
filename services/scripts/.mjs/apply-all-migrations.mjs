/**
 * Applies all pending service migrations using the owner DATABASE_URL.
 * Safe to re-run — uses IF NOT EXISTS / DO NOTHING / EXCEPTION guards.
 *
 * Run: node services/scripts/apply-all-migrations.mjs
 */
import pg from 'pg';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const { Pool } = pg;
const __dirname = dirname(fileURLToPath(import.meta.url));
const servicesDir = join(__dirname, '..');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('neon') ? { rejectUnauthorized: false } : false,
});

// All migration files in apply order (service → file)
const migrations = [
  // auth-service (already applied, safe to re-run due to IF NOT EXISTS)
  ['auth-service', '0000_add_user_favorites.sql'],
  ['auth-service', '0001_add_viewer_role.sql'],
  ['auth-service', '0002_add_permission_policies.sql'],
  ['auth-service', '0003_add_platform_events.sql'],
  ['auth-service', '0004_add_user_language_locale.sql'],
  ['auth-service', '0005_add_tenant_onboarding.sql'],
  ['auth-service', '0006_add_audit_log_content_hash.sql'],
  // lead-service
  ['lead-service', '0000_add_forecast_category.sql'],
  // finance-service
  ['finance-service', '0000_add_tax_engine.sql'],
  ['finance-service', '0001_add_bank_statement_lines.sql'],
  ['finance-service', '0002_ambitious_warlock.sql'],
  ['finance-service', '0003_add_budgets.sql'],
  ['finance-service', '0004_add_recurring_entries.sql'],
  // catalog-service
  ['catalog-service', '0000_add_sku_tracking_type.sql'],
  ['catalog-service', '0001_add_product_bundles.sql'],
  // compliance-service
  ['compliance-service', '0000_colorful_edwin_jarvis.sql'],
  // config-service
  ['config-service', '0000_damp_maelstrom.sql'],
  // crm-service
  ['crm-service', '0000_crm_activities.sql'],
  ['crm-service', '0001_flat_miracleman.sql'],
  ['crm-service', '0002_crm_account_health_scores.sql'],
  ['crm-service', '0002_funny_lyja.sql'],
  ['crm-service', '0003_crm_nps_surveys.sql'],
  ['crm-service', '0004_crm_ai_recommendations.sql'],
  // developer-service
  ['developer-service', '0001_add_webhook_dlq.sql'],
  // hr-service
  ['hr-service', '0000_giant_madame_web.sql'],
  ['hr-service', '0001_lying_ben_urich.sql'],
  ['hr-service', '0002_employee_contracts_benefits.sql'],
  ['hr-service', '0003_leave_accrual_rules.sql'],
  // notification-service
  ['notification-service', '0001_notification_preferences_and_digest.sql'],
  // procurement-service
  ['procurement-service', '0000_add_inventory_cost_layers.sql'],
  ['procurement-service', '0001_add_lots_serial_numbers.sql'],
  ['procurement-service', '0002_add_landed_costs.sql'],
  ['procurement-service', '0003_add_warehouses_bins_putaway.sql'],
  // project-service
  ['project-service', '0001_project_profitability.sql'],
  // quotation-service
  ['quotation-service', '0001_add_discount_rules.sql'],
  // service-service
  ['service-service', '0000_shiny_wallow.sql'],
];

function splitStatements(sql) {
  // Strip drizzle-kit markers first
  const cleaned = sql.replace(/--> statement-breakpoint/g, '');

  const statements = [];
  let current = '';
  let i = 0;

  while (i < cleaned.length) {
    // Detect dollar-quote tag: $tag$ or $$
    if (cleaned[i] === '$') {
      const tagEnd = cleaned.indexOf('$', i + 1);
      if (tagEnd !== -1) {
        const tag = cleaned.slice(i, tagEnd + 1); // e.g. "$$" or "$BODY$"
        const closeTag = cleaned.indexOf(tag, tagEnd + 1);
        if (closeTag !== -1) {
          // Consume everything including the closing tag
          current += cleaned.slice(i, closeTag + tag.length);
          i = closeTag + tag.length;
          continue;
        }
      }
    }

    if (cleaned[i] === ';') {
      const stmt = current.trim();
      if (stmt) statements.push(stmt);
      current = '';
      i++;
    } else {
      current += cleaned[i];
      i++;
    }
  }

  const last = current.trim();
  if (last) statements.push(last);

  return statements;
}

async function run() {
  const client = await pool.connect();
  let passed = 0;
  let failed = 0;

  try {
    for (const [svc, file] of migrations) {
      const filePath = join(servicesDir, svc, 'drizzle', file);
      let sql;
      try {
        sql = readFileSync(filePath, 'utf8');
      } catch {
        console.warn(`  ⚠ File not found, skipping: ${svc}/${file}`);
        continue;
      }

      const statements = splitStatements(sql);
      let fileOk = true;

      for (const stmt of statements) {
        try {
          await client.query(stmt);
        } catch (err) {
          // Tolerate "already exists" type errors
          const msg = err.message || '';
          if (
            msg.includes('already exists') ||
            msg.includes('duplicate_object') ||
            msg.includes('duplicate column') ||
            msg.includes('42701') || // duplicate_column
            msg.includes('42P07') || // duplicate_table
            msg.includes('42710')    // duplicate_object
          ) {
            // safe to ignore
          } else {
            console.error(`  ✗ ${svc}/${file}: ${msg}`);
            console.error(`    Statement: ${stmt.slice(0, 120)}...`);
            fileOk = false;
          }
        }
      }

      if (fileOk) {
        console.log(`  ✓ ${svc}/${file}`);
        passed++;
      } else {
        failed++;
      }
    }
  } finally {
    client.release();
    await pool.end();
  }

  console.log(`\n${failed === 0 ? '✅' : '⚠'} Done — ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run().catch(err => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
