package repository

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/models"
)

// ── Refresh Tokens ────────────────────────────────────────────────────────────

type RefreshTokenRepo struct {
	db *pgxpool.Pool
}

func NewRefreshTokenRepo(db *pgxpool.Pool) *RefreshTokenRepo {
	return &RefreshTokenRepo{db: db}
}

// Create stores a new refresh token. deviceName/ipAddress are recorded for
// session listing; last_used_at is initialised at creation.
func (r *RefreshTokenRepo) Create(ctx context.Context, userID, tokenHash, tokenPrefix, clientFingerprint string, expiresAt time.Time, deviceName, ipAddress string) (*models.RefreshToken, error) {
	var t models.RefreshToken
	err := r.db.QueryRow(ctx,
		`INSERT INTO auth_refresh_tokens (user_id, token_hash, token_prefix, client_fingerprint, expires_at, device_name, ip_address, last_used_at)
		 VALUES ($1, $2, $3, NULLIF($4,''), $5, NULLIF($6,''), NULLIF($7,''), NOW())
		 RETURNING id, user_id, token_hash, token_prefix, client_fingerprint, expires_at, revoked_at, created_at, last_used_at, device_name, ip_address`,
		userID, tokenHash, tokenPrefix, clientFingerprint, expiresAt, deviceName, ipAddress,
	).Scan(&t.ID, &t.UserID, &t.TokenHash, &t.TokenPrefix, &t.ClientFingerprint, &t.ExpiresAt, &t.RevokedAt, &t.CreatedAt, &t.LastUsedAt, &t.DeviceName, &t.IPAddress)
	if err != nil {
		return nil, err
	}
	return &t, nil
}

// CreateImpersonated stores a refresh token for an impersonation session.
// The original session's token hash + expiry are stored so the original
// user's session can be restored when impersonation stops.
func (r *RefreshTokenRepo) CreateImpersonated(ctx context.Context, userID, tokenHash, tokenPrefix, clientFingerprint string, expiresAt time.Time, impersonatedBy string, originalHash string, originalExpires *time.Time, deviceName, ipAddress string) (*models.RefreshToken, error) {
	var t models.RefreshToken
	err := r.db.QueryRow(ctx,
		`INSERT INTO auth_refresh_tokens (user_id, token_hash, token_prefix, client_fingerprint, expires_at, impersonated_by, impersonation_original_hash, impersonation_original_expires, device_name, ip_address, last_used_at)
		 VALUES ($1, $2, $3, NULLIF($4,''), $5, $6, NULLIF($7,''), $8, NULLIF($9,''), NULLIF($10,''), NOW())
		 RETURNING id, user_id, token_hash, token_prefix, client_fingerprint, expires_at, revoked_at, created_at, impersonated_by, device_name, ip_address`,
		userID, tokenHash, tokenPrefix, clientFingerprint, expiresAt, impersonatedBy,
		originalHash, originalExpires, deviceName, ipAddress,
	).Scan(&t.ID, &t.UserID, &t.TokenHash, &t.TokenPrefix, &t.ClientFingerprint, &t.ExpiresAt, &t.RevokedAt, &t.CreatedAt, &t.ImpersonatedBy, &t.DeviceName, &t.IPAddress)
	if err != nil {
		return nil, err
	}
	return &t, nil
}

func (r *RefreshTokenRepo) FindActiveImpersonation(ctx context.Context, impersonatedBy string) (*models.RefreshToken, error) {
	var t models.RefreshToken
	err := r.db.QueryRow(ctx,
		`SELECT id, user_id, token_hash, token_prefix, client_fingerprint, expires_at, revoked_at, created_at, impersonated_by
		 FROM auth_refresh_tokens
		 WHERE impersonated_by = $1
		   AND revoked_at IS NULL
		   AND expires_at > NOW()
		 LIMIT 1`,
		impersonatedBy,
	).Scan(&t.ID, &t.UserID, &t.TokenHash, &t.TokenPrefix, &t.ClientFingerprint, &t.ExpiresAt, &t.RevokedAt, &t.CreatedAt, &t.ImpersonatedBy)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	return &t, nil
}

