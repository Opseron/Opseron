package repository

import (
	"context"
	"encoding/json"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/models"
)

type UserRepo struct {
	db *pgxpool.Pool
}

func NewUserRepo(db *pgxpool.Pool) *UserRepo {
	return &UserRepo{db: db}
}

const userCols = `
	id, tenant_id, email, password_hash, first_name, last_name,
	role, is_active, is_email_verified, last_login_at,
	preferred_language, preferred_locale, user_preferences,
	COALESCE(mfa_secret, '') AS mfa_secret, mfa_enabled, mfa_recovery_used,
	password_changed_at, created_at, updated_at`

func scanUser(row pgx.Row) (*models.User, error) {
	var u models.User
	var lastLoginAt *time.Time
	var prefsRaw []byte

	err := row.Scan(
		&u.ID, &u.TenantID, &u.Email, &u.PasswordHash,
		&u.FirstName, &u.LastName,
		&u.Role, &u.IsActive, &u.IsEmailVerified, &lastLoginAt,
		&u.PreferredLanguage, &u.PreferredLocale, &prefsRaw,
		&u.MFASecret, &u.MFAEnabled, &u.MFARecoveryUsed,
		&u.PasswordChangedAt, &u.CreatedAt, &u.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}

	u.LastLoginAt = lastLoginAt
	if prefsRaw != nil {
		_ = json.Unmarshal(prefsRaw, &u.UserPreferences)
	}

	return &u, nil
}

func (r *UserRepo) FindByID(ctx context.Context, id string) (*models.User, error) {
	row := r.db.QueryRow(ctx,
		`SELECT`+userCols+` FROM auth_users WHERE id = $1`, id)
	u, err := scanUser(row)
	if err == pgx.ErrNoRows {
		return nil, nil
	}
	return u, err
}

func (r *UserRepo) FindByIDAndTenant(ctx context.Context, id, tenantID string) (*models.User, error) {
	row := r.db.QueryRow(ctx,
		`SELECT`+userCols+` FROM auth_users WHERE id = $1 AND tenant_id = $2`, id, tenantID)
	u, err := scanUser(row)
	if err == pgx.ErrNoRows {
		return nil, nil
	}
	return u, err
}

func (r *UserRepo) FindByEmailAndTenant(ctx context.Context, email, tenantID string) (*models.User, error) {
	row := r.db.QueryRow(ctx,
		`SELECT`+userCols+` FROM auth_users WHERE LOWER(email) = LOWER($1) AND tenant_id = $2`,
		email, tenantID)
	u, err := scanUser(row)
	if err == pgx.ErrNoRows {
		return nil, nil
	}
	return u, err
}

type CreateUserParams struct {
	TenantID        string
	Email           string
	PasswordHash    string
	FirstName       string
	LastName        string
	Role            string
	IsEmailVerified bool
}

func (r *UserRepo) Create(ctx context.Context, p CreateUserParams) (*models.User, error) {
	row := r.db.QueryRow(ctx,
		`INSERT INTO auth_users
			(tenant_id, email, password_hash, first_name, last_name, role, is_email_verified)
		 VALUES ($1, $2, $3, $4, $5, $6, $7)
		 RETURNING`+userCols,
		p.TenantID, p.Email, p.PasswordHash,
		p.FirstName, p.LastName, p.Role, p.IsEmailVerified,
	)
	return scanUser(row)
}

func (r *UserRepo) UpdateLastLogin(ctx context.Context, userID string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_users SET last_login_at = NOW() WHERE id = $1`, userID)
	return err
}

// SetEmailVerified marks a user's email as verified.
func (r *UserRepo) SetEmailVerified(ctx context.Context, userID string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_users SET is_email_verified = true, updated_at = NOW() WHERE id = $1`, userID)
	return err
}

