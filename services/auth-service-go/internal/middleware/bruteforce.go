package middleware

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
	"github.com/rs/zerolog/log"
)

// ── StorageBackend interface ─────────────────────────────────────────────────

type StorageBackend interface {
	Increment(key string) (int, error)
	Reset(key string) error
	IsLocked(key string) (bool, time.Duration)
	// ApplyLockout records a lockout for key based on the current attempt count.
	// Implementations must set the lock so a subsequent IsLocked returns true
	// with the lockout duration.
	ApplyLockout(key string, attempts int)
	SetNotificationURL(url string)
	SetOnThreshold(fn func(identifier string, attempts int))
}

// ── Thresholds ────────────────────────────────────────────────────────────────

// lockoutDuration maps cumulative failure counts to lockout windows:
// 5 → 1m, 10 → 5m, 15 → 15m, 20+ → 1h.
func lockoutDuration(attempts int) time.Duration {
	switch {
	case attempts >= 20:
		return time.Hour
	case attempts >= 15:
		return 15 * time.Minute
	case attempts >= 10:
		return 5 * time.Minute
	case attempts >= 5:
		return time.Minute
	default:
		return 0
	}
}

// notificationThreshold is the failure count at which an admin notification
// is fired (in addition to the lockout itself).
const notificationThreshold = 20

// ── InMemoryStorage ────────────────────────────────────────────────────────────

type rateEntry struct {
	count       int
	firstSeen   time.Time
	lockedUntil time.Time
}

type InMemoryStorage struct {
	mu          sync.RWMutex
	entries     map[string]*rateEntry
	cleanup     time.Duration
	onThreshold func(identifier string, attempts int)
	notifURL    string
}

// NewBruteForceStore creates an in-memory brute-force store.
func NewBruteForceStore() *InMemoryStorage {
	return &InMemoryStorage{
		entries: make(map[string]*rateEntry),
		cleanup: 10 * time.Minute,
	}
}

func (s *InMemoryStorage) SetNotificationURL(url string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.notifURL = url
}

func (s *InMemoryStorage) SetOnThreshold(fn func(identifier string, attempts int)) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.onThreshold = fn
}

// Increment bumps the failure counter for key and applies the lockout
// escalation ladder (5/10/15/20 → 1m/5m/15m/1h). The lockout is computed from
// the counter, so exceeding a threshold immediately locks the identifier.
// When the notification threshold is crossed the admin callback fires exactly
// once per escalation (per key).
func (s *InMemoryStorage) Increment(key string) (int, error) {
	now := nowFunc()
	s.mu.Lock()
	defer s.mu.Unlock()

	e, ok := s.entries[key]
	if !ok {
		e = &rateEntry{firstSeen: now}
		s.entries[key] = e
	} else if now.After(e.lockedUntil) {
		// Lock window expired — restart the ladder for this key.
		e.count = 0
		e.lockedUntil = time.Time{}
	}
	e.count++

	dur := lockoutDuration(e.count)
	if dur > 0 && now.After(e.lockedUntil) {
		e.lockedUntil = now.Add(dur)
	}

	// Fire notification exactly when the counter crosses the threshold
	// (i.e. when a lockout at or above the threshold window is newly applied).
	if e.count == notificationThreshold || (e.count > notificationThreshold && e.count%notificationThreshold == 0) {
		identifier := key
		s.fireThreshold(identifier, e.count)
	}

	return e.count, nil
}

func (s *InMemoryStorage) fireThreshold(identifier string, attempts int) {
	notifURL := s.notifURL
	onThreshold := s.onThreshold
	if notifURL != "" {
		go fireThresholdNotification(notifURL, identifier, attempts)
	}
	if onThreshold != nil {
		go onThreshold(identifier, attempts)
	}
}

func (s *InMemoryStorage) Reset(key string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.entries, key)
	return nil
}

func (s *InMemoryStorage) IsLocked(key string) (bool, time.Duration) {
	now := nowFunc()
	s.mu.RLock()
	defer s.mu.RUnlock()

	e, ok := s.entries[key]
	if !ok || !now.Before(e.lockedUntil) {
		return false, 0
	}
	return true, e.lockedUntil.Sub(now)
}

// ApplyLockout records an explicit lockout (called by the middleware after a
// failed response). It never *reduces* an existing, longer lockout.
func (s *InMemoryStorage) ApplyLockout(key string, attempts int) {
	dur := lockoutDuration(attempts)
	if dur == 0 {
		return
	}
	now := nowFunc()
	s.mu.Lock()
	defer s.mu.Unlock()

	e, ok := s.entries[key]
	if !ok {
		e = &rateEntry{count: attempts, firstSeen: now}
		s.entries[key] = e
	}
	if e.count < attempts {
		e.count = attempts
	}
	if now.Before(e.lockedUntil) {
		return // longer lock already in place
	}
	e.lockedUntil = now.Add(dur)
	if e.count >= notificationThreshold {
		identifier := key
		s.fireThreshold(identifier, e.count)
	}
}

