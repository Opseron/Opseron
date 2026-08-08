package repository

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"strings"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/models"
)

var freeTierBlockedModules = map[string]struct{}{
	"mrp": {}, "procurement": {}, "compliance": {}, "developer": {}, "commerce": {}, "catalog": {}, "copilot": {},
}

var paidTierModules = []string{
	"home", "leads", "presales", "quotations", "crm", "marketing", "commerce",
	"catalog", "vendors", "projects", "tickets", "knowledge", "service",
	"finance", "hr", "procurement", "mrp", "reports", "config", "developer", "compliance", "copilot",
}

func (r *TenantRepo) EffectiveTier(ctx context.Context, tenantID string) (string, error) {
	var tier string
	var isSandbox bool
	if err := r.db.QueryRow(ctx, `SELECT tier, is_sandbox FROM auth_tenants WHERE id = $1`, tenantID).Scan(&tier, &isSandbox); err != nil {
		return "", err
	}
	if isSandbox {
		return "paid", nil
	}
	if tier == "" {
		return "free", nil
	}
	return tier, nil
}

func (r *TenantRepo) TierAllowedModules(ctx context.Context, tenantID string, selected []string) ([]string, string, error) {
	effectiveTier, err := r.EffectiveTier(ctx, tenantID)
	if err != nil {
		return nil, "", err
	}
	if effectiveTier == "paid" {
		allowed := make([]string, 0, len(paidTierModules)+len(selected))
		allowed = append(allowed, paidTierModules...)
		for _, mod := range selected {
			if !slices.Contains(allowed, mod) {
				allowed = append(allowed, mod)
			}
		}
		return allowed, "paid", nil
	}
	filtered := make([]string, 0, len(selected))
	for _, mod := range selected {
		if _, blocked := freeTierBlockedModules[mod]; blocked {
			continue
		}
		if !slices.Contains(filtered, mod) {
			filtered = append(filtered, mod)
		}
	}
	return filtered, "free", nil
}

type TenantRepo struct {
	db *pgxpool.Pool
}

func NewTenantRepo(db *pgxpool.Pool) *TenantRepo {
	return &TenantRepo{db: db}
}

func scanTenant(row pgx.Row) (*models.Tenant, error) {
	var t models.Tenant
	var onboardingDataRaw, brandColorsRaw, ipWhitelistRaw []byte
	var website, phone, address, logoURL, stripeCustomerID, productionTenantID *string
	var customDomain, domainStatus, domainVerificationMethod, domainVerificationToken, domainVerificationLastError *string
	var gracePeriodEndsAt, domainVerifiedAt, domainVerificationExpiresAt *time.Time

	err := row.Scan(
		&t.ID, &t.Name, &t.Slug, &t.Tier, &t.MaxUsers, &t.MaxStorageBytes, &t.MaxAutomations, &t.StorageUsedBytes,
		&t.IsActive, &t.Timezone, &t.Currency,
		&website, &phone, &address, &logoURL,
		&brandColorsRaw,
		&ipWhitelistRaw,
		&customDomain, &domainStatus, &domainVerifiedAt, &domainVerificationMethod, &domainVerificationToken, &domainVerificationExpiresAt, &domainVerificationLastError,
		&t.OnboardingStatus, &onboardingDataRaw,
		&t.IsSandbox, &productionTenantID,
		&stripeCustomerID, &t.SubscriptionStatus,
		&gracePeriodEndsAt,
		&t.CreatedAt, &t.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}

	t.Website = website
	t.Phone = phone
	t.Address = address
	t.LogoURL = logoURL
	t.CustomDomain = customDomain
	if domainStatus != nil {
		t.DomainStatus = *domainStatus
	}
	t.DomainVerifiedAt = domainVerifiedAt
	t.DomainVerificationMethod = domainVerificationMethod
	t.DomainVerificationToken = domainVerificationToken
	t.DomainVerificationExpiresAt = domainVerificationExpiresAt
	t.DomainVerificationLastError = domainVerificationLastError
	t.StripeCustomerID = stripeCustomerID
	t.ProductionTenantID = productionTenantID
	t.GracePeriodEndsAt = gracePeriodEndsAt

	if onboardingDataRaw != nil {
		_ = json.Unmarshal(onboardingDataRaw, &t.OnboardingData)
	}
	if brandColorsRaw != nil {
		_ = json.Unmarshal(brandColorsRaw, &t.BrandColors)
	}
	if ipWhitelistRaw != nil {
		_ = json.Unmarshal(ipWhitelistRaw, &t.IPWhitelist)
	}

	return &t, nil
}

