package models

import "time"

// ── Tenant ────────────────────────────────────────────────────────────────────

type Tenant struct {
	ID                 string
	Name               string
	Slug               string
	Tier               string
	MaxUsers           *int
	MaxStorageBytes    *int64
	MaxAutomations     *int
	StorageUsedBytes   int64
	IsActive           bool
	Timezone           string
	Currency           string
	Website            *string
	Phone              *string
	Address            *string
	LogoURL            *string
	BrandColors        map[string]interface{}
	IPWhitelist        []string
	CustomDomain       *string
	DomainStatus       string
	DomainVerifiedAt   *time.Time
	DomainVerificationMethod *string
	DomainVerificationToken  *string
	DomainVerificationExpiresAt *time.Time
	DomainVerificationLastError *string
	OnboardingStatus   string
	OnboardingData     map[string]interface{}
	IsSandbox          bool
	ProductionTenantID *string
	StripeCustomerID   *string
	SubscriptionStatus string
	GracePeriodEndsAt  *time.Time
	CreatedAt          time.Time
	UpdatedAt          time.Time
}

// ── User ──────────────────────────────────────────────────────────────────────

type User struct {
	ID                string
	TenantID          string
	Email             string
	PasswordHash      string
	FirstName         string
	LastName          string
	Role              string
	IsActive          bool
	IsEmailVerified   bool
	LastLoginAt       *time.Time
	PreferredLanguage string
	PreferredLocale   string
	UserPreferences   map[string]interface{}
	MFASecret         string
	MFAEnabled        bool
	MFARecoveryUsed   int
	PasswordChangedAt time.Time
	CreatedAt         time.Time
	UpdatedAt         time.Time
}

// MFAStatus is a lightweight struct for MFA checks without loading full user.
type MFAStatus struct {
	Secret   string
	Enabled  bool
	UsedRecovery int
}

// SafeUser strips the password hash for API responses.
type SafeUser struct {
	ID                string                 `json:"id"`
	TenantID          string                 `json:"tenantId"`
	Email             string                 `json:"email"`
	FirstName         string                 `json:"firstName"`
	LastName          string                 `json:"lastName"`
	Role              string                 `json:"role"`
	IsActive          bool                   `json:"isActive"`
	IsEmailVerified   bool                   `json:"isEmailVerified"`
	LastLoginAt       *time.Time             `json:"lastLoginAt"`
	PreferredLanguage string                 `json:"preferredLanguage"`
	PreferredLocale   string                 `json:"preferredLocale"`
	UserPreferences   map[string]interface{} `json:"userPreferences,omitempty"`
	MFAEnabled        bool                   `json:"mfaEnabled"`
	PasswordChangedAt time.Time              `json:"passwordChangedAt"`
	CreatedAt         time.Time              `json:"createdAt"`
	UpdatedAt         time.Time              `json:"updatedAt"`
	TenantName        *string                `json:"tenantName,omitempty"`
}

func (u *User) Safe() SafeUser {
	return SafeUser{
		ID:                u.ID,
		TenantID:          u.TenantID,
		Email:             u.Email,
		FirstName:         u.FirstName,
		LastName:          u.LastName,
		Role:              u.Role,
		IsActive:          u.IsActive,
		IsEmailVerified:   u.IsEmailVerified,
		LastLoginAt:       u.LastLoginAt,
		PreferredLanguage: u.PreferredLanguage,
		PreferredLocale:   u.PreferredLocale,
		UserPreferences:   u.UserPreferences,
		MFAEnabled:        u.MFAEnabled,
		PasswordChangedAt: u.PasswordChangedAt,
		CreatedAt:         u.CreatedAt,
		UpdatedAt:         u.UpdatedAt,
	}
}

// ── Refresh Token ─────────────────────────────────────────────────────────────

