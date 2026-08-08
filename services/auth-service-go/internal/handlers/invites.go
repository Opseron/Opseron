package handlers

import (
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/config"
	"github.com/opseron/auth-service/internal/models"
	"github.com/opseron/auth-service/internal/repository"
	"github.com/opseron/auth-service/internal/token"
	"golang.org/x/crypto/bcrypt"
)

type InviteHandler struct {
	cfg     *config.Config
	db      *pgxpool.Pool
	tenants *repository.TenantRepo
	users   *repository.UserRepo
}

func NewInviteHandler(cfg *config.Config, db *pgxpool.Pool, tenants *repository.TenantRepo, users *repository.UserRepo) *InviteHandler {
	return &InviteHandler{cfg, db, tenants, users}
}

// ── POST /invites ─────────────────────────────────────────────────────────────

func (h *InviteHandler) Create(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	inviterID := c.GetHeader("x-user-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	var body struct {
		Email     string `json:"email" binding:"required,email"`
		Role      string `json:"role"`
		FirstName string `json:"firstName"`
		LastName  string `json:"lastName"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	if body.Role == "" {
		body.Role = "sales"
	}

	ctx := c.Request.Context()

	tenant, _ := h.tenants.FindByID(ctx, tenantID)
	if tenant == nil {
		c.JSON(404, gin.H{"error": "Organization not found"})
		return
	}
	if !(tenant.IsSandbox || tenant.Tier == "paid") && tenant.MaxUsers != nil {
		activeUsers, _ := h.users.CountActiveByTenant(ctx, tenantID)
		if activeUsers >= *tenant.MaxUsers {
			c.JSON(422, gin.H{
				"error":           "tier.user_limit_reached",
				"activeUserCount": activeUsers,
				"maxUsers":        *tenant.MaxUsers,
			})
			return
		}
	}

	existing, _ := h.users.FindByEmailAndTenant(ctx, body.Email, tenantID)
	if existing != nil {
		c.JSON(409, gin.H{"error": "EMAIL_ALREADY_EXISTS", "message": "A user with this email already exists in this organization"})
		return
	}

	rawToken, err := token.GenerateOpaque(36)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	expiresAt := time.Now().Add(7 * 24 * time.Hour)
	var id string
	err = h.db.QueryRow(ctx,
		`INSERT INTO auth_invite_tokens (email, tenant_id, role, token, expires_at)
		 VALUES ($1, $2, $3, $4, $5) RETURNING id`,
		body.Email, tenantID, body.Role, rawToken, expiresAt,
	).Scan(&id)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	// Fetch inviter name
	inviterName := "A team member"
	if inviterID != "" {
		inviter, _ := h.users.FindByID(ctx, inviterID)
		if inviter != nil {
			inviterName = inviter.FirstName + " " + inviter.LastName
		}
	}

	inviteURL := fmt.Sprintf("%s/accept-invite?token=%s", h.cfg.FrontendURL, rawToken)
	greetName := strings.TrimSpace(body.FirstName)
	if greetName == "" {
		greetName = strings.Split(body.Email, "@")[0]
	}
	go emitInviteNotification(h.cfg.NotificationURL, tenantID, inviterID, body.Email, greetName, inviterName, tenant.Name, inviteURL)

	c.JSON(http.StatusCreated, gin.H{"id": id, "email": body.Email, "role": body.Role, "expiresAt": expiresAt})
}

// ── GET /invites ──────────────────────────────────────────────────────────────

func (h *InviteHandler) List(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	rows, err := h.db.Query(c.Request.Context(),
		`SELECT id, email, role, expires_at, created_at FROM auth_invite_tokens
		 WHERE tenant_id = $1 AND accepted_at IS NULL AND expires_at > NOW()`, tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	defer rows.Close()

	var invites []map[string]interface{}
	for rows.Next() {
		var id, email, role string
		var expiresAt, createdAt time.Time
		if err := rows.Scan(&id, &email, &role, &expiresAt, &createdAt); err != nil {
			continue
		}
		invites = append(invites, map[string]interface{}{
			"id": id, "email": email, "role": role, "expiresAt": expiresAt, "createdAt": createdAt,
		})
	}
	if invites == nil {
		invites = []map[string]interface{}{}
	}
	c.JSON(200, invites)
}

// ── DELETE /invites/:id ───────────────────────────────────────────────────────

func (h *InviteHandler) Delete(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	id := c.Param("id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	var exists bool
	_ = h.db.QueryRow(c.Request.Context(),
		`SELECT EXISTS(SELECT 1 FROM auth_invite_tokens WHERE id = $1 AND tenant_id = $2)`, id, tenantID,
	).Scan(&exists)
	if !exists {
		c.JSON(404, gin.H{"error": "Invite not found"})
		return
	}

	_, err := h.db.Exec(c.Request.Context(), `DELETE FROM auth_invite_tokens WHERE id = $1`, id)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

// ── POST /invites/accept ──────────────────────────────────────────────────────

func (h *InviteHandler) Accept(c *gin.Context) {
	var body struct {
		Token     string `json:"token" binding:"required"`
		FirstName string `json:"firstName" binding:"required"`
		LastName  string `json:"lastName" binding:"required"`
		Password  string `json:"password" binding:"required,min=8"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}

	ctx := c.Request.Context()

	var id, email, tenantID, role string
	var acceptedAt *time.Time
	var expiresAt time.Time
	err := h.db.QueryRow(ctx,
		`SELECT id, email, tenant_id, role, accepted_at, expires_at
		 FROM auth_invite_tokens WHERE token = $1`, body.Token,
	).Scan(&id, &email, &tenantID, &role, &acceptedAt, &expiresAt)
	if err != nil {
		c.JSON(410, gin.H{"error": "INVITE_EXPIRED", "message": "This invitation is invalid or has expired"})
		return
	}
	if acceptedAt != nil {
		c.JSON(410, gin.H{"error": "INVITE_EXPIRED", "message": "This invitation has already been used"})
		return
	}
	if expiresAt.Before(time.Now()) {
		c.JSON(410, gin.H{"error": "INVITE_EXPIRED", "message": "This invitation has expired"})
		return
	}

	existing, _ := h.users.FindByEmailAndTenant(ctx, email, tenantID)
	if existing != nil {
		c.JSON(409, gin.H{"error": "EMAIL_ALREADY_EXISTS", "message": "An account with this email already exists"})
		return
	}
	tenant, _ := h.tenants.FindByID(ctx, tenantID)
	if tenant != nil && !(tenant.IsSandbox || tenant.Tier == "paid") && tenant.MaxUsers != nil {
		activeUsers, _ := h.users.CountActiveByTenant(ctx, tenantID)
		if activeUsers >= *tenant.MaxUsers {
			c.JSON(422, gin.H{
				"error":           "tier.user_limit_reached",
				"activeUserCount": activeUsers,
				"maxUsers":        *tenant.MaxUsers,
			})
			return
		}
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(body.Password), 12)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	user, err := h.users.Create(ctx, repository.CreateUserParams{
		TenantID: tenantID, Email: email, PasswordHash: string(hash),
		FirstName: body.FirstName, LastName: body.LastName, Role: role, IsEmailVerified: true,
	})
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	// Create user_profiles entry so the user appears immediately in People/OrgChart
	_, err = h.db.Exec(ctx, `
		INSERT INTO user_profiles (user_id, tenant_id, first_name, last_name, email, is_active)
		VALUES ($1, $2, $3, $4, $5, TRUE)
		ON CONFLICT (user_id) DO NOTHING
	`, user.ID, tenantID, body.FirstName, body.LastName, email)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	_, _ = h.db.Exec(ctx, `UPDATE auth_invite_tokens SET accepted_at = NOW() WHERE id = $1`, id)

	selectedModules, _ := h.tenants.GetSelectedModules(ctx, tenantID)
	modules, tier, _ := h.tenants.TierAllowedModules(ctx, tenantID, selectedModules)
	accessToken, err := token.SignAccess(
		models.JWTClaims{
			Sub: user.ID, TenantID: tenantID, Role: user.Role, Email: user.Email,
			Tier: tier, TierAllowedModules: modules, SelectedModules: selectedModules,
		},
		h.cfg.JWTSecret, h.cfg.JWTExpiresIn,
	)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	c.JSON(http.StatusCreated, gin.H{"accessToken": accessToken, "user": user.Safe()})
}

func emitInviteNotification(notifURL, tenantID, inviterID, email, inviteeFirstName, inviterName, orgName, inviteURL string) {
	payload := map[string]interface{}{
		"type": "invite_user", "userId": inviterID, "emailTo": email,
		"payload": map[string]string{
			"firstName": inviteeFirstName, "inviterName": inviterName,
			"orgName": orgName, "inviteUrl": inviteURL,
		},
	}
	emitNotification(notifURL, tenantID, payload)
}
