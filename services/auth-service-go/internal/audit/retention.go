package audit

import (
	"context"
	"fmt"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/rs/zerolog/log"
)

type TenantTier string

const (
	TierFree       TenantTier = "free"
	TierStarter    TenantTier = "starter"
	TierGrowth     TenantTier = "growth"
	TierEnterprise TenantTier = "enterprise"
)

func tierRetentionDays(tier string) int {
	switch TenantTier(tier) {
	case TierFree:
		return 90
	case TierStarter:
		return 365
	case TierGrowth:
		return 365 * 3
	case TierEnterprise:
		return 365 * 7
	default:
		return 90
	}
}

type TenantRetentionInfo struct {
	TenantID      string
	Tier          string
	RetentionDays int
	CutoffDate    time.Time
}

type RetentionArchiveRecord struct {
	AuditExportRecord
	ArchivedAt string `json:"archivedAt"`
	TenantTier string `json:"tenantTier"`
}

func GetTenantRetentionInfo(ctx context.Context, db *pgxpool.Pool, tenantID string) (*TenantRetentionInfo, error) {
	var tier string
	err := db.QueryRow(ctx,
		`SELECT COALESCE(tier, 'free') FROM auth_tenants WHERE id = $1`, tenantID,
	).Scan(&tier)
	if err != nil {
		return nil, fmt.Errorf("get tenant tier: %w", err)
	}

	days := tierRetentionDays(tier)
	return &TenantRetentionInfo{
		TenantID:      tenantID,
		Tier:          tier,
		RetentionDays: days,
		CutoffDate:    time.Now().UTC().AddDate(0, 0, -days),
	}, nil
}

func GetAllTenantRetentionInfo(ctx context.Context, db *pgxpool.Pool) ([]TenantRetentionInfo, error) {
	rows, err := db.Query(ctx,
		`SELECT id, COALESCE(tier, 'free') FROM auth_tenants WHERE is_active = true`,
	)
	if err != nil {
		return nil, fmt.Errorf("list active tenants: %w", err)
	}
	defer rows.Close()

	var tenants []TenantRetentionInfo
	for rows.Next() {
		var id, tier string
		if err := rows.Scan(&id, &tier); err != nil {
			continue
		}
		days := tierRetentionDays(tier)
		tenants = append(tenants, TenantRetentionInfo{
			TenantID:      id,
			Tier:          tier,
			RetentionDays: days,
			CutoffDate:    time.Now().UTC().AddDate(0, 0, -days),
		})
	}
	return tenants, nil
}

// RetentionSummary reports what a retention run did. Kept counts rows that
// were due for deletion but were NOT purged because archiving failed or S3 is
// not configured — audit history is never silently destroyed.
type RetentionSummary struct {
	TenantsProcessed int `json:"tenantsProcessed"`
	Archived         int `json:"archived"`
	Deleted          int `json:"deleted"`
	Kept             int `json:"kept"`
	ArchiveFailures  int `json:"archiveFailures"`
	Errors           int `json:"errors"`
}

// archiver abstracts the S3 archive backend so retention can be tested with a
// fake and so an unconfigured store is indistinguishable from a failing one.
// S3Store implements it (UploadBatch returns ErrS3NotConfigured when no S3
// target is available).
type archiver interface {
	UploadBatch(ctx context.Context, tenantID string, records []AuditExportRecord) (string, error)
}

func EnforceRetention(ctx context.Context, db *pgxpool.Pool, s3Store archiver) (*RetentionSummary, error) {
	tenants, err := GetAllTenantRetentionInfo(ctx, db)
	if err != nil {
		return nil, err
	}

	summary := &RetentionSummary{}
	for _, t := range tenants {
		deleted, kept, failed, err := archiveAndDelete(ctx, db, s3Store, t)
		if err != nil {
			log.Error().Err(err).Str("tenantId", t.TenantID).Msg("retention enforcement failed")
			summary.Errors++
			continue
		}
		summary.Archived += deleted
		summary.Deleted += deleted
		summary.Kept += kept
		summary.ArchiveFailures += failed
		summary.TenantsProcessed++
	}

	return summary, nil
}

func EnforceRetentionForTenant(ctx context.Context, db *pgxpool.Pool, s3Store archiver, tenantID string) (*RetentionSummary, error) {
	info, err := GetTenantRetentionInfo(ctx, db, tenantID)
	if err != nil {
		return nil, err
	}

	deleted, kept, failed, err := archiveAndDelete(ctx, db, s3Store, *info)
	if err != nil {
		return nil, err
	}

	return &RetentionSummary{
		TenantsProcessed: 1,
		Archived:         deleted,
		Deleted:          deleted,
		Kept:             kept,
		ArchiveFailures:  failed,
	}, nil
}

