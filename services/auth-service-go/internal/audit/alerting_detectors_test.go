package audit

import (
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// mkAuditEvent builds a synthetic audit row at the given minute offset from
// 12:00:00 UTC (2026-08-01) for time-window detectors.
func mkAuditEvent(id, tenant, user, action, outcome, ip string, minOffset int) AuditAlertEvent {
	return AuditAlertEvent{
		ID:        id,
		TenantID:  tenant,
		UserID:    user,
		Action:    action,
		Outcome:   outcome,
		IPAddress: ip,
		CreatedAt: time.Date(2026, 8, 1, 12, minOffset, 0, 0, time.UTC).Format(time.RFC3339Nano),
	}
}

func TestDetectImpossibleTravel(t *testing.T) {
	window := 60 * time.Minute

	t.Run("fires on two distinct-IP logins within window", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "u1", "LOGIN_SUCCESS", "success", "10.0.0.1", 0),
			mkAuditEvent("e2", "t1", "u1", "LOGIN_SUCCESS", "success", "203.0.113.9", 5),
		}
		alerts := DetectImpossibleTravel(events, window)
		if len(alerts) != 1 {
			t.Fatalf("expected 1 alert, got %d: %+v", len(alerts), alerts)
		}
		a := alerts[0]
		if a.PatternName != string(PatternImpossibleTravel) || a.Severity != "critical" {
			t.Fatalf("unexpected pattern/severity: %s/%s", a.PatternName, a.Severity)
		}
		if a.TenantID != "t1" || a.MatchCount != 2 {
			t.Fatalf("unexpected tenant/count: %+v", a)
		}
		for _, want := range []string{"u1", "10.0.0.1", "203.0.113.9"} {
			if !strings.Contains(a.Message, want) {
				t.Fatalf("message %q missing %q", a.Message, want)
			}
		}
	})

	t.Run("does not fire for identical IPs", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "u1", "LOGIN_SUCCESS", "success", "10.0.0.1", 0),
			mkAuditEvent("e2", "t1", "u1", "LOGIN_SUCCESS", "success", "10.0.0.1", 30),
		}
		if alerts := DetectImpossibleTravel(events, window); len(alerts) != 0 {
			t.Fatalf("expected no alert for same IP, got %+v", alerts)
		}
	})

	t.Run("does not fire beyond window", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "u1", "LOGIN_SUCCESS", "success", "10.0.0.1", 0),
			mkAuditEvent("e2", "t1", "u1", "LOGIN_SUCCESS", "success", "203.0.113.9", 90),
		}
		if alerts := DetectImpossibleTravel(events, window); len(alerts) != 0 {
			t.Fatalf("expected no alert beyond window, got %+v", alerts)
		}
	})

	t.Run("does not fire on empty IP", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "u1", "LOGIN_SUCCESS", "success", "", 0),
			mkAuditEvent("e2", "t1", "u1", "LOGIN_SUCCESS", "success", "203.0.113.9", 5),
		}
		if alerts := DetectImpossibleTravel(events, window); len(alerts) != 0 {
			t.Fatalf("expected no alert for empty IP, got %+v", alerts)
		}
	})

	t.Run("ignores failed logins", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "u1", "LOGIN_FAILED", "failure", "10.0.0.1", 0),
			mkAuditEvent("e2", "t1", "u1", "LOGIN_SUCCESS", "success", "203.0.113.9", 5),
		}
		if alerts := DetectImpossibleTravel(events, window); len(alerts) != 0 {
			t.Fatalf("expected no alert for failed login, got %+v", alerts)
		}
	})

	t.Run("ignores non-login actions", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "u1", "REFRESH", "success", "10.0.0.1", 0),
			mkAuditEvent("e2", "t1", "u1", "REFRESH", "success", "203.0.113.9", 5),
		}
		if alerts := DetectImpossibleTravel(events, window); len(alerts) != 0 {
			t.Fatalf("expected no alert for non-login actions, got %+v", alerts)
		}
	})

	t.Run("one alert per tenant-user pair", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "u1", "LOGIN_SUCCESS", "success", "10.0.0.1", 0),
			mkAuditEvent("e2", "t1", "u1", "LOGIN_SUCCESS", "success", "203.0.113.9", 1),
			mkAuditEvent("e3", "t1", "u2", "LOGIN_SUCCESS", "success", "10.0.0.2", 0),
			mkAuditEvent("e4", "t1", "u2", "LOGIN_SUCCESS", "success", "198.51.100.7", 1),
			mkAuditEvent("e5", "t2", "u3", "LOGIN_SUCCESS", "success", "10.0.0.3", 0),
			mkAuditEvent("e6", "t2", "u3", "LOGIN_SUCCESS", "success", "192.0.2.55", 1),
		}
		alerts := DetectImpossibleTravel(events, window)
		if len(alerts) != 3 {
			t.Fatalf("expected 3 alerts (t1/u1, t1/u2, t2/u3), got %d: %+v", len(alerts), alerts)
		}
	})

	t.Run("respects explicit smaller window", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "u1", "LOGIN_SUCCESS", "success", "10.0.0.1", 0),
			mkAuditEvent("e2", "t1", "u1", "LOGIN_SUCCESS", "success", "203.0.113.9", 45),
		}
		if alerts := DetectImpossibleTravel(events, 30*time.Minute); len(alerts) != 0 {
			t.Fatalf("expected no alert for 45m gap with 30m window, got %+v", alerts)
		}
	})
}

