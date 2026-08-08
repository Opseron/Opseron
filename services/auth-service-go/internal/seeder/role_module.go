package seeder

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/models"
	"github.com/opseron/auth-service/internal/repository"
)

var allModules = []string{
	"leads", "quotations", "crm", "presales",
	"finance", "commerce",
	"hr", "procurement", "catalog", "mrp",
	"tickets", "knowledge",
	"projects",
	"marketing",
	"service",
	"compliance",
	"developer",
	"vendors",
	"reports",
	"config",
}

type scopePerms struct {
	read, write, delete, admin bool
}

var full = scopePerms{true, true, true, true}
var rw = scopePerms{true, true, false, false}
var ro = scopePerms{true, false, false, false}
var rwd = scopePerms{true, true, true, false}

// roleModuleDefaults maps role → module → permissions.
// Mirrors the ROLE_MODULE_DEFAULTS constant in the TypeScript service.
func buildDefaults(tenantID string) []models.RoleModuleScope {
	type entry struct {
		role    string
		modules []string
		perms   scopePerms
	}

	allRW := func(role string) entry { return entry{role, allModules, rw} }
	allRO := func(role string) entry { return entry{role, allModules, ro} }

	entries := []entry{
		{role: "admin", modules: allModules, perms: full},
		allRW("manager"),
		allRO("viewer"),
		allRO("read_only"),
		{role: "sales", modules: []string{"leads", "quotations", "crm"}, perms: rw},
		{role: "presales_engineer", modules: []string{"leads", "presales", "quotations"}, perms: rw},
		{role: "project_manager", modules: []string{"projects"}, perms: rwd},
		{role: "support_engineer", modules: []string{"tickets", "knowledge"}, perms: rw},
		{role: "finance_manager", modules: []string{"finance"}, perms: rwd},
		{role: "finance_manager", modules: []string{"commerce"}, perms: ro},
		{role: "hr_manager", modules: []string{"hr"}, perms: rwd},
		{role: "procurement_manager", modules: []string{"procurement"}, perms: rwd},
		{role: "procurement_manager", modules: []string{"catalog"}, perms: ro},
		{role: "mrp_operator", modules: []string{"mrp"}, perms: rw},
		{role: "mrp_operator", modules: []string{"catalog", "procurement"}, perms: ro},
		{role: "compliance_officer", modules: []string{"compliance"}, perms: rwd},
		{role: "compliance_officer", modules: []string{"reports"}, perms: ro},
		{role: "marketing_manager", modules: []string{"marketing"}, perms: rwd},
		{role: "marketing_manager", modules: []string{"crm"}, perms: ro},
		{role: "developer", modules: []string{"developer"}, perms: full},
		{role: "billing_admin", modules: []string{"commerce"}, perms: rw},
	}

	var rows []models.RoleModuleScope
	for _, e := range entries {
		for _, mod := range e.modules {
			rows = append(rows, models.RoleModuleScope{
				TenantID:  tenantID,
				Role:      e.role,
				ModuleID:  mod,
				CanRead:   e.perms.read,
				CanWrite:  e.perms.write,
				CanDelete: e.perms.delete,
				CanAdmin:  e.perms.admin,
			})
		}
	}
	return rows
}

// BuildDefaults returns the default role/module scope rows for a tenant.
func BuildDefaults(tenantID string) []models.RoleModuleScope {
	return buildDefaults(tenantID)
}

// SeedRoleModuleScope inserts default role/module permissions for a new tenant.
func SeedRoleModuleScope(ctx context.Context, repo *repository.RoleModuleScopeRepo, tenantID string) error {
	rows := BuildDefaults(tenantID)
	return repo.BulkInsert(ctx, rows)
}

// systemRoleHierarchy seeds the default system-role inheritance chain
// (auth_role_hierarchy, migration 0008): admin inherits manager, manager
// inherits sales, sales inherits viewer. Permissions evaluation walks this
// chain (getEffectiveRoles, max 10 levels) so a child role always carries its
// ancestors' scope as a fallback.
var systemRoleHierarchy = []struct{ role, parent string }{
	{"admin", "manager"},
	{"manager", "sales"},
	{"sales", "viewer"},
}

// SeedRoleHierarchy upserts the default system-role hierarchy for a tenant.
// The upsert also repairs the migration-0008 placeholder row (admin → NULL).
func SeedRoleHierarchy(ctx context.Context, pool *pgxpool.Pool, tenantID string) error {
	repo := repository.NewRoleHierarchyRepo(pool)
	for _, h := range systemRoleHierarchy {
		if err := repo.Set(ctx, tenantID, h.role, h.parent); err != nil {
			return err
		}
	}
	return nil
}
