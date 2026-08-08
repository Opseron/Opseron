package token

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"math/big"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/opseron/auth-service/internal/models"
	"github.com/rs/zerolog/log"
)

// ── JWT ───────────────────────────────────────────────────────────────────────

type jwtClaims struct {
	TenantID            string            `json:"tenantId"`
	Role                string            `json:"role"`
	Email               string            `json:"email"`
	Tier                string            `json:"tier,omitempty"`
	TierAllowedModules  []string          `json:"tierAllowedModules,omitempty"`
	SelectedModules     []string          `json:"selectedModules"`
	ModuleRoles         map[string]string `json:"moduleRoles,omitempty"`
	SSO                 bool              `json:"sso,omitempty"`
	SSOProtocol         string            `json:"ssoProtocol,omitempty"`
	Impersonating       bool              `json:"imp,omitempty"`
	jwt.RegisteredClaims
}

// ── Key store ─────────────────────────────────────────────────────────────────

type keyEntry struct {
	kid        string
	privateKey *rsa.PrivateKey
	publicKey  *rsa.PublicKey
	createdAt  time.Time
}

// JWT validation configuration (set via SetJWTConfig).
var (
	jwtIssuer   string
	jwtAudience string
	jwtSkew     time.Duration
)

// SetJWTConfig configures issuer/audience validation and clock skew tolerance
// used by all signing and verification functions.
func SetJWTConfig(issuer, audience string, skewSeconds int) {
	jwtIssuer = issuer
	jwtAudience = audience
	jwtSkew = time.Duration(skewSeconds) * time.Second
}

var (
	keyMu    sync.RWMutex
	keyStore []keyEntry
)

const (
	maxKeys           = 3
	rsaKeySize        = 2048
	rsaPrivateKeyFile = "rsa-private.pem"
	rsaPublicKeyFile  = "rsa-public.pem"
)

// DefaultSigningMethod controls the signing and verification behaviour.
//   - "HS256" (default): HMAC only, verifies against the gateway's shared JWT_SECRET
//   - "RS256": RS256 sign + verify (requires JWT_PRIVATE_KEY/JWT_PUBLIC_KEY or JWT_KEYS_DIR)
//   - "HYBRID": RS256 sign, accept RS256 or HS256 on verify
var DefaultSigningMethod = "HS256"

// maxKeyLifetime is the maximum age of a signing key before it is retired.
// It is derived from the JWT expiry so in-flight tokens keep verifying during
// rotation ("graceful overlap": old keys stay valid until max token TTL).
var maxKeyLifetime time.Duration = time.Hour

// SetMaxKeyLifetime configures the retirement age for rotated RSA signing keys.
// Should be set to the service's maximum JWT lifetime before rotation starts.
func SetMaxKeyLifetime(lifetime time.Duration) {
	if lifetime > 0 {
		keyMu.Lock()
		maxKeyLifetime = lifetime
		keyMu.Unlock()
	}
}

// InitRS256 loads RSA keys from base64-encoded PEM strings or a key directory.
// If neither is provided, a new 2048-bit key pair is generated and persisted.
// Returns the key ID (kid), or an error.
func InitRS256(privateKeyB64, publicKeyB64, keysDir string) (string, error) {
	switch {
	case privateKeyB64 != "":
		privPEM, err := base64.StdEncoding.DecodeString(privateKeyB64)
		if err != nil {
			return "", fmt.Errorf("decode JWT_PRIVATE_KEY: %w", err)
		}
		entry, err := loadPrivateKeyPEM(privPEM)
		if err != nil {
			return "", err
		}
		keyMu.Lock()
		keyStore = append(keyStore, *entry)
		keyMu.Unlock()
		return entry.kid, nil
	case keysDir != "":
		privPath := filepath.Join(keysDir, rsaPrivateKeyFile)
		pubPath := filepath.Join(keysDir, rsaPublicKeyFile)
		if data, err := os.ReadFile(privPath); err == nil {
			if _, err := os.ReadFile(pubPath); err == nil {
				entry, err := loadPrivateKeyPEM(data)
				if err != nil {
					return "", err
				}
				keyMu.Lock()
				keyStore = append(keyStore, *entry)
				keyMu.Unlock()
				return entry.kid, nil
			}
		}
		return "", generateAndSaveKeys(keysDir)
	default:
		return "", generateAndSaveKeys("")
	}
}

