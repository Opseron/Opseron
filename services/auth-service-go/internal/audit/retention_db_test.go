package audit

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

// These tests require a live PostgreSQL with the full schema (init.sql +
// migrations 0009-0012). They skip when TEST_DATABASE_URL / DATABASE_URL is
// unset, matching the pattern of rls_test.go.

type fakeArchiver struct {
	err      error
	uploaded int
}

func (f *fakeArchiver) UploadBatch(ctx context.Context, tenantID string, records []AuditExportRecord) (string, error) {
	f.uploaded += len(records)
	if f.err != nil {
		return "", f.err
	}
	return "test-key", nil
}

func setupTestTenant(t *testing.T, pool *pgxpool.Pool) (tenantID, userID string) {
	t.Helper()
	ctx := context.Background()
	slug := "t-" + uuid.NewString()[:8]
	err := pool.QueryRow(ctx,
		`INSERT INTO auth_tenants (name, slug, tier) VALUES ($1, $2, 'free') RETURNING id`,
		slug, slug,
	).Scan(&tenantID)
	if err != nil {
		t.Fatalf("insert tenant: %v", err)
	}
	err = pool.QueryRow(ctx,
		`INSERT INTO auth_users (tenant_id, email, password_hash, is_active)
		 VALUES ($1, $2, 'x', true) RETURNING id`,
		tenantID, "user-"+slug+"@example.com",
	).Scan(&userID)
	if err != nil {
		t.Fatalf("insert user: %v", err)
	}
	t.Cleanup(func() {
		ctx := context.Background()
		// The immutability trigger blocks plain DELETEs — use the retention
		// GUC inside a transaction for cleanup.
		tx, err := pool.Begin(ctx)
		if err == nil {
			tx.Exec(ctx, `SET LOCAL app.audit_retention = 'on'`)
			tx.Exec(ctx, `DELETE FROM audit_merkle_roots WHERE tenant_id = $1`, tenantID)
			tx.Exec(ctx, `DELETE FROM audit_log_index WHERE tenant_id = $1`, tenantID)
			tx.Exec(ctx, `DELETE FROM auth_audit_legal_hold WHERE tenant_id = $1`, tenantID)
			tx.Exec(ctx, `DELETE FROM auth_audit_logs WHERE tenant_id = $1`, tenantID)
			tx.Exec(ctx, `DELETE FROM auth_users WHERE id = $1`, userID)
			tx.Exec(ctx, `DELETE FROM auth_tenants WHERE id = $1`, tenantID)
			tx.Commit(ctx)
		}
	})
	return tenantID, userID
}

// insertOldAuditRow inserts an audit row created `days` ago (past the 90-day
// free tier cutoff).
func insertOldAuditRow(t *testing.T, pool *pgxpool.Pool, tenantID, userID, action string, days int) string {
	t.Helper()
	ctx := context.Background()
	createdAt := time.Now().UTC().AddDate(0, 0, -days).Format(time.RFC3339Nano)
	entry := AuditEntry{
		Version: "1.0", TenantID: tenantID, UserID: userID,
		Action: action, Category: "PLATFORM", Resource: "test",
		Outcome: "success", Severity: "info",
		ServiceName: "auth-service", CreatedAt: createdAt,
	}
	hash := ComputeAuditHash(entry)
	var id string
	err := pool.QueryRow(ctx,
		`INSERT INTO auth_audit_logs
			(tenant_id, user_id, action, resource, outcome, service_name, content_hash, created_at)
		 VALUES ($1, NULLIF($2,'')::uuid, $3, 'test', 'success', 'auth-service', $4, $5)
		 RETURNING id`,
		tenantID, userID, action, hash, createdAt,
	).Scan(&id)
	if err != nil {
		t.Fatalf("insert audit row: %v", err)
	}
	return id
}

func countTenantRows(t *testing.T, pool *pgxpool.Pool, tenantID string) int {
	t.Helper()
	var n int
	if err := pool.QueryRow(context.Background(),
		`SELECT COUNT(*) FROM auth_audit_logs WHERE tenant_id = $1`, tenantID,
	).Scan(&n); err != nil {
		t.Fatalf("count rows: %v", err)
	}
	return n
}

