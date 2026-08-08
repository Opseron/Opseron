package server

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/audit"
	"github.com/opseron/auth-service/internal/config"
	"github.com/opseron/auth-service/internal/handlers"
	"github.com/opseron/auth-service/internal/kafka"
	"github.com/opseron/auth-service/internal/middleware"
	"github.com/opseron/auth-service/internal/repository"
	"github.com/opseron/auth-service/internal/tenant"
	"github.com/opseron/auth-service/internal/token"
	"github.com/redis/go-redis/v9"
	"github.com/rs/zerolog/log"
)

// New builds and returns the configured Gin engine.
func New(cfg *config.Config, pool *pgxpool.Pool) http.Handler {
	if cfg.IsProduction() {
		gin.SetMode(gin.ReleaseMode)
	}

	// ── JWT configuration (issuer, audience, clock skew) ──────────────────────
	token.SetJWTConfig(cfg.JWTIssuer, cfg.JWTAudience, cfg.JWTSkewSeconds)

	// ── RSA key initialisation ────────────────────────────────────────────────
	token.DefaultSigningMethod = cfg.JWTSigningMethod
	if cfg.JWTSigningMethod == "RS256" || cfg.JWTSigningMethod == "HYBRID" {
		kid, err := token.InitRS256(cfg.JWTPrivateKey, cfg.JWTPublicKey, cfg.JWTKeysDir)
		if err != nil {
			log.Fatal().Err(err).Msg("failed to initialise RSA keys for JWT signing")
		}
		log.Info().Str("kid", kid).Str("method", cfg.JWTSigningMethod).Msg("RSA keys initialised")
		// ── Periodic signing-key rotation ─────────────────────────────────────
		interval, err := time.ParseDuration(cfg.JWTKeyRotation)
		if err != nil || interval <= 0 {
			interval = 24 * time.Hour
		}
		// Retire keys once every in-flight token has expired (graceful overlap):
		// the retirement age is the maximum token lifetime, i.e. the larger of
		// the access-token expiry and the refresh-token (session) lifetime.
		maxLifetime := time.Duration(cfg.RefreshExpireDays) * 24 * time.Hour
		if jwtLife, err := parseTokenDuration(cfg.JWTExpiresIn); err == nil && jwtLife > maxLifetime {
			maxLifetime = jwtLife
		}
		token.SetMaxKeyLifetime(maxLifetime)
		go token.StartKeyRotation(context.Background(), interval)
		log.Info().Dur("interval", interval).Dur("maxKeyLifetime", maxLifetime).Msg("JWT signing key rotation scheduled")
	} else {
		log.Info().Str("method", cfg.JWTSigningMethod).Msg("using HMAC-only JWT signing")
	}

	// ── Kafka audit consumer ──────────────────────────────────────────────────
	groupID := cfg.KafkaGroupID
	if groupID == "" {
		groupID = "auth-service-audit-consumer"
	}
	auditConsumer := kafka.NewAuditConsumer(pool, cfg.KafkaBrokers, groupID)
	auditConsumer.Start(nil)
	go func() {
		<-auditConsumer.Done()
		log.Warn().Msg("audit consumer stopped")
	}()

	// ── S3 audit store ────────────────────────────────────────────────────────
	var s3Store *audit.S3Store
	if cfg.AuditStoreMode == "s3" || cfg.AuditStoreMode == "both" {
		s3Store = audit.NewS3Store(pool, audit.S3Config{
			Bucket:    cfg.S3Bucket,
			Region:    cfg.S3Region,
			Endpoint:  cfg.S3Endpoint,
			AccessKey: cfg.S3AccessKey,
			SecretKey: cfg.S3SecretKey,
		})
		log.Info().Str("mode", cfg.AuditStoreMode).Msg("S3 audit store configured")
	}

	r := gin.New()

	// ── Global middleware ─────────────────────────────────────────────────────
	r.Use(requestLogger())
	r.Use(gin.Recovery())
	r.Use(corsMiddleware(cfg))
	r.Use(middleware.AuditLog(pool))
	r.Use(middleware.SSOEnforcement(pool, cfg.JWTSecret))
	r.Use(middleware.PlanLimits(pool))
	r.Use(middleware.ReadOnlyMode(pool))
	r.Use(middleware.RequireInternalToken(cfg.InternalServiceToken))

	// ── Brute-force protection (in-memory or Redis) ─────────────────────────
	bfStore := middleware.NewStorage(cfg.RedisURL)
	// Configure notification for 20-failure threshold (GAP 5)
	if store, ok := bfStore.(interface {
		SetNotificationURL(url string)
		SetOnThreshold(fn func(identifier string, attempts int))
	}); ok {
		if cfg.NotificationURL != "" {
			store.SetNotificationURL(cfg.NotificationURL)
		}
	}
	// Start cleanup goroutine for in-memory store
	if memStore, ok := bfStore.(*middleware.InMemoryStorage); ok {
		go func() {
			for {
				time.Sleep(5 * time.Minute)
				memStore.Cleanup()
			}
		}()
	}
	// Audit sink: emit LOGIN_BLOCKED events when a lockout is applied.
	bfAuditSink := func(identifier, ip string, attempts int) {
		err := audit.WriteEvent(context.Background(), pool, audit.AuditEvent{
			Action:       "LOGIN_BLOCKED",
			Category:     "AUTH",
			Outcome:      "failure",
			Severity:     "critical",
			IP:           ip,
			ServiceName:  "auth-service",
			Version:      "1.0",
			ResourceType: "login",
			ResourceID:   identifier,
			Metadata: map[string]any{
				"attempts":  attempts,
				"lockout":   true,
				"threshold": "20",
			},
		})
		if err != nil {
			log.Warn().Err(err).Str("identifier", identifier).Msg("bruteforce: audit sink write failed")
		}
	}
	r.Use(middleware.BruteForce(bfStore, bfAuditSink))

	// ── Repositories ─────────────────────────────────────────────────────────
	tenantRepo := repository.NewTenantRepo(pool)
	userRepo := repository.NewUserRepo(pool)
	refreshRepo := repository.NewRefreshTokenRepo(pool)
	pwResetRepo := repository.NewPasswordResetRepo(pool)
	pwHistoryRepo := repository.NewPasswordHistoryRepo(pool)
	favRepo := repository.NewFavoritesRepo(pool)
	rmsRepo := repository.NewRoleModuleScopeRepo(pool)
	umrRepo := repository.NewUserModuleRoleRepo(pool)
	customRoleRepo := repository.NewCustomRoleRepo(pool)
	hierarchyRepo := repository.NewRoleHierarchyRepo(pool)
	magicLinkRepo := repository.NewMagicLinkRepo(pool)

	// ── Handlers ──────────────────────────────────────────────────────────────
	authH := handlers.NewAuthHandler(cfg, tenantRepo, userRepo, refreshRepo, pwResetRepo, pwHistoryRepo, favRepo, rmsRepo, umrRepo, pool)
	userH := handlers.NewUserHandler(authH, cfg, tenantRepo, userRepo, refreshRepo, favRepo, pool)
	umrH := handlers.NewUserModuleRolesHandler(umrRepo)
	tenantH := handlers.NewTenantHandler(cfg, tenantRepo)
	abacH := handlers.NewABACHandler(pool)
	auditH := handlers.NewAuditHandler(pool)
	auditH.SetS3Store(s3Store)
	billingH := handlers.NewBillingHandler(pool)
	inviteH := handlers.NewInviteHandler(cfg, pool, tenantRepo, userRepo)
	ssoH := handlers.NewSSOHandler(authH, cfg, pool, tenantRepo, userRepo)
	eventsH := handlers.NewEventsHandler(pool)
	dashH := handlers.NewDashboardHandler(pool)
	permH := handlers.NewPermissionsHandler(pool, customRoleRepo)
	fieldSecH := handlers.NewFieldSecurityHandler(pool)
	branchH := handlers.NewBranchHandler(pool)
	tempGrantH := handlers.NewTempGrantHandler(pool)
	crossBranchH := handlers.NewCrossBranchGrantHandler(pool)
	passwordlessH := handlers.NewPasswordlessHandler(authH, cfg, pool, tenantRepo, userRepo, magicLinkRepo, refreshRepo)
	customRolesH := handlers.NewCustomRolesHandler(cfg, pool, tenantRepo, userRepo, customRoleRepo, hierarchyRepo)
	oauthH := handlers.NewOAuthHandler(authH, ssoH, cfg, pool, tenantRepo, userRepo)

	var redisClient *redis.Client
	if cfg.RedisURL != "" {
		redisOpts, err := redis.ParseURL(cfg.RedisURL)
		if err == nil {
			redisClient = redis.NewClient(redisOpts)
		} else {
			log.Warn().Err(err).Msg("failed to parse Redis URL, domain resolver will degrade gracefully")
		}
	}
	provisioner := tenant.NewProvisioner(pool)
	resolver := tenant.NewResolver(pool, redisClient)
	backupSvc := tenant.NewBackupService(pool)
	shareH := handlers.NewResourceSharingHandler(pool)
	deptH := handlers.NewDepartmentHandler(pool)
	mfaRepo := repository.NewMFARepo(pool)
	mfaH := handlers.NewMFAHandler(authH, mfaRepo, cfg, pool)

	// ── Health ────────────────────────────────────────────────────────────────
	r.GET("/healthz", func(c *gin.Context) {
		c.JSON(200, gin.H{"ok": true, "service": "auth-service-go"})
	})

	// ── Prometheus metrics (auth_audit_alerts_total, scraped by prometheus.yml) ──
	r.GET("/metrics", gin.WrapH(audit.MetricsHandler()))

	// ── JWKS ─────────────────────────────────────────────────────────────────
	r.GET("/.well-known/jwks.json", authH.JWKS)

	// ── Debug endpoint (no auth required) ────────────────────────────────────
	r.POST("/test-case-insensitive", authH.TestCaseInsensitive)

	// ── Tenant routes ─────────────────────────────────────────────────────────
	r.POST("/tenants", authH.CreateTenant)
	r.POST("/tenants/sandbox", authH.CreateSandboxTenant)
	r.GET("/tenants/available", authH.TenantAvailable)
	r.GET("/tenants/current", tenantH.GetCurrent)
	r.PATCH("/tenants/current", tenantH.UpdateCurrent)
	r.GET("/tenants/resolve-by-host", tenantH.ResolveByHost)
	r.GET("/tenants/onboarding", tenantH.GetOnboarding)
	r.PATCH("/tenants/onboarding", tenantH.UpdateOnboarding)
	r.GET("/tenants/domains", tenantH.ListDomains)
	r.POST("/tenants/domains", tenantH.AddDomain)
	r.PATCH("/tenants/domains/:id", tenantH.UpdateDomain)
	r.DELETE("/tenants/domains/:id", tenantH.DeleteDomain)
	r.POST("/tenants/domains/:id/reverify", tenantH.ReverifyDomain)
	r.POST("/tenants/domains/:id/verify", tenantH.VerifyDomain)
	r.GET("/tenants/branches", branchH.List)
	r.GET("/tenants/branches/tree", branchH.Tree)
	r.POST("/tenants/branches", branchH.Create)
	r.PATCH("/tenants/branches/:id", branchH.Update)
	r.DELETE("/tenants/branches/:id", branchH.Delete)
	r.GET("/tenants/branches/:id/users", branchH.ListUsers)
	r.POST("/tenants/branches/:id/users", branchH.AssignUser)
	r.DELETE("/tenants/branches/:id/users/:userId", branchH.RemoveUser)
	r.GET("/tenants/branches/:id/subtree", branchH.Subtree)
	r.GET("/tenants/branches/:id/ancestors", branchH.Ancestors)
	r.GET("/tenants/branches/:id/effective-users", branchH.EffectiveUsers)
	r.GET("/branches", branchH.List)
	r.GET("/branches/tree", branchH.Tree)
	r.POST("/branches", branchH.Create)
	r.PATCH("/branches/:id", branchH.Update)
	r.DELETE("/branches/:id", branchH.Delete)
	r.GET("/branches/:id/users", branchH.ListUsers)
	r.POST("/branches/:id/users", branchH.AssignUser)
	r.DELETE("/branches/:id/users/:userId", branchH.RemoveUser)
	r.GET("/branches/:id/subtree", branchH.Subtree)
	r.GET("/branches/:id/ancestors", branchH.Ancestors)
	r.GET("/branches/:id/effective-users", branchH.EffectiveUsers)
	r.GET("/tenants/:slug", authH.GetTenant)

	// ── Auth routes ───────────────────────────────────────────────────────────
	r.POST("/register", authH.Register)
	r.POST("/login", authH.Login)
	r.GET("/refresh", authH.Refresh)
	r.POST("/refresh", authH.Refresh)
	r.GET("/verify", authH.Verify)
	r.DELETE("/logout", authH.Logout)
	r.POST("/forgot-password", authH.ForgotPassword)
	r.GET("/reset-password/validate", authH.ValidateResetToken)
	r.POST("/reset-password", authH.ResetPassword)
	r.POST("/change-password", authH.ChangePassword)
	r.POST("/change-expired-password", authH.ChangeExpiredPassword)
	r.POST("/resend-verification", authH.ResendVerification)
	r.POST("/verify-email", authH.VerifyEmail)
	r.GET("/password-strength", authH.PasswordStrength)
	r.POST("/lock-screen/set-pin", authH.SetLockScreenPin)
	r.POST("/lock-screen/verify-pin", authH.VerifyLockScreenPin)
	r.POST("/lock-screen/forgot-pin", authH.ForgotLockScreenPin)
	r.POST("/lock-screen/clear-pin", authH.ClearLockScreenPin)
	r.POST("/passwordless/request", passwordlessH.Request)
	r.POST("/passwordless/verify", passwordlessH.Verify)

	// ── SSO routes ────────────────────────────────────────────────────────────
	r.POST("/sso/configure", ssoH.Configure)
	r.GET("/sso/configure", ssoH.GetConfig)
	r.DELETE("/sso/configure", ssoH.DeleteConfig)
	r.GET("/sso/metadata", ssoH.Metadata)
	r.GET("/sso/login", ssoH.Login)
	r.POST("/sso/callback", ssoH.Callback)

	// ── OAuth2 social login (Google + Entra via generic OIDC) ─────────────────
	r.GET("/oauth/authorize", oauthH.Authorize)
	r.GET("/oauth/callback", oauthH.Callback)

	// ── User routes ───────────────────────────────────────────────────────────
	r.GET("/me", userH.Me)
	r.GET("/me/branches", branchH.MeBranches)
	r.GET("/users/:userId/context", userH.UserContext)
	r.PATCH("/users/:userId/role", userH.UpdateRole)
	r.GET("/users/me/preferences", userH.GetPreferences)
	r.PATCH("/users/me/preferences", userH.UpdatePreferences)
	r.PATCH("/users/me/language", userH.UpdateLanguage)

	// ── User module roles ─────────────────────────────────────────────────────
	r.GET("/users/module-roles", umrH.ListForTenant)
	r.GET("/users/:userId/module-roles", umrH.Get)
	r.PUT("/users/:userId/module-roles/:moduleId", umrH.Set)
	r.DELETE("/users/:userId/module-roles/:moduleId", umrH.Delete)

	// ── Session routes ────────────────────────────────────────────────────────
	r.GET("/sessions", userH.ListSessions)
	r.DELETE("/sessions/:id", userH.RevokeSession)
	r.POST("/sessions/revoke-others", userH.RevokeSessionOthers)

	// ── MFA routes ─────────────────────────────────────────────────────────────
	r.POST("/mfa/enroll", mfaH.Enroll)
	r.POST("/mfa/verify", mfaH.Verify)
	r.POST("/mfa/disable", mfaH.Disable)
	r.POST("/mfa/recovery-codes", mfaH.RegenerateRecoveryCodes)
	r.POST("/mfa/challenge", mfaH.Challenge)
	r.POST("/mfa/authenticate", mfaH.Authenticate)

	// ── Admin routes ───────────────────────────────────────────────────────────
	r.POST("/admin/users/:userId/revoke-sessions", userH.AdminRevokeUserSessions)
	r.POST("/admin/tenants/:tenantId/revoke-all-sessions", userH.AdminRevokeTenantSessions)

	// ── Custom roles (P1.2 1b) ─────────────────────────────────────────────────
	r.GET("/admin/roles", customRolesH.List)
	r.POST("/admin/roles", customRolesH.Create)
	r.PATCH("/admin/roles/:roleName", customRolesH.Update)
	r.DELETE("/admin/roles/:roleName", customRolesH.Delete)
	r.POST("/admin/roles/:roleName/assign", customRolesH.Assign)
	r.POST("/admin/roles/:roleName/unassign", customRolesH.Unassign)
	r.POST("/admin/roles/:roleName/inherit", customRolesH.Inherit)
	r.POST("/admin/role-hierarchy", customRolesH.SetSystemHierarchy)

	// ── Favorites ─────────────────────────────────────────────────────────────
	r.GET("/favorites", userH.ListFavorites)
	r.POST("/favorites", userH.AddFavorite)
	r.DELETE("/favorites/:itemId", userH.RemoveFavorite)

	// ── Security settings ─────────────────────────────────────────────────────
	r.GET("/security-settings", userH.GetSecuritySettings)
	r.PATCH("/security-settings", userH.UpdateSecuritySettings)

	// ── Invites ───────────────────────────────────────────────────────────────
	r.POST("/invites", inviteH.Create)
	r.GET("/invites", inviteH.List)
	r.DELETE("/invites/:id", inviteH.Delete)
	r.POST("/invites/accept", inviteH.Accept)

	// ── ABAC ──────────────────────────────────────────────────────────────────
	r.POST("/abac/evaluate", abacH.Evaluate)
	r.GET("/abac/policies", abacH.ListPolicies)
	r.POST("/abac/policies", abacH.CreatePolicy)
	r.PATCH("/abac/policies/:id", abacH.UpdatePolicy)
	r.DELETE("/abac/policies/:id", abacH.DeletePolicy)
	r.GET("/abac/user-attributes/:userId", abacH.ListUserAttributes)
	r.PUT("/abac/user-attributes/:userId/:key", abacH.SetUserAttribute)
	r.DELETE("/abac/user-attributes/:userId/:key", abacH.DeleteUserAttribute)

	// ── Permissions ───────────────────────────────────────────────────────────
	r.POST("/permissions/check", permH.Check)
	r.GET("/permissions/policies", permH.ListPolicies)
	r.POST("/permissions/policies", permH.CreatePolicy)
	r.PATCH("/permissions/policies/:id", permH.UpdatePolicy)
	r.DELETE("/permissions/policies/:id", permH.DeletePolicy)
	r.GET("/permission-policies", permH.ListPolicies)
	r.POST("/permission-policies", permH.CreatePolicy)
	r.PATCH("/permission-policies/:id", permH.UpdatePolicy)
	r.DELETE("/permission-policies/:id", permH.DeletePolicy)

	// ── Field Security (ADR-007) ─────────────────────────────────────────────
	r.POST("/field-security/evaluate", fieldSecH.EvaluateFieldAccess)
	r.GET("/field-security/policies", fieldSecH.ListPolicies)
	r.POST("/field-security/policies", fieldSecH.CreatePolicy)
	r.PATCH("/field-security/policies/:id", fieldSecH.UpdatePolicy)
	r.DELETE("/field-security/policies/:id", fieldSecH.DeletePolicy)

	// ── Audit ─────────────────────────────────────────────────────────────────
	r.GET("/audit", auditH.List)
	r.GET("/audit/verify", auditH.Verify)
	r.GET("/audit/export", auditH.Export)
	r.GET("/audit/merkle/proof", auditH.MerkleProof)
	r.GET("/audit/merkle/roots", auditH.MerkleRoots)
	r.GET("/audit/alerts", auditH.ListAlerts)
	r.POST("/audit/alerts/:id/acknowledge", auditH.AcknowledgeAlert)
	r.GET("/audit/s3-index", auditH.ListS3Index)
	r.POST("/internal/audit", auditH.WriteInternal)
	r.POST("/api/v1/auth/audit/internal", auditH.WriteInternal)
	r.POST("/api/v1/auth/internal/audit", auditH.WriteInternal)
	r.POST("/internal/audit/enforce-retention", auditH.EnforceRetention)
	r.POST("/internal/audit/run-alert-detection", auditH.RunAlertDetection)
	r.GET("/audit/legal-hold", auditH.ListLegalHolds)
	r.PUT("/audit/legal-hold", auditH.SetLegalHold)

	// ── Periodic alert detection ──────────────────────────────────────────────
	go audit.RunPeriodicAlertDetection(context.Background(), pool, 1*time.Minute)

	// ── Periodic audit retention enforcement ──────────────────────────────────
	// Tier-based retention (free=90d … enterprise=7y) runs daily; a run that is
	// still in progress when the next tick fires is skipped (single-flight).
	go audit.RunPeriodicRetention(context.Background(), pool, s3Store, 24*time.Hour)

	// ── Events ────────────────────────────────────────────────────────────────
	r.POST("/internal/events/publish", eventsH.Publish)
	r.GET("/internal/events", eventsH.List)
	r.GET("/internal/events/:id", eventsH.GetByID)

	// ── Dashboard ─────────────────────────────────────────────────────────────
	r.GET("/dashboard/layout", dashH.GetLayout)
	r.PUT("/dashboard/layout", dashH.PutLayout)

	// ── Billing ───────────────────────────────────────────────────────────────
	r.GET("/billing/plans", billingH.ListPlans)
	r.POST("/billing/setup-intent", billingH.SetupIntent)
	r.POST("/billing/create-subscription", billingH.CreateSubscription)
	r.GET("/billing/subscription", billingH.GetSubscription)
	r.POST("/billing/update-seats", billingH.UpdateSeats)
	r.POST("/billing/upgrade-plan", billingH.UpgradePlan)
	r.GET("/billing/invoices", billingH.ListInvoices)
	r.POST("/billing/update-payment-method", billingH.UpdatePaymentMethod)
	r.POST("/billing/cancel-subscription", billingH.CancelSubscription)
	r.POST("/billing/webhook", billingH.Webhook)

	// ── Temporary Grants ───────────────────────────────────────────────────────
	r.POST("/grants", tempGrantH.Create)
	r.GET("/grants", tempGrantH.List)
	r.GET("/grants/:id", tempGrantH.GetByID)
	r.DELETE("/grants/:id", tempGrantH.Revoke)
	r.POST("/grants/check", tempGrantH.Check)
	r.POST("/grants/cleanup", tempGrantH.CleanupExpired)

	// ── Cross-Branch Grants ──────────────────────────────────────────────────
	r.POST("/grants/cross-branch", crossBranchH.Create)
	r.GET("/grants/cross-branch", crossBranchH.List)
	r.GET("/grants/cross-branch/:id", crossBranchH.GetByID)
	r.DELETE("/grants/cross-branch/:id", crossBranchH.Revoke)
	r.POST("/grants/cross-branch/check", crossBranchH.Check)
	r.POST("/grants/cross-branch/effective", crossBranchH.EffectiveBranches)

	// ── Resource Sharing (ADR-010) ─────────────────────────────────────────────
	r.POST("/api/v1/branches/:branchID/share", shareH.Share)
	r.DELETE("/api/v1/branches/:branchID/share/:shareID", shareH.Revoke)
	r.GET("/api/v1/branches/:branchID/shared-to-me", shareH.ListSharedToBranch)
	r.GET("/api/v1/resources/shared", shareH.ListSharedResources)

	// ── Departments (ADR-010) ──────────────────────────────────────────────────
	r.GET("/api/v1/branches/:branchID/departments", deptH.List)
	r.GET("/api/v1/branches/:branchID/departments/:deptID", deptH.Get)
	r.POST("/api/v1/branches/:branchID/departments", deptH.Create)
	r.PATCH("/api/v1/branches/:branchID/departments/:deptID", deptH.Update)
	r.DELETE("/api/v1/branches/:branchID/departments/:deptID", deptH.Delete)
	r.GET("/api/v1/branches/:branchID/departments/:deptID/members", deptH.ListMembers)
	r.POST("/api/v1/branches/:branchID/departments/:deptID/members", deptH.AddMember)
	r.PATCH("/api/v1/branches/:branchID/departments/:deptID/members/:userID", deptH.UpdateMember)
	r.DELETE("/api/v1/branches/:branchID/departments/:deptID/members/:userID", deptH.RemoveMember)

	// ── Tenant Provisioning ──────────────────────────────────────────────────
	r.POST("/api/v1/tenants", func(c *gin.Context) {
		var req tenant.ProvisionRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(400, gin.H{"error": "Validation Error", "details": err.Error()})
			return
		}
		result, err := provisioner.ProvisionTenant(c.Request.Context(), req)
		if err != nil {
			log.Error().Err(err).Msg("provision tenant")
			c.JSON(500, gin.H{"error": err.Error()})
			return
		}
		c.JSON(201, result)
	})
	r.GET("/api/v1/tenants/resolve", func(c *gin.Context) {
		domain := c.Query("domain")
		if domain == "" {
			c.JSON(400, gin.H{"error": "domain query parameter required"})
			return
		}
		info, err := resolver.ResolveDomain(c.Request.Context(), domain)
		if err != nil {
			log.Error().Err(err).Str("domain", domain).Msg("resolve domain")
			c.JSON(500, gin.H{"error": "Internal server error"})
			return
		}
		if info == nil {
			c.JSON(404, gin.H{"error": "No tenant found for domain"})
			return
		}
		c.JSON(200, info)
	})
	r.GET("/api/v1/tenants/:id/backup", func(c *gin.Context) {
		tenantID := c.Param("id")
		c.Header("Content-Type", "application/json")
		c.Header("Content-Disposition", "attachment; filename=tenant-"+tenantID+".json")
		if err := backupSvc.BackupTenant(c.Request.Context(), tenantID, c.Writer); err != nil {
			log.Error().Err(err).Str("tenant_id", tenantID).Msg("backup tenant")
			c.JSON(500, gin.H{"error": "Backup failed"})
		}
	})
	r.POST("/api/v1/tenants/:id/backup", func(c *gin.Context) {
		tenantID := c.Param("id")
		if err := backupSvc.RestoreTenant(c.Request.Context(), tenantID, c.Request.Body); err != nil {
			log.Error().Err(err).Str("tenant_id", tenantID).Msg("restore tenant")
			c.JSON(500, gin.H{"error": "Restore failed: " + err.Error()})
			return
		}
		c.JSON(200, gin.H{"ok": true, "message": "Tenant restored from backup"})
	})

	// ── Impersonation ─────────────────────────────────────────────────────────
	r.POST("/api/v1/admin/impersonate/start", userH.ImpersonateStart)
	r.POST("/api/v1/admin/impersonate/stop", userH.ImpersonateStop)

	// ── Internal ──────────────────────────────────────────────────────────────
	r.GET("/internal/tenants/active", tenantH.ListActiveIDs)
	r.GET("/internal/tenants/:id", tenantH.InternalGetTenant)
	r.POST("/internal/tenants/provision", func(c *gin.Context) {
		var req tenant.ProvisionRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(400, gin.H{"error": "Validation Error", "details": err.Error()})
			return
		}
		result, err := provisioner.ProvisionTenant(c.Request.Context(), req)
		if err != nil {
			log.Error().Err(err).Msg("internal provision tenant")
			c.JSON(500, gin.H{"error": err.Error()})
			return
		}
		c.JSON(201, result)
	})
	r.POST("/internal/tenants/:id/deprovision", func(c *gin.Context) {
		tenantID := c.Param("id")
		if err := provisioner.DeprovisionTenant(c.Request.Context(), tenantID); err != nil {
			log.Error().Err(err).Str("tenant_id", tenantID).Msg("deprovision tenant")
			c.JSON(500, gin.H{"error": err.Error()})
			return
		}
		c.JSON(200, gin.H{"ok": true, "message": "Tenant deprovisioned"})
	})
	r.GET("/internal/tenants/:id/provision-status", func(c *gin.Context) {
		tenantID := c.Param("id")
		status, err := provisioner.GetProvisionStatus(c.Request.Context(), tenantID)
		if err != nil {
			c.JSON(500, gin.H{"error": "Internal server error"})
			return
		}
		if status == nil {
			c.JSON(404, gin.H{"error": "Tenant not found"})
			return
		}
		c.JSON(200, status)
	})

	// ── Internal HR→auth RBAC bridge (P3.6.5) ─────────────────────────────────
	// These are guarded by RequireInternalToken (x-internal-token header) and
	// read the effective tenant from x-tenant-id. people-svc calls them from
	// hire / role-change / transfer / terminate / delete workflows.
	r.POST("/internal/admin/users", userH.InternalCreateUser)
	r.DELETE("/internal/admin/users/:userId", userH.InternalDeleteUser)
	r.POST("/internal/admin/users/:userId/revoke-sessions", userH.InternalRevokeUserSessions)

	return r
}