func (s *InMemoryStorage) Cleanup() {
	s.mu.Lock()
	defer s.mu.Unlock()

	cutoff := nowFunc().Add(-s.cleanup)
	for k, e := range s.entries {
		if e.firstSeen.Before(cutoff) && nowFunc().After(e.lockedUntil) {
			delete(s.entries, k)
		}
	}
}

// ── RedisStorage ───────────────────────────────────────────────────────────────

type RedisStorage struct {
	client      *redis.Client
	prefix      string
	mu          sync.RWMutex
	onThreshold func(identifier string, attempts int)
	notifURL    string
}

func NewRedisStorage(redisURL string) (*RedisStorage, error) {
	opts, err := redis.ParseURL(redisURL)
	if err != nil {
		return nil, fmt.Errorf("parse redis url: %w", err)
	}
	client := redis.NewClient(opts)
	if err := client.Ping(context.Background()).Err(); err != nil {
		return nil, fmt.Errorf("redis ping: %w", err)
	}
	return &RedisStorage{
		client: client,
		prefix: "bf:",
	}, nil
}

func (r *RedisStorage) SetNotificationURL(url string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.notifURL = url
}

func (r *RedisStorage) SetOnThreshold(fn func(identifier string, attempts int)) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.onThreshold = fn
}

func (r *RedisStorage) Increment(key string) (int, error) {
	ctx := context.Background()
	fullKey := r.prefix + key
	count, err := r.client.Incr(ctx, fullKey).Result()
	if err != nil {
		return 0, err
	}
	if count == 1 {
		r.client.Expire(ctx, fullKey, 24*time.Hour)
	}
	return int(count), nil
}

func (r *RedisStorage) Reset(key string) error {
	ctx := context.Background()
	fullKey := r.prefix + key
	return r.client.Del(ctx, fullKey, fullKey+":lock").Err()
}

func (r *RedisStorage) IsLocked(key string) (bool, time.Duration) {
	ctx := context.Background()
	fullKey := r.prefix + key + ":lock"
	ttl, err := r.client.TTL(ctx, fullKey).Result()
	if err != nil || ttl <= 0 {
		return false, 0
	}
	return true, ttl
}

// ApplyLockout records a lock key with the escalation-ladder duration and
// fires the admin notification when the notification threshold is crossed.
func (r *RedisStorage) ApplyLockout(key string, attempts int) {
	dur := lockoutDuration(attempts)
	if dur == 0 {
		return
	}
	ctx := context.Background()
	lockKey := r.prefix + key + ":lock"
	// Only extend, never shorten an existing lock.
	ttl, _ := r.client.TTL(ctx, lockKey).Result()
	if ttl > dur {
		return
	}
	r.client.Set(ctx, lockKey, "1", dur)

	if attempts >= notificationThreshold {
		notifURL := r.notifURL
		onThreshold := r.onThreshold
		if notifURL != "" {
			go fireThresholdNotification(notifURL, key, attempts)
		}
		if onThreshold != nil {
			go onThreshold(key, attempts)
		}
	}
}

// ── Factory ────────────────────────────────────────────────────────────────────

// NewStorage returns the appropriate storage backend.
// If redisURL is non-empty, returns a RedisStorage; otherwise InMemoryStorage.
func NewStorage(redisURL string) StorageBackend {
	if redisURL != "" {
		rs, err := NewRedisStorage(redisURL)
		if err != nil {
			log.Warn().Err(err).Msg("failed to connect to Redis, falling back to in-memory storage")
			return NewBruteForceStore()
		}
		log.Info().Msg("brute-force protection using Redis backend")
		return rs
	}
	log.Info().Msg("brute-force protection using in-memory backend")
	return NewBruteForceStore()
}

// ── Threshold notification ─────────────────────────────────────────────────────

func fireThresholdNotification(notifURL, identifier string, attempts int) {
	payload := map[string]interface{}{
		"type":    "brute_force_threshold",
		"message": fmt.Sprintf("Brute force threshold reached: %d attempts for %s", attempts, identifier),
		"details": map[string]interface{}{
			"identifier": identifier,
			"attempts":   attempts,
			"threshold":  fmt.Sprintf("%d", notificationThreshold),
		},
	}
	body, _ := json.Marshal(payload)
	req, err := http.NewRequestWithContext(context.Background(),
		http.MethodPost, notifURL+"/emit", bytes.NewReader(body))
	if err != nil {
		log.Warn().Err(err).Msg("bruteforce: failed to build threshold notification")
		return
	}
	req.Header.Set("Content-Type", "application/json")
	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		log.Warn().Err(err).Msg("bruteforce: failed to send threshold notification")
		return
	}
	resp.Body.Close()
}