func TestWriteEventStoresHashConsistently(t *testing.T) {
	pool := getTestPool(t)
	tenantID, userID := setupTestTenant(t, pool)
	ctx := context.Background()

	uid := userID
	ev := AuditEvent{
		TenantID: tenantID, UserID: &uid, SessionID: "sess-1",
		Action: "LOGIN_SUCCESS", Category: "AUTH", Outcome: "success",
		Severity: "info", IP: "10.0.0.9", UserAgent: "test-agent",
		ResourceType: "login", ServiceName: "auth-service", Version: "1.0",
	}
	if err := WriteEvent(ctx, pool, ev); err != nil {
		t.Fatalf("WriteEvent: %v", err)
	}

	var storedHash, storedAction string
	var storedUserID *string
	var rangeStart string
	if err := pool.QueryRow(ctx,
		`SELECT l.content_hash, l.action, l.user_id, r.range_start
		   FROM auth_audit_logs l
		   JOIN audit_merkle_roots r ON r.tenant_id = l.tenant_id
		  WHERE l.tenant_id = $1 AND l.action = 'LOGIN_SUCCESS'
		  ORDER BY l.created_at DESC LIMIT 1`,
		tenantID,
	).Scan(&storedHash, &storedAction, &storedUserID, &rangeStart); err != nil {
		t.Fatalf("select written row: %v", err)
	}
	if storedHash == "" || storedAction != "LOGIN_SUCCESS" || storedUserID == nil || *storedUserID != userID {
		t.Fatalf("unexpected written row: hash=%q action=%q user=%v", storedHash, storedAction, storedUserID)
	}

	// The stored hash must equal the canonical hash computed from the same
	// event fields. The merkle ledger's range_start preserves the exact
	// anchor timestamp string (the row's created_at is micro-truncated).
	entry := entryFromEvent(ev, rangeStart)
	if got := ComputeAuditHash(entry); got != storedHash {
		t.Fatalf("stored hash %s does not match canonical recompute %s", storedHash, got)
	}

	// The anchor must chain: root = Hash("" + contentHash + rangeStart).
	expectedAnchor := HashContent(storedHash + rangeStart)
	var storedRoot string
	if err := pool.QueryRow(ctx,
		`SELECT root_hash FROM audit_merkle_roots WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 1`,
		tenantID,
	).Scan(&storedRoot); err != nil {
		t.Fatalf("select anchor: %v", err)
	}
	if storedRoot != expectedAnchor {
		t.Fatalf("merkle anchor mismatch: stored %s expected %s", storedRoot, expectedAnchor)
	}

	// Exactly one anchor for this tenant.
	var anchored int
	if err := pool.QueryRow(ctx,
		`SELECT COUNT(*) FROM audit_merkle_roots WHERE tenant_id = $1`, tenantID,
	).Scan(&anchored); err != nil {
		t.Fatalf("count anchors: %v", err)
	}
	if anchored != 1 {
		t.Fatalf("expected 1 merkle anchor, got %d", anchored)
	}
}

func TestEnforceRetentionKeepsRowsWhenS3Unconfigured(t *testing.T) {
	pool := getTestPool(t)
	tenantID, userID := setupTestTenant(t, pool)

	insertOldAuditRow(t, pool, tenantID, userID, "EXPIRED_1", 120)
	insertOldAuditRow(t, pool, tenantID, userID, "EXPIRED_2", 120)

	// No archive backend at all → nothing may be deleted.
	summary, err := EnforceRetentionForTenant(context.Background(), pool, nil, tenantID)
	if err != nil {
		t.Fatalf("EnforceRetentionForTenant: %v", err)
	}
	if summary.Deleted != 0 || summary.Kept != 2 || summary.ArchiveFailures != 1 {
		t.Fatalf("unexpected summary: %+v", summary)
	}
	if n := countTenantRows(t, pool, tenantID); n != 2 {
		t.Fatalf("rows were deleted without archive: got %d, want 2", n)
	}
}

