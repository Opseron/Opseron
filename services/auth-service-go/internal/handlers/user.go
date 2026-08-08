package handlers

import (
	"context"
	"crypto/sha256"
	"encoding/json"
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
	"github.com/rs/zerolog/log"
	"golang.org/x/crypto/bcrypt"
)

type UserHandler struct {
	cfg       *config.Config
	tenants   *repository.TenantRepo
	users     *repository.UserRepo
	refresh   *repository.RefreshTokenRepo
	favorites *repository.FavoritesRepo
	db        *pgxpool.Pool
	auth      *AuthHandler
}

func NewUserHandler(
	auth *AuthHandler,
	cfg *config.Config,
	tenants *repository.TenantRepo,
	users *repository.UserRepo,
	refresh *repository.RefreshTokenRepo,
	favorites *repository.FavoritesRepo,
	db *pgxpool.Pool,
) *UserHandler {
	return &UserHandler{cfg, tenants, users, refresh, favorites, db, auth}
}

// ── GET /me ───────────────────────────────────────────────────────────────────

func (h *UserHandler) Me(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	tenantID := c.GetHeader("x-tenant-id")
	if userID == "" || tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	ctx := c.Request.Context()
	user, _ := h.users.FindByIDAndTenant(ctx, userID, tenantID)
	if user == nil {
		c.JSON(404, gin.H{"error": "User not found"})
		return
	}

	tenant, _ := h.tenants.FindByID(ctx, user.TenantID)
	safe := user.Safe()
	if tenant != nil {
		safe.TenantName = &tenant.Name
	}
	c.JSON(200, safe)
}

// ── GET /users/:userId/context ────────────────────────────────────────────────
// Called by the API gateway to inject x-user-team-id / x-user-territory-id and
// x-department-ids. Departments are sourced from branch_department_members;
// team/territory are managed by the HR service (kept empty for compatibility).

func (h *UserHandler) UserContext(c *gin.Context) {
	userID := c.Param("userId")
	tenantID := c.GetHeader("x-tenant-id")
	if userID == "" || tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	rows, err := h.db.Query(c.Request.Context(),
		`SELECT DISTINCT d.id::text
		   FROM branch_department_members dm
		   JOIN branch_departments d ON d.id = dm.department_id
		   JOIN auth_tenant_branches b ON b.id = d.branch_id
		  WHERE dm.user_id = $1 AND b.root_tenant_id = $2
		  ORDER BY 1`,
		userID, tenantID,
	)
	if err != nil {
		c.JSON(200, gin.H{"teamId": "", "territoryId": "", "departmentIds": []string{}})
		return
	}
	defer rows.Close()

	departmentIds := make([]string, 0)
	for rows.Next() {
		var id string
		if rows.Scan(&id) == nil {
			departmentIds = append(departmentIds, id)
		}
	}
	c.JSON(200, gin.H{"teamId": "", "territoryId": "", "departmentIds": departmentIds})
}

// ── PATCH /users/:userId/role ─────────────────────────────────────────────────

var validRoles = map[string]bool{
	"admin": true, "sales": true, "presales_engineer": true,
	"project_manager": true, "support_engineer": true, "manager": true,
	"viewer": true, "finance_manager": true, "hr_manager": true,
	"procurement_manager": true, "mrp_operator": true, "compliance_officer": true,
	"marketing_manager": true, "developer": true, "billing_admin": true,
	"read_only": true, "tenant_owner": true, "csm": true, "field_sales": true,
	"warehouse_operator": true, "quality_inspector": true, "accountant": true,
	"payroll_admin": true, "it_admin": true, "api_user": true, "report_viewer": true,
}

