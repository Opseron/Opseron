package handlers

import (
	"context"
	"net/http"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/audit"
	"github.com/opseron/auth-service/internal/config"
	"github.com/opseron/auth-service/internal/repository"
	"github.com/rs/zerolog/log"
)

// ── Custom Roles (P1.2 1b) ─────────────────────────────────────────────────────
// Tenant-defined roles with per-module permissions, hierarchy inheritance and
// per-user assignments. All endpoints are admin-only and audit-logged.

type CustomRolesHandler struct {
	cfg     *config.Config
	db      *pgxpool.Pool
	tenants *repository.TenantRepo
	users   *repository.UserRepo
	roles   *repository.CustomRoleRepo
	hier    *repository.RoleHierarchyRepo
}

func NewCustomRolesHandler(cfg *config.Config, db *pgxpool.Pool, tenants *repository.TenantRepo, users *repository.UserRepo, roles *repository.CustomRoleRepo, hier *repository.RoleHierarchyRepo) *CustomRolesHandler {
	return &CustomRolesHandler{cfg: cfg, db: db, tenants: tenants, users: users, roles: roles, hier: hier}
}

var customRoleNameRe = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,63}$`)

// requireAdmin resolves the actor from gateway headers and verifies they are
// an admin (or super_admin) of the tenant.
func (h *CustomRolesHandler) requireAdmin(c *gin.Context) (actorID, tenantID string, ok bool) {
	actorID = c.GetHeader("x-user-id")
	tenantID = c.GetHeader("x-tenant-id")
	role := c.GetHeader("x-user-role")
	if actorID == "" || tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return "", "", false
	}
	if role != "admin" && role != "super_admin" {
		c.JSON(403, gin.H{"error": "Admin access required"})
		return "", "", false
	}
	actor, _ := h.users.FindByIDAndTenant(c.Request.Context(), actorID, tenantID)
	if actor == nil || !actor.IsActive {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return "", "", false
	}
	return actorID, tenantID, true
}

// writeAdminAudit logs admin actions through the shared audit pipeline.
func writeAdminAudit(ctx context.Context, c *gin.Context, db *pgxpool.Pool, tenantID, userID, action, resourceType, resourceID string, outcome string) {
	if err := audit.WriteEvent(ctx, db, audit.AuditEvent{
		TenantID:     tenantID,
		UserID:       &userID,
		Action:       action,
		Category:     "ADMIN",
		Outcome:      outcome,
		Severity:     "info",
		IP:           clientIPFromCtx(c),
		UserAgent:    c.Request.UserAgent(),
		ResourceType: resourceType,
		ResourceID:   resourceID,
		ServiceName:  "auth-service",
		Version:      "1.0",
	}); err != nil {
		log.Warn().Err(err).Str("action", action).Msg("custom roles: audit write failed")
	}
}

// roleNameConflict reports whether name collides with a SYSTEM role.
func roleNameConflict(name string) bool { return validRoles[name] }

// ── GET /admin/roles ──────────────────────────────────────────────────────────

func (h *CustomRolesHandler) List(c *gin.Context) {
	_, tenantID, ok := h.requireAdmin(c)
	if !ok {
		return
	}
	ctx := c.Request.Context()

	roles, err := h.roles.List(ctx, tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	result := make([]gin.H, 0, len(roles))
	for _, r := range roles {
		perms, _ := h.roles.ListPermissions(ctx, tenantID, r.RoleName)
		parent, hasParent, _ := h.roles.ParentOf(ctx, tenantID, r.RoleName)
		entry := gin.H{
			"roleName":    r.RoleName,
			"description": r.Description,
			"createdBy":   r.CreatedBy,
			"permissions": perms,
		}
		if hasParent {
			entry["inheritsFrom"] = parent
		}
		result = append(result, entry)
	}
	c.JSON(200, result)
}

// ── POST /admin/roles ─────────────────────────────────────────────────────────

type customRoleCreateReq struct {
	RoleName    string                            `json:"roleName" binding:"required"`
	Description string                            `json:"description"`
	Permissions []repository.CustomRolePermission `json:"permissions"`
}

func (h *CustomRolesHandler) Create(c *gin.Context) {
	actorID, tenantID, ok := h.requireAdmin(c)
	if !ok {
		return
	}

	var body customRoleCreateReq
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "Validation Error", "details": err.Error()})
		return
	}
	name := strings.ToLower(strings.TrimSpace(body.RoleName))
	if !customRoleNameRe.MatchString(name) {
		c.JSON(422, gin.H{"error": "Role name must be 1-64 lowercase alphanumerics, '-' or '_' (must not start with a digit separator)"})
		return
	}
	if roleNameConflict(name) {
		c.JSON(409, gin.H{"error": "Role name collides with a system role"})
		return
	}

	ctx := c.Request.Context()
	existing, err := h.roles.Find(ctx, tenantID, name)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if existing != nil {
		c.JSON(409, gin.H{"error": "Role already exists"})
		return
	}

	if err := h.roles.Create(ctx, tenantID, name, body.Description, actorID); err != nil {
		if isDuplicateKey(err) {
			c.JSON(409, gin.H{"error": "Role already exists"})
			return
		}
		log.Error().Err(err).Msg("custom roles: create")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if body.Permissions != nil {
		if err := h.roles.Update(ctx, tenantID, name, body.Description, body.Permissions); err != nil {
			log.Error().Err(err).Msg("custom roles: set permissions on create")
		}
	}

	writeAdminAudit(ctx, c, h.db, tenantID, actorID, "CUSTOM_ROLE_CREATE", "custom_role", name, "success")
	c.JSON(http.StatusCreated, gin.H{"ok": true, "roleName": name})
}

// ── PATCH /admin/roles/:roleName ──────────────────────────────────────────────

type customRoleUpdateReq struct {
	Description string                            `json:"description"`
	Permissions []repository.CustomRolePermission `json:"permissions"`
}

func (h *CustomRolesHandler) Update(c *gin.Context) {
	actorID, tenantID, ok := h.requireAdmin(c)
	if !ok {
		return
	}
	roleName := c.Param("roleName")

	var body customRoleUpdateReq
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "Validation Error", "details": err.Error()})
		return
	}

	ctx := c.Request.Context()
	existing, _ := h.roles.Find(ctx, tenantID, roleName)
	if existing == nil {
		c.JSON(404, gin.H{"error": "Role not found"})
		return
	}

	if err := h.roles.Update(ctx, tenantID, roleName, body.Description, body.Permissions); err != nil {
		log.Error().Err(err).Msg("custom roles: update")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	writeAdminAudit(ctx, c, h.db, tenantID, actorID, "CUSTOM_ROLE_UPDATE", "custom_role", roleName, "success")
	c.JSON(200, gin.H{"ok": true})
}

// ── DELETE /admin/roles/:roleName ─────────────────────────────────────────────

func (h *CustomRolesHandler) Delete(c *gin.Context) {
	actorID, tenantID, ok := h.requireAdmin(c)
	if !ok {
		return
	}
	roleName := c.Param("roleName")

	ctx := c.Request.Context()
	existing, _ := h.roles.Find(ctx, tenantID, roleName)
	if existing == nil {
		c.JSON(404, gin.H{"error": "Role not found"})
		return
	}

	if err := h.roles.Delete(ctx, tenantID, roleName); err != nil {
		log.Error().Err(err).Msg("custom roles: delete")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	writeAdminAudit(ctx, c, h.db, tenantID, actorID, "CUSTOM_ROLE_DELETE", "custom_role", roleName, "success")
	c.JSON(200, gin.H{"ok": true})
}

// ── POST /admin/roles/:roleName/assign ────────────────────────────────────────

func (h *CustomRolesHandler) Assign(c *gin.Context) {
	actorID, tenantID, ok := h.requireAdmin(c)
	if !ok {
		return
	}
	roleName := c.Param("roleName")

	var body struct {
		UserID string `json:"userId" binding:"required,uuid"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "userId is required"})
		return
	}

	ctx := c.Request.Context()
	existing, _ := h.roles.Find(ctx, tenantID, roleName)
	if existing == nil {
		c.JSON(404, gin.H{"error": "Role not found"})
		return
	}
	target, _ := h.users.FindByIDAndTenant(ctx, body.UserID, tenantID)
	if target == nil {
		c.JSON(404, gin.H{"error": "User not found in your organization"})
		return
	}

	if err := h.roles.AssignRole(ctx, tenantID, body.UserID, roleName, actorID); err != nil {
		log.Error().Err(err).Msg("custom roles: assign")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	writeAdminAudit(ctx, c, h.db, tenantID, actorID, "CUSTOM_ROLE_ASSIGN", "custom_role", roleName+"→"+body.UserID, "success")
	c.JSON(200, gin.H{"ok": true})
}

