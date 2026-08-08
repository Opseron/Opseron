package middleware

import (
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

var readOnlyExempt = []string{
	"/billing/webhook",
	"/billing/update-payment-method",
	"/billing/create-subscription",
	"/billing/upgrade-plan",
	"/billing/cancel-subscription",
	"/login",
	"/refresh",
	"/logout",
}

// ReadOnlyMode blocks writes for tenants whose payment grace period has expired.
func ReadOnlyMode(db *pgxpool.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		method := strings.ToUpper(c.Request.Method)
		if method == http.MethodGet || method == http.MethodHead || method == http.MethodOptions {
			c.Next()
			return
		}

		path := c.FullPath()
		for _, exempt := range readOnlyExempt {
			if strings.HasPrefix(path, exempt) {
				c.Next()
				return
			}
		}

		tenantID := c.GetHeader("x-tenant-id")
		if tenantID == "" {
			c.Next()
			return
		}

		var gracePeriodEndsAt *time.Time
		err := db.QueryRow(c.Request.Context(),
			`SELECT grace_period_ends_at FROM auth_tenants WHERE id = $1`, tenantID,
		).Scan(&gracePeriodEndsAt)
		if err != nil {
			c.Next()
			return
		}

		if gracePeriodEndsAt != nil && gracePeriodEndsAt.Before(time.Now()) {
			c.AbortWithStatusJSON(http.StatusPaymentRequired, gin.H{
				"error":             "Account is in read-only mode due to an expired payment grace period.",
				"code":              "GRACE_PERIOD_EXPIRED",
				"gracePeriodEndsAt": gracePeriodEndsAt,
				"upgrade":           true,
			})
			return
		}

		c.Next()
	}
}
