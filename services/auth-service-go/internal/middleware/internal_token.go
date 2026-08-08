package middleware

import (
	"crypto/subtle"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
)

// RequireInternalToken guards every /internal/* route with the shared internal
// service token (P3.6.8). Cross-service callers (gateway, schedulers, audit
// fallbacks) must present `x-internal-token` matching INTERNAL_SERVICE_TOKEN.
//
// FAIL-CLOSED: when the token is not configured the request is denied (503) —
// an unconfigured internal endpoint never silently opens up. Public routes
// (paths without the "/internal" segment) pass straight through.
func RequireInternalToken(expected string) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !strings.Contains(c.Request.URL.Path, "/internal") {
			c.Next()
			return
		}
		if expected == "" {
			c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{
				"error":   "INTERNAL_SERVICE_TOKEN_NOT_CONFIGURED",
				"message": "Internal service auth is not configured",
			})
			return
		}
		provided := c.GetHeader("x-internal-token")
		if provided == "" ||
			len(provided) != len(expected) ||
			subtle.ConstantTimeCompare([]byte(provided), []byte(expected)) != 1 {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
				"error":   "FORBIDDEN",
				"message": "Invalid internal service token",
			})
			return
		}
		c.Next()
	}
}
