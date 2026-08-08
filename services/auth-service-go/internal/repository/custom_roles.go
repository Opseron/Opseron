package repository

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ── Custom Roles (P1.2 1b) ────────────────────────────────────────────────────
// Tables: auth_custom_roles, auth_custom_role_permissions,
//         auth_custom_role_hierarchy, auth_custom_user_roles (migration 0013)

type CustomRoleRepo struct {
	db *pgxpool.Pool
}

func NewCustomRoleRepo(db *pgxpool.Pool) *CustomRoleRepo {
	return &CustomRoleRepo{db: db}
}

// CustomRole is a tenant-defined role.
type CustomRole struct {
	TenantID    string `json:"tenantId"`
	RoleName    string `json:"roleName"`
	Description string `json:"description,omitempty"`
	CreatedBy   string `json:"createdBy,omitempty"`
}

// CustomRolePermission is a module permission entry for a custom role.
type CustomRolePermission struct {
	RoleName string `json:"roleName"`
	Module   string `json:"module"`
	CanRead  bool   `json:"canRead"`
	CanWrite bool   `json:"canWrite"`
	CanDelete bool  `json:"canDelete"`
	CanAdmin  bool  `json:"canAdmin"`
}

// Create inserts a custom role.
func (r *CustomRoleRepo) Create(ctx context.Context, tenantID, roleName, description, createdBy string) error {
	_, err := r.db.Exec(ctx,
		`INSERT INTO auth_custom_roles (tenant_id, role_name, description, created_by)
		 VALUES ($1, $2, NULLIF($3,''), NULLIF($4,'')::uuid)`,
		tenantID, roleName, description, createdBy)
	return err
}

// List returns all custom roles for a tenant.
func (r *CustomRoleRepo) List(ctx context.Context, tenantID string) ([]CustomRole, error) {
	rows, err := r.db.Query(ctx,
		`SELECT tenant_id::text, role_name, COALESCE(description,''), COALESCE(created_by::text,'')
		 FROM auth_custom_roles WHERE tenant_id = $1 ORDER BY role_name`,
		tenantID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var roles []CustomRole
	for rows.Next() {
		var c CustomRole
		if err := rows.Scan(&c.TenantID, &c.RoleName, &c.Description, &c.CreatedBy); err != nil {
			continue
		}
		roles = append(roles, c)
	}
	if roles == nil {
		roles = []CustomRole{}
	}
	return roles, rows.Err()
}

// Find returns a single custom role or nil.
func (r *CustomRoleRepo) Find(ctx context.Context, tenantID, roleName string) (*CustomRole, error) {
	var c CustomRole
	err := r.db.QueryRow(ctx,
		`SELECT tenant_id::text, role_name, COALESCE(description,''), COALESCE(created_by::text,'')
		 FROM auth_custom_roles WHERE tenant_id = $1 AND role_name = $2`,
		tenantID, roleName,
	).Scan(&c.TenantID, &c.RoleName, &c.Description, &c.CreatedBy)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	return &c, nil
}

// Update description (and replaces the permission set when permissions is
// non-nil). Executed inside one transaction.
func (r *CustomRoleRepo) Update(ctx context.Context, tenantID, roleName, description string, permissions []CustomRolePermission) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	if _, err := tx.Exec(ctx,
		`UPDATE auth_custom_roles SET description = COALESCE(NULLIF($3,''), description)
		 WHERE tenant_id = $1 AND role_name = $2`,
		tenantID, roleName, description); err != nil {
		return err
	}

	if permissions != nil {
		if _, err := tx.Exec(ctx,
			`DELETE FROM auth_custom_role_permissions WHERE tenant_id = $1 AND role_name = $2`,
			tenantID, roleName); err != nil {
			return err
		}
		for _, p := range permissions {
			if _, err := tx.Exec(ctx,
				`INSERT INTO auth_custom_role_permissions
					(tenant_id, role_name, module, can_read, can_write, can_delete, can_admin)
				 VALUES ($1,$2,$3,$4,$5,$6,$7)`,
				tenantID, roleName, p.Module, p.CanRead, p.CanWrite, p.CanDelete, p.CanAdmin); err != nil {
				return err
			}
		}
	}

	return tx.Commit(ctx)
}

// Delete removes a custom role (permissions/hierarchy/assignments cascade).
func (r *CustomRoleRepo) Delete(ctx context.Context, tenantID, roleName string) error {
	_, err := r.db.Exec(ctx,
		`DELETE FROM auth_custom_roles WHERE tenant_id = $1 AND role_name = $2`,
		tenantID, roleName)
	return err
}

// ListPermissions returns all permission entries for a role.
func (r *CustomRoleRepo) ListPermissions(ctx context.Context, tenantID, roleName string) ([]CustomRolePermission, error) {
	rows, err := r.db.Query(ctx,
		`SELECT role_name, module, can_read, can_write, can_delete, can_admin
		 FROM auth_custom_role_permissions WHERE tenant_id = $1 AND role_name = $2`,
		tenantID, roleName)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var perms []CustomRolePermission
	for rows.Next() {
		var p CustomRolePermission
		if err := rows.Scan(&p.RoleName, &p.Module, &p.CanRead, &p.CanWrite, &p.CanDelete, &p.CanAdmin); err != nil {
			continue
		}
		perms = append(perms, p)
	}
	if perms == nil {
		perms = []CustomRolePermission{}
	}
	return perms, rows.Err()
}

