package audit

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/rs/zerolog/log"
)

type AuditAlert struct {
	ID           string    `json:"id"`
	TenantID     string    `json:"tenantId"`
	PatternName  string    `json:"patternName"`
	Severity     string    `json:"severity"`
	Message      string    `json:"message"`
	MatchCount   int       `json:"matchCount"`
	WindowStart  time.Time `json:"windowStart"`
	WindowEnd    time.Time `json:"windowEnd"`
	SampleIDs    []string  `json:"sampleIds,omitempty"`
	CreatedAt    time.Time `json:"createdAt"`
	Acknowledged bool      `json:"acknowledged"`
}

type AlertPattern string

const (
	PatternLoginFailureSpike         AlertPattern = "login_failure_spike"
	PatternRefreshBindingFailure     AlertPattern = "refresh_token_binding_failure_spike"
	PatternIPAllowlistDenial         AlertPattern = "ip_allowlist_denial_spike"
	PatternBulkExport                AlertPattern = "bulk_export"
	PatternOutsideHours              AlertPattern = "outside_hours"
	PatternImpossibleTravel          AlertPattern = "impossible_travel"
	PatternPrivilegeEscalation       AlertPattern = "privilege_escalation"
	PatternTokenAbuse                AlertPattern = "token_abuse"
)

// AuditAlertEvent is a single audit row as seen by the detection engine. The
// TenantID is mandatory — every alert written must carry a valid tenant.
type AuditAlertEvent struct {
	ID           string
	TenantID     string
	UserID       string
	Action       string
	Resource     string
	ResourceID   string
	Outcome      string
	Severity     string
	IPAddress    string
	MetadataJSON string
	CreatedAt    string
}

func isFailureOutcome(outcome string) bool {
	o := strings.ToLower(outcome)
	return o == "denied" || o == "failure" || o == "failed"
}

// containsAny reports whether s contains any of the given upper-case tokens.
func containsAny(s string, toks ...string) bool {
	for _, tok := range toks {
		if strings.Contains(s, tok) {
			return true
		}
	}
	return false
}

// envInt reads an integer env var with a fallback; a missing or malformed
// value silently yields the fallback (matching the NOTIFICATION_URL style).
func envInt(key string, fallback int) int {
	if v := os.Getenv(key); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			return n
		}
	}
	return fallback
}

// envBool reads a boolean env var with a fallback.
func envBool(key string, fallback bool) bool {
	if v := os.Getenv(key); v != "" {
		if b, err := strconv.ParseBool(v); err == nil {
			return b
		}
	}
	return fallback
}

// parseEventMetadata decodes the raw metadata JSON of an audit row; a
// missing or malformed payload yields nil.
func parseEventMetadata(raw string) map[string]any {
	if raw == "" {
		return nil
	}
	var m map[string]any
	if err := json.Unmarshal([]byte(raw), &m); err != nil {
		return nil
	}
	return m
}

func sampleIDs(events []AuditAlertEvent, limit int) []string {
	ids := make([]string, 0, limit)
	for i, e := range events {
		if i >= limit {
			break
		}
		ids = append(ids, e.ID)
	}
	return ids
}

func buildAlert(tenantID string, pattern AlertPattern, severity, message string, count int, evs []AuditAlertEvent) *AuditAlert {
	now := time.Now().UTC()
	return &AuditAlert{
		TenantID:    tenantID,
		PatternName: string(pattern),
		Severity:    severity,
		Message:     message,
		MatchCount:  count,
		WindowEnd:   now,
		WindowStart: now.Add(-1 * time.Minute),
		SampleIDs:   sampleIDs(evs, 5),
		CreatedAt:   now,
	}
}

// DetectLoginFailureSpike alerts per account (user_id) when a tenant saw
// >= threshold LOGIN failures in the window. Default threshold: 10/min.
func DetectLoginFailureSpike(events []AuditAlertEvent, threshold int) []*AuditAlert {
	if threshold <= 0 {
		threshold = 10
	}
	byUser := map[string][]AuditAlertEvent{}
	for _, e := range events {
		if e.UserID == "" {
			continue
		}
		if strings.Contains(strings.ToUpper(e.Action), "LOGIN") && isFailureOutcome(e.Outcome) {
			byUser[e.UserID] = append(byUser[e.UserID], e)
		}
	}

	var alerts []*AuditAlert
	for uid, evs := range byUser {
		if len(evs) >= threshold {
			alerts = append(alerts, buildAlert(evs[0].TenantID, PatternLoginFailureSpike, "warning",
				fmt.Sprintf("%d failed login attempts for account %s in 1-minute window (threshold: %d)", len(evs), uid, threshold),
				len(evs), evs))
		}
	}
	return alerts
}