// FindActiveCandidates returns non-revoked, non-expired tokens matching the prefix.
// The caller must bcrypt-compare each candidate to find the real match.
func (r *RefreshTokenRepo) FindActiveCandidates(ctx context.Context, prefix string) ([]*models.RefreshToken, error) {
	rows, err := r.db.Query(ctx,
		`SELECT id, user_id, token_hash, token_prefix, client_fingerprint, expires_at, revoked_at, created_at, impersonated_by, last_used_at, device_name, ip_address, impersonation_original_hash, impersonation_original_expires
		 FROM auth_refresh_tokens
		 WHERE token_prefix = $1
		   AND revoked_at IS NULL
		   AND expires_at > NOW()`,
		prefix,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var tokens []*models.RefreshToken
	for rows.Next() {
		var t models.RefreshToken
		if err := rows.Scan(&t.ID, &t.UserID, &t.TokenHash, &t.TokenPrefix,
			&t.ClientFingerprint, &t.ExpiresAt, &t.RevokedAt, &t.CreatedAt, &t.ImpersonatedBy,
			&t.LastUsedAt, &t.DeviceName, &t.IPAddress,
			&t.ImpersonationOriginalHash, &t.ImpersonationOriginalExp); err != nil {
			return nil, err
		}
		tokens = append(tokens, &t)
	}
	return tokens, rows.Err()
}

// TouchLastUsed updates last_used_at for idle-session tracking.
func (r *RefreshTokenRepo) TouchLastUsed(ctx context.Context, id string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_refresh_tokens SET last_used_at = NOW() WHERE id = $1`, id)
	return err
}

func (r *RefreshTokenRepo) Revoke(ctx context.Context, id string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_refresh_tokens SET revoked_at = NOW() WHERE id = $1`, id)
	return err
}

// RevokeAllForUser revokes every active refresh token for a user (e.g. on password reset).
func (r *RefreshTokenRepo) RevokeAllForUser(ctx context.Context, userID string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_refresh_tokens
		 SET revoked_at = NOW()
		 WHERE user_id = $1 AND revoked_at IS NULL`,
		userID)
	return err
}

// ListActive returns active sessions for a user (for the /sessions endpoint).
func (r *RefreshTokenRepo) ListActive(ctx context.Context, userID string) ([]*models.RefreshToken, error) {
	rows, err := r.db.Query(ctx,
		`SELECT id, user_id, token_hash, token_prefix, client_fingerprint, expires_at, revoked_at, created_at, impersonated_by, last_used_at, device_name, ip_address, impersonation_original_hash, impersonation_original_expires
		 FROM auth_refresh_tokens
		 WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > NOW()`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var tokens []*models.RefreshToken
	for rows.Next() {
		var t models.RefreshToken
		if err := rows.Scan(&t.ID, &t.UserID, &t.TokenHash, &t.TokenPrefix,
			&t.ClientFingerprint, &t.ExpiresAt, &t.RevokedAt, &t.CreatedAt, &t.ImpersonatedBy,
			&t.LastUsedAt, &t.DeviceName, &t.IPAddress,
			&t.ImpersonationOriginalHash, &t.ImpersonationOriginalExp); err != nil {
			return nil, err
		}
		tokens = append(tokens, &t)
	}
	return tokens, rows.Err()
}

func (r *RefreshTokenRepo) RevokeByIDAndUser(ctx context.Context, id, userID string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_refresh_tokens SET revoked_at = NOW()
		 WHERE id = $1 AND user_id = $2`,
		id, userID)
	return err
}