const tenantCols = `
	id, name, slug, tier, max_users, max_storage_bytes, max_automations, storage_used_bytes, is_active, timezone, currency,
	website, phone, address, logo_url,
	brand_colors, ip_whitelist, custom_domain, domain_status, domain_verified_at, domain_verification_method, domain_verification_token, domain_verification_expires_at, domain_verification_last_error,
	onboarding_status, onboarding_data,
	is_sandbox, production_tenant_id,
	stripe_customer_id, subscription_status,
	grace_period_ends_at,
	created_at, updated_at`

func (r *TenantRepo) FindBySlug(ctx context.Context, slug string) (*models.Tenant, error) {
	row := r.db.QueryRow(ctx,
		`SELECT`+tenantCols+` FROM auth_tenants WHERE LOWER(slug) = LOWER($1)`, slug)
	t, err := scanTenant(row)
	if err == pgx.ErrNoRows {
		return nil, nil
	}
	return t, err
}

func (r *TenantRepo) FindByID(ctx context.Context, id string) (*models.Tenant, error) {
	row := r.db.QueryRow(ctx,
		`SELECT`+tenantCols+` FROM auth_tenants WHERE id = $1`, id)
	t, err := scanTenant(row)
	if err == pgx.ErrNoRows {
		return nil, nil
	}
	return t, err
}

func (r *TenantRepo) FindBySlugOrID(ctx context.Context, slugOrID string) (*models.Tenant, error) {
	// UUID pattern check
	if isUUID(slugOrID) {
		return r.FindByID(ctx, slugOrID)
	}
	return r.FindBySlug(ctx, slugOrID)
}

func (r *TenantRepo) Create(ctx context.Context, name, slug string) (*models.Tenant, error) {
	row := r.db.QueryRow(ctx,
		`INSERT INTO auth_tenants (name, slug)
		 VALUES ($1, $2)
		 RETURNING`+tenantCols,
		name, slug,
	)
	return scanTenant(row)
}

func (r *TenantRepo) CreateSandbox(ctx context.Context, name, slug, productionTenantID, currency, timezone string) (*models.Tenant, error) {
	row := r.db.QueryRow(ctx,
		`INSERT INTO auth_tenants (name, slug, is_sandbox, production_tenant_id, currency, timezone, is_active)
		 VALUES ($1, $2, true, $3, $4, $5, true)
		 RETURNING`+tenantCols,
		name, slug, productionTenantID, currency, timezone,
	)
	return scanTenant(row)
}

type UpdateTenantParams struct {
	Name     *string
	Timezone *string
	Currency *string
	Website  *string
	Phone    *string
	Address  *string
	LogoURL  *string
}

func (r *TenantRepo) Update(ctx context.Context, tenantID string, p UpdateTenantParams) (*models.Tenant, error) {
	row := r.db.QueryRow(ctx,
		`UPDATE auth_tenants SET
			name      = COALESCE($2, name),
			timezone  = COALESCE($3, timezone),
			currency  = COALESCE($4, currency),
			website   = CASE WHEN $5::boolean THEN $6 ELSE website END,
			phone     = CASE WHEN $7::boolean THEN $8 ELSE phone END,
			address   = CASE WHEN $9::boolean THEN $10 ELSE address END,
			logo_url  = CASE WHEN $11::boolean THEN $12 ELSE logo_url END,
			updated_at = NOW()
		 WHERE id = $1
		 RETURNING`+tenantCols,
		tenantID,
		p.Name, p.Timezone, p.Currency,
		p.Website != nil, p.Website,
		p.Phone != nil, p.Phone,
		p.Address != nil, p.Address,
		p.LogoURL != nil, p.LogoURL,
	)
	t, err := scanTenant(row)
	if err == pgx.ErrNoRows {
		return nil, nil
	}
	return t, err
}

type UpdateOnboardingParams struct {
	Status          *string
	CompletedSteps  []string
	SelectedModules []string
	SelectedTier    *string
	DomainMode      *string
	CustomDomain    *string
	Questionnaire   map[string]interface{}
}

func (r *TenantRepo) UpdateOnboarding(ctx context.Context, tenantID string, p UpdateOnboardingParams) error {
	// Fetch current onboarding_data
	var raw []byte
	err := r.db.QueryRow(ctx,
		`SELECT onboarding_data FROM auth_tenants WHERE id = $1`, tenantID,
	).Scan(&raw)
	if err != nil {
		return fmt.Errorf("fetch tenant: %w", err)
	}

	current := map[string]interface{}{}
	if raw != nil {
		_ = json.Unmarshal(raw, &current)
	}

	if p.CompletedSteps != nil {
		current["completedSteps"] = p.CompletedSteps
	}
	if p.SelectedModules != nil {
		current["selectedModules"] = p.SelectedModules
	}
	if p.SelectedTier != nil {
		current["selectedTier"] = *p.SelectedTier
	}
	if p.DomainMode != nil {
		current["domainMode"] = *p.DomainMode
	}
	if p.CustomDomain != nil {
		current["customDomain"] = *p.CustomDomain
	}
	if p.Questionnaire != nil {
		current["questionnaire"] = p.Questionnaire
	}

	merged, err := json.Marshal(current)
	if err != nil {
		return fmt.Errorf("marshal onboarding data: %w", err)
	}

	query := `UPDATE auth_tenants SET onboarding_data = $2, updated_at = NOW()`
	args := []interface{}{tenantID, merged}

	if p.Status != nil {
		query += `, onboarding_status = $3`
		args = append(args, *p.Status)
	}
	query += ` WHERE id = $1`

	_, err = r.db.Exec(ctx, query, args...)
	return err
}