func (h *UserHandler) UpdateRole(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	userID := c.Param("userId")
	var body struct {
		Role string `json:"role"`
	}
	if err := c.ShouldBindJSON(&body); err != nil || !validRoles[body.Role] {
		c.JSON(400, gin.H{"error": "Invalid role"})
		return
	}

	updated, err := h.users.UpdateRole(c.Request.Context(), userID, tenantID, body.Role)
	if err != nil || updated == nil {
		c.JSON(404, gin.H{"error": "User not found"})
		return
	}
	c.JSON(200, gin.H{"ok": true, "role": updated.Role})
}

// ── POST /internal/admin/users ────────────────────────────────────────────────
// P3.6.5 HR→auth bridge: creates an ACTIVE auth_users account (no invite needed)
// so HR hires are immediately usable. A random temporary password is hashed into
// auth_users.password_hash so the account is valid; the user must use
// "forgot password" to set their own. Guarded by RequireInternalToken (path
// contains "/internal") — FAIL-CLOSED when INTERNAL_SERVICE_TOKEN is unset.

func (h *UserHandler) InternalCreateUser(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "x-tenant-id header is required"})
		return
	}

	var body struct {
		TenantID  string `json:"tenantId"`
		Email     string `json:"email"`
		FirstName string `json:"firstName"`
		LastName  string `json:"lastName"`
		Role      string `json:"role"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "Invalid request body"})
		return
	}

	targetTenant := tenantID
	if strings.TrimSpace(body.TenantID) != "" {
		targetTenant = strings.TrimSpace(body.TenantID)
	}
	email := strings.ToLower(strings.TrimSpace(body.Email))
	if !strings.Contains(email, "@") {
		c.JSON(400, gin.H{"error": "email is required"})
		return
	}
	role := strings.TrimSpace(body.Role)
	if role == "" {
		role = "viewer"
	}
	if !validRoles[role] {
		c.JSON(400, gin.H{"error": "Invalid role"})
		return
	}

	ctx := c.Request.Context()
	existing, _ := h.users.FindByEmailAndTenant(ctx, email, targetTenant)
	if existing != nil {
		c.JSON(409, gin.H{"error": "EMAIL_ALREADY_EXISTS", "message": "A user with this email already exists in this organization"})
		return
	}

	raw, err := token.GenerateOpaque(24)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(raw), 10)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	user, err := h.users.Create(ctx, repository.CreateUserParams{
		TenantID: targetTenant, Email: email, PasswordHash: string(hash),
		FirstName: body.FirstName, LastName: body.LastName, Role: role, IsEmailVerified: true,
	})
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	// Create user_profiles entry so the user appears immediately in People/OrgChart
	_, _ = h.db.Exec(ctx, `
		INSERT INTO user_profiles (user_id, tenant_id, first_name, last_name, email, is_active)
		VALUES ($1, $2, $3, $4, $5, TRUE)
		ON CONFLICT (user_id) DO NOTHING
	`, user.ID, targetTenant, body.FirstName, body.LastName, email)

	go logAdminAction(ctx, h.db, "system", targetTenant, "PROVISION_USER", "user", user.ID, "success", c)

	c.JSON(201, gin.H{"userId": user.ID, "email": user.Email, "role": user.Role})
}

// ── DELETE /internal/admin/users/:userId ──────────────────────────────────────
// P3.6.5: REAL removal (not just is_active=false). Revokes all sessions, clears
// branch memberships, pending invites, user_profiles and finally the auth_users
// row. The caller (people-svc) drives this from its own DELETE /users/:id.

func (h *UserHandler) InternalDeleteUser(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "x-tenant-id header is required"})
		return
	}
	userID := c.Param("userId")
	if userID == "" {
		c.JSON(400, gin.H{"error": "userId is required"})
		return
	}

	ctx := c.Request.Context()
	user, _ := h.users.FindByIDAndTenant(ctx, userID, tenantID)
	if user == nil {
		c.JSON(404, gin.H{"error": "User not found in this organization"})
		return
	}

	_ = h.refresh.RevokeAllForUser(ctx, userID)
	_, _ = h.db.Exec(ctx, `DELETE FROM auth_tenant_branch_users WHERE user_id = $1`, userID)
	_, _ = h.db.Exec(ctx, `DELETE FROM auth_invite_tokens WHERE email = $1 AND tenant_id = $2`, user.Email, tenantID)
	_, _ = h.db.Exec(ctx, `DELETE FROM user_profiles WHERE user_id = $1 AND tenant_id = $2`, userID, tenantID)
	if err := h.users.Delete(ctx, userID, tenantID); err != nil {
		c.JSON(500, gin.H{"error": "Failed to remove user"})
		return
	}

	go logAdminAction(ctx, h.db, "system", tenantID, "DELETE_USER", "user", userID, "success", c)

	c.JSON(200, gin.H{"ok": true, "message": "User removed"})
}

// ── POST /internal/admin/users/:userId/revoke-sessions ────────────────────────
// P3.6.5: session revocation WITHOUT the admin-role gate (the caller is already
// authenticated as a service via x-internal-token).

func (h *UserHandler) InternalRevokeUserSessions(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "x-tenant-id header is required"})
		return
	}
	userID := c.Param("userId")
	if userID == "" {
		c.JSON(400, gin.H{"error": "userId is required"})
		return
	}

	ctx := c.Request.Context()
	user, _ := h.users.FindByIDAndTenant(ctx, userID, tenantID)
	if user == nil {
		c.JSON(404, gin.H{"error": "User not found in this organization"})
		return
	}

	if err := h.refresh.RevokeAllForUser(ctx, userID); err != nil {
		log.Error().Err(err).Str("userId", userID).Msg("internal revoke user sessions")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, gin.H{"ok": true, "message": "All sessions revoked"})
}

// ── GET /users/me/preferences ─────────────────────────────────────────────────

func (h *UserHandler) GetPreferences(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	tenantID := c.GetHeader("x-tenant-id")
	if userID == "" || tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	user, _ := h.users.FindByIDAndTenant(c.Request.Context(), userID, tenantID)
	if user == nil {
		c.JSON(404, gin.H{"error": "User not found"})
		return
	}

	prefs := user.UserPreferences
	if prefs == nil {
		prefs = map[string]interface{}{}
	}

	strOrDefault := func(key, def string) string {
		if v, ok := prefs[key].(string); ok && v != "" {
			return v
		}
		return def
	}

	// Extract lockScreen preferences (nested object)
	lockScreen := map[string]interface{}{}
	if ls, ok := prefs["lockScreen"].(map[string]interface{}); ok {
		lockScreen = ls
	}

	c.JSON(200, gin.H{
		"uiComplexityMode": strOrDefault("uiComplexityMode", "standard"),
		"theme":            strOrDefault("theme", "light"),
		"accentColor":      prefs["accentColor"],
		"fontSize":         prefs["fontSize"],
		"density":          prefs["density"],
		"lockScreen":       lockScreen,
	})
}

// ── PATCH /users/me/language ───────────────────────────────────────────────────

func (h *UserHandler) UpdateLanguage(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	tenantID := c.GetHeader("x-tenant-id")
	if userID == "" || tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	var body struct {
		PreferredLanguage string `json:"preferredLanguage"`
	}
	if err := c.ShouldBindJSON(&body); err != nil || body.PreferredLanguage == "" {
		c.JSON(400, gin.H{"error": "preferredLanguage required"})
		return
	}

	if err := h.users.UpdatePreferredLanguage(c.Request.Context(), userID, tenantID, body.PreferredLanguage); err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

// ── PATCH /users/me/preferences ───────────────────────────────────────────────

func (h *UserHandler) UpdatePreferences(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	tenantID := c.GetHeader("x-tenant-id")
	if userID == "" || tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	var body map[string]interface{}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "Invalid request body"})
		return
	}

	// Whitelist allowed keys
	allowed := map[string]bool{
		"uiComplexityMode": true, "theme": true,
		"accentColor": true, "fontSize": true, "density": true,
		"lockScreen": true,
	}
	for k := range body {
		if !allowed[k] {
			delete(body, k)
		}
	}

	ctx := c.Request.Context()
	user, _ := h.users.FindByIDAndTenant(ctx, userID, tenantID)
	if user == nil {
		c.JSON(404, gin.H{"error": "User not found"})
		return
	}

	existing := user.UserPreferences
	if existing == nil {
		existing = map[string]interface{}{}
	}
	for k, v := range body {
		// Deep-merge lockScreen to avoid losing pinSet/pinHash when saving autoLockMinutes
		if k == "lockScreen" {
			if newLS, ok := v.(map[string]interface{}); ok {
				existingLS, _ := existing[k].(map[string]interface{})
				if existingLS == nil {
					existingLS = map[string]interface{}{}
				}
				for lk, lv := range newLS {
					existingLS[lk] = lv
				}
				existing[k] = existingLS
				continue
			}
		}
		existing[k] = v
	}

	if err := h.users.UpdatePreferences(ctx, userID, tenantID, existing); err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, gin.H{"ok": true, "preferences": existing})
}

// ── GET /sessions ─────────────────────────────────────────────────────────────

func (h *UserHandler) ListSessions(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	if userID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	sessions, err := h.refresh.ListActive(c.Request.Context(), userID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	type sessionView struct {
		ID        string      `json:"id"`
		UserAgent string      `json:"userAgent"`
		IPAddress interface{} `json:"ipAddress"`
		CreatedAt interface{} `json:"createdAt"`
		IsCurrent bool        `json:"isCurrent"`
	}

	currentFP := computeFingerprint(c)
	result := make([]sessionView, 0, len(sessions))
	for _, s := range sessions {
		userAgent := s.DeviceName
		if userAgent == "" {
			userAgent = "Unknown device"
		}
		result = append(result, sessionView{
			ID:        s.ID,
			UserAgent: userAgent,
			IPAddress: s.IPAddress,
			CreatedAt: s.CreatedAt,
			IsCurrent: s.ClientFingerprint != "" && s.ClientFingerprint == currentFP,
		})
	}
	c.JSON(200, result)
}

// ── DELETE /sessions/:id ──────────────────────────────────────────────────────

func (h *UserHandler) RevokeSession(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	if userID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	sessionID := c.Param("id")
	if err := h.refresh.RevokeByIDAndUser(c.Request.Context(), sessionID, userID); err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

// ── GET /favorites ────────────────────────────────────────────────────────────

func (h *UserHandler) ListFavorites(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	tenantID := c.GetHeader("x-tenant-id")
	if userID == "" || tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	items, err := h.favorites.List(c.Request.Context(), userID, tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if items == nil {
		items = []string{}
	}
	c.JSON(200, items)
}

// ── POST /favorites ───────────────────────────────────────────────────────────

func (h *UserHandler) AddFavorite(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	tenantID := c.GetHeader("x-tenant-id")
	if userID == "" || tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	var body struct {
		ItemID string `json:"itemId"`
	}
	if err := c.ShouldBindJSON(&body); err != nil || body.ItemID == "" {
		c.JSON(400, gin.H{"error": "itemId required"})
		return
	}

	if err := h.favorites.Add(c.Request.Context(), userID, tenantID, body.ItemID); err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

// ── DELETE /favorites/:itemId ─────────────────────────────────────────────────

func (h *UserHandler) RemoveFavorite(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	tenantID := c.GetHeader("x-tenant-id")
	if userID == "" || tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	itemID := c.Param("itemId")
	if err := h.favorites.Remove(c.Request.Context(), userID, tenantID, itemID); err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

// ── GET /security-settings ────────────────────────────────────────────────────

func (h *UserHandler) GetSecuritySettings(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	tenant, err := h.tenants.FindByID(c.Request.Context(), tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if tenant == nil {
		c.JSON(404, gin.H{"error": "Tenant not found"})
		return
	}

	ipWhitelist := tenant.IPWhitelist
	if ipWhitelist == nil {
		ipWhitelist = []string{}
	}

	// sessionTimeoutMinutes from tenant onboarding_data or default
	sessionTimeout := 480
	if v, ok := tenant.OnboardingData["sessionTimeoutMinutes"]; ok {
		if f, ok := v.(float64); ok {
			sessionTimeout = int(f)
		}
	}

	c.JSON(200, gin.H{
		"mfaEnabled":          false,
		"sessionTimeoutMinutes": sessionTimeout,
		"ipWhitelist":         ipWhitelist,
	})
}

// ── PATCH /security-settings ──────────────────────────────────────────────────

func (h *UserHandler) UpdateSecuritySettings(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	var body struct {
		SessionTimeoutMinutes *int      `json:"sessionTimeoutMinutes"`
		IPWhitelist           *[]string `json:"ipWhitelist"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "Invalid request body"})
		return
	}

	tenant, err := h.tenants.FindByID(c.Request.Context(), tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if tenant == nil {
		c.JSON(404, gin.H{"error": "Tenant not found"})
		return
	}

	updateOnboarding := false
	if body.SessionTimeoutMinutes != nil {
		if tenant.OnboardingData == nil {
			tenant.OnboardingData = make(map[string]interface{})
		}
		tenant.OnboardingData["sessionTimeoutMinutes"] = *body.SessionTimeoutMinutes
		updateOnboarding = true
	}

	if body.IPWhitelist != nil {
		if err := h.tenants.UpdateIPWhitelist(c.Request.Context(), tenantID, *body.IPWhitelist); err != nil {
			c.JSON(500, gin.H{"error": "Failed to update IP whitelist"})
			return
		}
		tenant.IPWhitelist = *body.IPWhitelist
	}

	if updateOnboarding {
		merged, err := json.Marshal(tenant.OnboardingData)
		if err != nil {
			c.JSON(500, gin.H{"error": "Internal server error"})
			return
		}
		_, err = h.tenants.DB().Exec(c.Request.Context(),
			`UPDATE auth_tenants SET onboarding_data = $2, updated_at = NOW() WHERE id = $1`,
			tenantID, merged)
		if err != nil {
			c.JSON(500, gin.H{"error": "Failed to save settings"})
			return
		}
	}

	c.JSON(200, gin.H{
		"ok":                   true,
		"sessionTimeoutMinutes": tenant.OnboardingData["sessionTimeoutMinutes"],
		"ipWhitelist":          tenant.IPWhitelist,
	})
}