func (r *RefreshTokenRepo) RevokeAllForUserExcept(ctx context.Context, userID, excludeID string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_refresh_tokens SET revoked_at = NOW()
		 WHERE user_id = $1 AND id != $2 AND revoked_at IS NULL`,
		userID, excludeID)
	return err
}

// RevokeAllForTenant revokes every active refresh token for a tenant's users.
func (r *RefreshTokenRepo) RevokeAllForTenant(ctx context.Context, tenantID string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_refresh_tokens rt
		 SET revoked_at = NOW()
		 FROM auth_users u
		 WHERE rt.user_id = u.id
		   AND u.tenant_id = $1
		   AND rt.revoked_at IS NULL`,
		tenantID)
	return err
}

// RevokeAllImpersonationsFor revokes every active impersonation session
// created from the given original session.
func (r *RefreshTokenRepo) RevokeAllImpersonationsFor(ctx context.Context, impersonatedBy string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_refresh_tokens SET revoked_at = NOW()
		 WHERE impersonated_by = $1 AND revoked_at IS NULL`,
		impersonatedBy)
	return err
}

// ── Magic Links (passwordless) ────────────────────────────────────────────────

type MagicLinkRepo struct {
	db *pgxpool.Pool
}

func NewMagicLinkRepo(db *pgxpool.Pool) *MagicLinkRepo {
	return &MagicLinkRepo{db: db}
}

// Create stores a new magic link.
func (r *MagicLinkRepo) Create(ctx context.Context, tenantID, userID, tokenHash string, expiresAt time.Time, ip, userAgent string) (*models.MagicLink, error) {
	var m models.MagicLink
	err := r.db.QueryRow(ctx,
		`INSERT INTO auth_magic_links (tenant_id, user_id, token_hash, expires_at, ip, user_agent)
		 VALUES ($1, $2, $3, $4, NULLIF($5,'')::inet, NULLIF($6,''))
		 RETURNING id, tenant_id, user_id, token_hash, expires_at, used_at, created_at, ip::text, user_agent`,
		tenantID, userID, tokenHash, expiresAt, ip, userAgent,
	).Scan(&m.ID, &m.TenantID, &m.UserID, &m.TokenHash, &m.ExpiresAt, &m.UsedAt, &m.CreatedAt, &m.IP, &m.UserAgent)
	if err != nil {
		return nil, err
	}
	return &m, nil
}

// FindActiveByHash returns non-used, non-expired magic links with the given
// token hash (exact hash match; token hashes are unique).
func (r *MagicLinkRepo) FindActiveByHash(ctx context.Context, tokenHash string) (*models.MagicLink, error) {
	var m models.MagicLink
	err := r.db.QueryRow(ctx,
		`SELECT id, tenant_id, user_id, token_hash, expires_at, used_at, created_at, COALESCE(ip::text,''), COALESCE(user_agent,'')
		 FROM auth_magic_links
		 WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
		 LIMIT 1`,
		tokenHash,
	).Scan(&m.ID, &m.TenantID, &m.UserID, &m.TokenHash, &m.ExpiresAt, &m.UsedAt, &m.CreatedAt, &m.IP, &m.UserAgent)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	return &m, nil
}

// MarkUsed atomically marks a magic link used; returns false if it was
// already consumed (single-use enforcement under concurrency).
func (r *MagicLinkRepo) MarkUsed(ctx context.Context, id string) (bool, error) {
	tag, err := r.db.Exec(ctx,
		`UPDATE auth_magic_links SET used_at = NOW() WHERE id = $1 AND used_at IS NULL`, id)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() == 1, nil
}

// ── Password Reset Tokens ─────────────────────────────────────────────────────

type PasswordResetRepo struct {
	db *pgxpool.Pool
}

func NewPasswordResetRepo(db *pgxpool.Pool) *PasswordResetRepo {
	return &PasswordResetRepo{db: db}
}

func (r *PasswordResetRepo) Create(ctx context.Context, userID, tokenHash, tokenPrefix string, expiresAt time.Time) error {
	_, err := r.db.Exec(ctx,
		`INSERT INTO auth_password_reset_tokens (user_id, token_hash, token_prefix, expires_at)
		 VALUES ($1, $2, $3, $4)`,
		userID, tokenHash, tokenPrefix, expiresAt,
	)
	return err
}

func (r *PasswordResetRepo) FindActiveCandidates(ctx context.Context, prefix string) ([]*models.PasswordResetToken, error) {
	rows, err := r.db.Query(ctx,
		`SELECT id, user_id, token_hash, token_prefix, expires_at, used_at, created_at
		 FROM auth_password_reset_tokens
		 WHERE token_prefix = $1
		   AND used_at IS NULL
		   AND expires_at > NOW()`,
		prefix,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var tokens []*models.PasswordResetToken
	for rows.Next() {
		var t models.PasswordResetToken
		if err := rows.Scan(&t.ID, &t.UserID, &t.TokenHash, &t.TokenPrefix,
			&t.ExpiresAt, &t.UsedAt, &t.CreatedAt); err != nil {
			return nil, err
		}
		tokens = append(tokens, &t)
	}
	return tokens, rows.Err()
}

func (r *PasswordResetRepo) MarkUsed(ctx context.Context, id string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_password_reset_tokens SET used_at = NOW() WHERE id = $1`, id)
	return err
}

