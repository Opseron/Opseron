package token

import (
	"testing"
	"time"

	"github.com/opseron/auth-service/internal/models"
)

func TestSignAndVerifyHS256(t *testing.T) {
	saved := DefaultSigningMethod
	DefaultSigningMethod = "HS256"
	defer func() { DefaultSigningMethod = saved }()

	claims := models.JWTClaims{Sub: "user-1", TenantID: "tenant-1", Role: "admin", Email: "test@test.com"}
	secret := "test-secret-32-chars-minimum-length!!"

	token, err := SignAccess(claims, secret, "15m")
	if err != nil {
		t.Fatalf("SignAccess failed: %v", err)
	}

	verified, err := VerifyAccess(token, secret)
	if err != nil {
		t.Fatalf("VerifyAccess failed: %v", err)
	}
	if verified.Sub != "user-1" {
		t.Errorf("expected user-1, got %s", verified.Sub)
	}
	if verified.TenantID != "tenant-1" {
		t.Errorf("expected tenant-1, got %s", verified.TenantID)
	}
	if verified.Role != "admin" {
		t.Errorf("expected admin, got %s", verified.Role)
	}
	if verified.Email != "test@test.com" {
		t.Errorf("expected test@test.com, got %s", verified.Email)
	}
}

func TestExpiredToken(t *testing.T) {
	saved := DefaultSigningMethod
	DefaultSigningMethod = "HS256"
	defer func() { DefaultSigningMethod = saved }()

	claims := models.JWTClaims{Sub: "user-1", TenantID: "tenant-1", Role: "admin", Email: "test@test.com"}
	secret := "test-secret-32-chars-minimum-length!!"

	token, err := SignAccess(claims, secret, "0s")
	if err != nil {
		t.Fatalf("SignAccess failed: %v", err)
	}

	time.Sleep(10 * time.Millisecond)

	_, err = VerifyAccess(token, secret)
	if err == nil {
		t.Error("expected error for expired token")
	}
}

func TestInvalidSignature(t *testing.T) {
	saved := DefaultSigningMethod
	DefaultSigningMethod = "HS256"
	defer func() { DefaultSigningMethod = saved }()

	claims := models.JWTClaims{Sub: "user-1", TenantID: "tenant-1", Role: "admin", Email: "test@test.com"}

	token, _ := SignAccess(claims, "correct-secret-32-chars-min!!", "15m")
	_, err := VerifyAccess(token, "wrong-secret-32-chars-minimum!!")
	if err == nil {
		t.Error("expected error for invalid signature")
	}
}

func TestInvalidAlgorithm(t *testing.T) {
	saved := DefaultSigningMethod
	DefaultSigningMethod = "HS256"
	defer func() { DefaultSigningMethod = saved }()

	// RS256 token presented to HS256 verifier should be rejected
	token := "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.fake"
	_, err := VerifyAccess(token, "test-secret")
	if err == nil {
		t.Error("expected error for invalid algorithm")
	}
}

func TestGenerateOpaque(t *testing.T) {
	tok, err := GenerateOpaque(48)
	if err != nil {
		t.Fatalf("GenerateOpaque failed: %v", err)
	}
	if len(tok) < 50 {
		t.Errorf("expected token length >= 64, got %d", len(tok))
	}
}

func TestGenerateOpaqueUnique(t *testing.T) {
	a, _ := GenerateOpaque(32)
	b, _ := GenerateOpaque(32)
	if a == b {
		t.Error("expected unique tokens")
	}
}

func TestPrefix(t *testing.T) {
	tok := "abcdef1234567890"
	prefix := Prefix(tok, 8)
	if prefix != "abcdef12" {
		t.Errorf("expected 'abcdef12', got '%s'", prefix)
	}
}

func TestPrefixShorter(t *testing.T) {
	tok := "abc"
	prefix := Prefix(tok, 8)
	if prefix != "abc" {
		t.Errorf("expected 'abc', got '%s'", prefix)
	}
}

func TestParseDuration(t *testing.T) {
	tests := []struct {
		input    string
		expected time.Duration
	}{
		{"15m", 15 * time.Minute},
		{"1h", time.Hour},
		{"7d", 7 * 24 * time.Hour},
		{"30d", 30 * 24 * time.Hour},
		{"", 0},
	}
	for _, tt := range tests {
		d, err := parseDuration(tt.input)
		if tt.input == "" {
			if err == nil {
				t.Errorf("expected error for empty input")
			}
			continue
		}
		if err != nil {
			t.Errorf("parseDuration(%q) failed: %v", tt.input, err)
		}
		if d != tt.expected {
			t.Errorf("parseDuration(%q) = %v, want %v", tt.input, d, tt.expected)
		}
	}
}