func loadPrivateKeyPEM(pemData []byte) (*keyEntry, error) {
	block, _ := pem.Decode(pemData)
	if block == nil {
		return nil, fmt.Errorf("failed to decode private key PEM")
	}
	key, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		key2, err2 := x509.ParsePKCS1PrivateKey(block.Bytes)
		if err2 != nil {
			return nil, fmt.Errorf("parse private key (PKCS8: %v, PKCS1: %v)", err, err2)
		}
		entry := &keyEntry{privateKey: key2, publicKey: &key2.PublicKey, createdAt: time.Now()}
		entry.kid = generateKid(entry.publicKey)
		return entry, nil
	}
	priv, ok := key.(*rsa.PrivateKey)
	if !ok {
		return nil, fmt.Errorf("private key is not RSA")
	}
	entry := &keyEntry{privateKey: priv, publicKey: &priv.PublicKey, createdAt: time.Now()}
	entry.kid = generateKid(entry.publicKey)
	return entry, nil
}

func generateAndSaveKeys(keysDir string) error {
	key, err := rsa.GenerateKey(rand.Reader, rsaKeySize)
	if err != nil {
		return fmt.Errorf("generate RSA key pair: %w", err)
	}
	entry := keyEntry{
		privateKey: key,
		publicKey:  &key.PublicKey,
		kid:        generateKid(&key.PublicKey),
		createdAt:  time.Now(),
	}
	keyMu.Lock()
	keyStore = append(keyStore, entry)
	keyMu.Unlock()

	if keysDir != "" {
		if err := os.MkdirAll(keysDir, 0700); err != nil {
			return fmt.Errorf("create keys directory: %w", err)
		}
		privPath := filepath.Join(keysDir, rsaPrivateKeyFile)
		pubPath := filepath.Join(keysDir, rsaPublicKeyFile)

		privDER, err := x509.MarshalPKCS8PrivateKey(key)
		if err != nil {
			return fmt.Errorf("marshal private key: %w", err)
		}
		privBlock := &pem.Block{Type: "RSA PRIVATE KEY", Bytes: privDER}
		if err := os.WriteFile(privPath, pem.EncodeToMemory(privBlock), 0600); err != nil {
			return fmt.Errorf("write private key file: %w", err)
		}

		pubBlock := &pem.Block{Type: "RSA PUBLIC KEY", Bytes: x509.MarshalPKCS1PublicKey(&key.PublicKey)}
		if err := os.WriteFile(pubPath, pem.EncodeToMemory(pubBlock), 0644); err != nil {
			return fmt.Errorf("write public key file: %w", err)
		}
	}
	return nil
}

func generateKid(pub *rsa.PublicKey) string {
	h := sha256.Sum256(pub.N.Bytes())
	return base64.RawURLEncoding.EncodeToString(h[:8])
}

// GetKid returns the current (latest) key ID.
func GetKid() string {
	keyMu.RLock()
	defer keyMu.RUnlock()
	if len(keyStore) == 0 {
		return ""
	}
	return keyStore[len(keyStore)-1].kid
}

// KeyCount returns how many active keys are in the store.
func KeyCount() int {
	keyMu.RLock()
	defer keyMu.RUnlock()
	return len(keyStore)
}

// RotateKeys generates a new key pair, adds it to the store, and retires
// keys that are older than maxKeyLifetime (or beyond maxKeys — whichever
// constraint is hit first), so in-flight tokens keep verifying during the
// overlap window.
func RotateKeys() error {
	key, err := rsa.GenerateKey(rand.Reader, rsaKeySize)
	if err != nil {
		return fmt.Errorf("rotate keys: generate: %w", err)
	}
	entry := keyEntry{
		privateKey: key,
		publicKey:  &key.PublicKey,
		kid:        generateKid(&key.PublicKey),
		createdAt:  time.Now(),
	}
	keyMu.Lock()
	keyStore = append(keyStore, entry)
	cutoff := time.Now().Add(-maxKeyLifetime)
	kept := keyStore[:0]
	for _, e := range keyStore {
		if e.createdAt.After(cutoff) {
			kept = append(kept, e)
		}
	}
	keyStore = kept
	if len(keyStore) > maxKeys {
		keyStore = keyStore[len(keyStore)-maxKeys:]
	}
	keyMu.Unlock()
	return nil
}