// DetectRefreshBindingFailureSpike alerts on refresh-token binding failures
// (e.g. refresh attempts with a token bound to a different device/IP).
func DetectRefreshBindingFailureSpike(events []AuditAlertEvent, threshold int) []*AuditAlert {
	if threshold <= 0 {
		threshold = 10
	}
	var evs []AuditAlertEvent
	for _, e := range events {
		action := strings.ToUpper(e.Action)
		if (strings.Contains(action, "REFRESH") || strings.Contains(action, "TOKEN_BINDING")) &&
			isFailureOutcome(e.Outcome) {
			evs = append(evs, e)
		}
	}
	if len(evs) < threshold {
		return nil
	}
	return []*AuditAlert{buildAlert(evs[0].TenantID, PatternRefreshBindingFailure, "warning",
		fmt.Sprintf("%d refresh-token binding failures in 1-minute window (threshold: %d)", len(evs), threshold),
		len(evs), evs)}
}

// DetectIPAllowlistDenialSpike alerts on requests denied by the tenant's IP
// allowlist (action/resource ALLOWLIST + denied outcome).
func DetectIPAllowlistDenialSpike(events []AuditAlertEvent, threshold int) []*AuditAlert {
	if threshold <= 0 {
		threshold = 10
	}
	var evs []AuditAlertEvent
	for _, e := range events {
		action := strings.ToUpper(e.Action)
		resource := strings.ToLower(e.Resource)
		if (strings.Contains(action, "ALLOWLIST") || strings.Contains(resource, "allowlist")) &&
			isFailureOutcome(e.Outcome) {
			evs = append(evs, e)
		}
	}
	if len(evs) < threshold {
		return nil
	}
	return []*AuditAlert{buildAlert(evs[0].TenantID, PatternIPAllowlistDenial, "critical",
		fmt.Sprintf("%d IP-allowlist denials in 1-minute window (threshold: %d)", len(evs), threshold),
		len(evs), evs)}
}

// DetectBulkExport alerts on bulk export/download actions: EXPORT_RECORDS,
// FILE_DOWNLOAD and any EXPORT_* action emitted by services.
func DetectBulkExport(events []AuditAlertEvent, threshold int) []*AuditAlert {
	if threshold <= 0 {
		threshold = 20
	}
	var evs []AuditAlertEvent
	for _, e := range events {
		action := strings.ToUpper(e.Action)
		if action == "EXPORT_RECORDS" || action == "FILE_DOWNLOAD" || strings.HasPrefix(action, "EXPORT_") {
			evs = append(evs, e)
		}
	}
	if len(evs) < threshold {
		return nil
	}
	return []*AuditAlert{buildAlert(evs[0].TenantID, PatternBulkExport, "critical",
		fmt.Sprintf("%d bulk export/download operations in 1-minute window (threshold: %d)", len(evs), threshold),
		len(evs), evs)}
}

// DetectOutsideHours alerts when >= 3 events occurred between midnight and 5am UTC.
func DetectOutsideHours(events []AuditAlertEvent) *AuditAlert {
	var evs []AuditAlertEvent
	for _, e := range events {
		ts, err := time.Parse(time.RFC3339Nano, e.CreatedAt)
		if err != nil {
			continue
		}
		hour := ts.UTC().Hour()
		if hour >= 0 && hour < 5 {
			evs = append(evs, e)
		}
	}
	if len(evs) < 3 {
		return nil
	}
	return buildAlert(evs[0].TenantID, PatternOutsideHours, "warning",
		fmt.Sprintf("%d events during outside hours (midnight-5am UTC)", len(evs)),
		len(evs), evs)
}

