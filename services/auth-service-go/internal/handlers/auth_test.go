package handlers

import (
	"errors"
	"regexp"
	"testing"

	"github.com/opseron/auth-service/internal/models"
)

func TestIsDuplicateKey(t *testing.T) {
	if isDuplicateKey(nil) {
		t.Error("expected false for nil error")
	}
	if isDuplicateKey(errors.New("other error")) {
		t.Error("expected false for non-duplicate error")
	}
	if !isDuplicateKey(errors.New("ERROR: duplicate key value violates unique constraint \"users_pkey\" (SQLSTATE 23505)")) {
		t.Error("expected true for duplicate key error (23505)")
	}
	if !isDuplicateKey(errors.New("23505")) {
		t.Error("expected true for error containing 23505")
	}
}

func TestContainsStr(t *testing.T) {
	if containsStr("hello world", "world") != true {
		t.Error("expected true for substring match")
	}
	if containsStr("hello world", "xyz") != false {
		t.Error("expected false for no match")
	}
	if containsStr("abc", "abcdef") != false {
		t.Error("expected false when substring is longer than string")
	}
	if containsStr("exact", "exact") != true {
		t.Error("expected true for exact match")
	}
}

func TestContains(t *testing.T) {
	if contains("hello world", "world") != true {
		t.Error("expected true for substring match")
	}
	if contains("hello world", "xyz") != false {
		t.Error("expected false for no match")
	}
	if contains("", "") != true {
		t.Error("expected true for empty strings")
	}
}

func TestRegistrableCookieDomain(t *testing.T) {
	tests := []struct {
		host     string
		fallback string
		expected string
	}{
		{"app.example.com", ".example.com", ".example.com"},
		{"example.com", ".example.com", ".example.com"},
		{"sub.domain.co.uk", ".fallback.com", ".co.uk"},
		{"localhost", ".example.com", ".example.com"},
		{"single", ".fallback.com", ".fallback.com"},
	}
	for _, tt := range tests {
		got := registrableCookieDomain(tt.host, tt.fallback)
		if got != tt.expected {
			t.Errorf("registrableCookieDomain(%q, %q) = %q, want %q", tt.host, tt.fallback, got, tt.expected)
		}
	}
}

func TestLockScreenPinRe(t *testing.T) {
	tests := []struct {
		pin      string
		expected bool
	}{
		{"1234", true},
		{"123456", true},
		{"123", false},
		{"1234567", false},
		{"12a4", false},
		{"", false},
		{"0000", true},
	}
	for _, tt := range tests {
		got := lockScreenPinRe.MatchString(tt.pin)
		if got != tt.expected {
			t.Errorf("lockScreenPinRe.MatchString(%q) = %v, want %v", tt.pin, got, tt.expected)
		}
	}
}

func TestBuildClaims(t *testing.T) {
	claims := buildClaims("user-1", "tenant-1", "admin", "admin@test.com", []string{"crm", "leads"})
	if claims.Sub != "user-1" {
		t.Errorf("expected user-1, got %s", claims.Sub)
	}
	if claims.TenantID != "tenant-1" {
		t.Errorf("expected tenant-1, got %s", claims.TenantID)
	}
	if claims.Role != "admin" {
		t.Errorf("expected admin, got %s", claims.Role)
	}
	if claims.Email != "admin@test.com" {
		t.Errorf("expected admin@test.com, got %s", claims.Email)
	}
	if len(claims.SelectedModules) != 2 {
		t.Errorf("expected 2 modules, got %d", len(claims.SelectedModules))
	}
}

func TestBuildClaimsNilModules(t *testing.T) {
	claims := buildClaims("user-1", "tenant-1", "admin", "admin@test.com", nil)
	if claims.SelectedModules == nil {
		t.Error("expected non-nil empty slice, got nil")
	}
	if len(claims.SelectedModules) != 0 {
		t.Errorf("expected empty slice, got %d", len(claims.SelectedModules))
	}
}