// StartKeyRotation runs a background goroutine that rotates the signing key
// at the given interval. Only meaningful in RS256/HYBRID mode. The goroutine
// exits when ctx is cancelled. The caller is responsible for keeping the
// context alive for the process lifetime.
func StartKeyRotation(ctx context.Context, interval time.Duration) {
	if interval <= 0 {
		interval = 24 * time.Hour
	}
	go func() {
		ticker := time.NewTicker(interval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				if err := RotateKeys(); err != nil {
					log.Warn().Err(err).Msg("token: signing key rotation failed")
					continue
				}
				log.Info().Str("kid", GetKid()).Int("keys", KeyCount()).
					Msg("token: signing key rotated")
			}
		}
	}()
}

// PublicKeyJWKS returns ALL active public keys in JWKS format, or nil if not initialised.
func PublicKeyJWKS() []map[string]interface{} {
	keyMu.RLock()
	defer keyMu.RUnlock()
	if len(keyStore) == 0 {
		return nil
	}
	keys := make([]map[string]interface{}, 0, len(keyStore))
	for _, entry := range keyStore {
		n := base64.RawURLEncoding.EncodeToString(entry.publicKey.N.Bytes())
		eBytes := big.NewInt(int64(entry.publicKey.E)).Bytes()
		e := base64.RawURLEncoding.EncodeToString(eBytes)
		keys = append(keys, map[string]interface{}{
			"kty": "RSA",
			"use": "sig",
			"alg": "RS256",
			"kid": entry.kid,
			"n":   n,
			"e":   e,
		})
	}
	return keys
}

// ── HS256 (legacy) ─────────────────────────────────────────────────────────────

func signHS256(claims models.JWTClaims, secret string, expiresIn string) (string, error) {
	dur, err := parseDuration(expiresIn)
	if err != nil {
		dur = 15 * time.Minute
	}

	c := jwtClaims{
		TenantID:           claims.TenantID,
		Role:               claims.Role,
		Email:              claims.Email,
		Tier:               claims.Tier,
		TierAllowedModules: claims.TierAllowedModules,
		SelectedModules:    claims.SelectedModules,
		ModuleRoles:        claims.ModuleRoles,
		SSO:                claims.SSO,
		SSOProtocol:        claims.SSOProtocol,
		Impersonating:      claims.Impersonating,
	}

	c.RegisteredClaims = jwt.RegisteredClaims{
		Subject:   claims.Sub,
		Issuer:    jwtIssuer,
		Audience:  jwt.ClaimStrings{jwtAudience},
		NotBefore: jwt.NewNumericDate(time.Now()),
		IssuedAt:  jwt.NewNumericDate(time.Now()),
		ExpiresAt: jwt.NewNumericDate(time.Now().Add(dur)),
	}

	t := jwt.NewWithClaims(jwt.SigningMethodHS256, c)
	return t.SignedString([]byte(secret))
}

// parseOptions builds jwt.ParserOption slice for iss/aud validation and clock skew.
func parseOptions() []jwt.ParserOption {
	var opts []jwt.ParserOption
	if jwtSkew > 0 {
		opts = append(opts, jwt.WithLeeway(jwtSkew))
	}
	if jwtIssuer != "" {
		opts = append(opts, jwt.WithIssuer(jwtIssuer))
	}
	if jwtAudience != "" {
		opts = append(opts, jwt.WithAudience(jwtAudience))
	}
	return opts
}

// verifyError maps jwt library errors to specific messages.
func verifyError(err error) error {
	if errors.Is(err, jwt.ErrTokenInvalidIssuer) {
		return fmt.Errorf("invalid issuer")
	}
	if errors.Is(err, jwt.ErrTokenInvalidAudience) {
		return fmt.Errorf("invalid audience")
	}
	if errors.Is(err, jwt.ErrTokenExpired) {
		return fmt.Errorf("token expired within skew")
	}
	return err
}