func TestEnforceRetentionKeepsRowsWhenArchiveFails(t *testing.T) {
	pool := getTestPool(t)
	tenantID, userID := setupTestTenant(t, pool)

	insertOldAuditRow(t, pool, tenantID, userID, "EXPIRED_1", 120)

	archiver := &fakeArchiver{err: fmt.Errorf("s3 unavailable")}
	summary, err := EnforceRetentionForTenant(context.Background(), pool, archiver, tenantID)
	if err != nil {
		t.Fatalf("EnforceRetentionForTenant: %v", err)
	}
	if summary.Deleted != 0 || summary.Kept != 1 || summary.ArchiveFailures != 1 {
		t.Fatalf("unexpected summary: %+v", summary)
	}
	if n := countTenantRows(t, pool, tenantID); n != 1 {
		t.Fatalf("row deleted despite archive failure: got %d, want 1", n)
	}
}

func TestEnforceRetentionDeletesOnlyAfterSuccessfulArchive(t *testing.T) {
	pool := getTestPool(t)
	tenantID, userID := setupTestTenant(t, pool)

	// One expired row and one recent row (must survive — outside cutoff).
	insertOldAuditRow(t, pool, tenantID, userID, "EXPIRED_1", 120)
	insertOldAuditRow(t, pool, tenantID, userID, "RECENT_1", 5)

	archiver := &fakeArchiver{}
	summary, err := EnforceRetentionForTenant(context.Background(), pool, archiver, tenantID)
	if err != nil {
		t.Fatalf("EnforceRetentionForTenant: %v", err)
	}
	if summary.Deleted != 1 || summary.Kept != 0 || summary.ArchiveFailures != 0 {
		t.Fatalf("unexpected summary: %+v", summary)
	}
	if archiver.uploaded != 1 {
		t.Fatalf("archiver received %d records, want 1", archiver.uploaded)
	}
	if n := countTenantRows(t, pool, tenantID); n != 1 {
		t.Fatalf("expected exactly the recent row to remain, got %d rows", n)
	}
}

func TestEnforceRetentionSkipsLegalHeldRows(t *testing.T) {
	pool := getTestPool(t)
	tenantID, userID := setupTestTenant(t, pool)

	// Second user NOT under hold.
	ctx := context.Background()
	var user2 string
	slug := "u2-" + uuid.NewString()[:8]
	if err := pool.QueryRow(ctx,
		`INSERT INTO auth_users (tenant_id, email, password_hash, is_active)
		 VALUES ($1, $2, 'x', true) RETURNING id`,
		tenantID, slug+"@example.com",
	).Scan(&user2); err != nil {
		t.Fatalf("insert second user: %v", err)
	}

	insertOldAuditRow(t, pool, tenantID, userID, "HELD_1", 120)
	insertOldAuditRow(t, pool, tenantID, user2, "FREE_1", 120)
	if err := SetLegalHold(ctx, pool, tenantID, &userID, "litigation hold", true); err != nil {
		t.Fatalf("SetLegalHold: %v", err)
	}

	archiver := &fakeArchiver{}
	summary, err := EnforceRetentionForTenant(ctx, pool, archiver, tenantID)
	if err != nil {
		t.Fatalf("EnforceRetentionForTenant: %v", err)
	}
	if summary.Deleted != 1 || summary.Kept != 1 {
		t.Fatalf("unexpected summary (held user's row must stay): %+v", summary)
	}
	if n := countTenantRows(t, pool, tenantID); n != 1 {
		t.Fatalf("expected exactly the held row to remain, got %d", n)
	}
}

func TestEnforceRetentionSkipsTenantWideLegalHold(t *testing.T) {
	pool := getTestPool(t)
	tenantID, userID := setupTestTenant(t, pool)
	ctx := context.Background()

	insertOldAuditRow(t, pool, tenantID, userID, "HELD_1", 120)

	if err := SetLegalHold(ctx, pool, tenantID, nil, "tenant-wide hold", true); err != nil {
		t.Fatalf("SetLegalHold: %v", err)
	}

	archiver := &fakeArchiver{}
	summary, err := EnforceRetentionForTenant(ctx, pool, archiver, tenantID)
	if err != nil {
		t.Fatalf("EnforceRetentionForTenant: %v", err)
	}
	if summary.Deleted != 0 || summary.Kept != 0 || summary.ArchiveFailures != 0 {
		t.Fatalf("tenant-wide hold must skip the whole tenant: %+v", summary)
	}
	if n := countTenantRows(t, pool, tenantID); n != 1 {
		t.Fatalf("expected held row to remain, got %d", n)
	}
}

