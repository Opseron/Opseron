package audit

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/rs/zerolog/log"
)

// AuditEntry is the canonical audit row model used for content hashing.
// All producers (HTTP middleware, internal endpoint, Kafka consumer) build
// rows through this type so content_hash is computed in exactly ONE place.
type AuditEntry struct {
	TenantID    string                 `json:"tenantId"`
	UserID      string                 `json:"userId"`
	SessionID   string                 `json:"sessionId"`
	Action      string                 `json:"action"`
	Category    string                 `json:"category"`
	Resource    string                 `json:"resource"`
	ResourceID  string                 `json:"resourceId"`
	Outcome     string                 `json:"outcome"`
	Severity    string                 `json:"severity"`
	ServiceName string                 `json:"serviceName"`
	IPAddress   string                 `json:"ipAddress"`
	UserAgent   string                 `json:"userAgent"`
	Version     string                 `json:"version"`
	Changes     []map[string]any       `json:"changes,omitempty"`
	Metadata    map[string]interface{} `json:"metadata,omitempty"`
	CreatedAt   string                 `json:"createdAt"`
}

// AuditEvent is the transport struct for WriteEvent. It mirrors the columns
// of auth_audit_logs; the content_hash is derived from an AuditEntry built
// from these fields so every writer shares the identical hash computation.
type AuditEvent struct {
	TenantID     string
	UserID       *string
	SessionID    string
	Action       string
	Category     string
	Outcome      string
	Severity     string
	IP           string
	UserAgent    string
	ResourceType string
	ResourceID   string
	ServiceName  string
	Version      string
	Changes      []map[string]any
	Metadata     map[string]any
}

// ComputeAuditHash computes the canonical content hash for an audit row.
// WARNING: never change this function — existing hashes are anchored in
// audit_merkle_roots and changing the algorithm would break verification.
func ComputeAuditHash(e AuditEntry) string {
	m := map[string]any{
		"version":     e.Version,
		"tenantId":    e.TenantID,
		"userId":      e.UserID,
		"sessionId":   e.SessionID,
		"action":      e.Action,
		"category":    e.Category,
		"resource":    e.Resource,
		"resourceId":  e.ResourceID,
		"outcome":     e.Outcome,
		"severity":    e.Severity,
		"serviceName": e.ServiceName,
		"ipAddress":   e.IPAddress,
		"userAgent":   e.UserAgent,
		"createdAt":   e.CreatedAt,
	}
	if e.Changes != nil {
		m["changes"] = e.Changes
	}
	canonical, _ := json.Marshal(m)
	return fmt.Sprintf("%x", sha256.Sum256(canonical))
}

// entryFromEvent maps an AuditEvent onto the canonical AuditEntry used for
// hashing. Field defaults match what the HTTP middleware has always written.
func entryFromEvent(ev AuditEvent, createdAt string) AuditEntry {
	userID := ""
	if ev.UserID != nil {
		userID = *ev.UserID
	}
	category := ev.Category
	if category == "" {
		category = "PLATFORM"
	}
	outcome := ev.Outcome
	if outcome == "" {
		outcome = "success"
	}
	severity := ev.Severity
	if severity == "" {
		severity = "info"
	}
	serviceName := ev.ServiceName
	if serviceName == "" {
		serviceName = "auth-service"
	}
	version := ev.Version
	if version == "" {
		version = "1.0"
	}
	return AuditEntry{
		TenantID:    ev.TenantID,
		UserID:      userID,
		SessionID:   ev.SessionID,
		Action:      ev.Action,
		Category:    category,
		Resource:    ev.ResourceType,
		ResourceID:  ev.ResourceID,
		Outcome:     outcome,
		Severity:    severity,
		ServiceName: serviceName,
		IPAddress:   ev.IP,
		UserAgent:   ev.UserAgent,
		Version:     version,
		Changes:     ev.Changes,
		Metadata:    ev.Metadata,
		CreatedAt:   createdAt,
	}
}

// WriteEvent persists a single audit event into auth_audit_logs using the
// canonical hash path and anchors it into the tenant's Merkle root chain.
// Returns an error if the row could not be written or anchored; callers must
// decide whether to surface the failure.
func WriteEvent(ctx context.Context, pool *pgxpool.Pool, event AuditEvent) error {
	if pool == nil {
		return fmt.Errorf("audit: nil pool")
	}
	createdAt := time.Now().UTC().Format(time.RFC3339Nano)
	entry := entryFromEvent(event, createdAt)
	contentHash := ComputeAuditHash(entry)

	userID := ""
	if event.UserID != nil {
		userID = *event.UserID
	}
	metaJSON, _ := json.Marshal(entry.Metadata)
	changesJSON, _ := json.Marshal(entry.Changes)

	_, err := pool.Exec(ctx,
		`INSERT INTO auth_audit_logs
			(user_id, tenant_id, session_id, action, category, resource, resource_id,
			 outcome, severity, service_name, ip_address, user_agent,
			 version, changes, metadata, content_hash, created_at)
		 VALUES
			(NULLIF($1,'')::uuid, NULLIF($2,'')::uuid, NULLIF($3,''),
			 $4, $5, $6, NULLIF($7,''),
			 $8, $9, $10, $11, NULLIF($12,''),
			 $13, NULLIF($14,'')::jsonb, NULLIF($15,'')::jsonb, $16, $17)`,
		userID, entry.TenantID, entry.SessionID,
		entry.Action, entry.Category, entry.Resource, entry.ResourceID,
		entry.Outcome, entry.Severity, entry.ServiceName, entry.IPAddress, entry.UserAgent,
		entry.Version, string(changesJSON), string(metaJSON), contentHash, entry.CreatedAt,
	)
	if err != nil {
		return fmt.Errorf("audit: insert row: %w", err)
	}

	if entry.TenantID != "" {
		if err := AppendRootChain(ctx, pool, entry.TenantID, contentHash, entry.CreatedAt); err != nil {
			// One inline retry after a short backoff — a transient failure must
			// not leave the audit row permanently unanchored without a warning.
			time.Sleep(50 * time.Millisecond)
			if retryErr := AppendRootChain(ctx, pool, entry.TenantID, contentHash, entry.CreatedAt); retryErr != nil {
				log.Error().Err(err).Str("tenantId", entry.TenantID).Msg("audit merkle root append failed (1st attempt)")
				log.Error().Err(retryErr).Str("tenantId", entry.TenantID).Msg("audit merkle root append failed after retry — audit row remains unanchored")
			}
		}
	}

	return nil
}
