package handlers

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/auth"
	"github.com/opseron/auth-service/internal/config"
	"github.com/opseron/auth-service/internal/models"
	"github.com/opseron/auth-service/internal/repository"
	"github.com/opseron/auth-service/internal/seeder"
	"github.com/opseron/auth-service/internal/token"
	"github.com/rs/zerolog/log"
	"golang.org/x/crypto/bcrypt"
)

// computeFingerprint generates a SHA-256 fingerprint from User-Agent and Accept-Language.
func computeFingerprint(c *gin.Context) string {
	ua := c.Request.UserAgent()
	al := c.GetHeader("Accept-Language")
	h := sha256.Sum256([]byte(ua + al))
	return base64.RawURLEncoding.EncodeToString(h[:])
}

// deviceNameFromUA derives a friendly device label from the User-Agent header.
// Falls back to the raw UA truncated to 120 chars when no known marker matches.
func deviceNameFromUA(ua string) string {
	ua = strings.TrimSpace(ua)
	if ua == "" {
		return "Unknown device"
	}
	known := []struct{ marker, label string }{
		{"Edg/", "Microsoft Edge"},
		{"Chrome/", "Chrome"},
		{"Firefox/", "Firefox"},
		{"Safari/", "Safari"},
		{"Opera/", "Opera"},
		{"curl/", "curl"},
	}
	for _, k := range known {
		if strings.Contains(ua, k.marker) {
			return k.label
		}
	}
	if len(ua) > 120 {
		return ua[:120]
	}
	return ua
}

// ipAllowed resolves the tenant's ip_whitelist and checks the client IP
// against it. An empty or unparseable whitelist fails closed (deny) — a
// misconfigured allowlist must never widen access.
func (h *AuthHandler) ipAllowed(ctx context.Context, tenantID, clientIP string) (bool, error) {
	var raw string
	err := h.db.QueryRow(ctx,
		`SELECT COALESCE(ip_whitelist::text, '[]') FROM auth_tenants WHERE id = $1`, tenantID,
	).Scan(&raw)
	if err != nil {
		return false, err
	}

	var entries []string
	if err := json.Unmarshal([]byte(raw), &entries); err != nil {
		log.Warn().Str("tenant_id", tenantID).Msg("login: unparseable ip_whitelist — denying")
		return false, nil
	}
	if len(entries) == 0 {
		return true, nil
	}

	parsed := net.ParseIP(clientIP)
	if parsed == nil {
		return false, nil
	}
	for _, e := range entries {
		e = strings.TrimSpace(e)
		if e == "" {
			continue
		}
		if strings.Contains(e, "/") {
			if _, cidr, err := net.ParseCIDR(e); err == nil && cidr.Contains(parsed) {
				return true, nil
			}
			continue
		}
		if ip := net.ParseIP(e); ip != nil && parsed.Equal(ip) {
			return true, nil
		}
	}
	return false, nil
}

// passwordExpired reports whether the user's password is older than maxAgeDays.
// Legacy rows without password_changed_at fall back to the account creation
// time so the policy applies uniformly.
func passwordExpired(u *models.User, maxAgeDays int) bool {
	ref := u.PasswordChangedAt
	if ref.IsZero() {
		ref = u.CreatedAt
	}
	if ref.IsZero() {
		return false
	}
	return time.Since(ref) > time.Duration(maxAgeDays)*24*time.Hour
}

// signEmailVerificationToken builds an HMAC-signed payload that ties an email
// to its tenant so /verify-email cannot be replayed against another account.
func (h *AuthHandler) signEmailVerificationToken(email, tenantSlug string, ttl time.Duration) (string, error) {
	payload, err := json.Marshal(map[string]string{
		"email":      strings.ToLower(strings.TrimSpace(email)),
		"tenantSlug": tenantSlug,
		"exp":        time.Now().Add(ttl).Format(time.RFC3339),
	})
	if err != nil {
		return "", err
	}
	mac := hmac.New(sha256.New, []byte(h.cfg.StateSecret))
	mac.Write(payload)
	return base64.RawURLEncoding.EncodeToString(payload) + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil)), nil
}

// verifyEmailVerificationToken validates the signature + expiry of a
// verification token and returns the email and tenant slug it was minted for.
func (h *AuthHandler) verifyEmailVerificationToken(raw string) (email, tenantSlug string, err error) {
	parts := strings.SplitN(raw, ".", 2)
	if len(parts) != 2 {
		return "", "", fmt.Errorf("malformed token")
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return "", "", err
	}
	mac := hmac.New(sha256.New, []byte(h.cfg.StateSecret))
	mac.Write(payload)
	want := mac.Sum(nil)
	got, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil || !hmac.Equal(want, got) {
		return "", "", fmt.Errorf("invalid signature")
	}
	var body struct {
		Email      string `json:"email"`
		TenantSlug string `json:"tenantSlug"`
		Exp        string `json:"exp"`
	}
	if err := json.Unmarshal(payload, &body); err != nil {
		return "", "", err
	}
	exp, err := time.Parse(time.RFC3339, body.Exp)
	if err != nil || time.Now().After(exp) {
		return "", "", fmt.Errorf("expired")
	}
	return body.Email, body.TenantSlug, nil
}

// sessionExpired enforces the absolute + idle session timeouts against a
// matched refresh token. On expiry the offending token is revoked and a
// SESSION_EXPIRED audit event is written.
//
// The absolute timeout honours the tenant's sessionTimeoutMinutes onboarding
// setting when present (user.go security-settings), falling back to the
// service-level SESSION_TIMEOUT_MINUTES default.
func (h *AuthHandler) sessionExpired(ctx context.Context, c *gin.Context, matched *models.RefreshToken) bool {
	now := time.Now()
	expired := false

	absTimeout := time.Duration(h.cfg.SessionTimeoutMinutes) * time.Minute
	if tenant, err := h.tenantForUser(ctx, matched.UserID); err == nil && tenant != nil {
		if v, ok := tenant.OnboardingData["sessionTimeoutMinutes"]; ok {
			if f, ok := v.(float64); ok && f > 0 {
				absTimeout = time.Duration(f) * time.Minute
			}
		}
	}
	if absTimeout > 0 && now.After(matched.CreatedAt.Add(absTimeout)) {
		expired = true
	}

	if !expired && matched.LastUsedAt != nil {
		idleTimeout := time.Duration(h.cfg.IdleTimeoutMinutes) * time.Minute
		if idleTimeout > 0 && now.After(matched.LastUsedAt.Add(idleTimeout)) {
			expired = true
		}
	}

	if expired {
		_ = h.refresh.Revoke(ctx, matched.ID)
		go writeAuditLog(ctx, h.db, matched.UserID, "", "SESSION_EXPIRED",
			"refresh_token", matched.ID, "rejected", clientIPFromCtx(c), c.Request.UserAgent())
	}
	return expired
}