// DetectImpossibleTravel alerts per (tenant, user) when the same user has two
// or more successful LOGIN events from DIFFERENT IP addresses within the
// travel window — physical travel between distinct locations in that time is
// suspicious. Empty or equal IPs never match. Default window: 60 minutes.
func DetectImpossibleTravel(events []AuditAlertEvent, window time.Duration) []*AuditAlert {
	if window <= 0 {
		window = 60 * time.Minute
	}
	type userKey struct {
		tenant, user string
	}
	byUser := map[userKey][]AuditAlertEvent{}
	for _, e := range events {
		if e.UserID == "" || e.IPAddress == "" {
			continue
		}
		if strings.Contains(strings.ToUpper(e.Action), "LOGIN") && !isFailureOutcome(e.Outcome) {
			byUser[userKey{e.TenantID, e.UserID}] = append(byUser[userKey{e.TenantID, e.UserID}], e)
		}
	}

	var alerts []*AuditAlert
	for key, evs := range byUser {
		a, b, delta, ok := impossibleTravelPair(evs, window)
		if !ok {
			continue
		}
		alerts = append(alerts, buildAlert(key.tenant, PatternImpossibleTravel, "critical",
			fmt.Sprintf("Impossible travel: user %s logged in from %s and %s within %s",
				key.user, a.IPAddress, b.IPAddress, delta.Round(time.Second)),
			len(evs), evs))
	}
	return alerts
}

// impossibleTravelPair returns the closest-in-time pair of events with
// different non-empty IPs whose timestamps differ by at most window.
func impossibleTravelPair(evs []AuditAlertEvent, window time.Duration) (AuditAlertEvent, AuditAlertEvent, time.Duration, bool) {
	var bestA, bestB AuditAlertEvent
	var bestDelta time.Duration = -1
	for i := 0; i < len(evs); i++ {
		ta, errA := time.Parse(time.RFC3339Nano, evs[i].CreatedAt)
		if errA != nil {
			continue
		}
		for j := i + 1; j < len(evs); j++ {
			if evs[j].IPAddress == evs[i].IPAddress {
				continue
			}
			tb, errB := time.Parse(time.RFC3339Nano, evs[j].CreatedAt)
			if errB != nil {
				continue
			}
			delta := tb.Sub(ta)
			if delta < 0 {
				delta = -delta
			}
			if delta > window {
				continue
			}
			if bestDelta < 0 || delta < bestDelta {
				bestDelta = delta
				bestA, bestB = evs[i], evs[j]
			}
		}
	}
	return bestA, bestB, bestDelta, bestDelta >= 0
}

// DetectPrivilegeEscalation alerts on role/permission changes that grant
// more privilege. Candidate actions contain ROLE_CHANGE / ROLE_UPDATE /
// PERMISSION_GRANT / CUSTOM_ROLE with a success outcome; explicit
// revocation markers (UNASSIGN / REVOKE / DELETE / REMOVE) are excluded.
// Event metadata keys new_role / new_permission / granted take precedence
// over the action-name interpretation when present. One alert is emitted per
// grant event; match_count carries the total number of grant events seen.
func DetectPrivilegeEscalation(events []AuditAlertEvent) []*AuditAlert {
	var evs []AuditAlertEvent
	for _, e := range events {
		action := strings.ToUpper(e.Action)
		if isFailureOutcome(e.Outcome) {
			continue
		}
		if !containsAny(action, "ROLE_CHANGE", "ROLE_UPDATE", "PERMISSION_GRANT", "CUSTOM_ROLE") {
			continue
		}
		if isPrivilegeGrant(e) {
			evs = append(evs, e)
		}
	}
	if len(evs) == 0 {
		return nil
	}

	var alerts []*AuditAlert
	for _, e := range evs {
		alerts = append(alerts, buildAlert(e.TenantID, PatternPrivilegeEscalation, "critical",
			fmt.Sprintf("Privilege escalation: %s by user %s (resource %s/%s)",
				e.Action, e.UserID, e.Resource, e.ResourceID),
			len(evs), evs))
	}
	return alerts
}

// isPrivilegeGrant reports whether a matched privilege event represents a
// grant rather than a revocation. Metadata keys granted (bool), new_role and
// new_permission are authoritative when present; otherwise the action name is
// interpreted — explicit revocation markers never alert.
func isPrivilegeGrant(e AuditAlertEvent) bool {
	if m := parseEventMetadata(e.MetadataJSON); m != nil {
		if v, ok := m["granted"]; ok {
			return fmt.Sprintf("%v", v) == "true"
		}
		if v, _ := m["new_role"].(string); v != "" {
			return true
		}
		if v, _ := m["new_permission"].(string); v != "" {
			return true
		}
	}
	action := strings.ToUpper(e.Action)
	if containsAny(action, "UNASSIGN", "REVOKE", "DELETE", "REMOVE") {
		return false
	}
	return true
}

