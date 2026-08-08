package handlers

import (
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/audit"
	"github.com/opseron/auth-service/internal/config"
	"github.com/opseron/auth-service/internal/repository"
	"github.com/rs/zerolog/log"
)

// ── OAuth2 social login (Google + Entra via generic OIDC) ─────────────────────
// Authorization-code flow. The authorize step redirects with an HMAC-signed
// state (tenant + nonce); the callback exchanges the code and verifies the
// id_token via the provider's discovery JWKS (iss + aud + nonce + exp),
// reusing the hardened OIDC verification from the SSO stack. Success follows
// the same JIT provisioning + token/cookie issuance as /auth/sso/callback.

type OAuthHandler struct {
	cfg     *config.Config
	db      *pgxpool.Pool
	tenants *repository.TenantRepo
	users   *repository.UserRepo
	auth    *AuthHandler
	sso     *SSOHandler
}

func NewOAuthHandler(auth *AuthHandler, sso *SSOHandler, cfg *config.Config, db *pgxpool.Pool, tenants *repository.TenantRepo, users *repository.UserRepo) *OAuthHandler {
	return &OAuthHandler{cfg: cfg, db: db, tenants: tenants, users: users, auth: auth, sso: sso}
}

const oauthStateTTL = 10 * time.Minute

// oauthProvider resolves a provider name to its OIDC settings. Only fully
// configured providers are returned; the allowlist (comma-separated env
// OAUTH_PROVIDER_ALLOWLIST) further restricts which are enabled at runtime.
func (h *OAuthHandler) oauthProvider(provider string) (clientID, clientSecret, discoveryURL, issuer string, ok bool) {
	allow := map[string]bool{}
	for _, p := range strings.Split(strings.ToLower(h.cfg.OAuthProviderAllowlist), ",") {
		if p = strings.TrimSpace(p); p != "" {
			allow[p] = true
		}
	}
	allowed := func(p string) bool {
		if len(allow) == 0 {
			return true // no allowlist configured — gate on credentials presence
		}
		return allow[p]
	}

	switch provider {
	case "google":
		if h.cfg.OAuthGoogleClientID == "" || h.cfg.OAuthGoogleSecret == "" || !allowed("google") {
			return "", "", "", "", false
		}
		return h.cfg.OAuthGoogleClientID, h.cfg.OAuthGoogleSecret,
			"https://accounts.google.com", "https://accounts.google.com", true
	case "entra":
		if h.cfg.OAuthEntraClientID == "" || h.cfg.OAuthEntraSecret == "" || !allowed("entra") {
			return "", "", "", "", false
		}
		issuer := h.cfg.OAuthEntraIssuer
		if issuer == "" {
			tenant := h.cfg.OAuthEntraTenant
			if tenant == "" {
				tenant = "common"
			}
			issuer = "https://login.microsoftonline.com/" + tenant + "/v2.0"
		}
		return h.cfg.OAuthEntraClientID, h.cfg.OAuthEntraSecret, issuer, issuer, true
	case "oidc":
		if h.cfg.OAuthOIDCDiscoveryURL == "" || h.cfg.OAuthOIDCClientID == "" || h.cfg.OAuthOIDCSecret == "" || !allowed("oidc") {
			return "", "", "", "", false
		}
		return h.cfg.OAuthOIDCClientID, h.cfg.OAuthOIDCSecret, h.cfg.OAuthOIDCDiscoveryURL, "", true
	}
	return "", "", "", "", false
}

func (h *OAuthHandler) oauthCallbackURL() string {
	return strings.TrimSuffix(h.cfg.FrontendURL, "/") + "/api/auth/oauth/callback"
}

// ── GET /auth/oauth/authorize ─────────────────────────────────────────────────

func (h *OAuthHandler) Authorize(c *gin.Context) {
	provider := strings.ToLower(strings.TrimSpace(c.Query("provider")))
	tenantSlug := c.Query("tenant")
	if provider == "" || tenantSlug == "" {
		c.JSON(400, gin.H{"error": "provider and tenant query params required"})
		return
	}

	ctx := c.Request.Context()
	tenant, _ := h.tenants.FindBySlug(ctx, tenantSlug)
	if tenant == nil {
		c.JSON(404, gin.H{"error": "Tenant not found"})
		return
	}

	clientID, _, discoveryURL, _, ok := h.oauthProvider(provider)
	if !ok {
		c.JSON(400, gin.H{"error": "OAuth provider not configured"})
		return
	}

	discDoc, err := fetchOIDCDiscovery(discoveryURL)
	if err != nil {
		log.Warn().Err(err).Str("provider", provider).Msg("oauth: discovery failed")
		c.JSON(502, gin.H{"error": "Provider discovery failed"})
		return
	}

	nonce, err := generateNonce()
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	state, err := buildSignedState(h.stateSecret(), map[string]string{
		"provider":   provider,
		"tenantSlug": tenantSlug,
		"nonce":      nonce,
	}, oauthStateTTL)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	u, _ := url.Parse(discDoc.AuthorizationEndpoint)
	q := u.Query()
	q.Set("response_type", "code")
	q.Set("client_id", clientID)
	q.Set("redirect_uri", h.oauthCallbackURL())
	q.Set("scope", "openid email profile")
	q.Set("state", state)
	q.Set("nonce", nonce)
	u.RawQuery = q.Encode()
	c.Redirect(http.StatusFound, u.String())
}

// ── GET /auth/oauth/callback ──────────────────────────────────────────────────