func (r *TenantRepo) GetSelectedModules(ctx context.Context, tenantID string) ([]string, error) {
	var raw []byte
	err := r.db.QueryRow(ctx,
		`SELECT onboarding_data FROM auth_tenants WHERE id = $1`, tenantID,
	).Scan(&raw)
	if err != nil {
		return nil, err
	}

	if raw == nil {
		return []string{}, nil
	}

	var data struct {
		SelectedModules []string `json:"selectedModules"`
	}
	if err := json.Unmarshal(raw, &data); err != nil {
		return []string{}, nil
	}
	if data.SelectedModules == nil {
		return []string{}, nil
	}
	return data.SelectedModules, nil
}

func (r *TenantRepo) DB() *pgxpool.Pool {
	return r.db
}

func (r *TenantRepo) UpdateIPWhitelist(ctx context.Context, tenantID string, ips []string) error {
	data, err := json.Marshal(ips)
	if err != nil {
		return fmt.Errorf("marshal ip whitelist: %w", err)
	}
	_, err = r.db.Exec(ctx, `UPDATE auth_tenants SET ip_whitelist = $2, updated_at = NOW() WHERE id = $1`, tenantID, data)
	return err
}

func (r *TenantRepo) ListActiveIDs(ctx context.Context) ([]string, error) {
	rows, err := r.db.Query(ctx, `SELECT id FROM auth_tenants WHERE is_active = true`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

type TenantDomain struct {
	ID                           string
	TenantID                     string
	Domain                       string
	DomainStatus                 string
	DomainVerificationToken      *string
	DomainVerificationMethod     string
	DomainVerificationExpiresAt  *time.Time
	DomainVerifiedAt             *time.Time
	DomainVerificationLastError  *string
	CreatedAt                    time.Time
}

func (r *TenantRepo) ListDomains(ctx context.Context, tenantID string) ([]TenantDomain, error) {
	rows, err := r.db.Query(ctx, `SELECT id, tenant_id, domain, domain_status, domain_verification_token, domain_verification_method, domain_verification_expires_at, domain_verified_at, domain_verification_last_error, created_at FROM auth_tenant_domains WHERE tenant_id = $1 ORDER BY created_at DESC`, tenantID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []TenantDomain{}
	for rows.Next() {
		var d TenantDomain
		if err := rows.Scan(&d.ID, &d.TenantID, &d.Domain, &d.DomainStatus, &d.DomainVerificationToken, &d.DomainVerificationMethod, &d.DomainVerificationExpiresAt, &d.DomainVerifiedAt, &d.DomainVerificationLastError, &d.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *TenantRepo) FindDomainByID(ctx context.Context, tenantID, domainID string) (*TenantDomain, error) {
	row := r.db.QueryRow(ctx, `SELECT id, tenant_id, domain, domain_status, domain_verification_token, domain_verification_method, domain_verification_expires_at, domain_verified_at, domain_verification_last_error, created_at FROM auth_tenant_domains WHERE tenant_id = $1 AND id = $2`, tenantID, domainID)
	var d TenantDomain
	if err := row.Scan(&d.ID, &d.TenantID, &d.Domain, &d.DomainStatus, &d.DomainVerificationToken, &d.DomainVerificationMethod, &d.DomainVerificationExpiresAt, &d.DomainVerifiedAt, &d.DomainVerificationLastError, &d.CreatedAt); err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	return &d, nil
}

func (r *TenantRepo) CreateDomain(ctx context.Context, tenantID, domain, method, token string, expiresAt time.Time) (*TenantDomain, error) {
	row := r.db.QueryRow(ctx, `INSERT INTO auth_tenant_domains (tenant_id, domain, domain_status, domain_verification_token, domain_verification_method, domain_verification_expires_at) VALUES ($1, LOWER($2), 'pending_verification', $3, $4, $5) RETURNING id, tenant_id, domain, domain_status, domain_verification_token, domain_verification_method, domain_verification_expires_at, domain_verified_at, domain_verification_last_error, created_at`,
		tenantID, domain, token, method, expiresAt)
	var d TenantDomain
	if err := row.Scan(&d.ID, &d.TenantID, &d.Domain, &d.DomainStatus, &d.DomainVerificationToken, &d.DomainVerificationMethod, &d.DomainVerificationExpiresAt, &d.DomainVerifiedAt, &d.DomainVerificationLastError, &d.CreatedAt); err != nil {
		return nil, err
	}
	return &d, nil
}

func (r *TenantRepo) DeleteDomain(ctx context.Context, tenantID, domainID string) error {
	_, err := r.db.Exec(ctx, `DELETE FROM auth_tenant_domains WHERE tenant_id = $1 AND id = $2`, tenantID, domainID)
	return err
}

func (r *TenantRepo) SetDomainFailed(ctx context.Context, tenantID, domainID, reason string) error {
	_, err := r.db.Exec(ctx, `UPDATE auth_tenant_domains SET domain_status = 'failed', domain_verification_last_error = $3 WHERE id = $1 AND tenant_id = $2`, domainID, tenantID, reason)
	return err
}

func (r *TenantRepo) SetDomainPending(ctx context.Context, tenantID, domainID, token, method string, expiresAt time.Time) error {
	_, err := r.db.Exec(ctx, `UPDATE auth_tenant_domains SET domain_status = 'pending_verification', domain_verification_token = $3, domain_verification_method = $4, domain_verification_expires_at = $5, domain_verification_last_error = NULL WHERE id = $1 AND tenant_id = $2`,
		domainID, tenantID, token, method, expiresAt)
	return err
}

func (r *TenantRepo) SetDomainActive(ctx context.Context, tenantID, domainID string) error {
	_, err := r.db.Exec(ctx, `UPDATE auth_tenant_domains SET domain_status = 'active', domain_verified_at = NOW(), domain_verification_token = NULL, domain_verification_last_error = NULL WHERE id = $1 AND tenant_id = $2`, domainID, tenantID)
	return err
}

func (r *TenantRepo) UpdateDomain(ctx context.Context, tenantID, domainID, method string) (*TenantDomain, error) {
	row := r.db.QueryRow(ctx, `UPDATE auth_tenant_domains
		SET domain_verification_method = COALESCE(NULLIF($3, ''), domain_verification_method)
		WHERE tenant_id = $1 AND id = $2
		RETURNING id, tenant_id, domain, domain_status, domain_verification_token, domain_verification_method, domain_verification_expires_at, domain_verified_at, domain_verification_last_error, created_at`,
		tenantID, domainID, method)
	var d TenantDomain
	if err := row.Scan(&d.ID, &d.TenantID, &d.Domain, &d.DomainStatus, &d.DomainVerificationToken, &d.DomainVerificationMethod, &d.DomainVerificationExpiresAt, &d.DomainVerifiedAt, &d.DomainVerificationLastError, &d.CreatedAt); err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	return &d, nil
}

func (r *TenantRepo) CountActiveUsers(ctx context.Context, tenantID string) (int, error) {
	var count int
	err := r.db.QueryRow(ctx, `SELECT COUNT(*)::int FROM auth_users WHERE tenant_id = $1 AND is_active = true`, tenantID).Scan(&count)
	return count, err
}

func (r *TenantRepo) ResolveTenantByHost(ctx context.Context, host string) (*models.Tenant, error) {
	host = strings.ToLower(strings.TrimSpace(host))
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	if host == "" {
		return nil, nil
	}
	row := r.db.QueryRow(ctx, `SELECT `+tenantCols+` FROM auth_tenants t
		WHERE t.is_active = true
		AND (
			(t.domain_status = 'active' AND LOWER(t.custom_domain) = $1)
			OR LOWER(t.slug || '.opseron.com') = $1
			OR EXISTS (SELECT 1 FROM auth_tenant_domains d WHERE d.tenant_id = t.id AND d.domain_status = 'active' AND LOWER(d.domain) = $1)
		)
		LIMIT 1`, host)
	t, err := scanTenant(row)
	if err == pgx.ErrNoRows {
		return nil, nil
	}
	return t, err
}

func (r *TenantRepo) IsActiveCustomDomainHost(ctx context.Context, tenantID, host string) (bool, error) {
	host = strings.ToLower(strings.TrimSpace(host))
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	if host == "" {
		return false, nil
	}
	var exists bool
	err := r.db.QueryRow(ctx, `SELECT EXISTS(
		SELECT 1
		FROM auth_tenant_domains
		WHERE tenant_id = $1
		  AND domain_status = 'active'
		  AND LOWER(domain) = $2
	)`, tenantID, host).Scan(&exists)
	return exists, err
}

// isUUID returns true if s looks like a UUID v4.
func isUUID(s string) bool {
	if len(s) != 36 {
		return false
	}
	for i, c := range s {
		if i == 8 || i == 13 || i == 18 || i == 23 {
			if c != '-' {
				return false
			}
		} else if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) {
			return false
		}
	}
	return true
}