// DetectTokenAbuse alerts per tenant when the window contains >= threshold
// refresh-token reuse / failed token validation events: REFRESH, TOKEN_VALIDATE,
// TOKEN_BINDING or PASSWORDLESS_CONFIRM actions with a failure outcome, or
// explicit REFRESH_TOKEN_BINDING_FAILURE events. Default threshold: 3.
func DetectTokenAbuse(events []AuditAlertEvent, threshold int) []*AuditAlert {
	if threshold <= 0 {
		threshold = 3
	}
	byTenant := map[string][]AuditAlertEvent{}
	for _, e := range events {
		action := strings.ToUpper(e.Action)
		isTokenAbuse := containsAny(action, "REFRESH", "TOKEN_VALIDATE", "TOKEN_BINDING", "PASSWORDLESS_CONFIRM")
		if !isTokenAbuse {
			continue
		}
		if action == "REFRESH_TOKEN_BINDING_FAILURE" || isFailureOutcome(e.Outcome) {
			if e.TenantID != "" {
				byTenant[e.TenantID] = append(byTenant[e.TenantID], e)
			}
		}
	}

	var alerts []*AuditAlert
	for tid, evs := range byTenant {
		if len(evs) >= threshold {
			alerts = append(alerts, buildAlert(tid, PatternTokenAbuse, "warning",
				fmt.Sprintf("%d token abuse indicators (refresh reuse / validation failures) in 1-minute window (threshold: %d)",
					len(evs), threshold),
				len(evs), evs))
		}
	}
	return alerts
}

func detectAll(events []AuditAlertEvent) []*AuditAlert {
	var alerts []*AuditAlert
	alerts = append(alerts, DetectLoginFailureSpike(events, 10)...)
	alerts = append(alerts, DetectRefreshBindingFailureSpike(events, 10)...)
	alerts = append(alerts, DetectIPAllowlistDenialSpike(events, 10)...)
	alerts = append(alerts, DetectBulkExport(events, 20)...)
	if a := DetectOutsideHours(events); a != nil {
		alerts = append(alerts, a)
	}
	alerts = append(alerts, DetectImpossibleTravel(events,
		time.Duration(envInt("IMPOSSIBLE_TRAVEL_WINDOW_MIN", 60))*time.Minute)...)
	if envBool("PRIVILEGE_ESCALATION_ENABLED", true) {
		alerts = append(alerts, DetectPrivilegeEscalation(events)...)
	}
	alerts = append(alerts, DetectTokenAbuse(events, envInt("TOKEN_ABUSE_THRESHOLD", 3))...)
	return alerts
}

// RunAlertDetection scans the last minute of audit events per tenant and
// writes any matched pattern as an alert row. Detection queries are strictly
// tenant-scoped — no cross-tenant reads.
func RunAlertDetection(ctx context.Context, db *pgxpool.Pool) error {
	tenantRows, err := db.Query(ctx, `SELECT id FROM auth_tenants WHERE is_active = true`)
	if err != nil {
		return fmt.Errorf("list tenants for alerting: %w", err)
	}
	var tenantIDs []string
	for tenantRows.Next() {
		var id string
		if err := tenantRows.Scan(&id); err == nil {
			tenantIDs = append(tenantIDs, id)
		}
	}
	tenantRows.Close()

	windowStart := time.Now().UTC().Add(-1 * time.Minute)

	for _, tenantID := range tenantIDs {
		events, err := queryTenantEvents(ctx, db, tenantID, windowStart)
		if err != nil {
			log.Error().Err(err).Str("tenantId", tenantID).Msg("alert detection: query events failed")
			continue
		}
		if len(events) == 0 {
			continue
		}

		for _, alert := range detectAll(events) {
			if alert == nil {
				continue
			}
			if alert.TenantID == "" {
				alert.TenantID = tenantID
			}
			if err := writeAlert(ctx, db, alert); err != nil {
				log.Error().Err(err).Str("pattern", alert.PatternName).Str("tenantId", tenantID).Msg("failed to write alert")
				continue
			}
			RecordAlert(alert.PatternName)
			notifyWebhook(alert)
		}
	}

	return nil
}