// archiveAndDelete purges expired rows for one tenant. A row is deleted ONLY
// when all of the following hold:
//
//	(a) it is older than the tenant's tier limit,
//	(b) the S3 archive for the batch succeeded (archived_at marker written),
//	(c) neither a tenant-wide nor a per-user legal hold covers it.
//
// The transaction sets the session GUC app.audit_retention = 'on' which is the
// single escape hatch the auth_audit_logs immutability trigger honours.
func archiveAndDelete(ctx context.Context, db *pgxpool.Pool, s3Store archiver, info TenantRetentionInfo) (deleted, kept, archiveFailures int, err error) {
	tx, err := db.Begin(ctx)
	if err != nil {
		return 0, 0, 0, fmt.Errorf("begin tx: %w", err)
	}
	defer tx.Rollback(ctx)

	// (c) legal hold — tenant-wide hold skips the whole tenant.
	tenantWide, userHolds, err := enabledLegalHolds(ctx, tx, info.TenantID)
	if err != nil {
		return 0, 0, 0, err
	}
	if tenantWide {
		log.Info().Str("tenantId", info.TenantID).Msg("retention skipped: tenant-wide legal hold")
		return 0, 0, 0, nil
	}

	rows, err := tx.Query(ctx,
		`SELECT id, tenant_id, user_id, session_id, action, category, resource, resource_id,
		        outcome, severity, service_name, ip_address, user_agent,
		        version, changes, metadata, content_hash, created_at
		 FROM auth_audit_logs
		 WHERE tenant_id = $1 AND created_at < $2 AND archived_at IS NULL
		 ORDER BY created_at ASC`,
		info.TenantID, info.CutoffDate,
	)
	if err != nil {
		return 0, 0, 0, fmt.Errorf("query expired records: %w", err)
	}

	var records []AuditExportRecord
	var held int
	for rows.Next() {
		var r AuditExportRecord
		var changesJSON, metaJSON *string
		if err := rows.Scan(&r.ID, &r.TenantID, &r.UserID, &r.SessionID,
			&r.Action, &r.Category, &r.Resource, &r.ResourceID,
			&r.Outcome, &r.Severity, &r.ServiceName, &r.IPAddress, &r.UserAgent,
			&r.Version, &changesJSON, &metaJSON, &r.ContentHash, &r.CreatedAt); err != nil {
			continue
		}
		if r.UserID != "" && userHolds[r.UserID] {
			held++
			continue
		}
		records = append(records, r)
	}
	rows.Close()

	if len(records) == 0 {
		if held > 0 {
			log.Info().Int("held", held).Str("tenantId", info.TenantID).Msg("retention skipped rows under legal hold")
		}
		return 0, 0, 0, nil
	}
	if held > 0 {
		log.Info().Int("held", held).Str("tenantId", info.TenantID).Msg("retention skipped rows under legal hold")
	}

	// (b) archive FIRST — a failure must keep every row of the batch.
	if s3Store == nil {
		log.Warn().
			Str("tenantId", info.TenantID).
			Int("kept", len(records)).
			Msg("retention: no archive backend configured — keeping expired rows, NOT deleting")
		return 0, len(records), 1, nil
	}
	if _, err := s3Store.UploadBatch(ctx, info.TenantID, records); err != nil {
		log.Error().Err(err).
			Str("tenantId", info.TenantID).
			Int("kept", len(records)).
			Msg("retention: S3 archive failed — keeping expired rows, NOT deleting")
		return 0, len(records), 1, nil
	}

	// Authorise the trigger escape hatch for this transaction only.
	if _, err := tx.Exec(ctx, `SET LOCAL app.audit_retention = 'on'`); err != nil {
		return 0, 0, 0, fmt.Errorf("set retention guc: %w", err)
	}

	ids := make([]string, len(records))
	for i, r := range records {
		ids[i] = r.ID
	}

	// Mark archived, then purge ONLY rows carrying the marker.
	if _, err := tx.Exec(ctx,
		`UPDATE auth_audit_logs SET archived_at = NOW() WHERE id = ANY($1)`,
		ids,
	); err != nil {
		return 0, 0, 0, fmt.Errorf("mark archived: %w", err)
	}

	result, err := tx.Exec(ctx,
		`DELETE FROM auth_audit_logs
		  WHERE id = ANY($1) AND archived_at IS NOT NULL`,
		ids,
	)
	if err != nil {
		return 0, 0, 0, fmt.Errorf("delete expired: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, 0, 0, fmt.Errorf("commit: %w", err)
	}

	count := int(result.RowsAffected())
	log.Info().Int("deleted", count).Str("tenantId", info.TenantID).
		Str("tier", info.Tier).Time("cutoff", info.CutoffDate).
		Msg("retention enforced")

	return count, 0, 0, nil
}

// RunPeriodicRetention runs EnforceRetention on a ticker with a single-flight
// guard: a run still in progress when the next tick fires is skipped.
func RunPeriodicRetention(ctx context.Context, db *pgxpool.Pool, s3Store archiver, interval time.Duration) {
	if interval <= 0 {
		interval = 24 * time.Hour
	}
	ticker := time.NewTicker(interval)
	defer ticker.Stop()

	var mu sync.Mutex
	running := false

	run := func() {
		mu.Lock()
		if running {
			mu.Unlock()
			log.Warn().Msg("retention run skipped: previous run still in progress")
			return
		}
		running = true
		mu.Unlock()

		defer func() {
			mu.Lock()
			running = false
			mu.Unlock()
		}()

		summary, err := EnforceRetention(ctx, db, s3Store)
		if err != nil {
			log.Error().Err(err).Msg("periodic retention failed")
			return
		}
		log.Info().Interface("summary", summary).Msg("periodic retention run complete")
	}

	// Run immediately on start, then on every tick.
	run()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			run()
		}
	}
}

func ConvertToExportRecords(rows pgx.Rows) ([]AuditExportRecord, error) {
	var records []AuditExportRecord
	for rows.Next() {
		var r AuditExportRecord
		var changesJSON, metaJSON *string
		if err := rows.Scan(&r.ID, &r.TenantID, &r.UserID, &r.SessionID,
			&r.Action, &r.Category, &r.Resource, &r.ResourceID,
			&r.Outcome, &r.Severity, &r.ServiceName, &r.IPAddress, &r.UserAgent,
			&r.Version, &changesJSON, &metaJSON, &r.ContentHash, &r.CreatedAt); err != nil {
			continue
		}
		records = append(records, r)
	}
	return records, nil
}
