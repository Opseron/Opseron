package middleware

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/audit"
	"github.com/rs/zerolog/log"
)

// AuditEntry is the canonical audit row model. It now lives in the audit
// package so the content-hash computation has exactly ONE implementation;
// this alias keeps existing call sites source-compatible.
type AuditEntry = audit.AuditEntry

// ComputeAuditHash delegates to the canonical implementation in internal/audit.
func ComputeAuditHash(e AuditEntry) string {
	return audit.ComputeAuditHash(e)
}

// loginPathSuffixes are registered login routes. The generic middleware
// cannot attribute a user_id to these (the session does not exist yet), so it
// resolves identity from the request body after authentication completes.
var loginPathSuffixes = []string{"/login", "/auth/login", "/api/v1/auth/login"}

func AuditLog(db *pgxpool.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		method := strings.ToUpper(c.Request.Method)
		if method == http.MethodGet || method == http.MethodHead || method == http.MethodOptions {
			c.Next()
			return
		}

		// Capture the login body BEFORE the handler consumes it, so we can
		// attribute identity to LOGIN_SUCCESS / LOGIN_FAILED events. The body
		// is restored for the handler.
		loginEmail, loginTenantSlug := "", ""
		if isLoginPath(c) {
			if raw, err := io.ReadAll(c.Request.Body); err == nil {
				c.Request.Body = io.NopCloser(bytes.NewReader(raw))
				var b struct {
					Email      string `json:"email"`
					TenantSlug string `json:"tenantSlug"`
				}
				if json.Unmarshal(raw, &b) == nil {
					loginEmail = b.Email
					loginTenantSlug = b.TenantSlug
				}
			}
		}

		var rawBody []byte
		if method == "PATCH" || method == "PUT" {
			if b, err := io.ReadAll(c.Request.Body); err == nil {
				c.Request.Body = io.NopCloser(bytes.NewReader(b))
				rawBody = b
			}
		}

		c.Next()

		status := c.Writer.Status()
		outcome := "success"
		severity := "info"
		if status >= 500 {
			outcome = "failure"
			severity = "critical"
		} else if status >= 400 {
			outcome = "failure"
			severity = "warning"
		}

		userID := c.GetHeader("x-user-id")
		tenantID := c.GetHeader("x-tenant-id")
		sessionID := c.GetHeader("x-session-id")
		action := method + " " + c.FullPath()
		resource := deriveResource(c.FullPath())
		resourceID := deriveResourceID(c)
		ip := clientIP(c)
		userAgent := c.Request.UserAgent()
		serviceName := "auth-service"

		// Login routes: resolve identity post-auth and emit LOGIN_SUCCESS /
		// LOGIN_FAILED with severity; the generic row is skipped to avoid
		// double-logging the same request.
		if isLoginPath(c) {
			logLoginEvent(c, db, audit.AuditEvent{
				TenantID:     tenantID,
				UserID:       nil,
				SessionID:    sessionID,
				Action:       loginAction(status),
				Category:     "AUTH",
				Outcome:      outcome,
				Severity:     loginSeverity(status),
				IP:           ip,
				UserAgent:    userAgent,
				ResourceType: resource,
				ResourceID:   resourceID,
				ServiceName:  serviceName,
				Version:      "1.0",
			}, loginEmail, loginTenantSlug)
			return
		}

		var changes []map[string]any
		if c.Request.Method == "PATCH" || c.Request.Method == "PUT" {
			var body map[string]any
			if rawBody != nil && json.Unmarshal(rawBody, &body) == nil {
				for k, v := range body {
					changes = append(changes, map[string]any{"field": k, "newValue": v})
				}
			}
		}

		event := audit.AuditEvent{
			TenantID:     tenantID,
			UserID:       strPtr(userID),
			SessionID:    sessionID,
			Action:       action,
			Category:     guessCategory(resource),
			Outcome:      outcome,
			Severity:     severity,
			IP:           ip,
			UserAgent:    userAgent,
			ResourceType: resource,
			ResourceID:   resourceID,
			ServiceName:  serviceName,
			Version:      "1.0",
			Changes:      changes,
		}

		go func() {
			ctx := context.Background()
			if err := audit.WriteEvent(ctx, db, event); err != nil {
				log.Error().Err(err).Msg("audit log write failed")
			}
		}()
	}
}

