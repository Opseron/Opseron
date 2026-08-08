package tenant

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/seeder"
	"golang.org/x/crypto/bcrypt"
)

type ProvisionRequest struct {
	Name      string   `json:"name"`
	Slug      string   `json:"slug"`
	Tier      string   `json:"tier"`
	Domains   []string `json:"domains"`
	Config    map[string]interface{} `json:"config"`
	AdminEmail     string `json:"adminEmail"`
	AdminPassword  string `json:"adminPassword"`
	AdminFirstName string `json:"adminFirstName"`
	AdminLastName  string `json:"adminLastName"`
}

type ProvisionResult struct {
	TenantID       string `json:"tenantId"`
	Slug           string `json:"slug"`
	AdminUserID    string `json:"adminUserId"`
	AdminEmail     string `json:"adminEmail"`
	AdminPassword  string `json:"adminPassword,omitempty"`
	ProvisioningStatus string `json:"provisioningStatus"`
	CreatedAt      time.Time `json:"createdAt"`
}

type ProvisionStatus struct {
	TenantID          string    `json:"tenantId"`
	ProvisioningStatus string   `json:"provisioningStatus"`
	Error             string    `json:"error,omitempty"`
	StartedAt         time.Time `json:"startedAt"`
	CompletedAt       *time.Time `json:"completedAt,omitempty"`
}

type Provisioner struct {
	db     *pgxpool.Pool
	tenantRepo tenantDataStore
	userRepo   userDataStore
	rmsRepo    roleScopeStore
}

type tenantDataStore interface {
	FindBySlug(ctx context.Context, slug string) (interface{}, error)
	Create(ctx context.Context, name, slug string) (interface{}, error)
}

type userDataStore interface {
	Create(ctx context.Context, p interface{}) (interface{}, error)
}

type roleScopeStore interface {
	BulkInsert(ctx context.Context, rows []interface{}) error
}

func NewProvisioner(db *pgxpool.Pool) *Provisioner {
	return &Provisioner{db: db}
}