func queryTenantEvents(ctx context.Context, db *pgxpool.Pool, tenantID string, windowStart time.Time) ([]AuditAlertEvent, error) {
	rows, err := db.Query(ctx,
		`SELECT id, tenant_id, COALESCE(user_id::text, ''), action,
		        COALESCE(resource, ''), COALESCE(resource_id, ''),
		        COALESCE(outcome, ''), COALESCE(severity, ''),
		        COALESCE(ip_address, ''), COALESCE(metadata::text, ''), created_at
		   FROM auth_audit_logs
		  WHERE tenant_id = $1 AND created_at >= $2`,
		tenantID, windowStart,
	)
	if err != nil {
		return nil, fmt.Errorf("query tenant events: %w", err)
	}
	defer rows.Close()

	var events []AuditAlertEvent
	for rows.Next() {
		var e AuditAlertEvent
		var createdAt time.Time
		if err := rows.Scan(&e.ID, &e.TenantID, &e.UserID, &e.Action, &e.Resource,
			&e.ResourceID, &e.Outcome, &e.Severity, &e.IPAddress, &e.MetadataJSON, &createdAt); err != nil {
			continue
		}
		e.CreatedAt = createdAt.UTC().Format(time.RFC3339Nano)
		events = append(events, e)
	}
	return events, nil
}

func writeAlert(ctx context.Context, db *pgxpool.Pool, alert *AuditAlert) error {
	if alert.TenantID == "" {
		return fmt.Errorf("alert has no tenant_id — refusing to write")
	}
	sampleJSON, _ := json.Marshal(alert.SampleIDs)
	_, err := db.Exec(ctx,
		`INSERT INTO audit_alerts
			(tenant_id, pattern_name, severity, message, match_count,
			 window_start, window_end, sample_ids)
		 VALUES
			($1, $2, $3, $4, $5, $6, $7, NULLIF($8,'')::jsonb)`,
		alert.TenantID, alert.PatternName, alert.Severity, alert.Message, alert.MatchCount,
		alert.WindowStart, alert.WindowEnd, string(sampleJSON),
	)
	return err
}

// notifyWebhook posts the alert to NOTIFICATION_URL when configured. Best
// effort — failures are logged, never fatal to the detection run.
func notifyWebhook(alert *AuditAlert) {
	url := os.Getenv("NOTIFICATION_URL")
	if url == "" {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		payload, err := json.Marshal(alert)
		if err != nil {
			return
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(payload))
		if err != nil {
			return
		}
		req.Header.Set("Content-Type", "application/json")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			log.Warn().Err(err).Str("pattern", alert.PatternName).Msg("alert webhook notification failed")
			return
		}
		defer resp.Body.Close()
	}()
}

func ListAlerts(ctx context.Context, db *pgxpool.Pool, tenantID string, limit, offset int) ([]AuditAlert, error) {
	rows, err := db.Query(ctx,
		`SELECT id, tenant_id, pattern_name, severity, message, match_count,
		        window_start, window_end, sample_ids, created_at, acknowledged
		 FROM audit_alerts
		 WHERE tenant_id = $1
		 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
		tenantID, limit, offset,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var alerts []AuditAlert
	for rows.Next() {
		var a AuditAlert
		var sampleJSON *string
		if err := rows.Scan(&a.ID, &a.TenantID, &a.PatternName, &a.Severity,
			&a.Message, &a.MatchCount, &a.WindowStart, &a.WindowEnd,
			&sampleJSON, &a.CreatedAt, &a.Acknowledged); err != nil {
			continue
		}
		if sampleJSON != nil {
			json.Unmarshal([]byte(*sampleJSON), &a.SampleIDs)
		}
		alerts = append(alerts, a)
	}
	return alerts, nil
}

func AcknowledgeAlert(ctx context.Context, db *pgxpool.Pool, id string) error {
	_, err := db.Exec(ctx,
		`UPDATE audit_alerts SET acknowledged = true WHERE id = $1`, id,
	)
	return err
}

// StartAlertLoop runs RunAlertDetection on a ticker until ctx is cancelled.
func StartAlertLoop(ctx context.Context, db *pgxpool.Pool, interval time.Duration) {
	if interval <= 0 {
		interval = time.Minute
	}
	ticker := time.NewTicker(interval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if err := RunAlertDetection(ctx, db); err != nil {
				log.Error().Err(err).Msg("periodic alert detection failed")
			}
		}
	}
}

// RunPeriodicAlertDetection is kept for backwards compatibility with existing
// callers (internal/server/server.go); it delegates to StartAlertLoop.
func RunPeriodicAlertDetection(ctx context.Context, db *pgxpool.Pool, interval time.Duration) {
	StartAlertLoop(ctx, db, interval)
}