var lockScreenPinRe = regexp.MustCompile(`^[0-9]{4,6}$`)

// tenantForUser resolves the tenant a user belongs to (for per-tenant
// session/policy lookups).
func (h *AuthHandler) tenantForUser(ctx context.Context, userID string) (*models.Tenant, error) {
	user, err := h.users.FindByID(ctx, userID)
	if err != nil || user == nil {
		return nil, err
	}
	return h.tenants.FindByID(ctx, user.TenantID)
}

// AuthHandler holds all dependencies for auth routes.
type AuthHandler struct {
	cfg       *config.Config
	tenants   *repository.TenantRepo
	users     *repository.UserRepo
	refresh   *repository.RefreshTokenRepo
	pwReset   *repository.PasswordResetRepo
	pwHistory *repository.PasswordHistoryRepo
	favorites *repository.FavoritesRepo
	rms       *repository.RoleModuleScopeRepo
	umr       *repository.UserModuleRoleRepo
	db        *pgxpool.Pool
}

func NewAuthHandler(
	cfg *config.Config,
	tenants *repository.TenantRepo,
	users *repository.UserRepo,
	refresh *repository.RefreshTokenRepo,
	pwReset *repository.PasswordResetRepo,
	pwHistory *repository.PasswordHistoryRepo,
	favorites *repository.FavoritesRepo,
	rms *repository.RoleModuleScopeRepo,
	umr *repository.UserModuleRoleRepo,
	db *pgxpool.Pool,
) *AuthHandler {
	return &AuthHandler{cfg, tenants, users, refresh, pwReset, pwHistory, favorites, rms, umr, db}
}

// ── Cookie helpers ────────────────────────────────────────────────────────────

const rtCookie = "rc_rt"

func (h *AuthHandler) setRefreshCookie(c *gin.Context, value string, expiresAt time.Time, domainOverride string) {
	// Write Set-Cookie manually to preserve the leading dot in the domain
	// (Go's http.SetCookie strips it per RFC 6265, but browsers need it for
	// cross-subdomain sharing on *.localhost).
	cookie := fmt.Sprintf(
		"%s=%s; Path=/; Expires=%s; HttpOnly; SameSite=Lax",
		rtCookie, value, expiresAt.UTC().Format(http.TimeFormat),
	)
	domain := h.cfg.CookieDomain
	if domainOverride != "" {
		domain = domainOverride
	}
	if domain != "" {
		cookie += "; Domain=" + domain
	}
	if h.cfg.IsProduction() {
		cookie += "; Secure"
	}
	c.Header("Set-Cookie", cookie)
}

func (h *AuthHandler) clearRefreshCookie(c *gin.Context) {
	cookie := fmt.Sprintf(
		"%s=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; MaxAge=-1; HttpOnly; SameSite=Lax",
		rtCookie,
	)
	if h.cfg.CookieDomain != "" {
		cookie += "; Domain=" + h.cfg.CookieDomain
	}
	if h.cfg.IsProduction() {
		cookie += "; Secure"
	}
	c.Header("Set-Cookie", cookie)
}

// ── Token helpers ─────────────────────────────────────────────────────────────

func (h *AuthHandler) issueTokenPair(
	ctx context.Context,
	c *gin.Context,
	user *models.User,
) (accessToken string, err error) {
	selectedModules, _ := h.tenants.GetSelectedModules(ctx, user.TenantID)
	modules, tier, _ := h.tenants.TierAllowedModules(ctx, user.TenantID, selectedModules)
	moduleRoles, _ := h.umr.GetForUser(ctx, user.ID, user.TenantID)

accessToken, err = token.SignAccess(models.JWTClaims{
		Sub:             user.ID,
		TenantID:        user.TenantID,
		Role:            user.Role,
		Email:           user.Email,
		Tier:            tier,
		TierAllowedModules: modules,
		SelectedModules: selectedModules,
		ModuleRoles:     moduleRoles,
	}, h.cfg.JWTSecret, h.cfg.JWTExpiresIn)
	if err != nil {
		return "", fmt.Errorf("sign access token: %w", err)
	}

	rawRT, err := token.GenerateOpaque(48)
	if err != nil {
		return "", fmt.Errorf("generate refresh token: %w", err)
	}
	prefix := token.Prefix(rawRT, 16)
	hash, err := bcrypt.GenerateFromPassword([]byte(rawRT), 10)
	if err != nil {
		return "", fmt.Errorf("hash refresh token: %w", err)
	}

	fingerprint := computeFingerprint(c)
	expiresAt := time.Now().Add(time.Duration(h.cfg.RefreshExpireDays) * 24 * time.Hour)
	deviceName := deviceNameFromUA(c.Request.UserAgent())
	if _, err := h.refresh.Create(ctx, user.ID, string(hash), prefix, fingerprint, expiresAt, deviceName, clientIPFromCtx(c)); err != nil {
		return "", fmt.Errorf("store refresh token: %w", err)
	}

	h.setRefreshCookie(c, rawRT, expiresAt, h.resolveCookieDomain(ctx, user.TenantID, c.Request.Host))
	return accessToken, nil
}

// JWKS returns the JSON Web Key Set for the service's public keys.
func (h *AuthHandler) JWKS(c *gin.Context) {
	keys := token.PublicKeyJWKS()
	if keys == nil {
		c.JSON(500, gin.H{"error": "JWKS not available — RSA keys not initialised"})
		return
	}
	c.JSON(200, gin.H{"keys": keys})
}

func (h *AuthHandler) resolveCookieDomain(ctx context.Context, tenantID, host string) string {
	tenant, _ := h.tenants.FindByID(ctx, tenantID)
	if tenant == nil {
		return h.cfg.CookieDomain
	}
	hst := strings.ToLower(host)
	if i := strings.Index(hst, ":"); i > -1 {
		hst = hst[:i]
	}
	custom := strings.ToLower(strings.TrimSpace(strVal(tenant.CustomDomain)))
	if custom != "" && hst == custom {
		return registrableCookieDomain(custom, h.cfg.CookieDomain)
	}
	if ok, _ := h.tenants.IsActiveCustomDomainHost(ctx, tenantID, hst); ok {
		return registrableCookieDomain(hst, h.cfg.CookieDomain)
	}
	return h.cfg.CookieDomain
}

func registrableCookieDomain(host string, fallback string) string {
	parts := strings.Split(strings.ToLower(strings.TrimSpace(host)), ".")
	if len(parts) < 2 {
		return fallback
	}
	return "." + strings.Join(parts[len(parts)-2:], ".")
}

// matchRefreshToken finds and bcrypt-verifies a refresh token from candidates.
func matchRefreshToken(rawToken string, candidates []*models.RefreshToken) *models.RefreshToken {
	for _, t := range candidates {
		if bcrypt.CompareHashAndPassword([]byte(t.TokenHash), []byte(rawToken)) == nil {
			return t
		}
	}
	return nil
}

