package middleware

import (
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/rs/zerolog/log"
)

// planLimits maps planId → requests per minute (0 = unlimited).
var planRateLimits = map[string]int{
	"starter":    1000,
	"growth":     5000,
	"enterprise": 0,
}

type rateBucket struct {
	mu         sync.Mutex
	timestamps []int64
}

var (
	rateMu      sync.Mutex
	rateBuckets = map[string]*rateBucket{}
)

func getBucket(tenantID string) *rateBucket {
	rateMu.Lock()
	defer rateMu.Unlock()
	b, ok := rateBuckets[tenantID]
	if !ok {
		b = &rateBucket{}
		rateBuckets[tenantID] = b
	}
	return b
}

func isRateLimited(tenantID string, limitPerMin int) bool {
	if limitPerMin == 0 {
		return false
	}
	now := time.Now().UnixMilli()
	windowStart := now - 60_000

	b := getBucket(tenantID)
	b.mu.Lock()
	defer b.mu.Unlock()

	// Evict old timestamps
	filtered := b.timestamps[:0]
	for _, ts := range b.timestamps {
		if ts > windowStart {
			filtered = append(filtered, ts)
		}
	}
	b.timestamps = filtered

	if len(b.timestamps) >= limitPerMin {
		return true
	}
	b.timestamps = append(b.timestamps, now)
	return false
}

// PlanLimits enforces per-tenant API rate limits and seat limits.
func PlanLimits(db *pgxpool.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		tenantID := c.GetHeader("x-tenant-id")
		if tenantID == "" {
			c.Next()
			return
		}

		var planID string
		err := db.QueryRow(c.Request.Context(),
			`SELECT COALESCE(plan_id,'') FROM auth_tenants WHERE id = $1`, tenantID,
		).Scan(&planID)
		if err != nil || planID == "" {
			c.Next()
			return
		}

		// Rate limit check
		limit, known := planRateLimits[planID]
		if known && limit > 0 && isRateLimited(tenantID, limit) {
			c.Header("Retry-After", "60")
			c.AbortWithStatusJSON(http.StatusTooManyRequests, gin.H{"error": "Rate limit exceeded", "retryAfter": 60})
			return
		}

		// Seat limit check on user/invite creation
		if isUserCreationRoute(c) {
			var maxSeats int
			switch planID {
			case "starter":
				maxSeats = 5
			case "growth":
				maxSeats = 50
			default:
				maxSeats = 0 // unlimited
			}

			if maxSeats > 0 {
				var activeUsers int
				if err := db.QueryRow(c.Request.Context(),
					`SELECT COUNT(*) FROM auth_users WHERE tenant_id = $1 AND is_active = true`, tenantID,
				).Scan(&activeUsers); err != nil {
					log.Error().Err(err).Msg("plan limits: count users")
					c.Next()
					return
				}
				if activeUsers >= maxSeats {
					c.AbortWithStatusJSON(http.StatusPaymentRequired, gin.H{
						"error": "User limit reached", "limit": maxSeats, "upgrade": true,
					})
					return
				}
			}
		}

		c.Next()
	}
}

func isUserCreationRoute(c *gin.Context) bool {
	if strings.ToUpper(c.Request.Method) != http.MethodPost {
		return false
	}
	p := strings.ToLower(c.FullPath())
	return p == "/invites" || p == "/users" ||
		strings.HasSuffix(p, "/invites") || strings.HasSuffix(p, "/users")
}