// ── POST /admin/roles/:roleName/unassign ──────────────────────────────────────

func (h *CustomRolesHandler) Unassign(c *gin.Context) {
	actorID, tenantID, ok := h.requireAdmin(c)
	if !ok {
		return
	}
	roleName := c.Param("roleName")

	var body struct {
		UserID string `json:"userId" binding:"required,uuid"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "userId is required"})
		return
	}

	ctx := c.Request.Context()
	if err := h.roles.UnassignRole(ctx, tenantID, body.UserID, roleName); err != nil {
		log.Error().Err(err).Msg("custom roles: unassign")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	writeAdminAudit(ctx, c, h.db, tenantID, actorID, "CUSTOM_ROLE_UNASSIGN", "custom_role", roleName+"→"+body.UserID, "success")
	c.JSON(200, gin.H{"ok": true})
}

// ── POST /admin/roles/:roleName/inherit ───────────────────────────────────────

func (h *CustomRolesHandler) Inherit(c *gin.Context) {
	actorID, tenantID, ok := h.requireAdmin(c)
	if !ok {
		return
	}
	roleName := c.Param("roleName")

	var body struct {
		InheritsFrom string `json:"inheritsFrom" binding:"required"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "inheritsFrom is required"})
		return
	}
	parent := strings.TrimSpace(body.InheritsFrom)
	if roleNameConflict(parent) || parent == roleName {
		c.JSON(422, gin.H{"error": "Invalid parent role"})
		return
	}

	ctx := c.Request.Context()
	existing, _ := h.roles.Find(ctx, tenantID, roleName)
	if existing == nil {
		c.JSON(404, gin.H{"error": "Role not found"})
		return
	}
	parentRole, _ := h.roles.Find(ctx, tenantID, parent)
	if parentRole == nil {
		c.JSON(404, gin.H{"error": "Parent role not found"})
		return
	}

	// Cycle guard: walking up from the new parent must never reach roleName.
	parentFn := func(role string) (string, bool) {
		p, has, err := h.roles.ParentOf(ctx, tenantID, role)
		if err != nil || !has {
			return "", false
		}
		return p, true
	}
	for _, r := range repository.ExpandRoleChain(parent, parentFn, 10) {
		if r == roleName {
			c.JSON(409, gin.H{"error": "Inheritance cycle detected"})
			return
		}
	}

	if err := h.roles.SetInheritance(ctx, tenantID, roleName, parent); err != nil {
		log.Error().Err(err).Msg("custom roles: inherit")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	writeAdminAudit(ctx, c, h.db, tenantID, actorID, "CUSTOM_ROLE_INHERIT", "custom_role", roleName+"→"+parent, "success")
	c.JSON(200, gin.H{"ok": true})
}

