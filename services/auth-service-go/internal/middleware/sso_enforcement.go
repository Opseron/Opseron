package middleware

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/token"
	"github.com/rs/zerolog/log"
)

var ssoSkipPaths = []string{
	"/auth/sso/",
	"/login",
	"/register",
	"/refresh",
	"/tenants",
}

// SSOEnforcement rejects non-SSO JWTs when the tenant has enforce_sso=true.
func SSOEnforcement(db *pgxpool.Pool, jwtSecret string) gin.HandlerFunc {
	return func(c *gin.Context) {
		path := c.FullPath()
		for _, skip := range ssoSkipPaths {
			if strings.HasPrefix(path, skip) || path == strings.TrimSuffix(skip, "/") {
				c.Next()
				return
			}
		}

		tenantID := c.GetHeader("x-tenant-id")
		if tenantID == "" {
			c.Next()
			return
		}

		var enforceSso bool
		err := db.QueryRow(c.Request.Context(),
			`SELECT enforce_sso FROM auth_sso_configs WHERE tenant_id = $1`, tenantID,
		).Scan(&enforceSso)
		if err != nil || !enforceSso {
			c.Next()
			return
		}

		// SSO is enforced — verify the JWT has sso:true claim
		authHeader := c.GetHeader("Authorization")
		if !strings.HasPrefix(authHeader, "Bearer ") {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "SSO_REQUIRED", "ssoLoginUrl": "/api/auth/sso/login"})
			return
		}

		rawToken := authHeader[7:]
		claims, err := token.VerifyAccess(rawToken, jwtSecret)
		if err != nil {
			log.Warn().Err(err).Msg("sso enforcement: invalid token")
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "SSO_REQUIRED", "ssoLoginUrl": "/api/auth/sso/login"})
			return
		}

		// The SSO claim is stored as an extra field — we check via raw parse
		if !claims.SSO {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "SSO_REQUIRED", "ssoLoginUrl": "/api/auth/sso/login"})
			return
		}

		c.Next()
	}
}
