package config

import (
	"errors"
	"os"
	"strconv"
	"strings"
)

// Config holds all runtime configuration loaded from environment variables.
type Config struct {
	Port              string
	DatabaseURL       string
	JWTSecret         string
	JWTExpiresIn      string
	JWTSigningMethod  string // "HS256" (default), "RS256", or "HYBRID" (RS256 sign + both verify)
	JWTPublicKey      string // base64-encoded PEM, auto-generated if empty (RS256 only)
	JWTPrivateKey     string // base64-encoded PEM, auto-generated if empty (RS256 only)
	JWTKeysDir        string // directory to persist auto-generated RSA keys (RS256 only)
	JWTKeyRotation    string // RS256 signing-key rotation interval (default "24h")
	JWTIssuer         string
	JWTAudience       string
	JWTSkewSeconds    int
	CookieDomain      string
	NodeEnv           string
	FrontendURL       string
	NotificationURL   string
	UserServiceURL    string
	StripeSecretKey   string
	RedisURL          string
	MFAIssuer         string
	RefreshExpireDays int
	KafkaBrokers      []string
	KafkaGroupID      string
	AuditStoreMode    string
	S3Bucket          string
	S3Region          string
	S3Endpoint        string
	S3AccessKey       string
	S3SecretKey       string

	// ── P1 security remediation settings ────────────────────────────────────
	IPAllowlistEnforce     bool   // enforce tenant ip_whitelist at login (default true)
	EmailVerificationReq   bool   // global default for require_email_verification (default false)
	IdleTimeoutMinutes    int    // idle session timeout for refresh tokens (default 720 = 12h)
	SessionTimeoutMinutes  int    // absolute session timeout for refresh tokens (default 20160 = 14d)
	PasswordExpiryDays     int    // password must be changed after this many days (default 90)
	StateSecret            string // HMAC secret for OIDC/OAuth state; defaults to JWTSecret
	OAuthGoogleClientID    string
	OAuthGoogleSecret      string
	OAuthEntraClientID     string
	OAuthEntraSecret       string
	OAuthEntraTenant       string // Entra tenant ID or "common"/"organizations"; derives issuer
	OAuthEntraIssuer       string // explicit Entra issuer override
	OAuthOIDCDiscoveryURL  string // generic OIDC provider discovery URL
	OAuthOIDCClientID      string
	OAuthOIDCSecret        string
	OAuthProviderAllowlist string // comma-separated: google,entra,oidc
	InternalServiceToken   string // shared secret for /internal/* service-to-service calls (P3.6.8)
}

