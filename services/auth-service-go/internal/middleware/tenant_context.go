package middleware

import (
	"context"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/rs/zerolog/log"
)

// TenantContext sets the PostgreSQL session GUC `app.tenant_id` to the value
// of the x-tenant-id header so that Row-Level Security policies automatically
// filter queries to the correct tenant.
//
// The GUC is scoped to the transaction/session via the `true` (local) flag in
// set_config, and is reset to a null UUID when the request completes so that
// pooled connections do not retain tenant context.
//
// Usage:
//
//	r := gin.New()
//	r.Use(middleware.TenantContext(dbPool))
func TenantContext(db *pgxpool.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		tenantID := c.GetHeader("x-tenant-id")
		if tenantID == "" {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error": "Missing tenant identifier",
				"code":  "TENANT_REQUIRED",
			})
			return
		}

		tenantID = strings.TrimSpace(tenantID)

		_, err := db.Exec(c.Request.Context(),
			`SELECT set_config('app.tenant_id', $1, true)`, tenantID,
		)
		if err != nil {
			log.Error().Err(err).Str("tenant_id", tenantID).
				Msg("failed to set app.tenant_id GUC")
			c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{
				"error": "Failed to configure tenant context",
				"code":  "TENANT_CONTEXT_ERROR",
			})
			return
		}

		c.Next()

		// Reset the GUC when the request finishes so the connection is clean
		// for the next request (pgxpool reuses connections).
		_, _ = db.Exec(c.Request.Context(),
			`SELECT set_config('app.tenant_id', '00000000-0000-0000-0000-000000000000', true)`,
		)
	}
}

// TenantContextOptional is identical to TenantContext but does not abort the
// request when x-tenant-id is missing. Instead it sets the GUC to the null UUID
// so RLS policies naturally return empty sets for unscoped requests.
//
// Use this for endpoints that serve both tenant-scoped and non-tenant traffic.
func TenantContextOptional(db *pgxpool.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		tenantID := c.GetHeader("x-tenant-id")
		tenantID = strings.TrimSpace(tenantID)

		if tenantID == "" {
			tenantID = "00000000-0000-0000-0000-000000000000"
		}

		_, err := db.Exec(c.Request.Context(),
			`SELECT set_config('app.tenant_id', $1, true)`, tenantID,
		)
		if err != nil {
			log.Error().Err(err).Str("tenant_id", tenantID).
				Msg("failed to set app.tenant_id GUC (optional)")
		}

		c.Next()

		_, _ = db.Exec(c.Request.Context(),
			`SELECT set_config('app.tenant_id', '00000000-0000-0000-0000-000000000000', true)`,
		)
	}
}

// ResetTenantContext resets the tenant GUC to the null UUID.
// Useful when manually managing context outside of middleware.
func ResetTenantContext(db *pgxpool.Pool) {
	_, err := db.Exec(context.Background(),
		`SELECT set_config('app.tenant_id', '00000000-0000-0000-0000-000000000000', true)`,
	)
	if err != nil {
		log.Error().Err(err).Msg("failed to reset app.tenant_id GUC")
	}
}