func (h *OAuthHandler) Callback(c *gin.Context) {
	ctx := c.Request.Context()

	if errParam := c.Query("error"); errParam != "" {
		log.Warn().Str("error", errParam).Str("desc", c.Query("error_description")).Msg("oauth: provider returned error")
		c.JSON(400, gin.H{"error": "OAuth provider denied the request"})
		return
	}

	code := c.Query("code")
	state := c.Query("state")
	if code == "" || state == "" {
		c.JSON(400, gin.H{"error": "code and state are required"})
		return
	}

	stateValues, err := verifySignedState(h.stateSecret(), state)
	if err != nil {
		log.Warn().Err(err).Msg("oauth: invalid state")
		c.JSON(400, gin.H{"error": "Invalid state parameter"})
		return
	}
	provider := stateValues["provider"]
	tenantSlug := stateValues["tenantSlug"]
	nonce := stateValues["nonce"]
	if provider == "" || tenantSlug == "" {
		c.JSON(400, gin.H{"error": "Invalid state parameter"})
		return
	}

	clientID, clientSecret, discoveryURL, _, ok := h.oauthProvider(provider)
	if !ok {
		c.JSON(400, gin.H{"error": "OAuth provider not configured"})
		return
	}

	tenant, _ := h.tenants.FindBySlug(ctx, tenantSlug)
	if tenant == nil {
		c.JSON(404, gin.H{"error": "Tenant not found"})
		return
	}

	// ── Code exchange (token endpoint from the discovery document) ───────
	discDoc, err := fetchOIDCDiscovery(discoveryURL)
	if err != nil {
		log.Warn().Err(err).Str("provider", provider).Msg("oauth: discovery failed")
		c.JSON(502, gin.H{"error": "Provider discovery failed"})
		return
	}
	if discDoc.TokenEndpoint == "" {
		c.JSON(502, gin.H{"error": "Provider discovery missing token_endpoint"})
		return
	}
	tokenResp, err := oidcHTTPClient.PostForm(discDoc.TokenEndpoint, url.Values{
		"grant_type":    {"authorization_code"},
		"code":          {code},
		"redirect_uri":  {h.oauthCallbackURL()},
		"client_id":     {clientID},
		"client_secret": {clientSecret},
	})
	if err != nil {
		log.Warn().Err(err).Str("provider", provider).Msg("oauth: token exchange failed")
		c.JSON(502, gin.H{"error": "OAuth token exchange failed"})
		return
	}
	defer tokenResp.Body.Close()
	if tokenResp.StatusCode != http.StatusOK {
		c.JSON(401, gin.H{"error": "OAuth token exchange failed"})
		return
	}
	body, _ := io.ReadAll(io.LimitReader(tokenResp.Body, 1<<20))
	var tokenData struct {
		IDToken string `json:"id_token"`
	}
	if err := json.Unmarshal(body, &tokenData); err != nil || tokenData.IDToken == "" {
		c.JSON(401, gin.H{"error": "No id_token in OAuth response"})
		return
	}

	// ── id_token verification: iss + aud + nonce + exp against JWKS ──────
	email, _, err := verifyOIDCIDToken(tokenData.IDToken, discoveryURL, clientID, nonce)
	if err != nil {
		log.Warn().Err(err).Str("provider", provider).Str("tenant_id", tenant.ID).Msg("oauth: id_token verification failed")
		c.JSON(401, gin.H{"error": "ID token verification failed"})
		return
	}

	// ── JIT provisioning (same rules as SSO) ──────────────────────────────
	user, _ := h.users.FindByEmailAndTenant(ctx, email, tenant.ID)
	if user == nil || !user.IsActive {
		jitUser, err := h.sso.jitProvisionUser(ctx, tenant.ID, email)
		if err != nil {
			log.Warn().Err(err).Str("email", email).Str("tenant_id", tenant.ID).Msg("oauth: JIT provisioning failed")
			c.JSON(401, gin.H{"error": "User not found or inactive. Contact your administrator."})
			return
		}
		user = jitUser
	}

	// ── Issue tokens + cookies (reuse the login success flow) ─────────────
	accessToken, err := h.auth.issueTokenPair(ctx, c, user)
	if err != nil {
		log.Error().Err(err).Msg("oauth callback: issue token pair")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	_ = h.users.UpdateLastLogin(ctx, user.ID)

	if err := audit.WriteEvent(ctx, h.db, audit.AuditEvent{
		TenantID:     tenant.ID,
		UserID:       &user.ID,
		Action:       "OAUTH_LOGIN",
		Category:     "AUTH",
		Outcome:      "success",
		Severity:     "info",
		IP:           clientIPFromCtx(c),
		UserAgent:    c.Request.UserAgent(),
		ResourceType: "oauth",
		ResourceID:   provider,
		ServiceName:  "auth-service",
		Version:      "1.0",
		Metadata:     map[string]any{"provider": provider},
	}); err != nil {
		log.Warn().Err(err).Msg("oauth: audit write failed")
	}

	c.JSON(200, gin.H{
		"accessToken": accessToken,
		"user":        gin.H{"id": user.ID, "email": user.Email, "firstName": user.FirstName, "lastName": user.LastName, "role": user.Role},
	})
}

// stateSecret mirrors SSOHandler.stateSecret (shared HMAC secret).
func (h *OAuthHandler) stateSecret() string {
	if h.cfg.StateSecret != "" {
		return h.cfg.StateSecret
	}
	return h.cfg.JWTSecret
}