type RefreshToken struct {
	ID                string
	UserID            string
	TokenHash         string
	TokenPrefix       string
	ClientFingerprint string
	ExpiresAt         time.Time
	RevokedAt         *time.Time
	CreatedAt         time.Time
	ImpersonatedBy    *string // original session ID when impersonating
	// ── P1 session hardening (migration 0012) ────────────────────────────────
	LastUsedAt                *time.Time // updated on each refresh (idle timeout)
	DeviceName                string     // friendly device name from User-Agent
	IPAddress                 string     // client IP at token creation
	ImpersonationOriginalHash *string    // original session token hash when impersonating
	ImpersonationOriginalExp  *time.Time // original session expiry when impersonating
}

// ── Passwordless Magic Link ───────────────────────────────────────────────────

type MagicLink struct {
	ID        string
	TenantID  string
	UserID    string
	TokenHash string
	ExpiresAt time.Time
	UsedAt    *time.Time
	CreatedAt time.Time
	IP        string
	UserAgent string
}

// ── Password Reset Token ──────────────────────────────────────────────────────

type PasswordResetToken struct {
	ID          string
	UserID      string
	TokenHash   string
	TokenPrefix string
	ExpiresAt   time.Time
	UsedAt      *time.Time
	CreatedAt   time.Time
}

// ── Invite Token ──────────────────────────────────────────────────────────────

type InviteToken struct {
	ID        string
	TenantID  string
	Email     string
	Role      string
	TokenHash string
	ExpiresAt time.Time
	UsedAt    *time.Time
	CreatedAt time.Time
}

// ── MFA Challenge ─────────────────────────────────────────────────────────────

type MFAChallenge struct {
	ID        string
	UserID    string
	TenantID  string
	TokenHash string
	ExpiresAt time.Time
	UsedAt    *time.Time
	CreatedAt time.Time
}

// ── Trusted Device ────────────────────────────────────────────────────────────

type TrustedDevice struct {
	ID                string
	UserID            string
	TenantID          string
	TokenHash         string
	DeviceFingerprint string
	ExpiresAt         time.Time
	CreatedAt         time.Time
}

// ── User Favorite ─────────────────────────────────────────────────────────────

type UserFavorite struct {
	ID        string
	UserID    string
	TenantID  string
	ItemID    string
	CreatedAt time.Time
}

// ── JWT Claims ────────────────────────────────────────────────────────────────

type JWTClaims struct {
	Sub             string            `json:"sub"`
	Issuer          string            `json:"iss,omitempty"`
	Audience        []string          `json:"aud,omitempty"`
	TenantID        string            `json:"tenantId"`
	Role            string            `json:"role"`
	Email           string            `json:"email"`
	Tier            string            `json:"tier,omitempty"`
	TierAllowedModules []string       `json:"tierAllowedModules,omitempty"`
	SelectedModules []string          `json:"selectedModules"`
	ModuleRoles     map[string]string `json:"moduleRoles,omitempty"`
	SSO             bool              `json:"sso,omitempty"`
	SSOProtocol     string            `json:"ssoProtocol,omitempty"`
	Impersonating   bool              `json:"imp,omitempty"`
}

// ── Role/Module Scope ─────────────────────────────────────────────────────────

type RoleModuleScope struct {
	TenantID  string
	Role      string
	ModuleID  string
	CanRead   bool
	CanWrite  bool
	CanDelete bool
	CanAdmin  bool
}

// ── User Module Role ──────────────────────────────────────────────────────────
// Per-user role override for a specific module.
// When set, this takes precedence over the user's global role for that module.

type UserModuleRole struct {
	ID       string
	TenantID string
	UserID   string
	ModuleID string
	Role     string
}

// ── Temporary Grant ────────────────────────────────────────────────────────────

type TemporaryGrant struct {
	ID           string
	TenantID     string
	GrantorID    string
	GranteeID    string
	Module       string
	ResourceType *string
	ResourceID   *string
	Action       *string
	Role         *string
	ValidFrom    time.Time
	ValidUntil   time.Time
	MaxUses      *int
	UseCount     int
	Reason       string
	RevokedAt    *time.Time
	CreatedAt    time.Time
}

// ModuleRolesMap is the JWT-embedded map of moduleId → role.
type ModuleRolesMap = map[string]string