func verifyHS256(tokenStr, secret string) (*models.JWTClaims, error) {
	t, err := jwt.ParseWithClaims(tokenStr, &jwtClaims{}, func(t *jwt.Token) (interface{}, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", t.Header["alg"])
		}
		return []byte(secret), nil
	}, parseOptions()...)
	if err != nil {
		return nil, verifyError(err)
	}

	c, ok := t.Claims.(*jwtClaims)
	if !ok || !t.Valid {
		return nil, fmt.Errorf("invalid token claims")
	}

	aud := []string(c.Audience)
	return &models.JWTClaims{
		Sub:                c.Subject,
		Issuer:             c.Issuer,
		Audience:           aud,
		TenantID:           c.TenantID,
		Role:               c.Role,
		Email:              c.Email,
		Tier:               c.Tier,
		TierAllowedModules: c.TierAllowedModules,
		SelectedModules:    c.SelectedModules,
		ModuleRoles:        c.ModuleRoles,
		SSO:                c.SSO,
		SSOProtocol:        c.SSOProtocol,
	}, nil
}

// ── RS256 ──────────────────────────────────────────────────────────────────────

func latestKey() (*keyEntry, error) {
	keyMu.RLock()
	defer keyMu.RUnlock()
	if len(keyStore) == 0 {
		return nil, fmt.Errorf("RSA key store empty; call token.InitRS256 first")
	}
	return &keyStore[len(keyStore)-1], nil
}

func signRS256(claims models.JWTClaims, expiresIn string) (string, error) {
	entry, err := latestKey()
	if err != nil {
		return "", err
	}

	dur, err := parseDuration(expiresIn)
	if err != nil {
		dur = 15 * time.Minute
	}

	c := jwtClaims{
		TenantID:           claims.TenantID,
		Role:               claims.Role,
		Email:              claims.Email,
		Tier:               claims.Tier,
		TierAllowedModules: claims.TierAllowedModules,
		SelectedModules:    claims.SelectedModules,
		ModuleRoles:        claims.ModuleRoles,
		SSO:                claims.SSO,
		SSOProtocol:        claims.SSOProtocol,
		Impersonating:      claims.Impersonating,
	}

	c.RegisteredClaims = jwt.RegisteredClaims{
		Subject:   claims.Sub,
		Issuer:    jwtIssuer,
		Audience:  jwt.ClaimStrings{jwtAudience},
		NotBefore: jwt.NewNumericDate(time.Now()),
		IssuedAt:  jwt.NewNumericDate(time.Now()),
		ExpiresAt: jwt.NewNumericDate(time.Now().Add(dur)),
	}

	t := jwt.NewWithClaims(jwt.SigningMethodRS256, c)
	t.Header["kid"] = entry.kid
	return t.SignedString(entry.privateKey)
}