func TestDetectPrivilegeEscalation(t *testing.T) {
	t.Run("fires on grant actions", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "actor", "CUSTOM_ROLE_ASSIGN", "success", "10.0.0.1", 0),
		}
		alerts := DetectPrivilegeEscalation(events)
		if len(alerts) != 1 {
			t.Fatalf("expected 1 alert, got %d: %+v", len(alerts), alerts)
		}
		a := alerts[0]
		if a.PatternName != string(PatternPrivilegeEscalation) || a.Severity != "critical" {
			t.Fatalf("unexpected pattern/severity: %s/%s", a.PatternName, a.Severity)
		}
		if a.TenantID != "t1" || a.MatchCount != 1 {
			t.Fatalf("unexpected tenant/count: %+v", a)
		}
	})

	t.Run("one alert per grant event with window count", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "actor", "CUSTOM_ROLE_ASSIGN", "success", "10.0.0.1", 0),
			mkAuditEvent("e2", "t1", "actor", "PERMISSION_GRANT", "success", "10.0.0.1", 1),
		}
		alerts := DetectPrivilegeEscalation(events)
		if len(alerts) != 2 {
			t.Fatalf("expected 2 alerts (one per event), got %d: %+v", len(alerts), alerts)
		}
		for _, a := range alerts {
			if a.MatchCount != 2 {
				t.Fatalf("expected match_count = number of grant events in window, got %d: %+v", a.MatchCount, a)
			}
		}
	})

	t.Run("does not fire on revocation actions", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "actor", "CUSTOM_ROLE_UNASSIGN", "success", "10.0.0.1", 0),
			mkAuditEvent("e2", "t1", "actor", "CUSTOM_ROLE_DELETE", "success", "10.0.0.1", 1),
		}
		if alerts := DetectPrivilegeEscalation(events); len(alerts) != 0 {
			t.Fatalf("expected no alert for revocations, got %+v", alerts)
		}
	})

	t.Run("does not fire on failure outcome", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "actor", "CUSTOM_ROLE_ASSIGN", "failure", "10.0.0.1", 0),
		}
		if alerts := DetectPrivilegeEscalation(events); len(alerts) != 0 {
			t.Fatalf("expected no alert for failed grant, got %+v", alerts)
		}
	})

	t.Run("metadata granted=false overrides action", func(t *testing.T) {
		e := mkAuditEvent("e1", "t1", "actor", "CUSTOM_ROLE_ASSIGN", "success", "10.0.0.1", 0)
		e.MetadataJSON = `{"granted": false}`
		if alerts := DetectPrivilegeEscalation([]AuditAlertEvent{e}); len(alerts) != 0 {
			t.Fatalf("expected no alert when granted=false, got %+v", alerts)
		}
	})

	t.Run("metadata new_role triggers on update actions", func(t *testing.T) {
		e := mkAuditEvent("e1", "t1", "actor", "ROLE_UPDATE", "success", "10.0.0.1", 0)
		e.MetadataJSON = `{"new_role": "admin"}`
		alerts := DetectPrivilegeEscalation([]AuditAlertEvent{e})
		if len(alerts) != 1 {
			t.Fatalf("expected 1 alert from metadata new_role, got %d: %+v", len(alerts), alerts)
		}
	})

	t.Run("metadata new_permission triggers", func(t *testing.T) {
		e := mkAuditEvent("e1", "t1", "actor", "ROLE_CHANGE", "success", "10.0.0.1", 0)
		e.MetadataJSON = `{"new_permission": "tickets.write"}`
		if alerts := DetectPrivilegeEscalation([]AuditAlertEvent{e}); len(alerts) != 1 {
			t.Fatalf("expected 1 alert from metadata new_permission, got %d: %+v", len(alerts), alerts)
		}
	})

	t.Run("ignores unrelated actions", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "u1", "LOGIN_SUCCESS", "success", "10.0.0.1", 0),
			mkAuditEvent("e2", "t1", "u1", "PASSWORD_CHANGE", "success", "10.0.0.1", 1),
		}
		if alerts := DetectPrivilegeEscalation(events); len(alerts) != 0 {
			t.Fatalf("expected no alert for unrelated actions, got %+v", alerts)
		}
	})
}

