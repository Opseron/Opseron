package repository

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/models"
)

// UserModuleRoleRepo manages per-user module role overrides.
type UserModuleRoleRepo struct {
	db *pgxpool.Pool
}

func NewUserModuleRoleRepo(db *pgxpool.Pool) *UserModuleRoleRepo {
	return &UserModuleRoleRepo{db: db}
}

// GetForUser returns all module role overrides for a user as a map[moduleId]role.
func (r *UserModuleRoleRepo) GetForUser(ctx context.Context, userID, tenantID string) (map[string]string, error) {
	rows, err := r.db.Query(ctx,
		`SELECT module_id, role FROM auth_user_module_roles
		 WHERE user_id = $1 AND tenant_id = $2`,
		userID, tenantID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	result := make(map[string]string)
	for rows.Next() {
		var moduleID, role string
		if err := rows.Scan(&moduleID, &role); err != nil {
			return nil, err
		}
		result[moduleID] = role
	}
	return result, rows.Err()
}

// Set upserts a module role for a user.
func (r *UserModuleRoleRepo) Set(ctx context.Context, tenantID, userID, moduleID, role string) error {
	_, err := r.db.Exec(ctx,
		`INSERT INTO auth_user_module_roles (tenant_id, user_id, module_id, role)
		 VALUES ($1, $2, $3, $4)
		 ON CONFLICT (tenant_id, user_id, module_id)
		 DO UPDATE SET role = EXCLUDED.role, updated_at = NOW()`,
		tenantID, userID, moduleID, role,
	)
	return err
}

// Delete removes a module role override for a user.
func (r *UserModuleRoleRepo) Delete(ctx context.Context, tenantID, userID, moduleID string) error {
	_, err := r.db.Exec(ctx,
		`DELETE FROM auth_user_module_roles
		 WHERE tenant_id = $1 AND user_id = $2 AND module_id = $3`,
		tenantID, userID, moduleID,
	)
	return err
}

// ListForTenant returns all module role overrides for a tenant (for admin UI).
func (r *UserModuleRoleRepo) ListForTenant(ctx context.Context, tenantID string) ([]models.UserModuleRole, error) {
	rows, err := r.db.Query(ctx,
		`SELECT id, tenant_id, user_id, module_id, role
		 FROM auth_user_module_roles WHERE tenant_id = $1
		 ORDER BY user_id, module_id`,
		tenantID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var result []models.UserModuleRole
	for rows.Next() {
		var m models.UserModuleRole
		if err := rows.Scan(&m.ID, &m.TenantID, &m.UserID, &m.ModuleID, &m.Role); err != nil {
			return nil, err
		}
		result = append(result, m)
	}
	return result, rows.Err()
}