// ── POST /admin/role-hierarchy ─────────────────────────────────────────────────
// Manages the SYSTEM role hierarchy (auth_role_hierarchy, migration 0008).

func (h *CustomRolesHandler) SetSystemHierarchy(c *gin.Context) {
	actorID, tenantID, ok := h.requireAdmin(c)
	if !ok {
		return
	}

	var body struct {
		RoleName     string `json:"roleName" binding:"required"`
		InheritsFrom string `json:"inheritsFrom"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "Validation Error", "details": err.Error()})
		return
	}
	roleName := strings.ToLower(strings.TrimSpace(body.RoleName))
	parent := strings.TrimSpace(body.InheritsFrom)
	if !validRoles[roleName] {
		c.JSON(422, gin.H{"error": "roleName must be a system role"})
		return
	}
	if parent != "" && !validRoles[parent] {
		c.JSON(422, gin.H{"error": "inheritsFrom must be a system role"})
		return
	}
	if parent == roleName {
		c.JSON(422, gin.H{"error": "A role cannot inherit from itself"})
		return
	}

	ctx := c.Request.Context()
	if err := h.hier.Set(ctx, tenantID, roleName, parent); err != nil {
		log.Error().Err(err).Msg("custom roles: set system hierarchy")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	writeAdminAudit(ctx, c, h.db, tenantID, actorID, "ROLE_HIERARCHY_UPDATE", "role_hierarchy", roleName, "success")
	c.JSON(200, gin.H{"ok": true, "roleName": roleName, "inheritsFrom": parent})
}
