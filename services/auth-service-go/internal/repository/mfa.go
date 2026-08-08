package repository

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/models"
)

type MFARepo struct {
	db *pgxpool.Pool
}

func NewMFARepo(db *pgxpool.Pool) *MFARepo {
	return &MFARepo{db: db}
}

// ── MFA Challenges ────────────────────────────────────────────────────────────

func (r *MFARepo) CreateChallenge(ctx context.Context, userID, tenantID, tokenHash string, expiresAt time.Time) (*models.MFAChallenge, error) {
	var c models.MFAChallenge
	err := r.db.QueryRow(ctx,
		`INSERT INTO auth_mfa_challenges (user_id, tenant_id, token_hash, expires_at)
		 VALUES ($1, $2, $3, $4)
		 RETURNING id, user_id, tenant_id, token_hash, expires_at, used_at, created_at`,
		userID, tenantID, tokenHash, expiresAt,
	).Scan(&c.ID, &c.UserID, &c.TenantID, &c.TokenHash, &c.ExpiresAt, &c.UsedAt, &c.CreatedAt)
	if err != nil {
		return nil, err
	}
	return &c, nil
}

func (r *MFARepo) FindChallengeByHash(ctx context.Context, hash string) (*models.MFAChallenge, error) {
	var c models.MFAChallenge
	err := r.db.QueryRow(ctx,
		`SELECT id, user_id, tenant_id, token_hash, expires_at, used_at, created_at
		 FROM auth_mfa_challenges
		 WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()`,
		hash,
	).Scan(&c.ID, &c.UserID, &c.TenantID, &c.TokenHash, &c.ExpiresAt, &c.UsedAt, &c.CreatedAt)
	if err == pgx.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &c, nil
}

func (r *MFARepo) MarkChallengeUsed(ctx context.Context, id string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_mfa_challenges SET used_at = NOW() WHERE id = $1`, id)
	return err
}

// ── Recovery Codes ────────────────────────────────────────────────────────────

func (r *MFARepo) InsertRecoveryCodes(ctx context.Context, userID string, codeHashes []string) error {
	// Delete old codes first
	_, err := r.db.Exec(ctx, `DELETE FROM auth_recovery_codes WHERE user_id = $1`, userID)
	if err != nil {
		return err
	}
	for _, hash := range codeHashes {
		_, err := r.db.Exec(ctx,
			`INSERT INTO auth_recovery_codes (user_id, code_hash) VALUES ($1, $2)`,
			userID, hash)
		if err != nil {
			return err
		}
	}
	return nil
}

func (r *MFARepo) GetActiveRecoveryCodes(ctx context.Context, userID string) ([]string, error) {
	rows, err := r.db.Query(ctx,
		`SELECT code_hash FROM auth_recovery_codes WHERE user_id = $1 AND used_at IS NULL`,
		userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var hashes []string
	for rows.Next() {
		var h string
		if err := rows.Scan(&h); err != nil {
			return nil, err
		}
		hashes = append(hashes, h)
	}
	return hashes, rows.Err()
}

func (r *MFARepo) MarkRecoveryCodeUsed(ctx context.Context, codeHash string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_recovery_codes SET used_at = NOW() WHERE code_hash = $1 AND used_at IS NULL`,
		codeHash)
	return err
}

// ── Trusted Devices ───────────────────────────────────────────────────────────

func (r *MFARepo) CreateTrustedDevice(ctx context.Context, userID, tenantID, tokenHash, deviceFingerprint string, expiresAt time.Time) error {
	_, err := r.db.Exec(ctx,
		`INSERT INTO auth_trusted_devices (user_id, tenant_id, token_hash, device_fingerprint, expires_at)
		 VALUES ($1, $2, $3, NULLIF($4,''), $5)`,
		userID, tenantID, tokenHash, deviceFingerprint, expiresAt)
	return err
}

func (r *MFARepo) FindTrustedDeviceByHash(ctx context.Context, hash string) (*models.TrustedDevice, error) {
	var d models.TrustedDevice
	err := r.db.QueryRow(ctx,
		`SELECT id, user_id, tenant_id, token_hash, device_fingerprint, expires_at, created_at
		 FROM auth_trusted_devices
		 WHERE token_hash = $1 AND expires_at > NOW()`,
		hash,
	).Scan(&d.ID, &d.UserID, &d.TenantID, &d.TokenHash, &d.DeviceFingerprint, &d.ExpiresAt, &d.CreatedAt)
	if err == pgx.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &d, nil
}