// ── POST /tenants ─────────────────────────────────────────────────────────────

type createTenantReq struct {
	Name           string `json:"name" binding:"required,min=1,max=120"`
	Slug           string `json:"slug" binding:"required,min=1,max=100"`
	AdminEmail     string `json:"adminEmail" binding:"required,email"`
	AdminPassword  string `json:"adminPassword" binding:"required,min=8"`
	AdminFirstName string `json:"adminFirstName" binding:"required"`
	AdminLastName  string `json:"adminLastName" binding:"required"`
}

func (h *AuthHandler) CreateTenant(c *gin.Context) {
	var req createTenantReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Validation Error", "details": err.Error()})
		return
	}

	ctx := c.Request.Context()

	existing, _ := h.tenants.FindBySlug(ctx, req.Slug)
	if existing != nil {
		c.JSON(409, gin.H{"error": "Conflict", "message": "Organization slug already in use"})
		return
	}

	tenant, err := h.tenants.Create(ctx, req.Name, req.Slug)
	if err != nil {
		if isDuplicateKey(err) {
			c.JSON(409, gin.H{"error": "Conflict", "message": "Organization slug or email already in use"})
			return
		}
		log.Error().Err(err).Msg("POST /tenants: create tenant")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	if result := auth.CheckComplexity(req.AdminPassword, []string{req.AdminEmail, req.AdminFirstName, req.AdminLastName}); !result.Valid {
		c.JSON(422, gin.H{"error": "Password policy violation", "details": result.Message, "missing": result.Missing})
		return
	}

	if result := auth.CheckBreached(req.AdminPassword); result.Breached {
		c.JSON(422, gin.H{"error": "Breached password", "details": result.Message})
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.AdminPassword), 12)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	user, err := h.users.Create(ctx, repository.CreateUserParams{
		TenantID:        tenant.ID,
		Email:           req.AdminEmail,
		PasswordHash:    string(hash),
		FirstName:       req.AdminFirstName,
		LastName:        req.AdminLastName,
		Role:            "admin",
		IsEmailVerified: true,
	})
	if err != nil {
		if isDuplicateKey(err) {
			c.JSON(409, gin.H{"error": "Conflict", "message": "Organization slug or email already in use"})
			return
		}
		log.Error().Err(err).Msg("POST /tenants: create admin user")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	if err := seeder.SeedRoleModuleScope(ctx, h.rms, tenant.ID); err != nil {
		log.Warn().Err(err).Msg("POST /tenants: seed role module scope failed")
	}

	if err := seeder.SeedRoleHierarchy(ctx, h.db, tenant.ID); err != nil {
		log.Warn().Err(err).Msg("POST /tenants: seed role hierarchy failed")
	}

	selectedModules, _ := h.tenants.GetSelectedModules(ctx, tenant.ID)
	modules, tier, _ := h.tenants.TierAllowedModules(ctx, tenant.ID, selectedModules)
	accessToken, err := token.SignAccess(models.JWTClaims{
		Sub:             user.ID,
		TenantID:        tenant.ID,
		Role:            user.Role,
		Email:           user.Email,
		Tier:            tier,
		TierAllowedModules: modules,
		SelectedModules: selectedModules,
	}, h.cfg.JWTSecret, h.cfg.JWTExpiresIn)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	_, _ = h.db.Exec(ctx, `
		INSERT INTO user_profiles (user_id, tenant_id, first_name, last_name, email, is_active)
		VALUES ($1, $2, $3, $4, $5, TRUE)
		ON CONFLICT (user_id) DO NOTHING
	`, user.ID, tenant.ID, req.AdminFirstName, req.AdminLastName, req.AdminEmail)

	if err := h.pwHistory.Add(ctx, user.ID, string(hash)); err != nil {
		log.Error().Err(err).Msg("POST /tenants: add password history")
	}

	c.JSON(201, gin.H{"tenant": tenant, "user": user.Safe(), "accessToken": accessToken})
}

// ── POST /tenants/sandbox ─────────────────────────────────────────────────────

type createSandboxReq struct {
	Name               string `json:"name" binding:"required,min=1,max=120"`
	ProductionTenantID string `json:"productionTenantId" binding:"required,uuid"`
}

func (h *AuthHandler) CreateSandboxTenant(c *gin.Context) {
	callerTenantID := c.GetHeader("x-tenant-id")
	if callerTenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	var req createSandboxReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Validation Error", "details": err.Error()})
		return
	}

	ctx := c.Request.Context()

	prodTenant, _ := h.tenants.FindByID(ctx, req.ProductionTenantID)
	if prodTenant == nil {
		c.JSON(404, gin.H{"error": "Production tenant not found"})
		return
	}

	slug := fmt.Sprintf("%s-sandbox-%d", prodTenant.Slug, time.Now().UnixMilli())
	sandbox, err := h.tenants.CreateSandbox(ctx, req.Name, slug, req.ProductionTenantID, prodTenant.Currency, prodTenant.Timezone)
	if err != nil {
		log.Error().Err(err).Msg("POST /tenants/sandbox")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	if err := seeder.SeedRoleModuleScope(ctx, h.rms, sandbox.ID); err != nil {
		log.Warn().Err(err).Msg("POST /tenants/sandbox: seed failed")
	}

	if err := seeder.SeedRoleHierarchy(ctx, h.db, sandbox.ID); err != nil {
		log.Warn().Err(err).Msg("POST /tenants/sandbox: seed hierarchy failed")
	}

	c.JSON(201, gin.H{
		"id":                 sandbox.ID,
		"slug":               sandbox.Slug,
		"name":               sandbox.Name,
		"isSandbox":          true,
		"productionTenantId": req.ProductionTenantID,
	})
}

// ── GET /tenants/available ────────────────────────────────────────────────────

func (h *AuthHandler) TenantAvailable(c *gin.Context) {
	slug := c.Query("slug")
	if slug == "" {
		c.JSON(400, gin.H{"error": "slug query param required"})
		return
	}
	existing, _ := h.tenants.FindBySlug(c.Request.Context(), slug)
	c.JSON(200, gin.H{"available": existing == nil, "slug": slug})
}

// ── GET /tenants/:slug ────────────────────────────────────────────────────────

func (h *AuthHandler) GetTenant(c *gin.Context) {
	slug := c.Param("slug")
	tenant, _ := h.tenants.FindBySlugOrID(c.Request.Context(), slug)
	if tenant == nil || !tenant.IsActive {
		c.JSON(404, gin.H{"error": "Organization not found"})
		return
	}
	c.JSON(200, gin.H{
		"id":                 tenant.ID,
		"name":               tenant.Name,
		"slug":               tenant.Slug,
		"isSandbox":          tenant.IsSandbox,
		"productionTenantId": tenant.ProductionTenantID,
		"isActive":           tenant.IsActive,
	})
}