func Load() (*Config, error) {
	jwtSecret := os.Getenv("JWT_SECRET")
	if jwtSecret == "" {
		return nil, errors.New("JWT_SECRET env var is required")
	}

	dbURL := os.Getenv("AUTH_DATABASE_URL")
	if dbURL == "" {
		dbURL = os.Getenv("DATABASE_URL")
	}
	if dbURL == "" {
		return nil, errors.New("AUTH_DATABASE_URL (or DATABASE_URL) env var is required")
	}

	// Apply DB_SSL_MODE if no sslmode is present in the connection string
	if !strings.Contains(dbURL, "sslmode=") {
		sslMode := os.Getenv("DB_SSL_MODE")
		if sslMode == "" {
			sslMode = "disable"
			if os.Getenv("NODE_ENV") == "production" {
				sslMode = "verify-full"
			}
		}
		sep := "?"
		if strings.Contains(dbURL, "?") {
			sep = "&"
		}
		dbURL = dbURL + sep + "sslmode=" + sslMode
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = "3001"
	}

	jwtExpires := os.Getenv("JWT_EXPIRES_IN")
	if jwtExpires == "" {
		jwtExpires = "15m"
	}

	jwtIssuer := os.Getenv("JWT_ISSUER")
	if jwtIssuer == "" {
		jwtIssuer = "opseron-auth"
	}

	jwtAudience := os.Getenv("JWT_AUDIENCE")
	if jwtAudience == "" {
		jwtAudience = "opseron-api"
	}

	skewSeconds := 30
	if v := os.Getenv("JWT_CLOCK_SKEW_SECONDS"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n >= 0 {
			skewSeconds = n
		}
	}

	frontendURL := os.Getenv("FRONTEND_URL")
	if frontendURL == "" {
		frontendURL = "http://localhost:5173"
	}

	notifURL := os.Getenv("NOTIFICATION_SERVICE_URL")
	if notifURL == "" {
		notifURL = "http://notification-service:3011"
	}

	userSvcURL := os.Getenv("USER_SERVICE_URL")
	if userSvcURL == "" {
		userSvcURL = "http://user-service:3002"
	}

	signingMethod := os.Getenv("JWT_SIGNING_METHOD")
	if signingMethod == "" {
		// Default is HS256 so tokens verify against the api-gateway's shared
		// JWT_SECRET (HMAC). RS256 remains fully supported when explicitly
		// configured via JWT_SIGNING_METHOD=RS256 + JWT_PRIVATE_KEY/JWT_PUBLIC_KEY
		// or JWT_KEYS_DIR.
		signingMethod = "HS256"
	}

	mfaIssuer := os.Getenv("MFA_ISSUER")
	if mfaIssuer == "" {
		mfaIssuer = "Opseron"
	}

	kafkaBrokers := os.Getenv("KAFKA_BROKERS")
	brokers := []string{"localhost:9092"}
	if kafkaBrokers != "" {
		brokers = strings.Split(kafkaBrokers, ",")
	}

	auditStoreMode := os.Getenv("AUDIT_STORE")
	if auditStoreMode == "" {
		auditStoreMode = "postgres"
	}

	ipAllowlistEnforce := true
	if v := os.Getenv("IP_ALLOWLIST_ENFORCE"); v != "" {
		ipAllowlistEnforce = !(v == "false" || v == "0")
	}

	emailVerificationReq := false
	if v := os.Getenv("EMAIL_VERIFICATION_REQUIRED"); v != "" {
		emailVerificationReq = v == "true" || v == "1"
	}

	idleTimeout := 720
	if v := os.Getenv("IDLE_TIMEOUT_MINUTES"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			idleTimeout = n
		}
	}

	sessionTimeout := 20160
	if v := os.Getenv("SESSION_TIMEOUT_MINUTES"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			sessionTimeout = n
		}
	}

	passwordExpiryDays := 90
	if v := os.Getenv("PASSWORD_EXPIRY_DAYS"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			passwordExpiryDays = n
		}
	}

	keyRotation := os.Getenv("JWT_KEY_ROTATION")
	if keyRotation == "" {
		keyRotation = "24h"
	}

	stateSecret := os.Getenv("OAUTH_STATE_SECRET")
	if stateSecret == "" {
		stateSecret = jwtSecret
	}

	return &Config{
		Port:                port,
		DatabaseURL:         dbURL,
		JWTSecret:           jwtSecret,
		JWTExpiresIn:        jwtExpires,
		JWTSigningMethod:    signingMethod,
		JWTPublicKey:        os.Getenv("JWT_PUBLIC_KEY"),
		JWTPrivateKey:       os.Getenv("JWT_PRIVATE_KEY"),
		JWTKeysDir:          os.Getenv("JWT_KEYS_DIR"),
		JWTKeyRotation:      keyRotation,
		JWTIssuer:           jwtIssuer,
		JWTAudience:         jwtAudience,
		JWTSkewSeconds:      skewSeconds,
		CookieDomain:        os.Getenv("COOKIE_DOMAIN"),
		NodeEnv:             os.Getenv("NODE_ENV"),
		FrontendURL:         frontendURL,
		NotificationURL:     notifURL,
		UserServiceURL:      userSvcURL,
		StripeSecretKey:     os.Getenv("STRIPE_SECRET_KEY"),
		RedisURL:            os.Getenv("REDIS_URL"),
		MFAIssuer:           mfaIssuer,
		RefreshExpireDays:   30,
		KafkaBrokers:        brokers,
		KafkaGroupID:        os.Getenv("KAFKA_GROUP_ID"),
		AuditStoreMode:      auditStoreMode,
		S3Bucket:            os.Getenv("S3_AUDIT_BUCKET"),
		S3Region:            os.Getenv("S3_REGION"),
		S3Endpoint:          os.Getenv("S3_ENDPOINT"),
		S3AccessKey:         os.Getenv("S3_ACCESS_KEY"),
		S3SecretKey:         os.Getenv("S3_SECRET_KEY"),
		IPAllowlistEnforce:  ipAllowlistEnforce,
		EmailVerificationReq: emailVerificationReq,
		IdleTimeoutMinutes:  idleTimeout,
		SessionTimeoutMinutes: sessionTimeout,
		PasswordExpiryDays:  passwordExpiryDays,
		StateSecret:         stateSecret,
		OAuthGoogleClientID: os.Getenv("OAUTH_GOOGLE_CLIENT_ID"),
		OAuthGoogleSecret:   os.Getenv("OAUTH_GOOGLE_CLIENT_SECRET"),
		OAuthEntraClientID:  os.Getenv("OAUTH_ENTRA_CLIENT_ID"),
		OAuthEntraSecret:    os.Getenv("OAUTH_ENTRA_CLIENT_SECRET"),
		OAuthEntraTenant:    os.Getenv("OAUTH_ENTRA_TENANT"),
		OAuthEntraIssuer:    os.Getenv("OAUTH_ENTRA_ISSUER"),
		OAuthOIDCDiscoveryURL: os.Getenv("OAUTH_OIDC_DISCOVERY_URL"),
		OAuthOIDCClientID:   os.Getenv("OAUTH_OIDC_CLIENT_ID"),
		OAuthOIDCSecret:     os.Getenv("OAUTH_OIDC_CLIENT_SECRET"),
		OAuthProviderAllowlist: os.Getenv("OAUTH_PROVIDER_ALLOWLIST"),
		InternalServiceToken: os.Getenv("INTERNAL_SERVICE_TOKEN"),
	}, nil
}

func (c *Config) IsProduction() bool {
	return c.NodeEnv == "production"
}