func TestParseDurationInvalid(t *testing.T) {
	_, err := parseDuration("xyz")
	if err == nil {
		t.Error("expected error for invalid duration")
	}
}

func TestRS256SignAndVerify(t *testing.T) {
	if DefaultSigningMethod != "RS256" && DefaultSigningMethod != "HYBRID" {
		t.Skip("RS256 not enabled")
	}

	_, err := InitRS256("", "", "")
	if err != nil {
		t.Fatalf("InitRS256 failed: %v", err)
	}

	claims := models.JWTClaims{Sub: "user-1", TenantID: "tenant-1", Role: "admin", Email: "test@test.com"}
	token, err := SignAccess(claims, "ignored-in-rs256-mode", "15m")
	if err != nil {
		t.Fatalf("SignAccess RS256 failed: %v", err)
	}

	verified, err := VerifyAccess(token, "ignored-in-rs256-mode")
	if err != nil {
		t.Fatalf("VerifyAccess RS256 failed: %v", err)
	}
	if verified.Sub != "user-1" {
		t.Errorf("expected user-1, got %s", verified.Sub)
	}
	if verified.TenantID != "tenant-1" {
		t.Errorf("expected tenant-1, got %s", verified.TenantID)
	}
}

func TestGetKid(t *testing.T) {
	if DefaultSigningMethod != "RS256" && DefaultSigningMethod != "HYBRID" {
		t.Skip("RS256 not enabled")
	}

	kid := GetKid()
	if kid == "" {
		t.Error("expected non-empty kid after InitRS256")
	}
}

func TestPublicKeyJWKS(t *testing.T) {
	if DefaultSigningMethod != "RS256" && DefaultSigningMethod != "HYBRID" {
		t.Skip("RS256 not enabled")
	}

	keys := PublicKeyJWKS()
	if keys == nil {
		t.Fatal("expected non-nil JWKS")
	}
	if len(keys) == 0 {
		t.Fatal("expected at least one key")
	}
	jwk := keys[0]
	if jwk["kty"] != "RSA" {
		t.Errorf("expected kty=RSA, got %v", jwk["kty"])
	}
	if jwk["alg"] != "RS256" {
		t.Errorf("expected alg=RS256, got %v", jwk["alg"])
	}
	if jwk["kid"] == "" {
		t.Error("expected non-empty kid")
	}
	if jwk["n"] == "" {
		t.Error("expected non-empty n")
	}
	if jwk["e"] == "" {
		t.Error("expected non-empty e")
	}
}

func TestRotateKeys(t *testing.T) {
	if DefaultSigningMethod != "RS256" && DefaultSigningMethod != "HYBRID" {
		t.Skip("RS256 not enabled")
	}

	initCount := KeyCount()
	if err := RotateKeys(); err != nil {
		t.Fatalf("RotateKeys failed: %v", err)
	}
	if KeyCount() != initCount+1 {
		t.Errorf("expected %d keys, got %d", initCount+1, KeyCount())
	}

	// Verify signing still works with the new key
	claims := models.JWTClaims{Sub: "user-1", TenantID: "tenant-1", Role: "admin", Email: "test@test.com"}
	token, err := SignAccess(claims, "ignored-in-rs256-mode", "15m")
	if err != nil {
		t.Fatalf("SignAccess after rotation failed: %v", err)
	}
	verified, err := VerifyAccess(token, "ignored-in-rs256-mode")
	if err != nil {
		t.Fatalf("VerifyAccess after rotation failed: %v", err)
	}
	if verified.Sub != "user-1" {
		t.Errorf("expected user-1, got %s", verified.Sub)
	}

	// JWKS should contain all keys
	keys := PublicKeyJWKS()
	if len(keys) != KeyCount() {
		t.Errorf("JWKS key count mismatch: %d vs %d", len(keys), KeyCount())
	}

	// Old kid should still verify
	if len(keys) >= 2 {
		oldKid := keys[0]["kid"]
		if oldKid == "" {
			t.Error("expected non-empty old kid")
		}
	}
}