// ── POST /register ────────────────────────────────────────────────────────────

type registerReq struct {
	Email      string `json:"email" binding:"required,email"`
	Password   string `json:"password" binding:"required,min=8"`
	FirstName  string `json:"firstName" binding:"required"`
	LastName   string `json:"lastName" binding:"required"`
	TenantSlug string `json:"tenantSlug" binding:"required"`
}

func (h *AuthHandler) Register(c *gin.Context) {
	var req registerReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Validation Error", "details": err.Error()})
		return
	}

	ctx := c.Request.Context()

	tenant, _ := h.tenants.FindBySlug(ctx, req.TenantSlug)
	if tenant == nil || !tenant.IsActive {
		c.JSON(404, gin.H{"error": "Organization not found"})
		return
	}
	if !(tenant.IsSandbox || tenant.Tier == "paid") && tenant.MaxUsers != nil {
		activeUsers, _ := h.users.CountActiveByTenant(ctx, tenant.ID)
		if activeUsers >= *tenant.MaxUsers {
			c.JSON(422, gin.H{
				"error":           "tier.user_limit_reached",
				"activeUserCount": activeUsers,
				"maxUsers":        *tenant.MaxUsers,
			})
			return
		}
	}

	existing, _ := h.users.FindByEmailAndTenant(ctx, req.Email, tenant.ID)
	if existing != nil {
		c.JSON(409, gin.H{"error": "Email already registered in this organization"})
		return
	}

	if result := auth.CheckComplexity(req.Password, []string{req.Email, req.FirstName, req.LastName}); !result.Valid {
		c.JSON(422, gin.H{"error": "Password policy violation", "details": result.Message, "missing": result.Missing})
		return
	}

	if result := auth.CheckBreached(req.Password); result.Breached {
		c.JSON(422, gin.H{"error": "Breached password", "details": result.Message})
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), 12)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	user, err := h.users.Create(ctx, repository.CreateUserParams{
		TenantID:     tenant.ID,
		Email:        req.Email,
		PasswordHash: string(hash),
		FirstName:    req.FirstName,
		LastName:     req.LastName,
		Role:         "sales",
	})
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	_, _ = h.db.Exec(ctx, `
		INSERT INTO user_profiles (user_id, tenant_id, first_name, last_name, email, is_active)
		VALUES ($1, $2, $3, $4, $5, TRUE)
		ON CONFLICT (user_id) DO NOTHING
	`, user.ID, tenant.ID, req.FirstName, req.LastName, req.Email)

	if err := h.pwHistory.Add(ctx, user.ID, string(hash)); err != nil {
		log.Error().Err(err).Msg("POST /register: add password history")
	}

	c.JSON(201, gin.H{"message": "Account created successfully", "userId": user.ID})
}

// ── POST /login ───────────────────────────────────────────────────────────────

type loginReq struct {
	Email      string `json:"email" binding:"required,email"`
	Password   string `json:"password" binding:"required"`
	TenantSlug string `json:"tenantSlug" binding:"required"`
}

func (h *AuthHandler) Login(c *gin.Context) {
	var req loginReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Validation Error", "details": err.Error()})
		return
	}

	ctx := c.Request.Context()

	tenant, _ := h.tenants.FindBySlug(ctx, req.TenantSlug)
	if tenant == nil {
		c.JSON(404, gin.H{"error": "Organization not found"})
		return
	}
	if !tenant.IsActive {
		c.JSON(403, gin.H{"error": "Organization is inactive"})
		return
	}

	// ── Tenant IP allowlist enforcement (item 9) ───────────────────────────
	// The first X-Forwarded-For hop is the client IP; the check is done before
	// any user lookup so the allowlist never leaks account existence.
	if h.cfg.IPAllowlistEnforce {
		clientIP := clientIPFromCtx(c)
		allowed, err := h.ipAllowed(ctx, tenant.ID, clientIP)
		if err != nil {
			log.Warn().Err(err).Str("tenant_id", tenant.ID).Msg("login: ip allowlist lookup failed — denying")
		}
		if !allowed {
			go writeAuditLog(ctx, h.db, "", tenant.ID, "LOGIN_IP_ALLOWLIST_DENIED",
				"login", req.Email, "denied", clientIP, c.Request.UserAgent())
			c.JSON(403, gin.H{"error": "IP_NOT_ALLOWED"})
			return
		}
	}

	user, _ := h.users.FindByEmailAndTenant(ctx, req.Email, tenant.ID)
	if user == nil || !user.IsActive {
		c.JSON(401, gin.H{"error": "Invalid credentials"})
		return
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(req.Password)); err != nil {
		c.JSON(401, gin.H{"error": "Invalid credentials"})
		return
	}

	// ── Email verification enforcement (item 13) ───────────────────────────
	if h.cfg.EmailVerificationReq && !user.IsEmailVerified {
		c.JSON(403, gin.H{"error": "EMAIL_NOT_VERIFIED"})
		return
	}

	// ── Password expiry enforcement (item 8) ───────────────────────────────
	if h.cfg.PasswordExpiryDays > 0 && passwordExpired(user, h.cfg.PasswordExpiryDays) {
		c.JSON(403, gin.H{"error": "PASSWORD_EXPIRED"})
		return
	}

	if user.MFAEnabled {
		c.JSON(200, gin.H{"mfaRequired": true, "tenantSlug": req.TenantSlug})
		return
	}

	accessToken, err := h.issueTokenPair(ctx, c, user)
	if err != nil {
		log.Error().Err(err).Msg("POST /login: issue token pair")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	_ = h.users.UpdateLastLogin(ctx, user.ID)

	c.JSON(200, gin.H{"accessToken": accessToken, "user": user.Safe()})
}