// ── POST /sessions/revoke-others ──────────────────────────────────────────────

func (h *UserHandler) RevokeSessionOthers(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	if userID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	rawRT, _ := c.Cookie("rc_rt")
	if rawRT == "" {
		var body struct {
			RefreshToken string `json:"refreshToken"`
		}
		_ = c.ShouldBindJSON(&body)
		rawRT = body.RefreshToken
	}
	if rawRT == "" {
		c.JSON(400, gin.H{"error": "refreshToken is required"})
		return
	}

	ctx := c.Request.Context()
	prefix := token.Prefix(rawRT, 16)
	candidates, _ := h.refresh.FindActiveCandidates(ctx, prefix)
	matched := matchRefreshToken(rawRT, candidates)
	if matched == nil {
		c.JSON(401, gin.H{"error": "Invalid or expired refresh token"})
		return
	}

	if err := h.refresh.RevokeAllForUserExcept(ctx, userID, matched.ID); err != nil {
		log.Error().Err(err).Msg("revoke-others")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	c.JSON(200, gin.H{"ok": true, "message": "All other sessions revoked"})
}

// ── POST /admin/users/:userId/revoke-sessions ─────────────────────────────────

func (h *UserHandler) AdminRevokeUserSessions(c *gin.Context) {
	actorID := c.GetHeader("x-user-id")
	tenantID := c.GetHeader("x-tenant-id")
	if actorID == "" || tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	targetUserID := c.Param("userId")
	if targetUserID == "" {
		c.JSON(400, gin.H{"error": "userId is required"})
		return
	}

	ctx := c.Request.Context()

	// Verify actor is an admin
	actor, _ := h.users.FindByIDAndTenant(ctx, actorID, tenantID)
	if actor == nil || actor.Role != "admin" {
		c.JSON(403, gin.H{"error": "Only admins can revoke user sessions"})
		return
	}

	// Verify target exists in same tenant
	target, _ := h.users.FindByIDAndTenant(ctx, targetUserID, tenantID)
	if target == nil {
		c.JSON(404, gin.H{"error": "User not found in your organization"})
		return
	}

	if err := h.refresh.RevokeAllForUser(ctx, targetUserID); err != nil {
		log.Error().Err(err).Msg("admin revoke user sessions")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	// Audit log
	go logAdminAction(ctx, h.db, actorID, tenantID, "REVOKE_USER_SESSIONS",
		"user", targetUserID, "success", c)

	c.JSON(200, gin.H{"ok": true, "message": "All sessions revoked for user"})
}

// ── POST /admin/tenants/:tenantId/revoke-all-sessions ─────────────────────────

func (h *UserHandler) AdminRevokeTenantSessions(c *gin.Context) {
	actorID := c.GetHeader("x-user-id")
	actorTenantID := c.GetHeader("x-tenant-id")
	if actorID == "" || actorTenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	targetTenantID := c.Param("tenantId")
	if targetTenantID == "" {
		c.JSON(400, gin.H{"error": "tenantId is required"})
		return
	}

	ctx := c.Request.Context()

	// Verify actor is an admin in their own tenant
	actor, _ := h.users.FindByIDAndTenant(ctx, actorID, actorTenantID)
	if actor == nil || (actor.Role != "admin" && actor.Role != "super_admin") {
		c.JSON(403, gin.H{"error": "Only admins can perform this action"})
		return
	}

	// Super_admin can revoke any tenant's sessions; regular admin only their own
	if actor.Role != "super_admin" && actorTenantID != targetTenantID {
		c.JSON(403, gin.H{"error": "You can only revoke sessions for your own organization"})
		return
	}

	if err := h.refresh.RevokeAllForTenant(ctx, targetTenantID); err != nil {
		log.Error().Err(err).Msg("admin revoke tenant sessions")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	go logAdminAction(ctx, h.db, actorID, actorTenantID, "REVOKE_TENANT_SESSIONS",
		"tenant", targetTenantID, "success", c)

	c.JSON(200, gin.H{"ok": true, "message": "All sessions revoked for tenant"})
}

// ── POST /api/v1/admin/impersonate/start ─────────────────────────────────────

type ImpersonateRequest struct {
	TargetUserID string `json:"targetUserId"`
	Reason       string `json:"reason"`
}

func (h *UserHandler) ImpersonateStart(c *gin.Context) {
	actorID := c.GetHeader("x-user-id")
	tenantID := c.GetHeader("x-tenant-id")
	if actorID == "" || tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	role := c.GetHeader("x-user-role")
	if role != "admin" && role != "super_admin" {
		c.JSON(403, gin.H{"error": "Permission denied: tenant:impersonate required"})
		return
	}

	var req ImpersonateRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.TargetUserID == "" {
		c.JSON(400, gin.H{"error": "targetUserId is required"})
		return
	}

	ctx := c.Request.Context()

	target, err := h.users.FindByIDAndTenant(ctx, req.TargetUserID, tenantID)
	if err != nil || target == nil {
		c.JSON(404, gin.H{"error": "Target user not found in your organization"})
		return
	}

	if !target.IsActive {
		c.JSON(422, gin.H{"error": "Target user is inactive"})
		return
	}

	rawSessionRT, err := c.Cookie("rc_rt")
	if err != nil || rawSessionRT == "" {
		c.JSON(400, gin.H{"error": "Active session required"})
		return
	}

	prefix := token.Prefix(rawSessionRT, 16)
	candidates, _ := h.refresh.FindActiveCandidates(ctx, prefix)
	actorSession := matchRefreshToken(rawSessionRT, candidates)
	if actorSession == nil {
		c.JSON(401, gin.H{"error": "Invalid session"})
		return
	}

	// An actor session may drive only one impersonation at a time.
	existing, err := h.refresh.FindActiveImpersonation(ctx, actorSession.ID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if existing != nil {
		c.JSON(409, gin.H{"error": "An impersonation session is already active for this account"})
		return
	}

	rawImpersonationRT, err := token.GenerateOpaque(48)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	impPrefix := token.Prefix(rawImpersonationRT, 16)
	impHash, err := bcrypt.GenerateFromPassword([]byte(rawImpersonationRT), 10)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	impExpiresAt := time.Now().Add(15 * time.Minute)
	origExp := actorSession.ExpiresAt
	_, err = h.refresh.CreateImpersonated(ctx, req.TargetUserID, string(impHash), impPrefix,
		computeFingerprint(c), impExpiresAt, actorSession.ID, actorSession.TokenHash, &origExp,
		deviceNameFromUA(c.Request.UserAgent()), clientIPFromCtx(c))
	if err != nil {
		c.JSON(500, gin.H{"error": "Failed to create impersonation session"})
		return
	}

	impAccessToken, err := token.SignAccess(models.JWTClaims{
		Sub:      req.TargetUserID,
		TenantID: tenantID,
		Role:     target.Role,
		Email:    target.Email,
		Impersonating: true,
	}, h.cfg.JWTSecret, "15m")
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	go writeAuditLog(ctx, h.db, actorID, tenantID, "IMPERSONATION_START",
		"user", req.TargetUserID, "success", clientIPFromCtx(c), c.Request.UserAgent())

	go emitNotification(h.cfg.NotificationURL, tenantID, map[string]interface{}{
		"type":           "impersonation_started",
		"tenantId":       tenantID,
		"userId":         req.TargetUserID,
		"impersonatedBy": actorID,
		"reason":         req.Reason,
		"message":        "An administrator has started an impersonation session for your account.",
	})

	c.Header("Set-Cookie", fmt.Sprintf(
		"rc_rt=%s; Path=/; Expires=%s; HttpOnly; SameSite=Lax; Secure=%v",
		rawImpersonationRT, impExpiresAt.UTC().Format(http.TimeFormat), h.cfg.IsProduction(),
	))

	c.JSON(200, gin.H{
		"accessToken":      impAccessToken,
		"impersonating":    true,
		"originalUserId":   actorID,
		"targetUserId":     req.TargetUserID,
		"targetUserEmail":  target.Email,
		"targetUserRole":   target.Role,
		"expiresAt":        impExpiresAt,
	})
}

// ── POST /api/v1/admin/impersonate/stop ──────────────────────────────────────

func (h *UserHandler) ImpersonateStop(c *gin.Context) {
	actorID := c.GetHeader("x-user-id")
	tenantID := c.GetHeader("x-tenant-id")
	if actorID == "" || tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	rawRT, err := c.Cookie("rc_rt")
	if err != nil || rawRT == "" {
		c.JSON(400, gin.H{"error": "refreshToken required"})
		return
	}

	ctx := c.Request.Context()
	prefix := token.Prefix(rawRT, 16)
	candidates, _ := h.refresh.FindActiveCandidates(ctx, prefix)
	matched := matchRefreshToken(rawRT, candidates)
	if matched == nil {
		c.JSON(401, gin.H{"error": "Invalid session"})
		return
	}

	if matched.ImpersonatedBy == nil || *matched.ImpersonatedBy == "" {
		c.JSON(400, gin.H{"error": "Not an impersonation session"})
		return
	}

	if err := h.refresh.Revoke(ctx, matched.ID); err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	go writeAuditLog(ctx, h.db, actorID, tenantID, "IMPERSONATION_STOP",
		"user", actorID, "success", clientIPFromCtx(c), c.Request.UserAgent())

	// Restore the original session: the impersonation row records which
	// session it was spawned from (impersonated_by) plus that session's token
	// hash (impersonation_original_hash) for provenance. A fresh refresh
	// token is minted for the original user so no re-login is required.
	var originalUserID, originalHash string
	err = h.db.QueryRow(ctx,
		`SELECT user_id, COALESCE(token_hash, '') FROM auth_refresh_tokens WHERE id = $1 AND revoked_at IS NULL`,
		*matched.ImpersonatedBy,
	).Scan(&originalUserID, &originalHash)
	if err != nil || originalUserID == "" ||
		(matched.ImpersonationOriginalHash != nil && *matched.ImpersonationOriginalHash != originalHash) {
		c.Header("Set-Cookie", "rc_rt=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; MaxAge=-1; HttpOnly; SameSite=Lax")
		c.JSON(200, gin.H{"message": "Impersonation ended. Original session expired, please re-login."})
		return
	}

	originalUser, _ := h.users.FindByIDAndTenant(ctx, originalUserID, tenantID)
	if originalUser == nil || !originalUser.IsActive {
		c.Header("Set-Cookie", "rc_rt=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; MaxAge=-1; HttpOnly; SameSite=Lax")
		c.JSON(200, gin.H{"message": "Impersonation ended. Original session expired, please re-login."})
		return
	}

	accessToken, err := h.auth.issueTokenPair(ctx, c, originalUser)
	if err != nil {
		log.Error().Err(err).Msg("impersonate stop: re-issue original session")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	c.JSON(200, gin.H{
		"message":        "Impersonation ended",
		"sessionRestored": true,
		"accessToken":     accessToken,
		"originalUserId":  originalUserID,
	})
}

// ── Admin audit helpers ───────────────────────────────────────────────────────

func logAdminAction(ctx context.Context, db *pgxpool.Pool, actorID, tenantID, action, resource, resourceID, outcome string, c *gin.Context) {
	ip := clientIPFromCtx(c)
	userAgent := c.Request.UserAgent()
	createdAt := time.Now().UTC().Format(time.RFC3339Nano)
	contentHash := computeAdminHash(tenantID, actorID, action, resource, resourceID, outcome, createdAt)

	_, err := db.Exec(ctx,
		`INSERT INTO auth_audit_logs
			(user_id, tenant_id, action, resource, resource_id, ip_address, user_agent,
			 outcome, service_name, content_hash)
		 VALUES
			(NULLIF($1,'')::uuid, NULLIF($2,'')::uuid, $3, $4, NULLIF($5,''),
			 $6, NULLIF($7,''), $8, $9, $10)`,
		actorID, tenantID, action, resource, resourceID,
		ip, userAgent, outcome, "auth-service", contentHash,
	)
	if err != nil {
		log.Error().Err(err).Msg("admin audit log write failed")
	}
}

func computeAdminHash(tenantID, userID, action, resource, resourceID, outcome, createdAt string) string {
	canonical, _ := json.Marshal(map[string]string{
		"tenantId": tenantID, "userId": userID, "action": action,
		"resource": resource, "resourceId": resourceID, "outcome": outcome,
		"serviceName": "auth-service", "createdAt": createdAt,
	})
	h := sha256.New()
	h.Write(canonical)
	return fmt.Sprintf("%x", h.Sum(nil))
}