func TestMatchAttrs(t *testing.T) {
	policy := map[string]interface{}{"department": "sales", "region": "emea"}
	ctx := map[string]interface{}{"department": "sales", "region": "emea"}
	if !matchAttrs(policy, ctx, ctx, ctx, ctx) {
		t.Error("expected match for identical attrs")
	}

	ctxMismatch := map[string]interface{}{"department": "engineering", "region": "emea"}
	if matchAttrs(policy, ctxMismatch, ctxMismatch, ctxMismatch, ctxMismatch) {
		t.Error("expected no match for different attrs")
	}

	ctxPartial := map[string]interface{}{"department": "sales"}
	if matchAttrs(policy, ctxPartial, ctxPartial, ctxPartial, ctxPartial) {
		t.Error("expected no match for missing attr")
	}
}

func TestMatchAttrsTemplate(t *testing.T) {
	// {{subject.X}} / {{resource.X}} / {{env.X}} resolve against the
	// corresponding evaluation context.
	userAttrs := map[string]interface{}{"department": "sales", "region": "emea"}
	policy := map[string]interface{}{"team": "{{subject.department}}"}

	ctx := map[string]interface{}{"team": "sales"}
	if !matchAttrs(policy, ctx, userAttrs, ctx, ctx) {
		t.Error("expected template attrs to resolve against user attributes")
	}

	ctxNoMatch := map[string]interface{}{"team": "engineering"}
	if matchAttrs(policy, ctxNoMatch, userAttrs, ctxNoMatch, ctxNoMatch) {
		t.Error("expected no match when resolved template value differs")
	}

	// Fail-closed: an unresolvable template makes the policy not match.
	policyMissing := map[string]interface{}{"team": "{{subject.nonexistent}}"}
	if matchAttrs(policyMissing, ctx, userAttrs, ctx, ctx) {
		t.Error("expected no match for unresolvable template (fail-closed)")
	}

	// Environment context templates.
	envPolicy := map[string]interface{}{"allowedRegion": "{{env.region}}"}
	envCtx := map[string]interface{}{"region": "emea"}
	if !matchAttrs(envPolicy, map[string]interface{}{"allowedRegion": "emea"}, userAttrs, ctx, envCtx) {
		t.Error("expected env template to resolve")
	}
}

func TestNilStr(t *testing.T) {
	m := map[string]interface{}{"name": "test"}
	if v := nilStr(m, "name"); v == nil || *v != "test" {
		t.Error("expected 'test'")
	}
	if v := nilStr(m, "missing"); v != nil {
		t.Error("expected nil for missing key")
	}
}

func TestNilInt(t *testing.T) {
	m := map[string]interface{}{"count": float64(42)}
	if v := nilInt(m, "count"); v == nil || *v != 42 {
		t.Error("expected 42")
	}
	if v := nilInt(m, "missing"); v != nil {
		t.Error("expected nil for missing key")
	}
}

func TestNilBool(t *testing.T) {
	m := map[string]interface{}{"active": true}
	if v := nilBool(m, "active"); v == nil || *v != true {
		t.Error("expected true")
	}
	if v := nilBool(m, "missing"); v != nil {
		t.Error("expected nil for missing key")
	}
}

func TestSafeUser(t *testing.T) {
	u := &models.User{
		ID:        "user-1",
		TenantID:  "tenant-1",
		Email:     "test@test.com",
		FirstName: "John",
		LastName:  "Doe",
		Role:      "admin",
		IsActive:  true,
	}
	safe := u.Safe()
	if safe.ID != "user-1" {
		t.Errorf("expected user-1, got %s", safe.ID)
	}
	if safe.TenantID != "tenant-1" {
		t.Errorf("expected tenant-1, got %s", safe.TenantID)
	}
	if safe.Email != "test@test.com" {
		t.Errorf("expected test@test.com, got %s", safe.Email)
	}
}

func TestRegistrableCookieDomainCaseInsensitive(t *testing.T) {
	got := registrableCookieDomain("APP.EXAMPLE.COM", ".example.com")
	if got != ".example.com" {
		t.Errorf("expected .example.com, got %s", got)
	}
}

func TestLockScreenPinReCompiled(t *testing.T) {
	if lockScreenPinRe == nil {
		t.Fatal("lockScreenPinRe is nil")
	}
	_, err := regexp.Compile(lockScreenPinRe.String())
	if err != nil {
		t.Errorf("lockScreenPinRe is not a valid regex: %v", err)
	}
}