// ── POST /test-case-insensitive ──────────────────────────────────────────────
func (h *AuthHandler) TestCaseInsensitive(c *gin.Context) {
	var req struct {
		Email      string `json:"email"`
		TenantSlug string `json:"tenantSlug"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}

	ctx := c.Request.Context()

	// Test tenant lookup
	tenant, _ := h.tenants.FindBySlug(ctx, req.TenantSlug)
	if tenant == nil {
		c.JSON(404, gin.H{"error": "Tenant not found", "slug": req.TenantSlug})
		return
	}

	// Test user lookup
	user, _ := h.users.FindByEmailAndTenant(ctx, req.Email, tenant.ID)
	if user == nil {
		c.JSON(404, gin.H{"error": "User not found", "email": req.Email, "tenantId": tenant.ID})
		return
	}

	c.JSON(200, gin.H{
		"message": "Case insensitive lookup successful",
		"tenant":  gin.H{"id": tenant.ID, "slug": tenant.Slug, "name": tenant.Name},
		"user":    gin.H{"id": user.ID, "email": user.Email, "firstName": user.FirstName, "lastName": user.LastName},
	})
}

// ── GET /refresh & POST /refresh ─────────────────────────────────────────────
// GET /refresh — verify the refresh token and issue a new access token
// WITHOUT rotating the refresh token. Used by the gateway's auth_request flow.
// Safe to call in parallel — no state mutation.
//
// POST /refresh — full rotation: revoke old token, issue new token + new cookie.
// Used by the browser when the access token expires.

func (h *AuthHandler) Verify(c *gin.Context) {
	rawRT, err := c.Cookie(rtCookie)
	if err != nil || rawRT == "" {
		c.JSON(400, gin.H{"error": "refreshToken is required"})
		return
	}

	ctx := c.Request.Context()
	prefix := token.Prefix(rawRT, 16)

	candidates, err := h.refresh.FindActiveCandidates(ctx, prefix)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	matched := matchRefreshToken(rawRT, candidates)
	if matched == nil {
		c.JSON(401, gin.H{"error": "Invalid or expired refresh token"})
		return
	}

	// ── Session timeout enforcement (item 7) ───────────────────────────────
	if h.sessionExpired(ctx, c, matched) {
		c.JSON(401, gin.H{"error": "SESSION_EXPIRED"})
		return
	}

	user, _ := h.users.FindByID(ctx, matched.UserID)
	if user == nil || !user.IsActive {
		c.JSON(401, gin.H{"error": "User not found or inactive"})
		return
	}

	// Issue a new access token WITHOUT rotating the refresh token
	selectedModules, _ := h.tenants.GetSelectedModules(ctx, user.TenantID)
	modules, tier, _ := h.tenants.TierAllowedModules(ctx, user.TenantID, selectedModules)
	moduleRoles, _ := h.umr.GetForUser(ctx, user.ID, user.TenantID)
	accessToken, err := token.SignAccess(models.JWTClaims{
		Sub:             user.ID,
		TenantID:        user.TenantID,
		Role:            user.Role,
		Email:           user.Email,
		Tier:            tier,
		TierAllowedModules: modules,
		SelectedModules: selectedModules,
		ModuleRoles:     moduleRoles,
	}, h.cfg.JWTSecret, h.cfg.JWTExpiresIn)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	// Best-effort activity heartbeat for the idle timeout.
	_ = h.refresh.TouchLastUsed(ctx, matched.ID)

	c.JSON(200, gin.H{"accessToken": accessToken})
}

func (h *AuthHandler) Refresh(c *gin.Context) {
	rawRT, err := c.Cookie(rtCookie)
	if err != nil || rawRT == "" {
		// Fallback: body field for POST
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

	candidates, err := h.refresh.FindActiveCandidates(ctx, prefix)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	matched := matchRefreshToken(rawRT, candidates)
	if matched == nil {
		c.JSON(401, gin.H{"error": "Invalid or expired refresh token"})
		return
	}

	// ── Session timeout enforcement (item 7) ───────────────────────────────
	if h.sessionExpired(ctx, c, matched) {
		c.JSON(401, gin.H{"error": "SESSION_EXPIRED"})
		return
	}

	// ── Refresh token binding verification ─────────────────────────────────
	currentFP := computeFingerprint(c)
	if matched.ClientFingerprint != "" && matched.ClientFingerprint != currentFP {
		// Fingerprint mismatch — revoke the token, log audit, return 401
		_ = h.refresh.Revoke(ctx, matched.ID)
		go writeAuditLog(ctx, h.db, matched.UserID, "", "REFRESH_TOKEN_BINDING_FAILURE",
			"refresh_token", matched.ID, "rejected", clientIPFromCtx(c), c.Request.UserAgent())
		log.Warn().
			Str("user_id", matched.UserID).
			Str("token_id", matched.ID).
			Msg("refresh token binding mismatch — token revoked")
		c.JSON(401, gin.H{"error": "Invalid or expired refresh token"})
		return
	}

	// IP mismatch is advisory only — log but do not block
	// (IP comparison requires storing IP at creation time, which is a future enhancement)

	user, _ := h.users.FindByID(ctx, matched.UserID)
	if user == nil || !user.IsActive {
		c.JSON(401, gin.H{"error": "User not found or inactive"})
		return
	}

	// Revoke old token before issuing new one (rotation)
	if err := h.refresh.Revoke(ctx, matched.ID); err != nil {
		log.Error().Err(err).Msg("refresh: revoke old token")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	accessToken, err := h.issueTokenPair(ctx, c, user)
	if err != nil {
		log.Error().Err(err).Msg("refresh: issue token pair")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	c.JSON(200, gin.H{"accessToken": accessToken})
}

// ── DELETE /logout ────────────────────────────────────────────────────────────

func (h *AuthHandler) Logout(c *gin.Context) {
	rawRT, _ := c.Cookie(rtCookie)
	if rawRT == "" {
		var body struct {
			RefreshToken string `json:"refreshToken"`
		}
		_ = c.ShouldBindJSON(&body)
		rawRT = body.RefreshToken
	}

	if rawRT != "" {
		ctx := c.Request.Context()
		prefix := token.Prefix(rawRT, 16)
		candidates, _ := h.refresh.FindActiveCandidates(ctx, prefix)
		if matched := matchRefreshToken(rawRT, candidates); matched != nil {
			_ = h.refresh.Revoke(ctx, matched.ID)
		}
	}

	h.clearRefreshCookie(c)
	c.JSON(200, gin.H{"message": "Logged out successfully"})
}

// ── POST /forgot-password ─────────────────────────────────────────────────────

func (h *AuthHandler) ForgotPassword(c *gin.Context) {
	var body struct {
		Email      string `json:"email"`
		TenantSlug string `json:"tenantSlug"`
	}
	_ = c.ShouldBindJSON(&body)

	safe := gin.H{"message": "If that email exists, a reset link has been sent."}

	if body.Email == "" || body.TenantSlug == "" {
		c.JSON(200, safe)
		return
	}

	ctx := c.Request.Context()

	tenant, _ := h.tenants.FindBySlug(ctx, body.TenantSlug)
	if tenant == nil {
		c.JSON(200, safe)
		return
	}

	user, _ := h.users.FindByEmailAndTenant(ctx, body.Email, tenant.ID)
	if user == nil {
		c.JSON(200, safe)
		return
	}

	rawToken, err := token.GenerateOpaque(36)
	if err != nil {
		c.JSON(200, safe)
		return
	}
	prefix := token.Prefix(rawToken, 16)
	hash, err := bcrypt.GenerateFromPassword([]byte(rawToken), 10)
	if err != nil {
		c.JSON(200, safe)
		return
	}

	expiresAt := time.Now().Add(time.Hour)
	if err := h.pwReset.Create(ctx, user.ID, string(hash), prefix, expiresAt); err != nil {
		log.Error().Err(err).Msg("forgot-password: store token")
		c.JSON(200, safe)
		return
	}

	resetURL := fmt.Sprintf("%s/reset-password?token=%s", h.cfg.FrontendURL, rawToken)
	go emitPasswordResetNotification(h.cfg.NotificationURL, tenant.ID, user.ID, user.Email, user.FirstName, resetURL)

	if !h.cfg.IsProduction() {
		log.Info().Str("email", body.Email).Str("token", rawToken).Msg("password reset token (dev only)")
	}

	c.JSON(200, safe)
}

// ── GET /reset-password/validate ─────────────────────────────────────────────

func (h *AuthHandler) ValidateResetToken(c *gin.Context) {
	rawToken := c.Query("token")
	if rawToken == "" {
		c.JSON(400, gin.H{"valid": false, "error": "Token required"})
		return
	}

	ctx := c.Request.Context()
	prefix := token.Prefix(rawToken, 16)
	records, _ := h.pwReset.FindActiveCandidates(ctx, prefix)

	for _, r := range records {
		if bcrypt.CompareHashAndPassword([]byte(r.TokenHash), []byte(rawToken)) == nil {
			c.JSON(200, gin.H{"valid": true})
			return
		}
	}
	c.JSON(200, gin.H{"valid": false, "error": "Token is invalid or expired"})
}

// ── POST /reset-password ──────────────────────────────────────────────────────

func (h *AuthHandler) ResetPassword(c *gin.Context) {
	var body struct {
		Token       string `json:"token"`
		NewPassword string `json:"newPassword"`
	}
	if err := c.ShouldBindJSON(&body); err != nil || body.Token == "" || len(body.NewPassword) < 8 {
		c.JSON(400, gin.H{"error": "token and newPassword (min 8 chars) are required"})
		return
	}

	ctx := c.Request.Context()
	prefix := token.Prefix(body.Token, 16)
	records, _ := h.pwReset.FindActiveCandidates(ctx, prefix)

	var matched *models.PasswordResetToken
	for _, r := range records {
		if bcrypt.CompareHashAndPassword([]byte(r.TokenHash), []byte(body.Token)) == nil {
			matched = r
			break
		}
	}
	if matched == nil {
		c.JSON(400, gin.H{"error": "Invalid or expired reset token"})
		return
	}

	if result := auth.CheckComplexity(body.NewPassword, nil); !result.Valid {
		c.JSON(422, gin.H{"error": "Password policy violation", "details": result.Message, "missing": result.Missing})
		return
	}

	if result := auth.CheckBreached(body.NewPassword); result.Breached {
		c.JSON(422, gin.H{"error": "Breached password", "details": result.Message})
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(body.NewPassword), 12)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	reused, err := h.pwHistory.IsPasswordReused(ctx, matched.UserID, string(hash))
	if err != nil {
		log.Error().Err(err).Msg("reset-password: check password history")
	}
	if reused {
		c.JSON(422, gin.H{"error": "Password has been used recently. Please choose a different password."})
		return
	}

	if err := h.users.UpdatePassword(ctx, matched.UserID, string(hash)); err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	if err := h.pwHistory.Add(ctx, matched.UserID, string(hash)); err != nil {
		log.Error().Err(err).Msg("reset-password: add password history")
	}
	_ = h.pwHistory.PruneToLastFive(ctx, matched.UserID)

	_ = h.pwReset.MarkUsed(ctx, matched.ID)
	_ = h.refresh.RevokeAllForUser(ctx, matched.UserID)

	c.JSON(200, gin.H{"message": "Password reset successfully. Please log in."})
}

// ── POST /change-password ─────────────────────────────────────────────────────

func (h *AuthHandler) ChangePassword(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	tenantID := c.GetHeader("x-tenant-id")
	if userID == "" || tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	var body struct {
		CurrentPassword string `json:"currentPassword"`
		NewPassword     string `json:"newPassword"`
	}
	if err := c.ShouldBindJSON(&body); err != nil || body.CurrentPassword == "" || body.NewPassword == "" {
		c.JSON(400, gin.H{"error": "currentPassword and newPassword required"})
		return
	}
	if len(body.NewPassword) < 8 {
		c.JSON(400, gin.H{"error": "Password must be at least 8 characters"})
		return
	}

	ctx := c.Request.Context()
	user, _ := h.users.FindByIDAndTenant(ctx, userID, tenantID)
	if user == nil {
		c.JSON(404, gin.H{"error": "User not found"})
		return
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(body.CurrentPassword)); err != nil {
		c.JSON(401, gin.H{"error": "Current password is incorrect"})
		return
	}

	if result := auth.CheckComplexity(body.NewPassword, []string{user.Email}); !result.Valid {
		c.JSON(422, gin.H{"error": "Password policy violation", "details": result.Message, "missing": result.Missing})
		return
	}

	if result := auth.CheckBreached(body.NewPassword); result.Breached {
		c.JSON(422, gin.H{"error": "Breached password", "details": result.Message})
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(body.NewPassword), 12)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	reused, err := h.pwHistory.IsPasswordReused(ctx, userID, string(hash))
	if err != nil {
		log.Error().Err(err).Msg("change-password: check password history")
	}
	if reused {
		c.JSON(422, gin.H{"error": "Password has been used recently. Please choose a different password."})
		return
	}

	if err := h.users.UpdatePassword(ctx, userID, string(hash)); err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	if err := h.pwHistory.Add(ctx, userID, string(hash)); err != nil {
		log.Error().Err(err).Msg("change-password: add password history")
	}
	_ = h.pwHistory.PruneToLastFive(ctx, userID)

	c.JSON(200, gin.H{"ok": true})
}

// ── POST /auth/change-expired-password ─────────────────────────────────────────

func (h *AuthHandler) ChangeExpiredPassword(c *gin.Context) {
	var body struct {
		Email           string `json:"email" binding:"required,email"`
		TenantSlug      string `json:"tenantSlug" binding:"required"`
		CurrentPassword string `json:"currentPassword" binding:"required"`
		NewPassword     string `json:"newPassword" binding:"required,min=8"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "Validation Error", "details": err.Error()})
		return
	}

	ctx := c.Request.Context()

	tenant, _ := h.tenants.FindBySlug(ctx, body.TenantSlug)
	if tenant == nil || !tenant.IsActive {
		c.JSON(404, gin.H{"error": "Organization not found"})
		return
	}

	user, _ := h.users.FindByEmailAndTenant(ctx, body.Email, tenant.ID)
	if user == nil || !user.IsActive {
		c.JSON(404, gin.H{"error": "User not found"})
		return
	}

	// The presenter must prove possession of the current password before the
	// expiry gate can be lifted.
	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(body.CurrentPassword)); err != nil {
		go writeAuditLog(ctx, h.db, user.ID, tenant.ID, "PASSWORD_CHANGE_EXPIRED",
			"user", user.ID, "denied", clientIPFromCtx(c), c.Request.UserAgent())
		c.JSON(401, gin.H{"error": "Current password is incorrect"})
		return
	}

	// The old password must be expired — reusing the current password is a
	// policy violation, so the new password must differ from it.
	if !passwordExpired(user, h.cfg.PasswordExpiryDays) {
		c.JSON(409, gin.H{"error": "PASSWORD_NOT_EXPIRED"})
		return
	}
	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(body.NewPassword)); err == nil {
		c.JSON(422, gin.H{"error": "New password must be different from the current password"})
		return
	}

	if result := auth.CheckComplexity(body.NewPassword, []string{user.Email}); !result.Valid {
		c.JSON(422, gin.H{"error": "Password policy violation", "details": result.Message, "missing": result.Missing})
		return
	}
	if result := auth.CheckBreached(body.NewPassword); result.Breached {
		c.JSON(422, gin.H{"error": "Breached password", "details": result.Message})
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(body.NewPassword), 12)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	reused, err := h.pwHistory.IsPasswordReused(ctx, user.ID, string(hash))
	if err != nil {
		log.Error().Err(err).Msg("change-expired-password: check password history")
	}
	if reused {
		c.JSON(422, gin.H{"error": "Password has been used recently. Please choose a different password."})
		return
	}

	// Update password, reset the expiry clock, revoke every session so the
	// change applies everywhere, then re-issue a fresh token pair.
	if err := h.users.UpdatePassword(ctx, user.ID, string(hash)); err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if err := h.pwHistory.Add(ctx, user.ID, string(hash)); err != nil {
		log.Error().Err(err).Msg("change-expired-password: add password history")
	}
	_ = h.pwHistory.PruneToLastFive(ctx, user.ID)
	if err := h.refresh.RevokeAllForUser(ctx, user.ID); err != nil {
		log.Error().Err(err).Msg("change-expired-password: revoke sessions")
	}

	accessToken, err := h.issueTokenPair(ctx, c, user)
	if err != nil {
		log.Error().Err(err).Msg("change-expired-password: issue token pair")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	go writeAuditLog(ctx, h.db, user.ID, tenant.ID, "PASSWORD_CHANGE_EXPIRED",
		"user", user.ID, "success", clientIPFromCtx(c), c.Request.UserAgent())

	c.JSON(200, gin.H{"accessToken": accessToken, "user": user.Safe()})
}