// ── User Favorites ────────────────────────────────────────────────────────────

type FavoritesRepo struct {
	db *pgxpool.Pool
}

func NewFavoritesRepo(db *pgxpool.Pool) *FavoritesRepo {
	return &FavoritesRepo{db: db}
}

func (r *FavoritesRepo) List(ctx context.Context, userID, tenantID string) ([]string, error) {
	rows, err := r.db.Query(ctx,
		`SELECT item_id FROM auth_user_favorites WHERE user_id = $1 AND tenant_id = $2`,
		userID, tenantID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var items []string
	for rows.Next() {
		var item string
		if err := rows.Scan(&item); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (r *FavoritesRepo) Add(ctx context.Context, userID, tenantID, itemID string) error {
	_, err := r.db.Exec(ctx,
		`INSERT INTO auth_user_favorites (user_id, tenant_id, item_id)
		 VALUES ($1, $2, $3)
		 ON CONFLICT DO NOTHING`,
		userID, tenantID, itemID,
	)
	return err
}

func (r *FavoritesRepo) Remove(ctx context.Context, userID, tenantID, itemID string) error {
	_, err := r.db.Exec(ctx,
		`DELETE FROM auth_user_favorites WHERE user_id = $1 AND tenant_id = $2 AND item_id = $3`,
		userID, tenantID, itemID,
	)
	return err
}

// ── Role Module Scope ─────────────────────────────────────────────────────────

type RoleModuleScopeRepo struct {
	db *pgxpool.Pool
}

func NewRoleModuleScopeRepo(db *pgxpool.Pool) *RoleModuleScopeRepo {
	return &RoleModuleScopeRepo{db: db}
}

func (r *RoleModuleScopeRepo) BulkInsert(ctx context.Context, rows []models.RoleModuleScope) error {
	if len(rows) == 0 {
		return nil
	}

	batch := &pgx.Batch{}
	for _, row := range rows {
		batch.Queue(
			`INSERT INTO auth_role_module_scope
				(tenant_id, role, module_id, can_read, can_write, can_delete, can_admin)
			 VALUES ($1, $2, $3, $4, $5, $6, $7)
			 ON CONFLICT DO NOTHING`,
			row.TenantID, row.Role, row.ModuleID,
			row.CanRead, row.CanWrite, row.CanDelete, row.CanAdmin,
		)
	}

	br := r.db.SendBatch(ctx, batch)
	defer br.Close()

	for range rows {
		if _, err := br.Exec(); err != nil {
			return err
		}
	}
	return nil
}
