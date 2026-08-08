package audit

import (
	"context"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/db"
)

// getTestPool returns a pgx pool from the TEST_DATABASE_URL env var.
// Skips the test if the variable is unset.
func getTestPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		dsn = os.Getenv("DATABASE_URL")
	}
	if dsn == "" {
		t.Skip("SKIP: neither TEST_DATABASE_URL nor DATABASE_URL is set")
	}
	pool, err := db.Connect(context.Background(), dsn)
	if err != nil {
		t.Fatalf("failed to connect to test database: %v", err)
	}
	t.Cleanup(pool.Close)
	return pool
}

// keyTables are the core tenant-scoped tables that MUST have RLS enabled.
var keyTables = []string{
	"leads",
	"opportunities",
	"quotes",
	"orders",
	"invoices",
	"payments",
	"inventory",
	"work_orders",
	"tickets",
	"contracts",
	"campaigns",
	"hr_employees",
	"finance_transactions",
	"projects",
	"knowledge_articles",
	"commerce_orders",
	"crm_accounts",
	"crm_contacts",
	"service_requests",
	"files_attachments",
	"files_documents",
	"auth_tenant_branches",
	"auth_tenant_branch_users",
	"auth_tenant_domains",
}

func TestVerifyRLSEnabled(t *testing.T) {
	pool := getTestPool(t)
	ctx := context.Background()

	for _, table := range keyTables {
		t.Run(table, func(t *testing.T) {
			var rlsEnabled bool
			err := pool.QueryRow(ctx,
				`SELECT c.relrowsecurity
				 FROM pg_class c
				 JOIN pg_namespace n ON n.oid = c.relnamespace
				 WHERE n.nspname = 'public' AND c.relname = $1`,
				table,
			).Scan(&rlsEnabled)
			if err != nil {
				t.Fatalf("failed to query RLS status for %s: %v", table, err)
			}
			if !rlsEnabled {
				t.Errorf("table %q does NOT have RLS enabled", table)
			}
		})
	}
}

func TestVerifyRLSForced(t *testing.T) {
	pool := getTestPool(t)
	ctx := context.Background()

	for _, table := range keyTables {
		t.Run(table, func(t *testing.T) {
			var rlsForced bool
			err := pool.QueryRow(ctx,
				`SELECT c.relforcerowsecurity
				 FROM pg_class c
				 JOIN pg_namespace n ON n.oid = c.relnamespace
				 WHERE n.nspname = 'public' AND c.relname = $1`,
				table,
			).Scan(&rlsForced)
			if err != nil {
				t.Fatalf("failed to query FORCE RLS status for %s: %v", table, err)
			}
			if !rlsForced {
				t.Errorf("table %q does NOT have FORCE RLS enabled", table)
			}
		})
	}
}

func TestVerifyHasTenantIsolationPolicy(t *testing.T) {
	pool := getTestPool(t)
	ctx := context.Background()

	for _, table := range keyTables {
		t.Run(table, func(t *testing.T) {
			var policyCount int
			err := pool.QueryRow(ctx,
				`SELECT COUNT(*) FROM pg_policies
				 WHERE schemaname = 'public' AND tablename = $1`,
				table,
			).Scan(&policyCount)
			if err != nil {
				t.Fatalf("failed to query policies for %s: %v", table, err)
			}
			if policyCount == 0 {
				t.Errorf("table %q has zero RLS policies", table)
			}
		})
	}
}

func TestVerifyHelperFunctionExists(t *testing.T) {
	pool := getTestPool(t)
	ctx := context.Background()

	var exists bool
	err := pool.QueryRow(ctx,
		`SELECT EXISTS(
			SELECT 1 FROM pg_proc p
			JOIN pg_namespace n ON n.oid = p.pronamespace
			WHERE n.nspname = 'public' AND p.proname = 'verify_rls_enabled'
		)`,
	).Scan(&exists)
	if err != nil {
		t.Fatalf("failed to check verify_rls_enabled() existence: %v", err)
	}
	if !exists {
		t.Error("verify_rls_enabled() helper function does not exist")
	}
}

func TestVerifyHelperFunctionReturnsResults(t *testing.T) {
	pool := getTestPool(t)
	ctx := context.Background()

	rows, err := pool.Query(ctx, `SELECT table_name, rls_enabled FROM verify_rls_enabled()`)
	if err != nil {
		t.Fatalf("verify_rls_enabled() query failed: %v", err)
	}
	defer rows.Close()

	var count int
	for rows.Next() {
		var tableName string
		var rlsEnabled bool
		if err := rows.Scan(&tableName, &rlsEnabled); err != nil {
			t.Errorf("failed to scan row: %v", err)
			continue
		}
		count++
		t.Logf("  table=%q rls_enabled=%v", tableName, rlsEnabled)
	}
	if count == 0 {
		t.Error("verify_rls_enabled() returned zero rows")
	}
}