// logLoginEvent resolves the user id from (email, tenantSlug) AFTER
// authentication completed and writes the login audit row through the
// canonical WriteEvent path. On failure the lookup is best-effort — the event
// is still written with the email as metadata when identity cannot be resolved.
func logLoginEvent(c *gin.Context, db *pgxpool.Pool, ev audit.AuditEvent, email, tenantSlug string) {
	ctx := c.Request.Context()

	tenantID := ev.TenantID
	if email != "" {
		var uid, tid string
		err := db.QueryRow(ctx,
			`SELECT u.id, u.tenant_id
			   FROM auth_users u
			   JOIN auth_tenants t ON t.id = u.tenant_id
			  WHERE lower(u.email) = lower($1)
			    AND ($2 = '' OR lower(t.slug) = lower($2))
			    AND u.is_active = true
			  ORDER BY (lower(t.slug) = lower($2)) DESC
			  LIMIT 1`,
			email, tenantSlug,
		).Scan(&uid, &tid)
		if err == nil {
			ev.UserID = &uid
			if tenantID == "" {
				tenantID = tid
			}
		} else if tenantID == "" && tenantSlug != "" {
			var tid string
			if err := db.QueryRow(ctx,
				`SELECT id FROM auth_tenants WHERE lower(slug) = lower($1)`, tenantSlug,
			).Scan(&tid); err == nil {
				tenantID = tid
			}
		}
	}
	ev.TenantID = tenantID
	ev.Metadata = map[string]any{}
	if email != "" {
		ev.Metadata["email"] = email
	}

	go func() {
		if err := audit.WriteEvent(context.Background(), db, ev); err != nil {
			log.Error().Err(err).Str("action", ev.Action).Msg("login audit write failed")
		}
	}()
}

func isLoginPath(c *gin.Context) bool {
	path := c.FullPath()
	if path == "" {
		path = c.Request.URL.Path
	}
	for _, s := range loginPathSuffixes {
		if strings.HasSuffix(path, s) && c.Request.Method == http.MethodPost {
			return true
		}
	}
	return false
}

func loginAction(status int) string {
	if status >= 400 {
		return "LOGIN_FAILED"
	}
	return "LOGIN_SUCCESS"
}

func loginSeverity(status int) string {
	if status >= 400 {
		return "warning"
	}
	return "info"
}

func strPtr(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func deriveResource(path string) string {
	path = strings.TrimPrefix(path, "/")
	parts := strings.SplitN(path, "/", 2)
	if len(parts) == 0 || parts[0] == "" {
		return "unknown"
	}
	return parts[0]
}

func deriveResourceID(c *gin.Context) string {
	for _, name := range []string{"id", "userId", "slug", "itemId"} {
		if v := c.Param(name); v != "" {
			return strings.TrimPrefix(v, "/")
		}
	}
	return ""
}

func clientIP(c *gin.Context) string {
	if fwd := c.GetHeader("x-forwarded-for"); fwd != "" {
		return strings.TrimSpace(strings.SplitN(fwd, ",", 2)[0])
	}
	return c.ClientIP()
}

func guessCategory(resource string) string {
	switch resource {
	case "login", "register", "logout", "refresh", "sso", "mfa", "sessions":
		return "AUTH"
	case "tenants", "branches":
		return "ADMIN"
	case "users", "invites", "favorites":
		return "HR"
	case "audit", "internal":
		return "PLATFORM"
	case "billing":
		return "FINANCE"
	case "abac", "permissions", "grants":
		return "SECURITY"
	case "dashboard":
		return "OPERATIONS"
	default:
		return "PLATFORM"
	}
}
