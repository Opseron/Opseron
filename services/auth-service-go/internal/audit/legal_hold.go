package audit

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// LegalHold is a row of auth_audit_legal_hold: a tenant-wide (UserID == nil)
// or per-user instruction that retention must never purge the audit history.
type LegalHold struct {
	ID        string    `json:"id"`
	TenantID  string    `json:"tenantId"`
	UserID    *string   `json:"userId,omitempty"`
	Reason    string    `json:"reason"`
	Enabled   bool      `json:"enabled"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

// queryer abstracts *pgxpool.Pool and pgx.Tx so retention can evaluate holds
// inside its transaction.
type queryer interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// SetLegalHold upserts the (tenant_id, user_id) hold. userID == nil creates or
// updates the tenant-wide hold; enabled == false lifts the hold.
func SetLegalHold(ctx context.Context, pool *pgxpool.Pool, tenantID string, userID *string, reason string, enabled bool) error {
	if pool == nil {
		return fmt.Errorf("legal hold: nil pool")
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("legal hold: begin tx: %w", err)
	}
	defer tx.Rollback(ctx)

	now := time.Now().UTC()
	res, err := tx.Exec(ctx,
		`UPDATE auth_audit_legal_hold
		    SET reason = $3, enabled = $4, updated_at = $5
		  WHERE tenant_id = $1 AND user_id IS NOT DISTINCT FROM $2`,
		tenantID, userID, reason, enabled, now,
	)
	if err != nil {
		return fmt.Errorf("legal hold: upsert update: %w", err)
	}
	if res.RowsAffected() == 0 {
		_, err = tx.Exec(ctx,
			`INSERT INTO auth_audit_legal_hold (tenant_id, user_id, reason, enabled, created_at, updated_at)
			 VALUES ($1, $2, $3, $4, $5, $5)`,
			tenantID, userID, reason, enabled, now,
		)
		if err != nil {
			return fmt.Errorf("legal hold: upsert insert: %w", err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("legal hold: commit: %w", err)
	}
	return nil
}

// ListLegalHolds returns all holds for a tenant (tenant-wide holds first).
func ListLegalHolds(ctx context.Context, pool *pgxpool.Pool, tenantID string) ([]LegalHold, error) {
	if pool == nil {
		return nil, fmt.Errorf("legal hold: nil pool")
	}
	rows, err := pool.Query(ctx,
		`SELECT id, tenant_id, user_id, reason, enabled, created_at, updated_at
		   FROM auth_audit_legal_hold
		  WHERE tenant_id = $1
		  ORDER BY (user_id IS NULL) DESC, created_at ASC`,
		tenantID,
	)
	if err != nil {
		return nil, fmt.Errorf("legal hold: list: %w", err)
	}
	defer rows.Close()

	var holds []LegalHold
	for rows.Next() {
		var h LegalHold
		if err := rows.Scan(&h.ID, &h.TenantID, &h.UserID, &h.Reason, &h.Enabled, &h.CreatedAt, &h.UpdatedAt); err != nil {
			continue
		}
		holds = append(holds, h)
	}
	return holds, nil
}

// enabledLegalHolds resolves the enabled holds for a tenant. The boolean
// reports a tenant-wide hold (user_id IS NULL); the map contains user ids
// (as strings) covered by per-user holds.
func enabledLegalHolds(ctx context.Context, q queryer, tenantID string) (bool, map[string]bool, error) {
	rows, err := q.Query(ctx,
		`SELECT user_id FROM auth_audit_legal_hold
		  WHERE tenant_id = $1 AND enabled = true`,
		tenantID,
	)
	if err != nil {
		return false, nil, fmt.Errorf("legal hold: query enabled holds: %w", err)
	}
	defer rows.Close()

	var userHolds []*string
	for rows.Next() {
		var uid *string
		if err := rows.Scan(&uid); err != nil {
			continue
		}
		userHolds = append(userHolds, uid)
	}

	byUser := make(map[string]bool, len(userHolds))
	for _, uid := range userHolds {
		if uid == nil {
			return true, nil, nil
		}
		byUser[*uid] = true
	}
	return false, byUser, nil
}