// ── Helpers ────────────────────────────────────────────────────────────────────

var nowFunc = time.Now

// ── Gin middleware ────────────────────────────────────────────────────────────

// BruteForcePaths are the routes the middleware rate-limits.
// Per-account keys apply where the body carries an email+tenantSlug;
// every route also gets a per-IP key.
var BruteForcePaths = []string{
	"/login",
	"/register",
	"/forgot-password",
	"/mfa/challenge",
	"/mfa/authenticate",
	"/sso/callback",
	"/passwordless/request",
	"/passwordless/verify",
}

// AuditSink receives lockout events (identifier, IP, attempt count) so the
// caller can write LOGIN_BLOCKED audit records. May be nil.
type AuditSink func(identifier, ip string, attempts int)

// BruteForce returns a Gin middleware that rate-limits the configured
// endpoints per (email+tenantSlug) and per IP address. Lockouts apply to both
// storage backends, and admin notifications + audit events fire when the
// notification threshold is crossed.
func BruteForce(store StorageBackend, auditSink AuditSink) gin.HandlerFunc {
	return func(c *gin.Context) {
		path := c.FullPath()
		if !isBruteForcePath(path) {
			c.Next()
			return
		}

		bodyBytes, err := io.ReadAll(c.Request.Body)
		if err != nil {
			c.Next()
			return
		}
		c.Request.Body = io.NopCloser(bytes.NewBuffer(bodyBytes))

		// Generic body parse — endpoints expose different shapes, so only
		// use fields that are actually present.
		var body map[string]interface{}
		_ = json.Unmarshal(bodyBytes, &body)

		ip := clientIPBf(c)
		identifier := ""

		if email, ok := body["email"].(string); ok && email != "" {
			if slug, ok := body["tenantSlug"].(string); ok && slug != "" {
				identifier = strings.ToLower(email + ":" + slug)
			}
		}

		// Check lock state (per-account first, then per-IP).
		if identifier != "" {
			if locked, retryIn := store.IsLocked(identifier); locked {
				abortTooMany(c, retryIn)
				return
			}
		}
		if locked, retryIn := store.IsLocked("ip:" + ip); locked {
			abortTooMany(c, retryIn)
			return
		}

		// Increment counters before processing.
		identifierCount := 0
		if identifier != "" {
			identifierCount, _ = store.Increment(identifier)
		}
		ipCount, _ := store.Increment("ip:" + ip)

		c.Next()

		status := c.Writer.Status()
		if status == http.StatusOK {
			// Success resets the ladder for this identifier and IP.
			if identifier != "" {
				_ = store.Reset(identifier)
			}
			_ = store.Reset("ip:" + ip)
			return
		}

		if status == http.StatusUnauthorized || status == http.StatusForbidden ||
			status == http.StatusTooManyRequests || status == http.StatusUnprocessableEntity {
			// Apply lockout on both backends when the ladder says so.
			if identifier != "" {
				store.ApplyLockout(identifier, identifierCount)
				if auditSink != nil {
					if _, retryIn := store.IsLocked(identifier); retryIn > 0 {
						auditSink(identifier, ip, identifierCount)
					}
				}
			}
			store.ApplyLockout("ip:"+ip, ipCount)
			if auditSink != nil {
				if _, retryIn := store.IsLocked("ip:" + ip); retryIn > 0 {
					auditSink("ip:"+ip, ip, ipCount)
				}
			}
		}
	}
}

func isBruteForcePath(path string) bool {
	for _, p := range BruteForcePaths {
		if path == p {
			return true
		}
	}
	return false
}

func abortTooMany(c *gin.Context, retryIn time.Duration) {
	retryMin := int(retryIn.Minutes())
	if retryMin < 1 {
		retryMin = 1
	}
	c.JSON(http.StatusTooManyRequests, gin.H{
		"error":             "Too many failed login attempts. Try again later.",
		"retryAfterMinutes": retryMin,
	})
	c.Abort()
}

func clientIPBf(c *gin.Context) string {
	if fwd := c.GetHeader("x-forwarded-for"); fwd != "" {
		parts := strings.SplitN(fwd, ",", 2)
		ip := strings.TrimSpace(parts[0])
		if net.ParseIP(ip) != nil {
			return ip
		}
	}
	return c.ClientIP()
}