func TestDetectTokenAbuse(t *testing.T) {
	t.Run("fires at threshold", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "u1", "REFRESH", "failure", "10.0.0.1", 0),
			mkAuditEvent("e2", "t1", "u1", "REFRESH", "failure", "10.0.0.1", 1),
			mkAuditEvent("e3", "t1", "u1", "REFRESH", "failure", "10.0.0.1", 2),
		}
		alerts := DetectTokenAbuse(events, 3)
		if len(alerts) != 1 {
			t.Fatalf("expected 1 alert, got %d: %+v", len(alerts), alerts)
		}
		a := alerts[0]
		if a.PatternName != string(PatternTokenAbuse) || a.Severity != "warning" {
			t.Fatalf("unexpected pattern/severity: %s/%s", a.PatternName, a.Severity)
		}
		if a.TenantID != "t1" || a.MatchCount != 3 {
			t.Fatalf("unexpected tenant/count: %+v", a)
		}
	})

	t.Run("does not fire below threshold", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "u1", "REFRESH", "failure", "10.0.0.1", 0),
			mkAuditEvent("e2", "t1", "u1", "REFRESH", "failure", "10.0.0.1", 1),
		}
		if alerts := DetectTokenAbuse(events, 3); len(alerts) != 0 {
			t.Fatalf("expected no alert below threshold, got %+v", alerts)
		}
	})

	t.Run("does not fire on success outcome", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "u1", "REFRESH", "success", "10.0.0.1", 0),
			mkAuditEvent("e2", "t1", "u1", "REFRESH", "success", "10.0.0.1", 1),
			mkAuditEvent("e3", "t1", "u1", "REFRESH", "success", "10.0.0.1", 2),
		}
		if alerts := DetectTokenAbuse(events, 3); len(alerts) != 0 {
			t.Fatalf("expected no alert for successful refreshes, got %+v", alerts)
		}
	})

	t.Run("binding failure action fires regardless of outcome", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "u1", "REFRESH_TOKEN_BINDING_FAILURE", "success", "10.0.0.1", 0),
			mkAuditEvent("e2", "t1", "u1", "REFRESH_TOKEN_BINDING_FAILURE", "success", "10.0.0.1", 1),
			mkAuditEvent("e3", "t1", "u1", "REFRESH_TOKEN_BINDING_FAILURE", "success", "10.0.0.1", 2),
		}
		if alerts := DetectTokenAbuse(events, 3); len(alerts) != 1 {
			t.Fatalf("expected 1 alert from binding-failure actions, got %d: %+v", len(alerts), alerts)
		}
	})

	t.Run("passwordless confirm failures count", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "u1", "PASSWORDLESS_CONFIRM", "denied", "10.0.0.1", 0),
			mkAuditEvent("e2", "t1", "u1", "TOKEN_VALIDATE", "failure", "10.0.0.1", 1),
			mkAuditEvent("e3", "t1", "u1", "TOKEN_BINDING", "failure", "10.0.0.1", 2),
		}
		if alerts := DetectTokenAbuse(events, 3); len(alerts) != 1 {
			t.Fatalf("expected 1 alert for mixed token abuse, got %d: %+v", len(alerts), alerts)
		}
	})

	t.Run("one alert per tenant", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "u1", "REFRESH", "failure", "10.0.0.1", 0),
			mkAuditEvent("e2", "t1", "u1", "REFRESH", "failure", "10.0.0.1", 1),
			mkAuditEvent("e3", "t2", "u2", "REFRESH", "failure", "10.0.0.2", 0),
			mkAuditEvent("e4", "t2", "u2", "REFRESH", "failure", "10.0.0.2", 1),
		}
		alerts := DetectTokenAbuse(events, 2)
		if len(alerts) != 2 {
			t.Fatalf("expected 2 alerts (one per tenant), got %d: %+v", len(alerts), alerts)
		}
	})

	t.Run("respects explicit threshold", func(t *testing.T) {
		events := []AuditAlertEvent{
			mkAuditEvent("e1", "t1", "u1", "REFRESH", "failure", "10.0.0.1", 0),
			mkAuditEvent("e2", "t1", "u1", "REFRESH", "failure", "10.0.0.1", 1),
			mkAuditEvent("e3", "t1", "u1", "REFRESH", "failure", "10.0.0.1", 2),
		}
		if alerts := DetectTokenAbuse(events, 5); len(alerts) != 0 {
			t.Fatalf("expected no alert below explicit threshold, got %+v", alerts)
		}
	})
}

func TestMetricsHandler(t *testing.T) {
	RecordAlert("impossible_travel")
	RecordAlert("impossible_travel")
	RecordAlert("token_abuse")

	rec := httptest.NewRecorder()
	MetricsHandler().ServeHTTP(rec, httptest.NewRequest("GET", "/metrics", nil))

	if rec.Code != 200 {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	body := rec.Body.String()
	for _, want := range []string{
		"# HELP auth_audit_alerts_total",
		"# TYPE auth_audit_alerts_total counter",
		`auth_audit_alerts_total{pattern="impossible_travel"} 2`,
		`auth_audit_alerts_total{pattern="token_abuse"} 1`,
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("exposition missing %q:\n%s", want, body)
		}
	}
}
