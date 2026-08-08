package repository

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
)

// ── System Role Hierarchy (auth_role_hierarchy, migration 0008) ───────────────
// Unlike custom-role hierarchy (auth_custom_role_hierarchy), these rows govern
// the SYSTEM roles (validRoles in user.go). Used by the seeder at tenant
// creation and managed via POST /admin/role-hierarchy.

type RoleHierarchyRepo struct {
	db *pgxpool.Pool
}

func NewRoleHierarchyRepo(db *pgxpool.Pool) *RoleHierarchyRepo {
	return &RoleHierarchyRepo{db: db}
}

// Set upserts the parent for a system role. parent == "" removes the row
// (the role becomes a root).
func (r *RoleHierarchyRepo) Set(ctx context.Context, tenantID, roleName, parent string) error {
	if parent == "" {
		_, err := r.db.Exec(ctx,
			`DELETE FROM auth_role_hierarchy WHERE tenant_id = $1 AND role_name = $2`,
			tenantID, roleName)
		return err
	}
	_, err := r.db.Exec(ctx,
		`INSERT INTO auth_role_hierarchy (tenant_id, role_name, inherits_from)
		 VALUES ($1, $2, $3)
		 ON CONFLICT (tenant_id, role_name)
		 DO UPDATE SET inherits_from = $3`,
		tenantID, roleName, parent)
	return err
}

// List returns all hierarchy rows for a tenant.
func (r *RoleHierarchyRepo) List(ctx context.Context, tenantID string) (map[string]string, error) {
	rows, err := r.db.Query(ctx,
		`SELECT role_name, COALESCE(inherits_from, '')
		 FROM auth_role_hierarchy WHERE tenant_id = $1`,
		tenantID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := map[string]string{}
	for rows.Next() {
		var role, parent string
		if err := rows.Scan(&role, &parent); err == nil {
			out[role] = parent
		}
	}
	return out, rows.Err()
}