func (r *UserRepo) UpdatePassword(ctx context.Context, userID, passwordHash string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_users SET password_hash = $2, password_changed_at = NOW(), updated_at = NOW() WHERE id = $1`,
		userID, passwordHash)
	return err
}

func (r *UserRepo) UpdateRole(ctx context.Context, userID, tenantID, role string) (*models.User, error) {
	row := r.db.QueryRow(ctx,
		`UPDATE auth_users SET role = $3, updated_at = NOW()
		 WHERE id = $1 AND tenant_id = $2
		 RETURNING`+userCols,
		userID, tenantID, role)
	u, err := scanUser(row)
	if err == pgx.ErrNoRows {
		return nil, nil
	}
	return u, err
}

// Delete hard-removes the auth_users row (P3.6.5). Only the row itself is
// deleted here — the caller (InternalDeleteUser handler) is responsible for
// cascading: revoking sessions, removing branch memberships and user_profiles.
func (r *UserRepo) Delete(ctx context.Context, id, tenantID string) error {
	_, err := r.db.Exec(ctx,
		`DELETE FROM auth_users WHERE id = $1 AND tenant_id = $2`, id, tenantID)
	return err
}

func (r *UserRepo) UpdatePreferredLanguage(ctx context.Context, userID, tenantID, language string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_users SET preferred_language = $3, updated_at = NOW() WHERE id = $1 AND tenant_id = $2`,
		userID, tenantID, language)
	return err
}

func (r *UserRepo) UpdatePreferences(ctx context.Context, userID, tenantID string, prefs map[string]interface{}) error {
	raw, err := json.Marshal(prefs)
	if err != nil {
		return err
	}
	_, err = r.db.Exec(ctx,
		`UPDATE auth_users SET user_preferences = $2, updated_at = NOW() WHERE id = $1 AND tenant_id = $3`,
		userID, raw, tenantID)
	return err
}

func (r *UserRepo) SetLockScreenPinHash(ctx context.Context, userID, pinHash string) error {
	_, err := r.db.Exec(ctx, `
		UPDATE auth_users
		SET user_preferences = jsonb_set(
		        jsonb_set(COALESCE(user_preferences, '{}'::jsonb),
		          '{lockScreenPinHash}', to_jsonb($2::text), true),
		        '{lockScreen,pinSet}', 'true'::jsonb, true),
		    updated_at = NOW()
		WHERE id = $1
	`, userID, pinHash)
	return err
}

func (r *UserRepo) GetLockScreenPinHash(ctx context.Context, userID string) (string, error) {
	var hash *string
	err := r.db.QueryRow(ctx, `
		SELECT user_preferences->>'lockScreenPinHash'
		FROM auth_users
		WHERE id = $1
	`, userID).Scan(&hash)
	if err != nil {
		return "", err
	}
	if hash == nil {
		return "", nil
	}
	return *hash, nil
}

func (r *UserRepo) CountActiveByTenant(ctx context.Context, tenantID string) (int, error) {
	var count int
	err := r.db.QueryRow(ctx, `SELECT COUNT(*)::int FROM auth_users WHERE tenant_id = $1 AND is_active = true`, tenantID).Scan(&count)
	return count, err
}

// ── MFA helpers (direct SQL, no scan) ─────────────────────────────────────────

func (r *UserRepo) GetMFASecret(ctx context.Context, userID string) (string, error) {
	var secret *string
	err := r.db.QueryRow(ctx, `SELECT mfa_secret FROM auth_users WHERE id = $1`, userID).Scan(&secret)
	if err != nil {
		return "", err
	}
	if secret == nil {
		return "", nil
	}
	return *secret, nil
}

func (r *UserRepo) SetMFASecret(ctx context.Context, userID, secret string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_users SET mfa_secret = $2, updated_at = NOW() WHERE id = $1`,
		userID, secret)
	return err
}

func (r *UserRepo) EnableMFA(ctx context.Context, userID string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_users SET mfa_enabled = true, updated_at = NOW() WHERE id = $1`,
		userID)
	return err
}

func (r *UserRepo) DisableMFA(ctx context.Context, userID string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_users SET mfa_secret = '', mfa_enabled = false, mfa_recovery_used = 0, updated_at = NOW() WHERE id = $1`,
		userID)
	return err
}

func (r *UserRepo) GetMFAStatus(ctx context.Context, userID string) (*models.MFAStatus, error) {
	var s models.MFAStatus
	err := r.db.QueryRow(ctx,
		`SELECT COALESCE(mfa_secret, ''), mfa_enabled, mfa_recovery_used FROM auth_users WHERE id = $1`,
		userID,
	).Scan(&s.Secret, &s.Enabled, &s.UsedRecovery)
	if err != nil {
		return nil, err
	}
	return &s, nil
}

func (r *UserRepo) IncrementMFAUsedRecovery(ctx context.Context, userID string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_users SET mfa_recovery_used = mfa_recovery_used + 1, updated_at = NOW() WHERE id = $1`,
		userID)
	return err
}