func verifyRS256(tokenStr string) (*models.JWTClaims, error) {
	keyMu.RLock()
	storeLen := len(keyStore)
	keyMu.RUnlock()
	if storeLen == 0 {
		return nil, fmt.Errorf("RSA public keys not initialised; call token.InitRS256 first")
	}

	// First, extract the kid from the token header without full verification
	var tokenKid string
	if parts := splitToken(tokenStr); len(parts) == 3 {
		headerJSON, err := base64.RawURLEncoding.DecodeString(parts[0])
		if err == nil {
			var header struct {
				Kid string `json:"kid"`
			}
			if err := json.Unmarshal(headerJSON, &header); err == nil {
				tokenKid = header.Kid
			}
		}
	}

	// Try matching by kid first, then fall back to iterating all keys
	var candidateKeys []*rsa.PublicKey
	keyMu.RLock()
	if tokenKid != "" {
		for i := range keyStore {
			if keyStore[i].kid == tokenKid {
				candidateKeys = append(candidateKeys, keyStore[i].publicKey)
				break
			}
		}
	}
	// If no match by kid or no kid in token, try all keys
	if len(candidateKeys) == 0 {
		for i := range keyStore {
			candidateKeys = append(candidateKeys, keyStore[i].publicKey)
		}
	}
	keyMu.RUnlock()

	var lastErr error
	for _, pub := range candidateKeys {
		t, err := jwt.ParseWithClaims(tokenStr, &jwtClaims{}, func(t *jwt.Token) (interface{}, error) {
			if _, ok := t.Method.(*jwt.SigningMethodRSA); !ok {
				return nil, fmt.Errorf("unexpected signing method: %v", t.Header["alg"])
			}
			return pub, nil
		}, parseOptions()...)
		if err != nil {
			lastErr = verifyError(err)
			continue
		}
		c, ok := t.Claims.(*jwtClaims)
		if !ok || !t.Valid {
			lastErr = fmt.Errorf("invalid token claims")
			continue
		}
		aud := []string(c.Audience)
		return &models.JWTClaims{
			Sub:                c.Subject,
			Issuer:             c.Issuer,
			Audience:           aud,
			TenantID:           c.TenantID,
			Role:               c.Role,
			Email:              c.Email,
			Tier:               c.Tier,
			TierAllowedModules: c.TierAllowedModules,
			SelectedModules:    c.SelectedModules,
			ModuleRoles:        c.ModuleRoles,
			SSO:                c.SSO,
			SSOProtocol:        c.SSOProtocol,
		}, nil
	}
	return nil, lastErr
}

// splitToken splits a JWT into its three dot-separated parts.
func splitToken(tok string) []string {
	var parts []string
	start := 0
	for i := 0; i < len(tok); i++ {
		if tok[i] == '.' {
			parts = append(parts, tok[start:i])
			start = i + 1
		}
	}
	if start < len(tok) {
		parts = append(parts, tok[start:])
	}
	return parts
}

func verifyHybrid(tokenStr, hmacSecret string) (*models.JWTClaims, error) {
	claims, err := verifyRS256(tokenStr)
	if err == nil {
		return claims, nil
	}
	return verifyHS256(tokenStr, hmacSecret)
}

// ── Public API (dispatchers) ───────────────────────────────────────────────────

// SignAccess creates a signed JWT access token.
// The signing method is determined by DefaultSigningMethod.
func SignAccess(claims models.JWTClaims, secret string, expiresIn string) (string, error) {
	switch DefaultSigningMethod {
	case "HYBRID", "RS256":
		return signRS256(claims, expiresIn)
	default:
		return signHS256(claims, secret, expiresIn)
	}
}

// VerifyAccess validates a JWT and returns the embedded claims.
// The verification method is determined by DefaultSigningMethod.
func VerifyAccess(tokenStr, secret string) (*models.JWTClaims, error) {
	switch DefaultSigningMethod {
	case "HYBRID":
		return verifyHybrid(tokenStr, secret)
	case "RS256":
		return verifyRS256(tokenStr)
	default:
		return verifyHS256(tokenStr, secret)
	}
}

// ── Opaque tokens ─────────────────────────────────────────────────────────────

// GenerateOpaque creates a cryptographically random URL-safe token of the
// given byte length (encoded as base64url, so output length ≈ byteLen*4/3).
func GenerateOpaque(byteLen int) (string, error) {
	b := make([]byte, byteLen)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("generate random bytes: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

// Prefix returns the first n characters of a token for indexed lookup.
func Prefix(tok string, n int) string {
	if len(tok) < n {
		return tok
	}
	return tok[:n]
}

// ── Duration parsing ──────────────────────────────────────────────────────────

// parseDuration understands Go durations ("15m", "1h") and also the
// jsonwebtoken-style shorthand ("15m", "1h", "7d", "30d").
func parseDuration(s string) (time.Duration, error) {
	if len(s) == 0 {
		return 0, fmt.Errorf("empty duration")
	}

	if s[len(s)-1] == 'd' {
		var days int
		if _, err := fmt.Sscanf(s[:len(s)-1], "%d", &days); err != nil {
			return 0, fmt.Errorf("parse days: %w", err)
		}
		return time.Duration(days) * 24 * time.Hour, nil
	}

	return time.ParseDuration(s)
}