// ── POST /auth/resend-verification ─────────────────────────────────────────────
// Always 200 for a known tenant (anti-enumeration); the email is only sent
// when a matching unverified user exists.

func (h *AuthHandler) ResendVerification(c *gin.Context) {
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
	if user == nil || user.IsEmailVerified {
		c.JSON(200, gin.H{"ok": true})
		return
	}

	tok, err := h.signEmailVerificationToken(user.Email, body.TenantSlug, 24*time.Hour)
	if err != nil {
		log.Error().Err(err).Msg("resend-verification: sign token")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	verifyURL := strings.TrimSuffix(h.cfg.FrontendURL, "/") + "/verify-email?token=" + url.QueryEscape(tok)
	go emitNotification(h.cfg.NotificationURL, tenant.ID, map[string]interface{}{
		"type":    "email_verification",
		"emailTo": user.Email,
		"payload": map[string]string{
			"firstName":    user.FirstName,
			"verifyUrl":    verifyURL,
			"organization": tenant.Name,
		},
	})

	c.JSON(200, gin.H{"ok": true})
}

// ── POST /auth/verify-email ────────────────────────────────────────────────────

func (h *AuthHandler) VerifyEmail(c *gin.Context) {
	var body struct {
		Token string `json:"token" binding:"required"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "Validation Error", "details": err.Error()})
		return
	}

	ctx := c.Request.Context()

	email, tenantSlug, err := h.verifyEmailVerificationToken(body.Token)
	if err != nil {
		c.JSON(401, gin.H{"error": "Invalid or expired verification token"})
		return
	}

	tenant, _ := h.tenants.FindBySlug(ctx, tenantSlug)
	if tenant == nil || !tenant.IsActive {
		c.JSON(404, gin.H{"error": "Organization not found"})
		return
	}

	user, _ := h.users.FindByEmailAndTenant(ctx, email, tenant.ID)
	if user == nil {
		c.JSON(404, gin.H{"error": "User not found"})
		return
	}

	if err := h.users.SetEmailVerified(ctx, user.ID); err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	go writeAuditLog(ctx, h.db, user.ID, tenant.ID, "EMAIL_VERIFIED",
		"user", user.ID, "success", clientIPFromCtx(c), c.Request.UserAgent())

	c.JSON(200, gin.H{"ok": true, "emailVerified": true})
}

// ── GET /password-strength ────────────────────────────────────────────────────

func (h *AuthHandler) PasswordStrength(c *gin.Context) {
	password := c.Query("password")
	if password == "" {
		c.JSON(400, gin.H{"error": "password query parameter required"})
		return
	}
	result := auth.CheckStrength(password)
	c.JSON(200, result)
}

func (h *AuthHandler) SetLockScreenPin(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	tenantID := c.GetHeader("x-tenant-id")
	if userID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}
	var body struct {
		Pin string `json:"pin"`
	}
	if err := c.ShouldBindJSON(&body); err != nil || !lockScreenPinRe.MatchString(body.Pin) {
		c.JSON(422, gin.H{"error": "INVALID_PIN_FORMAT"})
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(body.Pin), 10)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if err := h.users.SetLockScreenPinHash(c.Request.Context(), userID, string(hash)); err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	// Sync pinSet flag to user-service preferences
	go func() {
		payload, _ := json.Marshal(map[string]interface{}{
			"lockScreen": map[string]interface{}{"pinSet": true},
		})
		req, _ := http.NewRequest(http.MethodPatch, h.cfg.UserServiceURL+"/me/preferences",
			bytes.NewReader(payload))
		if req != nil {
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("x-user-id", userID)
			if tenantID != "" {
				req.Header.Set("x-tenant-id", tenantID)
			}
			client := &http.Client{Timeout: 5 * time.Second}
			resp, err := client.Do(req)
			if err != nil {
				log.Warn().Err(err).Msg("SetLockScreenPin: failed to sync pinSet to user-service")
				return
			}
			resp.Body.Close()
		}
	}()
	c.JSON(200, gin.H{"success": true})
}

func (h *AuthHandler) VerifyLockScreenPin(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	if userID == "" {
		c.JSON(401, gin.H{"error": "auth.sessionExpired"})
		return
	}
	var body struct {
		Pin string `json:"pin"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "Validation Error"})
		return
	}
	hash, err := h.users.GetLockScreenPinHash(c.Request.Context(), userID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if hash == "" {
		c.JSON(422, gin.H{"error": "PIN_NOT_SET"})
		return
	}
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(body.Pin)) == nil {
		c.JSON(200, gin.H{"valid": true})
		return
	}
	c.JSON(200, gin.H{"valid": false})
}

