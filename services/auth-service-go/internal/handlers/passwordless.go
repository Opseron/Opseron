package handlers

import (
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/config"
	"github.com/opseron/auth-service/internal/repository"
	"github.com/opseron/auth-service/internal/token"
	"github.com/rs/zerolog/log"
	"golang.org/x/crypto/bcrypt"
)

const magicLinkTTL = 15 * time.Minute

// PasswordlessHandler implements magic-link authentication (item 6).
type PasswordlessHandler struct {
	cfg     *config.Config
	db      *pgxpool.Pool
	tenants *repository.TenantRepo
	users   *repository.UserRepo
	magic   *repository.MagicLinkRepo
	refresh *repository.RefreshTokenRepo
	auth    *AuthHandler
}

func NewPasswordlessHandler(
	auth *AuthHandler,
	cfg *config.Config,
	db *pgxpool.Pool,
	tenants *repository.TenantRepo,
	users *repository.UserRepo,
	magic *repository.MagicLinkRepo,
	refresh *repository.RefreshTokenRepo,
) *PasswordlessHandler {
	return &PasswordlessHandler{cfg: cfg, db: db, tenants: tenants, users: users, magic: magic, refresh: refresh, auth: auth}
}

// ── POST /passwordless/request ─────────────────────────────────────────────────
// Always responds 200 for a known tenant (anti-enumeration). A magic link is
// emailed only when a matching active user exists and the tenant is not
// SSO-enforced (those accounts must authenticate via the IdP).

func (h *PasswordlessHandler) Request(c *gin.Context) {
	var body struct {
		Email      string `json:"email" binding:"required,email"`
		TenantSlug string `json:"tenantSlug" binding:"required"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "Validation Error", "details": err.Error()})
		return
	}

	ctx := c.Request.Context()

	tenant, _ := h.tenants.FindBySlug(ctx, body.TenantSlug)
	if tenant == nil || !tenant.IsActive {
		c.JSON(200, gin.H{"ok": true})
		return
	}

	user, _ := h.users.FindByEmailAndTenant(ctx, body.Email, tenant.ID)
	if user == nil || !user.IsActive {
		c.JSON(200, gin.H{"ok": true})
		return
	}

	// SSO-enforced tenants must authenticate through the identity provider.
	var enforceSso bool
	_ = h.db.QueryRow(ctx,
		`SELECT enforce_sso FROM auth_sso_configs WHERE tenant_id = $1`, tenant.ID,
	).Scan(&enforceSso)
	if enforceSso {
		c.JSON(200, gin.H{"ok": true})
		return
	}

	rawToken, err := token.GenerateOpaque(32)
	if err != nil {
		log.Error().Err(err).Msg("passwordless: generate token")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(rawToken), 10)
	if err != nil {
		log.Error().Err(err).Msg("passwordless: hash token")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	_, err = h.magic.Create(ctx, tenant.ID, user.ID, string(hash), time.Now().Add(magicLinkTTL), clientIPFromCtx(c), c.Request.UserAgent())
	if err != nil {
		log.Error().Err(err).Msg("passwordless: store magic link")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	linkURL := strings.TrimSuffix(h.cfg.FrontendURL, "/") + "/auth/passwordless?token=" + rawToken
	go emitNotification(h.cfg.NotificationURL, tenant.ID, map[string]interface{}{
		"type":    "magic_link",
		"emailTo": user.Email,
		"payload": map[string]string{
			"firstName":    user.FirstName,
			"magicLinkUrl": linkURL,
			"organization": tenant.Name,
			"expiresIn":    magicLinkTTL.String(),
		},
	})

	log.Info().Str("user_id", user.ID).Str("tenant_id", tenant.ID).Msg("passwordless: magic link sent")
	go writeAuditLog(ctx, h.db, user.ID, tenant.ID, "PASSWORDLESS_REQUEST",
		"user", user.ID, "success", clientIPFromCtx(c), c.Request.UserAgent())
	c.JSON(200, gin.H{"ok": true})
}

// ── POST /passwordless/verify ──────────────────────────────────────────────────
// Exchanges a magic-link token for a full token pair. The link is single-use:
// a second presentation returns 401 even before expiry.

func (h *PasswordlessHandler) Verify(c *gin.Context) {
	var body struct {
		Token string `json:"token" binding:"required"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "Validation Error", "details": err.Error()})
		return
	}

	ctx := c.Request.Context()
	prefix := token.Prefix(body.Token, 16)

	link, err := h.magic.FindActiveByHash(ctx, prefix)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if link == nil {
		c.JSON(401, gin.H{"error": "Invalid or expired magic link"})
		return
	}

	// The token is stored as a bcrypt hash of the opaque value; the prefix
	// narrowed candidates, the compare confirms the exact token.
	if bcrypt.CompareHashAndPassword([]byte(link.TokenHash), []byte(body.Token)) != nil {
		c.JSON(401, gin.H{"error": "Invalid or expired magic link"})
		return
	}

	used, err := h.magic.MarkUsed(ctx, link.ID)
	if err != nil {
		log.Error().Err(err).Msg("passwordless: mark link used")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if !used {
		// Single-use enforcement: a concurrent request already consumed the
		// link between FindActiveByHash and the UPDATE.
		c.JSON(401, gin.H{"error": "Invalid or expired magic link"})
		return
	}

	user, _ := h.users.FindByIDAndTenant(ctx, link.UserID, link.TenantID)
	if user == nil || !user.IsActive {
		c.JSON(401, gin.H{"error": "User not found or inactive"})
		return
	}

	accessToken, err := h.auth.issueTokenPair(ctx, c, user)
	if err != nil {
		log.Error().Err(err).Msg("passwordless: issue token pair")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	_ = h.users.UpdateLastLogin(ctx, user.ID)

	go writeAuditLog(ctx, h.db, user.ID, user.TenantID, "PASSWORDLESS_LOGIN",
		"user", user.ID, "success", clientIPFromCtx(c), c.Request.UserAgent())

	c.JSON(200, gin.H{"accessToken": accessToken, "user": user.Safe()})
}
