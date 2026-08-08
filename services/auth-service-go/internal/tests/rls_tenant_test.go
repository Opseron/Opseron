package tests

import (
	"context"
	"fmt"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/db"
)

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

func TestTenantFilterEnforced(t *testing.T) {
	pool := getTestPool(t)
	ctx := context.Background()

	tenantA := "00000000-0000-0000-0000-000000000001"
	tenantB := "00000000-0000-0000-0000-000000000002"

	// ── Setup: create test rows for two tenants ───────────────────────────
	cleanup := func() {
		_, _ = pool.Exec(ctx, `DELETE FROM leads WHERE tenant_id IN ($1, $2)`, tenantA, tenantB)
		_, _ = pool.Exec(ctx, `DELETE FROM tickets WHERE tenant_id IN ($1, $2)`, tenantA, tenantB)
	}
	cleanup()
	t.Cleanup(cleanup)

	// Insert a lead for tenant A
	_, err := pool.Exec(ctx,
		`INSERT INTO leads (id, tenant_id, title, status, created_by)
		 VALUES ($1, $2, 'Tenant A Lead', 'new', 'test-user')`,
		"lead-a-001", tenantA,
	)
	if err != nil {
		t.Fatalf("failed to insert tenant A lead: %v", err)
	}

	// Insert a lead for tenant B
	_, err = pool.Exec(ctx,
		`INSERT INTO leads (id, tenant_id, title, status, created_by)
		 VALUES ($1, $2, 'Tenant B Lead', 'new', 'test-user')`,
		"lead-b-001", tenantB,
	)
	if err != nil {
		t.Fatalf("failed to insert tenant B lead: %v", err)
	}

	// Insert a ticket for tenant A
	_, err = pool.Exec(ctx,
		`INSERT INTO tickets (id, tenant_id, subject, status, created_by)
		 VALUES ($1, $2, 'Tenant A Ticket', 'open', 'test-user')`,
		"ticket-a-001", tenantA,
	)
	if err != nil {
		t.Fatalf("failed to insert tenant A ticket: %v", err)
	}

	// ── Test 1: Query with tenant A context sees only tenant A data ───────
	_, err = pool.Exec(ctx,
		`SELECT set_config('app.tenant_id', $1, true)`, tenantA,
	)
	if err != nil {
		t.Fatalf("failed to set tenant A context: %v", err)
	}

	var leadACount int
	err = pool.QueryRow(ctx, `SELECT COUNT(*)::int FROM leads`).Scan(&leadACount)
	if err != nil {
		t.Fatalf("failed to count leads for tenant A: %v", err)
	}
	if leadACount != 1 {
		t.Errorf("tenant A sees %d leads (expected 1); tenant B data is visible!", leadACount)
	} else {
		t.Logf("OK: tenant A sees exactly 1 lead")
	}

	var ticketACount int
	err = pool.QueryRow(ctx, `SELECT COUNT(*)::int FROM tickets`).Scan(&ticketACount)
	if err != nil {
		t.Fatalf("failed to count tickets for tenant A: %v", err)
	}
	if ticketACount != 1 {
		t.Errorf("tenant A sees %d tickets (expected 1); tenant B data is visible!", ticketACount)
	} else {
		t.Logf("OK: tenant A sees exactly 1 ticket")
	}

	// ── Test 2: Query with tenant B context sees only tenant B data ───────
	_, err = pool.Exec(ctx,
		`SELECT set_config('app.tenant_id', $1, true)`, tenantB,
	)
	if err != nil {
		t.Fatalf("failed to set tenant B context: %v", err)
	}

	var leadBCount int
	err = pool.QueryRow(ctx, `SELECT COUNT(*)::int FROM leads`).Scan(&leadBCount)
	if err != nil {
		t.Fatalf("failed to count leads for tenant B: %v", err)
	}
	if leadBCount != 1 {
		t.Errorf("tenant B sees %d leads (expected 1); tenant A data is visible!", leadBCount)
	} else {
		t.Logf("OK: tenant B sees exactly 1 lead")
	}

	var ticketBCount int
	err = pool.QueryRow(ctx, `SELECT COUNT(*)::int FROM tickets`).Scan(&ticketBCount)
	if err != nil {
		t.Fatalf("failed to count tickets for tenant B: %v", err)
	}
	if ticketBCount != 0 {
		t.Errorf("tenant B sees %d tickets (expected 0); tenant A ticket is visible!", ticketBCount)
	} else {
		t.Logf("OK: tenant B sees 0 tickets (tenant A tickets correctly isolated)")
	}

	// ── Test 3: Cross-tenant query via ID should return no rows ────────────
	_, err = pool.Exec(ctx,
		`SELECT set_config('app.tenant_id', $1, true)`, tenantA,
	)
	if err != nil {
		t.Fatalf("failed to set tenant A context: %v", err)
	}

	var leadBTitle *string
	err = pool.QueryRow(ctx,
		`SELECT title FROM leads WHERE id = $1`, "lead-b-001",
	).Scan(&leadBTitle)
	if err == nil {
		t.Errorf("tenant A could read tenant B's lead by ID (title=%v)", leadBTitle)
	} else {
		t.Logf("OK: tenant A cannot read tenant B's lead by ID: %v", err)
	}

	// ── Test 4: Bypass context (svc_admin) can read all ────────────────────
	_, err = pool.Exec(ctx,
		`SELECT set_config('app.bypass_tenant', 'true', true)`, nil,
	)
	if err != nil {
		t.Fatalf("failed to set bypass context: %v", err)
	}

	var totalLeads int
	err = pool.QueryRow(ctx, `SELECT COUNT(*)::int FROM leads`).Scan(&totalLeads)
	if err != nil {
		t.Fatalf("failed to count all leads: %v", err)
	}
	if totalLeads < 2 {
		t.Errorf("bypass context sees %d leads (expected >= 2)", totalLeads)
	} else {
		t.Logf("OK: bypass context correctly sees all %d leads", totalLeads)
	}
}