// ── requestLogger ─────────────────────────────────────────────────────────────

func requestLogger() gin.HandlerFunc {
	return func(c *gin.Context) {
		start := time.Now()
		c.Next()
		log.Info().
			Str("method", c.Request.Method).
			Str("path", c.Request.URL.Path).
			Int("status", c.Writer.Status()).
			Dur("latency", time.Since(start)).
			Msg("request")
	}
}

// ── corsMiddleware ────────────────────────────────────────────────────────────

// parseTokenDuration parses JWT-style expiries ("15m", "1h", "7d", "30d") plus
// Go durations, mirroring token.parseDuration (which is package-private).
func parseTokenDuration(s string) (time.Duration, error) {
	if len(s) == 0 {
		return 0, fmt.Errorf("empty duration")
	}
	if s[len(s)-1] == 'd' {
		var days int
		if _, err := fmt.Sscanf(s[:len(s)-1], "%d", &days); err != nil {
			return 0, err
		}
		return time.Duration(days) * 24 * time.Hour, nil
	}
	return time.ParseDuration(s)
}

func corsMiddleware(cfg *config.Config) gin.HandlerFunc {
	return func(c *gin.Context) {
		origin := c.Request.Header.Get("Origin")
		if origin != "" {
			c.Header("Access-Control-Allow-Origin", origin)
			c.Header("Access-Control-Allow-Credentials", "true")
			c.Header("Access-Control-Allow-Headers", "Content-Type, Authorization, x-tenant-id, x-branch-id")
			c.Header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		}
		if c.Request.Method == http.MethodOptions {
			c.AbortWithStatus(204)
			return
		}
		c.Next()
	}
}