func (p *Provisioner) ProvisionTenant(ctx context.Context, req ProvisionRequest) (*ProvisionResult, error) {
	if req.Tier == "" {
		req.Tier = "free"
	}
	featuresJSON, _ := json.Marshal(req.Config)

	tx, err := p.db.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin tx: %w", err)
	}
	defer tx.Rollback(ctx)

	var tenantID string
	var slug string
	var createdAt time.Time

	err = tx.QueryRow(ctx, `
		INSERT INTO auth_tenants (name, slug, tier, is_active, provisioning_status)
		VALUES ($1, $2, $3, true, 'provisioning')
		RETURNING id, slug, created_at`,
		req.Name, req.Slug, req.Tier,
	).Scan(&tenantID, &slug, &createdAt)
	if err != nil {
		return nil, fmt.Errorf("create tenant: %w", err)
	}

	if len(req.Domains) > 0 {
		for _, domain := range req.Domains {
			_, err = tx.Exec(ctx, `
				INSERT INTO auth_tenant_domains (tenant_id, domain, domain_status, domain_verification_method)
				VALUES ($1, LOWER($2), 'pending_verification', 'dns_txt')`,
				tenantID, domain)
			if err != nil {
				return nil, fmt.Errorf("create domain %s: %w", domain, err)
			}
		}
	}

	if featuresJSON != nil && string(featuresJSON) != "{}" {
		_, err = tx.Exec(ctx, `
			UPDATE auth_tenants SET features = $2 WHERE id = $1`,
			tenantID, featuresJSON)
		if err != nil {
			return nil, fmt.Errorf("set features: %w", err)
		}
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.AdminPassword), 12)
	if err != nil {
		return nil, fmt.Errorf("hash password: %w", err)
	}

	var adminUserID string
	err = tx.QueryRow(ctx, `
		INSERT INTO auth_users (tenant_id, email, password_hash, first_name, last_name, role, is_email_verified)
		VALUES ($1, $2, $3, $4, $5, 'admin', true)
		RETURNING id`,
		tenantID, req.AdminEmail, string(hash), req.AdminFirstName, req.AdminLastName,
	).Scan(&adminUserID)
	if err != nil {
		return nil, fmt.Errorf("create admin user: %w", err)
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO user_profiles (user_id, tenant_id, first_name, last_name, email, is_active)
		VALUES ($1, $2, $3, $4, $5, TRUE)
		ON CONFLICT (user_id) DO NOTHING`,
		adminUserID, tenantID, req.AdminFirstName, req.AdminLastName, req.AdminEmail)
	if err != nil {
		return nil, fmt.Errorf("create user profile: %w", err)
	}

	seedCtx := context.Background()
	scopeRows := seeder.BuildDefaults(tenantID)
	inserted := 0
	for _, row := range scopeRows {
		_, err = tx.Exec(ctx, `
			INSERT INTO auth_role_module_scope
				(tenant_id, role, module_id, can_read, can_write, can_delete, can_admin)
			VALUES ($1,$2,$3,$4,$5,$6,$7)
			ON CONFLICT DO NOTHING`,
			row.TenantID, row.Role, row.ModuleID,
			row.CanRead, row.CanWrite, row.CanDelete, row.CanAdmin)
		if err != nil {
			return nil, fmt.Errorf("seed role scope: %w", err)
		}
		inserted++
	}
	_ = inserted
	_ = seedCtx

	var rootBranchID string
	err = tx.QueryRow(ctx, `
		INSERT INTO auth_tenant_branches (root_tenant_id, name, slug, branch_type, is_active)
		VALUES ($1, 'Root', 'root', 'root', true)
		RETURNING id`, tenantID).Scan(&rootBranchID)
	if err != nil {
		return nil, fmt.Errorf("create root branch: %w", err)
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO auth_tenant_branch_users (root_tenant_id, branch_id, user_id, access_level, can_see_children)
		VALUES ($1, $2, $3, 'admin', true)`,
		tenantID, rootBranchID, adminUserID)
	if err != nil {
		return nil, fmt.Errorf("assign admin to root branch: %w", err)
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO auth_audit_logs
			(user_id, tenant_id, action, resource, resource_id, outcome, service_name)
		VALUES
			($1, $2, 'PROVISION_TENANT_CREATE', 'tenant', $2, 'success', 'auth-service'),
			($1, $2, 'PROVISION_ADMIN_USER', 'user', $1, 'success', 'auth-service'),
			($1, $2, 'PROVISION_ROLE_SCOPE', 'role_module_scope', $2, 'success', 'auth-service'),
			($1, $2, 'PROVISION_ROOT_BRANCH', 'branch', $3, 'success', 'auth-service')`,
		adminUserID, tenantID, rootBranchID)
	if err != nil {
		log.Printf("audit log insert failed (non-fatal): %v", err)
	}

	_, err = tx.Exec(ctx, `
		UPDATE auth_tenants SET provisioning_status = 'active' WHERE id = $1`, tenantID)
	if err != nil {
		return nil, fmt.Errorf("set provisioning_status active: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit tx: %w", err)
	}

	return &ProvisionResult{
		TenantID:       tenantID,
		Slug:           slug,
		AdminUserID:    adminUserID,
		AdminEmail:     req.AdminEmail,
		AdminPassword:  "",
		ProvisioningStatus: "active",
		CreatedAt:      createdAt,
	}, nil
}

func (p *Provisioner) DeprovisionTenant(ctx context.Context, tenantID string) error {
	tx, err := p.db.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	defer tx.Rollback(ctx)

	_, err = tx.Exec(ctx, `UPDATE auth_tenants SET is_active = false, provisioning_status = 'deprovisioning' WHERE id = $1`, tenantID)
	if err != nil {
		return fmt.Errorf("deactivate tenant: %w", err)
	}

	_, err = tx.Exec(ctx, `DELETE FROM auth_tenant_branch_users WHERE root_tenant_id = $1`, tenantID)
	if err != nil {
		return fmt.Errorf("delete branch users: %w", err)
	}
	_, err = tx.Exec(ctx, `DELETE FROM auth_tenant_branches WHERE root_tenant_id = $1`, tenantID)
	if err != nil {
		return fmt.Errorf("delete branches: %w", err)
	}
	_, err = tx.Exec(ctx, `DELETE FROM auth_role_module_scope WHERE tenant_id = $1`, tenantID)
	if err != nil {
		return fmt.Errorf("delete role scopes: %w", err)
	}
	_, err = tx.Exec(ctx, `DELETE FROM auth_user_favorites WHERE tenant_id = $1`, tenantID)
	if err != nil {
		return fmt.Errorf("delete favorites: %w", err)
	}
	_, err = tx.Exec(ctx, `DELETE FROM auth_users WHERE tenant_id = $1`, tenantID)
	if err != nil {
		return fmt.Errorf("delete users: %w", err)
	}
	_, err = tx.Exec(ctx, `DELETE FROM auth_tenant_domains WHERE tenant_id = $1`, tenantID)
	if err != nil {
		return fmt.Errorf("delete domains: %w", err)
	}

	_, err = tx.Exec(ctx, `UPDATE auth_tenants SET provisioning_status = 'deprovisioned' WHERE id = $1`, tenantID)
	if err != nil {
		return fmt.Errorf("set deprovisioned: %w", err)
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO auth_audit_logs
			(user_id, tenant_id, action, resource, resource_id, outcome, service_name)
		VALUES (NULL, $1, 'DEPROVISION_TENANT', 'tenant', $1, 'success', 'auth-service')`,
		tenantID)
	if err != nil {
		log.Printf("deprovision audit log failed (non-fatal): %v", err)
	}

	return tx.Commit(ctx)
}