func TestUnscopedQueryReturnsEmpty(t *testing.T) {
	pool := getTestPool(t)
	ctx := context.Background()

	// Reset tenant context to null UUID (unscoped)
	_, err := pool.Exec(ctx,
		`SELECT set_config('app.tenant_id', '00000000-0000-0000-0000-000000000000', true)`,
	)
	if err != nil {
		t.Fatalf("failed to reset tenant context: %v", err)
	}

	// A query without tenant context should return zero rows due to RLS
	var count int
	err = pool.QueryRow(ctx, `SELECT COUNT(*)::int FROM leads`).Scan(&count)
	if err != nil {
		t.Fatalf("failed to count leads with null context: %v", err)
	}
	if count != 0 {
		t.Errorf("unscoped query sees %d leads (expected 0); RLS not isolating!", count)
	} else {
		t.Log("OK: unscoped query returns 0 rows (RLS isolation working)")
	}
}

func TestVerifyRLSMigrationApplied(t *testing.T) {
	pool := getTestPool(t)
	ctx := context.Background()

	// Verify the verify_rls_enabled() function exists (created by migration 002)
	var funcExists bool
	err := pool.QueryRow(ctx,
		`SELECT EXISTS(
			SELECT 1 FROM pg_proc p
			JOIN pg_namespace n ON n.oid = p.pronamespace
			WHERE n.nspname = 'public' AND p.proname = 'verify_rls_enabled'
		)`,
	).Scan(&funcExists)
	if err != nil {
		t.Fatalf("failed to check verify_rls_enabled existence: %v", err)
	}
	if !funcExists {
		t.Error("migration 002 not applied: verify_rls_enabled() function missing")
	}

	// Verify auto_apply_rls_v2 event trigger exists
	var triggerExists bool
	err = pool.QueryRow(ctx,
		`SELECT EXISTS(
			SELECT 1 FROM pg_event_trigger WHERE evtname = 'auto_rls_v2_on_create'
		)`,
	).Scan(&triggerExists)
	if err != nil {
		t.Fatalf("failed to check auto_rls_v2_on_create trigger: %v", err)
	}
	if !triggerExists {
		t.Error("migration 002 not applied: auto_rls_v2_on_create event trigger missing")
	}
}

func TestInsertRespectsTenantContext(t *testing.T) {
	pool := getTestPool(t)
	ctx := context.Background()

	tenantA := "00000000-0000-0000-0000-000000000001"

	// Set tenant context and insert
	_, err := pool.Exec(ctx,
		`SELECT set_config('app.tenant_id', $1, true)`, tenantA,
	)
	if err != nil {
		t.Fatalf("failed to set tenant context: %v", err)
	}

	leadID := fmt.Sprintf("lead-insert-test-%d", os.Getpid())
	_, err = pool.Exec(ctx,
		`INSERT INTO leads (id, tenant_id, title, status, created_by)
		 VALUES ($1, $2, 'Insert Test Lead', 'new', 'test-user')`,
		leadID, tenantA,
	)
	if err != nil {
		t.Fatalf("failed to insert lead: %v", err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `DELETE FROM leads WHERE id = $1`, leadID)
	})

	// Verify the inserted lead is visible from this tenant context
	var title string
	err = pool.QueryRow(ctx,
		`SELECT title FROM leads WHERE id = $1`, leadID,
	).Scan(&title)
	if err != nil {
		t.Errorf("lead inserted with correct tenant context is not visible: %v", err)
	}

	// Verify it is NOT visible from a different tenant context
	_, err = pool.Exec(ctx,
		`SELECT set_config('app.tenant_id', '00000000-0000-0000-0000-000000000099', true)`,
	)
	if err != nil {
		t.Fatalf("failed to switch tenant context: %v", err)
	}

	var otherTitle *string
	err = pool.QueryRow(ctx,
		`SELECT title FROM leads WHERE id = $1`, leadID,
	).Scan(&otherTitle)
	if err == nil && otherTitle != nil {
		t.Errorf("lead visible from different tenant context (title=%v)", *otherTitle)
	}
}
