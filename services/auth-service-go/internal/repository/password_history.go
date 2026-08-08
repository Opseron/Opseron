package repository

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type PasswordHistoryRepo struct {
	db *pgxpool.Pool
}

func NewPasswordHistoryRepo(db *pgxpool.Pool) *PasswordHistoryRepo {
	return &PasswordHistoryRepo{db: db}
}

func (r *PasswordHistoryRepo) Add(ctx context.Context, userID, passwordHash string) error {
	_, err := r.db.Exec(ctx,
		`INSERT INTO auth_password_history (user_id, password_hash) VALUES ($1, $2)`,
		userID, passwordHash)
	return err
}

func (r *PasswordHistoryRepo) IsPasswordReused(ctx context.Context, userID, passwordHash string) (bool, error) {
	var count int
	err := r.db.QueryRow(ctx,
		`SELECT COUNT(*)::int
		 FROM (
		   SELECT password_hash FROM auth_password_history
		   WHERE user_id = $1
		   ORDER BY created_at DESC
		   LIMIT 5
		 ) recent
		 WHERE password_hash = $2`,
		userID, passwordHash,
	).Scan(&count)
	if err != nil {
		return false, err
	}
	return count > 0, nil
}

func (r *PasswordHistoryRepo) PruneToLastFive(ctx context.Context, userID string) error {
	_, err := r.db.Exec(ctx,
		`DELETE FROM auth_password_history
		 WHERE user_id = $1
		   AND id NOT IN (
		     SELECT id FROM auth_password_history
		     WHERE user_id = $1
		     ORDER BY created_at DESC
		     LIMIT 5
		   )`,
		userID)
	return err
}

func (r *PasswordHistoryRepo) UpdatePasswordChangedAt(ctx context.Context, userID string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE auth_users SET password_changed_at = NOW() WHERE id = $1`,
		userID)
	return err
}

func (r *PasswordHistoryRepo) GetPasswordChangedAt(ctx context.Context, userID string) (*time.Time, error) {
	var t *time.Time
	err := r.db.QueryRow(ctx,
		`SELECT password_changed_at FROM auth_users WHERE id = $1`,
		userID,
	).Scan(&t)
	if err != nil {
		return nil, err
	}
	return t, nil
}
