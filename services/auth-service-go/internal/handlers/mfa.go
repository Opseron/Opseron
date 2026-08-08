package handlers

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/config"
	"github.com/opseron/auth-service/internal/repository"
	"github.com/opseron/auth-service/internal/token"
	"github.com/pquerna/otp/totp"
	"github.com/rs/zerolog/log"
	qrcode "github.com/skip2/go-qrcode"
	"golang.org/x/crypto/bcrypt"
)

// computeDeviceFingerprint generates a SHA-256 fingerprint from User-Agent + Accept-Language.
func computeDeviceFingerprint(c *gin.Context) string {
	ua := c.Request.UserAgent()
	al := c.GetHeader("Accept-Language")
	h := sha256.Sum256([]byte(ua + al))
	return base64.RawURLEncoding.EncodeToString(h[:])
}

type MFAHandler struct {
	auth *AuthHandler
	mfa  *repository.MFARepo
	cfg  *config.Config
	db   *pgxpool.Pool
}

func NewMFAHandler(auth *AuthHandler, mfa *repository.MFARepo, cfg *config.Config, db *pgxpool.Pool) *MFAHandler {
	return &MFAHandler{auth: auth, mfa: mfa, cfg: cfg, db: db}
}

// ── POST /mfa/enroll ──────────────────────────────────────────────────────────

func (h *MFAHandler) Enroll(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	if userID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	ctx := c.Request.Context()
	user, _ := h.auth.users.FindByID(ctx, userID)
	if user == nil {
		c.JSON(404, gin.H{"error": "User not found"})
		return
	}

	if user.MFAEnabled {
		c.JSON(422, gin.H{"error": "MFA is already enabled"})
		return
	}

	key, err := totp.Generate(totp.GenerateOpts{
		Issuer:      h.cfg.MFAIssuer,
		AccountName: user.Email,
	})
	if err != nil {
		log.Error().Err(err).Msg("mfa enroll: generate TOTP key")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	if err := h.auth.users.SetMFASecret(ctx, userID, key.Secret()); err != nil {
		log.Error().Err(err).Msg("mfa enroll: save secret")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	var qrDataURI string
	pngBytes, err := qrcode.Encode(key.URL(), qrcode.Medium, 256)
	if err != nil {
		log.Warn().Err(err).Msg("mfa enroll: QR generation failed, returning URI only")
	} else {
		qrDataURI = "data:image/png;base64," + base64.StdEncoding.EncodeToString(pngBytes)
	}

	c.JSON(200, gin.H{
		"secret":          key.Secret(),
		"provisioningUri": key.URL(),
		"qrCode":          qrDataURI,
	})
}

// ── POST /mfa/verify ──────────────────────────────────────────────────────────

type verifyMFAReq struct {
	Code string `json:"code" binding:"required"`
}

func (h *MFAHandler) Verify(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	if userID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	var req verifyMFAReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "code is required"})
		return
	}

	ctx := c.Request.Context()
	user, _ := h.auth.users.FindByID(ctx, userID)
	if user == nil {
		c.JSON(404, gin.H{"error": "User not found"})
		return
	}

	if user.MFAEnabled {
		c.JSON(422, gin.H{"error": "MFA is already enabled"})
		return
	}

	if user.MFASecret == "" {
		c.JSON(422, gin.H{"error": "No MFA secret found. Call /mfa/enroll first"})
		return
	}

	if !totp.Validate(req.Code, user.MFASecret) {
		c.JSON(401, gin.H{"error": "Invalid TOTP code"})
		return
	}

	if err := h.auth.users.EnableMFA(ctx, userID); err != nil {
		log.Error().Err(err).Msg("mfa verify: enable MFA")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	recoveryCodes := make([]string, 8)
	codeHashes := make([]string, 8)
	for i := range recoveryCodes {
		raw, err := token.GenerateOpaque(16)
		if err != nil {
			log.Error().Err(err).Msg("mfa verify: generate recovery code")
			c.JSON(500, gin.H{"error": "Internal server error"})
			return
		}
		recoveryCodes[i] = raw
		hash, err := bcrypt.GenerateFromPassword([]byte(raw), 10)
		if err != nil {
			log.Error().Err(err).Msg("mfa verify: hash recovery code")
			c.JSON(500, gin.H{"error": "Internal server error"})
			return
		}
		codeHashes[i] = string(hash)
	}

	if err := h.mfa.InsertRecoveryCodes(ctx, userID, codeHashes); err != nil {
		log.Error().Err(err).Msg("mfa verify: store recovery codes")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	c.JSON(200, gin.H{
		"message":       "MFA enabled successfully",
		"recoveryCodes": recoveryCodes,
	})
}

// ── POST /mfa/disable ─────────────────────────────────────────────────────────

type disableMFAReq struct {
	CurrentPassword string `json:"currentPassword" binding:"required"`
}

func (h *MFAHandler) Disable(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	if userID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	var req disableMFAReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "currentPassword is required"})
		return
	}

	ctx := c.Request.Context()
	user, _ := h.auth.users.FindByID(ctx, userID)
	if user == nil {
		c.JSON(404, gin.H{"error": "User not found"})
		return
	}

	if !user.MFAEnabled {
		c.JSON(422, gin.H{"error": "MFA is not enabled"})
		return
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(req.CurrentPassword)); err != nil {
		c.JSON(401, gin.H{"error": "Current password is incorrect"})
		return
	}

	if err := h.auth.users.DisableMFA(ctx, userID); err != nil {
		log.Error().Err(err).Msg("mfa disable")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	if _, err := h.db.Exec(ctx, `DELETE FROM auth_recovery_codes WHERE user_id = $1`, userID); err != nil {
		log.Warn().Err(err).Msg("mfa disable: cleanup recovery codes")
	}

	c.JSON(200, gin.H{"message": "MFA disabled successfully"})
}