func (p *Provisioner) GetProvisionStatus(ctx context.Context, tenantID string) (*ProvisionStatus, error) {
	var s ProvisionStatus
	var completedAt *time.Time
	err := p.db.QueryRow(ctx, `
		SELECT id, provisioning_status, created_at, updated_at
		FROM auth_tenants WHERE id = $1`, tenantID,
	).Scan(&s.TenantID, &s.ProvisioningStatus, &s.StartedAt, &completedAt)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	if completedAt != nil && !completedAt.IsZero() {
		s.CompletedAt = completedAt
	}
	return &s, nil
}

func genPassword(length int) (string, error) {
	b := make([]byte, length)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

type TenantExport struct {
	Tenant    TenantExportData    `json:"tenant"`
	Users     []UserExportData    `json:"users"`
	Branches  []BranchExportData  `json:"branches"`
	Roles     []RoleScopeExport   `json:"roles"`
	MFAConfigs []MFAExportData    `json:"mfaConfigs,omitempty"`
	SSOConfig *SSOExportData      `json:"ssoConfig,omitempty"`
}

type TenantExportData struct {
	Name             string                 `json:"name"`
	Slug             string                 `json:"slug"`
	Tier             string                 `json:"tier"`
	Timezone         string                 `json:"timezone"`
	Currency         string                 `json:"currency"`
	Config           map[string]interface{} `json:"config"`
	Features         map[string]interface{} `json:"features"`
	BrandColors      map[string]interface{} `json:"brandColors"`
	OnboardingData   map[string]interface{} `json:"onboardingData"`
	SubscriptionStatus string               `json:"subscriptionStatus"`
}

type UserExportData struct {
	Email             string                 `json:"email"`
	FirstName         string                 `json:"firstName"`
	LastName          string                 `json:"lastName"`
	Role              string                 `json:"role"`
	IsActive          bool                   `json:"isActive"`
	IsEmailVerified   bool                   `json:"isEmailVerified"`
	PreferredLanguage string                 `json:"preferredLanguage"`
	UserPreferences   map[string]interface{} `json:"userPreferences"`
	MFAEnabled        bool                   `json:"mfaEnabled"`
}

type BranchExportData struct {
	Name       string  `json:"name"`
	Slug       string  `json:"slug"`
	ParentSlug *string `json:"parentSlug,omitempty"`
	BranchType string  `json:"branchType"`
	Region     *string `json:"region,omitempty"`
	Country    *string `json:"country,omitempty"`
	IsActive   bool    `json:"isActive"`
}

type RoleScopeExport struct {
	Role     string `json:"role"`
	ModuleID string `json:"moduleId"`
	CanRead  bool   `json:"canRead"`
	CanWrite bool   `json:"canWrite"`
	CanDelete bool  `json:"canDelete"`
	CanAdmin bool   `json:"canAdmin"`
}

type MFAExportData struct {
	UserEmail string `json:"userEmail"`
	Enabled   bool   `json:"enabled"`
}

type SSOExportData struct {
	Provider string `json:"provider"`
	Config   map[string]interface{} `json:"config"`
}

func (p *Provisioner) BackupTenant(ctx context.Context, tenantID string, output io.Writer) error {
	var exp TenantExport

	err := p.db.QueryRow(ctx, `
		SELECT name, slug, tier, timezone, currency,
		       brand_colors, onboarding_data, subscription_status
		FROM auth_tenants WHERE id = $1`, tenantID).Scan(
		&exp.Tenant.Name, &exp.Tenant.Slug, &exp.Tenant.Tier,
		&exp.Tenant.Timezone, &exp.Tenant.Currency,
		&exp.Tenant.BrandColors, &exp.Tenant.OnboardingData,
		&exp.Tenant.SubscriptionStatus)
	if err != nil {
		return fmt.Errorf("export tenant: %w", err)
	}

	rows, err := p.db.Query(ctx, `
		SELECT email, first_name, last_name, role, is_active, is_email_verified,
		       preferred_language, user_preferences, mfa_enabled
		FROM auth_users WHERE tenant_id = $1`, tenantID)
	if err != nil {
		return fmt.Errorf("export users: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var u UserExportData
		if err := rows.Scan(&u.Email, &u.FirstName, &u.LastName, &u.Role,
			&u.IsActive, &u.IsEmailVerified, &u.PreferredLanguage,
			&u.UserPreferences, &u.MFAEnabled); err != nil {
			return fmt.Errorf("scan user: %w", err)
		}
		exp.Users = append(exp.Users, u)
	}

	branchRows, err := p.db.Query(ctx, `
		SELECT b.name, b.slug, p.slug, b.branch_type, b.region, b.country, b.is_active
		FROM auth_tenant_branches b
		LEFT JOIN auth_tenant_branches p ON p.id = b.parent_id
		WHERE b.root_tenant_id = $1
		ORDER BY b.level`, tenantID)
	if err != nil {
		return fmt.Errorf("export branches: %w", err)
	}
	defer branchRows.Close()
	for branchRows.Next() {
		var b BranchExportData
		if err := branchRows.Scan(&b.Name, &b.Slug, &b.ParentSlug, &b.BranchType,
			&b.Region, &b.Country, &b.IsActive); err != nil {
			return fmt.Errorf("scan branch: %w", err)
		}
		exp.Branches = append(exp.Branches, b)
	}

	roleRows, err := p.db.Query(ctx, `
		SELECT role, module_id, can_read, can_write, can_delete, can_admin
		FROM auth_role_module_scope WHERE tenant_id = $1`, tenantID)
	if err != nil {
		return fmt.Errorf("export roles: %w", err)
	}
	defer roleRows.Close()
	for roleRows.Next() {
		var r RoleScopeExport
		if err := roleRows.Scan(&r.Role, &r.ModuleID, &r.CanRead, &r.CanWrite, &r.CanDelete, &r.CanAdmin); err != nil {
			return fmt.Errorf("scan role scope: %w", err)
		}
		exp.Roles = append(exp.Roles, r)
	}

	mfaRows, err := p.db.Query(ctx, `
		SELECT email, mfa_enabled FROM auth_users WHERE tenant_id = $1 AND mfa_enabled = true`, tenantID)
	if err != nil {
		return fmt.Errorf("export mfa: %w", err)
	}
	defer mfaRows.Close()
	for mfaRows.Next() {
		var m MFAExportData
		if err := mfaRows.Scan(&m.UserEmail, &m.Enabled); err != nil {
			return fmt.Errorf("scan mfa: %w", err)
		}
		exp.MFAConfigs = append(exp.MFAConfigs, m)
	}

	var ssoProvider *string
	var ssoConfigJSON []byte
	err = p.db.QueryRow(ctx, `
		SELECT provider, config FROM auth_sso_configs WHERE tenant_id = $1`, tenantID).Scan(&ssoProvider, &ssoConfigJSON)
	if err == nil {
		var ssoConfig map[string]interface{}
		if ssoConfigJSON != nil {
			_ = json.Unmarshal(ssoConfigJSON, &ssoConfig)
		}
		exp.SSOConfig = &SSOExportData{
			Provider: *ssoProvider,
			Config:   ssoConfig,
		}
	}

	enc := json.NewEncoder(output)
	enc.SetIndent("", "  ")
	return enc.Encode(exp)
}

func (p *Provisioner) RestoreTenant(ctx context.Context, tenantID string, input io.Reader) error {
	var exp TenantExport
	if err := json.NewDecoder(input).Decode(&exp); err != nil {
		return fmt.Errorf("decode backup: %w", err)
	}

	tx, err := p.db.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	defer tx.Rollback(ctx)

	_, err = tx.Exec(ctx, `
		UPDATE auth_tenants SET
			name = $2, slug = $3, tier = $4, timezone = COALESCE(NULLIF($5,''), timezone),
			currency = COALESCE(NULLIF($6,''), currency),
			brand_colors = $7, onboarding_data = $8, subscription_status = $9
		WHERE id = $1`,
		tenantID, exp.Tenant.Name, exp.Tenant.Slug, exp.Tenant.Tier,
		exp.Tenant.Timezone, exp.Tenant.Currency,
		exp.Tenant.BrandColors, exp.Tenant.OnboardingData, exp.Tenant.SubscriptionStatus)
	if err != nil {
		return fmt.Errorf("restore tenant: %w", err)
	}

	for _, u := range exp.Users {
		tempPass, _ := genPassword(24)
		hash, _ := bcrypt.GenerateFromPassword([]byte(tempPass), 10)
		_, err = tx.Exec(ctx, `
			INSERT INTO auth_users (tenant_id, email, password_hash, first_name, last_name, role, is_active, is_email_verified, preferred_language, user_preferences, mfa_enabled)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
			ON CONFLICT (tenant_id, LOWER(email)) DO UPDATE SET
				role = EXCLUDED.role, is_active = EXCLUDED.is_active, first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name`,
			tenantID, u.Email, string(hash), u.FirstName, u.LastName,
			u.Role, u.IsActive, u.IsEmailVerified, u.PreferredLanguage,
			u.UserPreferences, u.MFAEnabled)
		if err != nil {
			return fmt.Errorf("restore user %s: %w", u.Email, err)
		}
	}

	for _, b := range exp.Branches {
		var parentID *string
		if b.ParentSlug != nil {
			err = tx.QueryRow(ctx, `SELECT id FROM auth_tenant_branches WHERE root_tenant_id = $1 AND slug = $2`, tenantID, *b.ParentSlug).Scan(&parentID)
			if err != nil {
				parentID = nil
			}
		}
		_, err = tx.Exec(ctx, `
			INSERT INTO auth_tenant_branches (root_tenant_id, parent_id, name, slug, branch_type, region, country, is_active)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
			ON CONFLICT DO NOTHING`,
			tenantID, parentID, b.Name, b.Slug, b.BranchType, b.Region, b.Country, b.IsActive)
		if err != nil {
			return fmt.Errorf("restore branch %s: %w", b.Slug, err)
		}
	}

	for _, r := range exp.Roles {
		_, err = tx.Exec(ctx, `
			INSERT INTO auth_role_module_scope (tenant_id, role, module_id, can_read, can_write, can_delete, can_admin)
			VALUES ($1,$2,$3,$4,$5,$6,$7)
			ON CONFLICT DO NOTHING`,
			tenantID, r.Role, r.ModuleID, r.CanRead, r.CanWrite, r.CanDelete, r.CanAdmin)
		if err != nil {
			return fmt.Errorf("restore role scope: %w", err)
		}
	}

	if exp.SSOConfig != nil {
		configJSON, _ := json.Marshal(exp.SSOConfig.Config)
		_, err = tx.Exec(ctx, `
			INSERT INTO auth_sso_configs (tenant_id, provider, config)
			VALUES ($1,$2,$3)
			ON CONFLICT (tenant_id) DO UPDATE SET provider = EXCLUDED.provider, config = EXCLUDED.config`,
			tenantID, exp.SSOConfig.Provider, configJSON)
		if err != nil {
			return fmt.Errorf("restore sso: %w", err)
		}
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO auth_audit_logs (tenant_id, action, resource, resource_id, outcome, service_name)
		VALUES ($1, 'RESTORE_TENANT', 'tenant', $1, 'success', 'auth-service')`, tenantID)
	if err != nil {
		log.Printf("restore audit log failed (non-fatal): %v", err)
	}

	return tx.Commit(ctx)
}