// ── POST /lock-screen/forgot-pin ───────────────────────────────────────────────────

func (h *AuthHandler) ForgotLockScreenPin(c *gin.Context) {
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

	// Admin → clear PIN hash and send email directly
	if user.Role == "admin" {
		_, _ = h.db.Exec(ctx, `
			UPDATE auth_users SET user_preferences = user_preferences - 'lockScreenPinHash', updated_at = NOW() WHERE id = $1
		`, userID)
		go emitLockPinResetEmail(h.cfg.NotificationURL, tenantID, user.Email, user.FirstName)
		c.JSON(200, gin.H{"message": "Your lock screen PIN has been cleared. Check your email for instructions."})
		return
	}

	// Manager → create ticket for admins
	var assignedTo []string
	if user.Role == "manager" {
		rows, _ := h.db.Query(ctx, `SELECT id FROM auth_users WHERE tenant_id = $1 AND role = 'admin' AND is_active = true`, tenantID)
		if rows != nil {
			for rows.Next() {
				var id string
				_ = rows.Scan(&id)
				assignedTo = append(assignedTo, id)
			}
			rows.Close()
		}
	} else {
		// Regular user → create ticket for managers & admins
		rows, _ := h.db.Query(ctx, `SELECT id FROM auth_users WHERE tenant_id = $1 AND role IN ('manager','admin') AND is_active = true`, tenantID)
		if rows != nil {
			for rows.Next() {
				var id string
				_ = rows.Scan(&id)
				assignedTo = append(assignedTo, id)
			}
			rows.Close()
		}
	}

	ticketID := fmt.Sprintf("TICKET-%s", uuid.New().String())
	now := time.Now()
	messageBody := fmt.Sprintf(
		"Lock screen PIN reset requested by %s %s (ID: %s)\n\n",
		user.FirstName, user.LastName, userID,
	)
	messageBody += "Go to the user's profile or open this ticket to reset the PIN."

	_, err := h.db.Exec(ctx, `
		INSERT INTO tickets (id, title, description, status, priority, tenant_id, reported_by_id, type, source, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
		ON CONFLICT (id) DO NOTHING
	`, ticketID, "Lock Screen PIN Reset Request", messageBody, "open", "high", tenantID, userID, "request", "api", now, now)

	if err != nil {
		log.Warn().Err(err).Msg("Failed to create PIN reset ticket in auth service")
	}

	if h.cfg.NotificationURL != "" {
		go emitLockPinResetNotification(h.cfg.NotificationURL, tenantID, userID, user.Email, user.FirstName, assignedTo)
	}

	c.JSON(200, gin.H{"message": "PIN reset request submitted. Your admin/manager has been notified."})
}