// ── POST /mfa/recovery-codes ──────────────────────────────────────────────────

func (h *MFAHandler) RegenerateRecoveryCodes(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	if userID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	ctx := c.Request.Context()
	user, _ := h.auth.users.FindByID(ctx, userID)
	if user == nil {
		c.JSON(404, gin.H{"error": "User not found"})
		return
	}

	if !user.MFAEnabled {
		c.JSON(422, gin.H{"error": "MFA is not enabled"})
		return
	}

	recoveryCodes := make([]string, 8)
	codeHashes := make([]string, 8)
	for i := range recoveryCodes {
		raw, err := token.GenerateOpaque(16)
		if err != nil {
			log.Error().Err(err).Msg("mfa regenerate: generate code")
			c.JSON(500, gin.H{"error": "Internal server error"})
			return
		}
		recoveryCodes[i] = raw
		hash, err := bcrypt.GenerateFromPassword([]byte(raw), 10)
		if err != nil {
			log.Error().Err(err).Msg("mfa regenerate: hash code")
			c.JSON(500, gin.H{"error": "Internal server error"})
			return
		}
		codeHashes[i] = string(hash)
	}

	if err := h.mfa.InsertRecoveryCodes(ctx, userID, codeHashes); err != nil {
		log.Error().Err(err).Msg("mfa regenerate: store codes")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	c.JSON(200, gin.H{"recoveryCodes": recoveryCodes})
}

// ── POST /mfa/challenge ───────────────────────────────────────────────────────

type mfaChallengeReq struct {
	Email      string `json:"email" binding:"required,email"`
	Password   string `json:"password" binding:"required"`
	TenantSlug string `json:"tenantSlug" binding:"required"`
}

func (h *MFAHandler) Challenge(c *gin.Context) {
	var req mfaChallengeReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Validation Error", "details": err.Error()})
		return
	}

	ctx := c.Request.Context()

	tenant, _ := h.auth.tenants.FindBySlug(ctx, req.TenantSlug)
	if tenant == nil {
		c.JSON(404, gin.H{"error": "Organization not found"})
		return
	}
	if !tenant.IsActive {
		c.JSON(403, gin.H{"error": "Organization is inactive"})
		return
	}

	// Tenant IP allowlist enforcement (item 9) — same gate as /login.
	if h.auth.cfg.IPAllowlistEnforce {
		clientIP := clientIPFromCtx(c)
		allowed, err := h.auth.ipAllowed(ctx, tenant.ID, clientIP)
		if err != nil {
			log.Warn().Err(err).Str("tenant_id", tenant.ID).Msg("mfa challenge: ip allowlist lookup failed — denying")
		}
		if !allowed {
			go writeAuditLog(ctx, h.auth.db, "", tenant.ID, "MFA_IP_ALLOWLIST_DENIED",
				"mfa_challenge", req.Email, "denied", clientIP, c.Request.UserAgent())
			c.JSON(403, gin.H{"error": "IP_NOT_ALLOWED"})
			return
		}
	}

	user, _ := h.auth.users.FindByEmailAndTenant(ctx, req.Email, tenant.ID)
	if user == nil || !user.IsActive {
		c.JSON(401, gin.H{"error": "Invalid credentials"})
		return
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(req.Password)); err != nil {
		c.JSON(401, gin.H{"error": "Invalid credentials"})
		return
	}

	if !user.MFAEnabled {
		c.JSON(422, gin.H{"error": "MFA is not enabled for this account"})
		return
	}

	// Check trusted device cookie
	tdCookie, _ := c.Cookie("rc_td")
	if tdCookie != "" {
		prefix := token.Prefix(tdCookie, 32)
		td, _ := h.mfa.FindTrustedDeviceByHash(ctx, prefix)
		if td != nil && td.UserID == user.ID {
			// Verify device fingerprint matches current request
			if td.DeviceFingerprint == "" || td.DeviceFingerprint == computeDeviceFingerprint(c) {
				accessToken, err := h.auth.issueTokenPair(ctx, c, user)
				if err != nil {
					log.Error().Err(err).Msg("mfa challenge: trusted device issue tokens")
					c.JSON(500, gin.H{"error": "Internal server error"})
					return
				}
				_ = h.auth.users.UpdateLastLogin(ctx, user.ID)
				c.JSON(200, gin.H{"accessToken": accessToken, "user": user.Safe(), "trustedDevice": true})
				return
			}
			// Fingerprint mismatch — fall through to full MFA challenge
			log.Warn().Str("user_id", user.ID).Msg("trusted device fingerprint mismatch")
		}
	}

	rawToken, err := token.GenerateOpaque(32)
	if err != nil {
		log.Error().Err(err).Msg("mfa challenge: generate token")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(rawToken), 10)
	if err != nil {
		log.Error().Err(err).Msg("mfa challenge: hash token")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	expiresAt := time.Now().Add(5 * time.Minute)
	if _, err := h.mfa.CreateChallenge(ctx, user.ID, tenant.ID, string(hash), expiresAt); err != nil {
		log.Error().Err(err).Msg("mfa challenge: store challenge")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	c.JSON(200, gin.H{"mfaToken": rawToken})
}

// ── POST /mfa/authenticate ────────────────────────────────────────────────────

type mfaAuthenticateReq struct {
	MFAToken    string `json:"mfaToken" binding:"required"`
	Code        string `json:"code" binding:"required"`
	TrustDevice bool   `json:"trustDevice"`
}

func (h *MFAHandler) Authenticate(c *gin.Context) {
	var req mfaAuthenticateReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "mfaToken and code are required"})
		return
	}

	ctx := c.Request.Context()

	prefix := token.Prefix(req.MFAToken, 24)
	challenge, err := h.mfa.FindChallengeByHash(ctx, prefix)
	if err != nil {
		log.Error().Err(err).Msg("mfa authenticate: find challenge")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if challenge == nil {
		c.JSON(401, gin.H{"error": "Invalid or expired MFA token"})
		return
	}

	if bcrypt.CompareHashAndPassword([]byte(challenge.TokenHash), []byte(req.MFAToken)) != nil {
		c.JSON(401, gin.H{"error": "Invalid MFA token"})
		return
	}

	user, _ := h.auth.users.FindByID(ctx, challenge.UserID)
	if user == nil || !user.IsActive {
		c.JSON(401, gin.H{"error": "User not found or inactive"})
		return
	}

	if !user.MFAEnabled || user.MFASecret == "" {
		c.JSON(422, gin.H{"error": "MFA is not enabled for this account"})
		return
	}

	validTOTP := totp.Validate(req.Code, user.MFASecret)
	var usedRecovery bool

	if !validTOTP {
		recoveryHashes, err := h.mfa.GetActiveRecoveryCodes(ctx, user.ID)
		if err != nil {
			log.Error().Err(err).Msg("mfa authenticate: get recovery codes")
			c.JSON(500, gin.H{"error": "Internal server error"})
			return
		}
		for _, codeHash := range recoveryHashes {
			if bcrypt.CompareHashAndPassword([]byte(codeHash), []byte(req.Code)) == nil {
				validTOTP = true
				usedRecovery = true
				if err := h.mfa.MarkRecoveryCodeUsed(ctx, codeHash); err != nil {
					log.Warn().Err(err).Msg("mfa authenticate: mark recovery code used")
				}
				_ = h.auth.users.IncrementMFAUsedRecovery(ctx, user.ID)
				break
			}
		}
	}

	if !validTOTP {
		c.JSON(401, gin.H{"error": "Invalid MFA code"})
		return
	}

	_ = h.mfa.MarkChallengeUsed(ctx, challenge.ID)

	accessToken, err := h.auth.issueTokenPair(ctx, c, user)
	if err != nil {
		log.Error().Err(err).Msg("mfa authenticate: issue tokens")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	_ = h.auth.users.UpdateLastLogin(ctx, user.ID)

	if req.TrustDevice {
		h.setTrustedDeviceCookie(ctx, c, user.ID, user.TenantID)
	}

	c.JSON(200, gin.H{
		"accessToken":  accessToken,
		"user":         user.Safe(),
		"usedRecovery": usedRecovery,
	})
}

func (h *MFAHandler) setTrustedDeviceCookie(ctx context.Context, c *gin.Context, userID, tenantID string) {
	raw, err := token.GenerateOpaque(32)
	if err != nil {
		log.Warn().Err(err).Msg("set trusted device: generate token")
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(raw), 10)
	if err != nil {
		log.Warn().Err(err).Msg("set trusted device: hash token")
		return
	}
	fingerprint := computeDeviceFingerprint(c)
	expiresAt := time.Now().Add(30 * 24 * time.Hour)
	if err := h.mfa.CreateTrustedDevice(ctx, userID, tenantID, string(hash), fingerprint, expiresAt); err != nil {
		log.Warn().Err(err).Msg("set trusted device: store")
		return
	}
	c.SetCookie("rc_td", raw, 30*24*3600, "/", "", h.cfg.IsProduction(), true)
}

// ── Admin audit helpers ───────────────────────────────────────────────────────

func writeAuditLog(ctx context.Context, db *pgxpool.Pool, userID, tenantID, action, resource, resourceID, outcome, ip, userAgent string) {
	createdAt := time.Now().UTC().Format(time.RFC3339Nano)
	contentHash := computeAuditHashShort(tenantID, userID, action, resource, resourceID, outcome, createdAt)
	_, err := db.Exec(ctx,
		`INSERT INTO auth_audit_logs
			(user_id, tenant_id, action, resource, resource_id, ip_address, user_agent,
			 outcome, service_name, content_hash)
		 VALUES
			(NULLIF($1,'')::uuid, NULLIF($2,'')::uuid, $3, $4, NULLIF($5,''),
			 $6, NULLIF($7,''), $8, $9, $10)`,
		userID, tenantID, action, resource, resourceID,
		ip, userAgent, outcome, "auth-service", contentHash,
	)
	if err != nil {
		log.Error().Err(err).Msg("admin audit log write failed")
	}
}

func computeAuditHashShort(tenantID, userID, action, resource, resourceID, outcome, createdAt string) string {
	canonical, _ := json.Marshal(map[string]string{
		"tenantId": tenantID, "userId": userID, "action": action,
		"resource": resource, "resourceId": resourceID, "outcome": outcome,
		"serviceName": "auth-service", "createdAt": createdAt,
	})
	return fmt.Sprintf("%x", sha256.Sum256(canonical))
}

func clientIPFromCtx(c *gin.Context) string {
	if fwd := c.GetHeader("x-forwarded-for"); fwd != "" {
		parts := strings.SplitN(fwd, ",", 2)
		return strings.TrimSpace(parts[0])
	}
	return c.ClientIP()
}