// SetInheritance sets the parent role for a custom role (upsert).
func (r *CustomRoleRepo) SetInheritance(ctx context.Context, tenantID, roleName, inheritsFrom string) error {
	_, err := r.db.Exec(ctx,
		`INSERT INTO auth_custom_role_hierarchy (tenant_id, role_name, inherits_from)
		 VALUES ($1, $2, $3)
		 ON CONFLICT (tenant_id, role_name)
		 DO UPDATE SET inherits_from = $3`,
		tenantID, roleName, inheritsFrom)
	return err
}

// ClearInheritance removes the parent link.
func (r *CustomRoleRepo) ClearInheritance(ctx context.Context, tenantID, roleName string) error {
	_, err := r.db.Exec(ctx,
		`DELETE FROM auth_custom_role_hierarchy WHERE tenant_id = $1 AND role_name = $2`,
		tenantID, roleName)
	return err
}

// AssignRole assigns a custom role to a user.
func (r *CustomRoleRepo) AssignRole(ctx context.Context, tenantID, userID, roleName, assignedBy string) error {
	_, err := r.db.Exec(ctx,
		`INSERT INTO auth_custom_user_roles (tenant_id, user_id, role_name, assigned_by)
		 VALUES ($1, $2, $3, NULLIF($4,'')::uuid)
		 ON CONFLICT DO NOTHING`,
		tenantID, userID, roleName, assignedBy)
	return err
}

// UnassignRole removes a custom role from a user.
func (r *CustomRoleRepo) UnassignRole(ctx context.Context, tenantID, userID, roleName string) error {
	_, err := r.db.Exec(ctx,
		`DELETE FROM auth_custom_user_roles WHERE tenant_id = $1 AND user_id = $2 AND role_name = $3`,
		tenantID, userID, roleName)
	return err
}

// RolesForUser returns the custom role names assigned to a user.
func (r *CustomRoleRepo) RolesForUser(ctx context.Context, tenantID, userID string) ([]string, error) {
	rows, err := r.db.Query(ctx,
		`SELECT role_name FROM auth_custom_user_roles
		 WHERE tenant_id = $1 AND user_id = $2 ORDER BY role_name`,
		tenantID, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var roles []string
	for rows.Next() {
		var role string
		if err := rows.Scan(&role); err != nil {
			continue
		}
		roles = append(roles, role)
	}
	if roles == nil {
		roles = []string{}
	}
	return roles, rows.Err()
}

// ExpandRoleChain walks a role chain from start using parent(role), which
// returns (parent, ok). Cycle-guarded and bounded by maxDepth (spec: 10).
// Returns [start, parent, grandparent, ...] with duplicates removed.
func ExpandRoleChain(start string, parent func(role string) (string, bool), maxDepth int) []string {
	seen := map[string]bool{}
	var result []string
	var walk func(role string, depth int)
	walk = func(role string, depth int) {
		if depth > maxDepth || seen[role] {
			return
		}
		seen[role] = true
		result = append(result, role)
		next, ok := parent(role)
		if !ok {
			return
		}
		walk(next, depth+1)
	}
	walk(start, 0)
	return result
}

// EffectiveCustomRoles expands the user's custom roles through the custom
// hierarchy (cycle-guarded, max depth 10). Returns [self, parent, ...].
func (r *CustomRoleRepo) EffectiveCustomRoles(ctx context.Context, tenantID, userID string) ([]string, error) {
	assigned, err := r.RolesForUser(ctx, tenantID, userID)
	if err != nil {
		return nil, err
	}

	parent := func(role string) (string, bool) {
		var parent *string
		err := r.db.QueryRow(ctx,
			`SELECT inherits_from FROM auth_custom_role_hierarchy
			 WHERE tenant_id = $1 AND role_name = $2`,
			tenantID, role,
		).Scan(&parent)
		if err != nil || parent == nil || *parent == "" {
			return "", false
		}
		return *parent, true
	}

	var result []string
	for _, role := range assigned {
		result = append(result, ExpandRoleChain(role, parent, 10)...)
	}
	if result == nil {
		result = []string{}
	}
	return result, nil
}

// CustomRolePermissionForModule returns the permission row for a (role, module)
// pair, or nil when absent.
func (r *CustomRoleRepo) CustomRolePermissionForModule(ctx context.Context, tenantID, roleName, module string) (*CustomRolePermission, error) {
	var p CustomRolePermission
	err := r.db.QueryRow(ctx,
		`SELECT role_name, module, can_read, can_write, can_delete, can_admin
		 FROM auth_custom_role_permissions
		 WHERE tenant_id = $1 AND role_name = $2 AND module = $3`,
		tenantID, roleName, module,
	).Scan(&p.RoleName, &p.Module, &p.CanRead, &p.CanWrite, &p.CanDelete, &p.CanAdmin)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	return &p, nil
}

// ParentOf returns the parent of a custom role, or ("", false) when the role
// has no parent link. Used for cycle detection at inheritance time.
func (r *CustomRoleRepo) ParentOf(ctx context.Context, tenantID, roleName string) (string, bool, error) {
	var parent *string
	err := r.db.QueryRow(ctx,
		`SELECT inherits_from FROM auth_custom_role_hierarchy
		 WHERE tenant_id = $1 AND role_name = $2`,
		tenantID, roleName,
	).Scan(&parent)
	if err != nil {
		if err == pgx.ErrNoRows {
			return "", false, nil
		}
		return "", false, err
	}
	if parent == nil || *parent == "" {
		return "", false, nil
	}
	return *parent, true, nil
}