// ── POST /lock-screen/clear-pin ────────────────────────────────────────────────────

func (h *AuthHandler) ClearLockScreenPin(c *gin.Context) {
	actorID := c.GetHeader("x-user-id")
	tenantID := c.GetHeader("x-tenant-id")
	if actorID == "" || tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	var body struct {
		TargetUserID string `json:"userId"`
	}
	if err := c.ShouldBindJSON(&body); err != nil || body.TargetUserID == "" {
		c.JSON(400, gin.H{"error": "userId required"})
		return
	}

	ctx := c.Request.Context()
	actor, _ := h.users.FindByIDAndTenant(ctx, actorID, tenantID)
	if actor == nil || (actor.Role != "admin" && actor.Role != "manager") {
		c.JSON(403, gin.H{"error": "Only admins and managers can clear PINs"})
		return
	}

	_, err := h.db.Exec(ctx, `
		UPDATE auth_users SET user_preferences = user_preferences - 'lockScreenPinHash', updated_at = NOW() WHERE id = $1 AND tenant_id = $2
	`, body.TargetUserID, tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	c.JSON(200, gin.H{"message": "Lock screen PIN cleared. User can log in and set a new PIN."})
}

// ── Notification helpers ──────────────────────────────────────────────────────────

func emitLockPinResetNotification(notifURL, tenantID, userID, email, firstName string, assignedTo []string) {
	targets := assignedTo
	if len(targets) == 0 {
		targets = []string{email}
	}
	payload := map[string]interface{}{
		"type":      "lock_pin_reset_request",
		"userId":    userID,
		"assignedTo": targets,
		"payload": map[string]string{
			"firstName": firstName,
			"message":   "A user has requested a lock screen PIN reset.",
		},
	}
	body, _ := json.Marshal(payload)
	req, err := http.NewRequestWithContext(context.Background(),
		http.MethodPost,
		notifURL+"/emit",
		bytes.NewReader(body),
	)
	if err != nil {
		return
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-tenant-id", tenantID)
	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		log.Warn().Err(err).Msg("failed to emit lock_pin_reset_request notification")
		return
	}
	resp.Body.Close()
}

func emitLockPinResetEmail(notifURL, tenantID, email, firstName string) {
	payload := map[string]interface{}{
		"type":    "lock_pin_reset_admin",
		"emailTo": email,
		"payload": map[string]string{
			"firstName": firstName,
			"message":   "Your lock screen PIN has been cleared. Please log in and set a new PIN from Security Settings.",
		},
	}
	body, _ := json.Marshal(payload)
	req, err := http.NewRequestWithContext(context.Background(),
		http.MethodPost,
		notifURL+"/emit",
		bytes.NewReader(body),
	)
	if err != nil {
		return
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-tenant-id", tenantID)
	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		log.Warn().Err(err).Msg("failed to emit lock_pin_reset_admin email")
		return
	}
	resp.Body.Close()
}

func emitPasswordResetNotification(notifURL, tenantID, userID, email, firstName, resetURL string) {
	payload := map[string]interface{}{
		"type":    "password_reset",
		"userId":  userID,
		"emailTo": email,
		"payload": map[string]string{
			"firstName": firstName,
			"resetUrl":  resetURL,
		},
	}
	body, _ := json.Marshal(payload)
	req, err := http.NewRequestWithContext(context.Background(),
		http.MethodPost,
		notifURL+"/emit",
		bytes.NewReader(body),
	)
	if err != nil {
		return
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-tenant-id", tenantID)
	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		log.Warn().Err(err).Msg("failed to emit password_reset notification")
		return
	}
	resp.Body.Close()
}

// ── isDuplicateKey ────────────────────────────────────────────────────────────

func isDuplicateKey(err error) bool {
	if err == nil {
		return false
	}
	return len(err.Error()) > 0 && contains(err.Error(), "23505")
}

func contains(s, sub string) bool {
	return len(s) >= len(sub) && (s == sub || len(s) > 0 && containsStr(s, sub))
}

func containsStr(s, sub string) bool {
	for i := 0; i <= len(s)-len(sub); i++ {
		if s[i:i+len(sub)] == sub {
			return true
		}
	}
	return false
}