func TestSetLegalHoldUpsertAndList(t *testing.T) {
	pool := getTestPool(t)
	tenantID, userID := setupTestTenant(t, pool)
	ctx := context.Background()

	if err := SetLegalHold(ctx, pool, tenantID, &userID, "first", true); err != nil {
		t.Fatalf("SetLegalHold: %v", err)
	}
	// Second call must UPDATE, not insert a duplicate.
	if err := SetLegalHold(ctx, pool, tenantID, &userID, "second", true); err != nil {
		t.Fatalf("SetLegalHold update: %v", err)
	}
	// Tenant-wide hold coexists.
	if err := SetLegalHold(ctx, pool, tenantID, nil, "tenant-wide", true); err != nil {
		t.Fatalf("SetLegalHold tenant-wide: %v", err)
	}

	holds, err := ListLegalHolds(ctx, pool, tenantID)
	if err != nil {
		t.Fatalf("ListLegalHolds: %v", err)
	}
	if len(holds) != 2 {
		t.Fatalf("expected 2 holds (user + tenant-wide), got %d", len(holds))
	}
	userHolds := 0
	for _, h := range holds {
		if h.TenantID != tenantID || !h.Enabled {
			t.Fatalf("unexpected hold: %+v", h)
		}
		if h.UserID != nil && *h.UserID == userID {
			userHolds++
			if h.Reason != "second" {
				t.Fatalf("upsert did not update reason: %+v", h)
			}
		}
	}
	if userHolds != 1 {
		t.Fatalf("expected exactly one user hold, got %d", userHolds)
	}

	// Disabling a hold lifts it for retention.
	if err := SetLegalHold(ctx, pool, tenantID, &userID, "second", false); err != nil {
		t.Fatalf("SetLegalHold disable: %v", err)
	}
	insertOldAuditRow(t, pool, tenantID, userID, "EXPIRED_1", 120)
	archiver := &fakeArchiver{}
	summary, err := EnforceRetentionForTenant(ctx, pool, archiver, tenantID)
	if err != nil {
		t.Fatalf("EnforceRetentionForTenant: %v", err)
	}
	if summary.Deleted != 1 {
		t.Fatalf("disabled hold must allow deletion: %+v", summary)
	}
}

// TestDeleteBlockedByImmutabilityTrigger verifies the R02 structural guard:
// a raw UPDATE/DELETE on auth_audit_logs must be rejected by the trigger
// unless the retention GUC is set.
func TestDeleteBlockedByImmutabilityTrigger(t *testing.T) {
	pool := getTestPool(t)
	tenantID, userID := setupTestTenant(t, pool)
	ctx := context.Background()

	rowID := insertOldAuditRow(t, pool, tenantID, userID, "EXPIRED_1", 120)

	// The trigger comes from migration 0012; skip if it is not installed.
	var triggerCount int
	if err := pool.QueryRow(ctx,
		`SELECT COUNT(*) FROM pg_trigger WHERE tgname = 'trg_audit_immutable' AND NOT tgisinternal`,
	).Scan(&triggerCount); err != nil || triggerCount == 0 {
		t.Skip("immutability trigger not installed in this database")
	}

	if _, err := pool.Exec(ctx, `DELETE FROM auth_audit_logs WHERE id = $1`, rowID); err == nil {
		t.Fatal("DELETE on auth_audit_logs must be rejected by the immutability trigger")
	}

	// With the retention GUC the delete path is authorised.
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatalf("begin: %v", err)
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `SET LOCAL app.audit_retention = 'on'`); err != nil {
		t.Fatalf("set guc: %v", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM auth_audit_logs WHERE id = $1`, rowID); err != nil {
		t.Fatalf("DELETE with retention GUC must succeed: %v", err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatalf("commit: %v", err)
	}

	var n int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM auth_audit_logs WHERE id = $1`, rowID).Scan(&n); err != nil {
		t.Fatalf("count: %v", err)
	}
	if n != 0 {
		t.Fatalf("row should have been deleted via the authorised path")
	}
}
