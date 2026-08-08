package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/repository"
)

// ── ADR-007 Priority Levels ──────────────────────────────────────────────────
// Lower number = higher priority (explicit deny beats everything).

const (
	PriorityExplicitDeny   = 1
	PriorityExplicitAllow  = 2
	PriorityABAC           = 3
	PriorityBranchOverride = 4
	PriorityCustomRole     = 4
	PriorityGlobalRole     = 5
	PriorityInheritedRole  = 6
	PriorityDefaultDeny    = 7
)

type ResolutionResult struct {
	Allowed  bool
	Priority int
	Source   string
}

// ── Handler ──────────────────────────────────────────────────────────────────

type PermissionsHandler struct {
	db    *pgxpool.Pool
	roles *repository.CustomRoleRepo
}

func NewPermissionsHandler(db *pgxpool.Pool, roles *repository.CustomRoleRepo) *PermissionsHandler {
	return &PermissionsHandler{db, roles}
}

// customRoleAllows maps an action onto the custom role's per-module flags,
// mirroring checkRoleModuleScope for auth_custom_role_permissions.
func customRoleAllows(p *repository.CustomRolePermission, action string) bool {
	if p == nil {
		return false
	}
	switch action {
	case "read":
		return p.CanRead
	case "write":
		return p.CanWrite
	case "delete":
		return p.CanDelete
	case "admin":
		return p.CanAdmin
	}
	return false
}

// ── In-memory permission cache (30s TTL) ──────────────────────────────────────

type permCacheEntry struct {
	allowed bool
	reason  string
	exp     time.Time
}

var (
	permCacheMu sync.RWMutex
	permCache   = map[string]permCacheEntry{}
)

func permCacheKey(tenantID, role, resource, action string) string {
	return tenantID + ":" + role + ":" + resource + ":" + action
}

func getPermCache(key string) (permCacheEntry, bool) {
	permCacheMu.RLock()
	defer permCacheMu.RUnlock()
	e, ok := permCache[key]
	if !ok || time.Now().After(e.exp) {
		return permCacheEntry{}, false
	}
	return e, true
}

func setPermCache(key string, allowed bool, reason string) {
	permCacheMu.Lock()
	defer permCacheMu.Unlock()
	permCache[key] = permCacheEntry{allowed: allowed, reason: reason, exp: time.Now().Add(30 * time.Second)}
}

func invalidatePermCache(tenantID, role, resource, action string) {
	permCacheMu.Lock()
	defer permCacheMu.Unlock()
	delete(permCache, permCacheKey(tenantID, role, resource, action))
}

// ── FIX 1: Role Hierarchy Resolution ─────────────────────────────────────────

// getEffectiveRoles walks the role hierarchy chain (max 10 levels)
// and returns [self, parent, grandparent, ...].
func (h *PermissionsHandler) getEffectiveRoles(ctx context.Context, tenantID, role string) ([]string, error) {
	roles := []string{role}
	current := role
	for i := 0; i < 10; i++ {
		var parent *string
		err := h.db.QueryRow(ctx,
			`SELECT inherits_from FROM auth_role_hierarchy
			 WHERE tenant_id = $1 AND role_name = $2`,
			tenantID, current,
		).Scan(&parent)
		if err != nil || parent == nil {
			break
		}
		roles = append(roles, *parent)
		current = *parent
	}
	return roles, nil
}

// ── FIX 4: Branch Role Resolution ────────────────────────────────────────────

// getBranchRole returns the user's access_level for a specific branch
// by querying auth_tenant_branch_users.
func (h *PermissionsHandler) getBranchRole(ctx context.Context, tenantID, userID, branchID string) (string, error) {
	var role string
	err := h.db.QueryRow(ctx,
		`SELECT bu.access_level FROM auth_tenant_branch_users bu
		 JOIN auth_tenant_branches b ON b.id = bu.branch_id
		 WHERE bu.user_id = $1 AND bu.branch_id = $2 AND b.root_tenant_id = $3
		 LIMIT 1`,
		userID, branchID, tenantID,
	).Scan(&role)
	if err != nil {
		return "", err
	}
	return role, nil
}

// ── Role Module Scope Check ──────────────────────────────────────────────────

func (h *PermissionsHandler) checkRoleModuleScope(ctx context.Context, tenantID, role, module, action string) bool {
	var canRead, canWrite, canDelete, canAdmin bool
	err := h.db.QueryRow(ctx,
		`SELECT can_read, can_write, can_delete, can_admin
		 FROM auth_role_module_scope
		 WHERE tenant_id = $1 AND role = $2 AND module_id = $3`,
		tenantID, role, module,
	).Scan(&canRead, &canWrite, &canDelete, &canAdmin)
	if err != nil {
		return false
	}
	switch action {
	case "read":
		return canRead
	case "write":
		return canWrite
	case "delete":
		return canDelete
	case "admin":
		return canAdmin
	}
	return false
}

// ── Explicit Policy Deny/Allow ───────────────────────────────────────────────

// checkExplicitPolicies queries auth_permission_policies for the given
// resource+action and returns whether any matching policy allows or denies.
// A policy condition with "effect":"deny" is treated as a deny rule.
func (h *PermissionsHandler) checkExplicitPolicies(ctx context.Context, tenantID, resource, action string, roles []string) (allow bool, deny bool, err error) {
	rows, err := h.db.Query(ctx,
		`SELECT roles, condition FROM auth_permission_policies
		 WHERE tenant_id = $1 AND resource = $2 AND action = $3`,
		tenantID, resource, action,
	)
	if err != nil {
		return false, false, err
	}
	defer rows.Close()

	roleSet := make(map[string]bool, len(roles))
	for _, r := range roles {
		roleSet[r] = true
	}

	for rows.Next() {
		var rolesRaw []byte
		var condRaw []byte
		if err := rows.Scan(&rolesRaw, &condRaw); err != nil {
			continue
		}

		var policyRoles []string
		_ = json.Unmarshal(rolesRaw, &policyRoles)

		matched := false
		for _, pr := range policyRoles {
			if roleSet[pr] {
				matched = true
				break
			}
		}
		if !matched {
			continue
		}

		isDeny := false
		if len(condRaw) > 0 {
			var cond map[string]interface{}
			if err := json.Unmarshal(condRaw, &cond); err == nil {
				if eff, ok := cond["effect"].(string); ok && eff == "deny" {
					isDeny = true
				}
			}
		}

		if isDeny {
			deny = true
		} else {
			allow = true
		}
		if allow && deny {
			break
		}
	}
	return allow, deny, nil
}

// ── FIX 3: ABAC Evaluation Integration ───────────────────────────────────────

func (h *PermissionsHandler) evaluateABAC(ctx context.Context, tenantID, userID, role, resource, action string, resourceCtx, envCtx map[string]interface{}) (string, error) {
	return EvaluateABACWithDB(h.db, ctx, tenantID, userID, role, resource, action, resourceCtx, envCtx)
}

// ── Temporary Grant Check ────────────────────────────────────────────────────

// checkTempGrant honours module + optional resource_type/resource_id scoping,
// mirroring the /grants/check semantics in temp_grants.go.
func (h *PermissionsHandler) checkTempGrant(ctx context.Context, tenantID, userID, module, resourceType, resourceID, action string) (string, error) {
	var grantID string
	err := h.db.QueryRow(ctx,
		`SELECT id FROM auth_temporary_grants
		 WHERE tenant_id = $1 AND grantee_id = $2 AND module = $3
		   AND revoked_at IS NULL
		   AND valid_until > NOW()
		   AND (valid_from IS NULL OR valid_from <= NOW())
		   AND (max_uses IS NULL OR use_count < max_uses)
		   AND ($4 = '' OR resource_type IS NULL OR resource_type = $4)
		   AND ($5 = '' OR resource_id IS NULL OR resource_id = $5::uuid)
		   AND ($6 = '' OR action IS NULL OR action = $6)
		 LIMIT 1`,
		tenantID, userID, module, resourceType, resourceID, action,
	).Scan(&grantID)
	if err != nil {
		return "", err
	}
	_, _ = h.db.Exec(ctx,
		`UPDATE auth_temporary_grants SET use_count = use_count + 1 WHERE id = $1`, grantID)
	return grantID, nil
}

// ── POST /permissions/check (ADR-007 compliant) ───────────────────────────────

func (h *PermissionsHandler) Check(c *gin.Context) {
	var body struct {
		Role         string                 `json:"role" binding:"required"`
		Resource     string                 `json:"resource" binding:"required"`
		Action       string                 `json:"action" binding:"required"`
		TenantID     string                 `json:"tenantId" binding:"required,uuid"`
		UserID       string                 `json:"userId,omitempty"`
		BranchID     string                 `json:"branchId,omitempty"`
		ResourceType string                 `json:"resourceType,omitempty"`
		ResourceID   string                 `json:"resourceId,omitempty"`
		ResourceCtx  map[string]interface{} `json:"resourceContext,omitempty"`
		EnvCtx       map[string]interface{} `json:"envContext,omitempty"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}

	key := permCacheKey(body.TenantID, body.Role, body.Resource, body.Action)
	if cached, ok := getPermCache(key); ok && body.UserID == "" && body.BranchID == "" {
		c.JSON(200, gin.H{"allowed": cached.allowed, "reason": cached.reason, "cached": true})
		return
	}

	ctx := c.Request.Context()

	// Resolve role hierarchy chain
	allRoles, _ := h.getEffectiveRoles(ctx, body.TenantID, body.Role)

	// Resolve branch-specific role (FIX 4)
	effectiveRole := body.Role
	if body.BranchID != "" && body.UserID != "" {
		if br, err := h.getBranchRole(ctx, body.TenantID, body.UserID, body.BranchID); err == nil && br != "" {
			effectiveRole = br
		}
	}

	// ── 7-level conflict resolution ──────────────────────────────────────
	var (
		bestAllowPriority = 999
		bestDenyPriority  = 999
		bestAllowSource   string
		bestDenySource    string
	)

	recordAllow := func(prio int, source string) {
		if prio < bestAllowPriority {
			bestAllowPriority = prio
			bestAllowSource = source
		}
	}
	recordDeny := func(prio int, source string) {
		if prio < bestDenyPriority {
			bestDenyPriority = prio
			bestDenySource = source
		}
	}

	// Step 1-2: Explicit deny / allow policies
	allowPol, denyPol, _ := h.checkExplicitPolicies(ctx, body.TenantID, body.Resource, body.Action, allRoles)
	if denyPol {
		recordDeny(PriorityExplicitDeny, "explicit_deny")
	}
	if allowPol {
		recordAllow(PriorityExplicitAllow, "explicit_allow")
	}

	// Step 3: ABAC evaluation
	if body.UserID != "" {
		abacResult, _ := h.evaluateABAC(ctx, body.TenantID, body.UserID, effectiveRole,
			body.Resource, body.Action, body.ResourceCtx, body.EnvCtx)
		switch abacResult {
		case "allow":
			recordAllow(PriorityABAC, "abac_allow")
		case "deny":
			recordDeny(PriorityABAC, "abac_deny")
		}
	}

	// Step 4: Branch role override
	if effectiveRole != body.Role {
		if h.checkRoleModuleScope(ctx, body.TenantID, effectiveRole, body.Resource, body.Action) {
			recordAllow(PriorityBranchOverride, "branch_override")
		} else {
			recordDeny(PriorityBranchOverride, "branch_override")
		}
	}

	// Step 4b: Custom roles (P1.2 1b) — merge the user's custom-role
	// permissions (expanded through the custom hierarchy, cycle-guarded)
	// with the system role_module_scope evaluation. Custom roles are
	// explicit per-user grants, so they outrank the generic global role.
	if body.UserID != "" && h.roles != nil {
		effectiveRoles, _ := h.roles.EffectiveCustomRoles(ctx, body.TenantID, body.UserID)
		for _, customRole := range effectiveRoles {
			perm, err := h.roles.CustomRolePermissionForModule(ctx, body.TenantID, customRole, body.Resource)
			if err != nil || perm == nil {
				continue
			}
			if customRoleAllows(perm, body.Action) {
				recordAllow(PriorityCustomRole, "custom_role:"+customRole)
			}
		}
	}

	// Step 5: Global role
	if h.checkRoleModuleScope(ctx, body.TenantID, body.Role, body.Resource, body.Action) {
		recordAllow(PriorityGlobalRole, "global_role")
	} else {
		recordDeny(PriorityGlobalRole, "global_role")
	}

	// Step 6: Inherited roles (skip the direct role, already checked above)
	for _, inheritedRole := range allRoles {
		if inheritedRole == body.Role {
			continue
		}
		if h.checkRoleModuleScope(ctx, body.TenantID, inheritedRole, body.Resource, body.Action) {
			recordAllow(PriorityInheritedRole, fmt.Sprintf("inherited:%s", inheritedRole))
			break
		}
	}

	// Step 7: Default deny
	recordDeny(PriorityDefaultDeny, "default_deny")

	// ── Deny-wins: if any deny has higher priority (lower number) than the
	//    best allow, the request is denied.
	if bestDenyPriority < bestAllowPriority {
		setPermCache(key, false, bestDenySource)
		c.JSON(200, gin.H{"allowed": false, "reason": bestDenySource, "priority": bestDenyPriority})
		return
	}

	// ── Temporary grants override (lowest-priority pass-through override)
	if body.UserID != "" {
		if grantID, err := h.checkTempGrant(ctx, body.TenantID, body.UserID, body.Resource, body.ResourceType, body.ResourceID, body.Action); err == nil && grantID != "" {
			bestAllowSource = "temporary_grant"
			bestAllowPriority = 0
		}
	}

	setPermCache(key, true, "")
	c.JSON(200, gin.H{"allowed": true, "reason": "", "source": bestAllowSource, "priority": bestAllowPriority})
}

// ── GET /permissions/policies ─────────────────────────────────────────────────

func (h *PermissionsHandler) ListPolicies(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	rows, err := h.db.Query(c.Request.Context(),
		`SELECT id, tenant_id, name, resource, action, condition, roles, created_at
		 FROM auth_permission_policies WHERE tenant_id = $1`, tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	defer rows.Close()

	var policies []map[string]interface{}
	for rows.Next() {
		var id, tenantIDv, name, resource, action string
		var condRaw, rolesRaw []byte
		var createdAt time.Time
		if err := rows.Scan(&id, &tenantIDv, &name, &resource, &action, &condRaw, &rolesRaw, &createdAt); err != nil {
			continue
		}
		var cond, roles interface{}
		_ = json.Unmarshal(condRaw, &cond)
		_ = json.Unmarshal(rolesRaw, &roles)
		policies = append(policies, map[string]interface{}{
			"id": id, "tenantId": tenantIDv, "name": name, "resource": resource,
			"action": action, "condition": cond, "roles": roles, "createdAt": createdAt,
		})
	}
	if policies == nil {
		policies = []map[string]interface{}{}
	}
	c.JSON(200, policies)
}

// ── POST /permissions/policies ────────────────────────────────────────────────

func (h *PermissionsHandler) CreatePolicy(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	var body struct {
		Name      string      `json:"name" binding:"required"`
		Resource  string      `json:"resource" binding:"required"`
		Action    string      `json:"action" binding:"required"`
		Condition interface{} `json:"condition"`
		Roles     []string    `json:"roles" binding:"required,min=1"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}

	condJSON, _ := json.Marshal(body.Condition)
	rolesJSON, _ := json.Marshal(body.Roles)

	var id string
	err := h.db.QueryRow(c.Request.Context(),
		`INSERT INTO auth_permission_policies (tenant_id, name, resource, action, condition, roles)
		 VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
		tenantID, body.Name, body.Resource, body.Action, condJSON, rolesJSON,
	).Scan(&id)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	for _, role := range body.Roles {
		invalidatePermCache(tenantID, role, body.Resource, body.Action)
	}
	c.JSON(http.StatusCreated, gin.H{"id": id, "ok": true})
}

// ── PATCH /permissions/policies/:id ──────────────────────────────────────────

func (h *PermissionsHandler) UpdatePolicy(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	id := c.Param("id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	var body map[string]interface{}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}

	var existingRolesRaw []byte
	var existingResource, existingAction string
	_ = h.db.QueryRow(c.Request.Context(),
		`SELECT roles, resource, action FROM auth_permission_policies WHERE id = $1 AND tenant_id = $2`,
		id, tenantID,
	).Scan(&existingRolesRaw, &existingResource, &existingAction)

	_, err := h.db.Exec(c.Request.Context(),
		`UPDATE auth_permission_policies SET
			name     = COALESCE($3, name),
			resource = COALESCE($4, resource),
			action   = COALESCE($5, action)
		 WHERE id = $1 AND tenant_id = $2`,
		id, tenantID, nilStr(body, "name"), nilStr(body, "resource"), nilStr(body, "action"),
	)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	var existingRoles []string
	_ = json.Unmarshal(existingRolesRaw, &existingRoles)
	for _, role := range existingRoles {
		invalidatePermCache(tenantID, role, existingResource, existingAction)
	}
	c.JSON(200, gin.H{"ok": true})
}

// ── DELETE /permissions/policies/:id ─────────────────────────────────────────

func (h *PermissionsHandler) DeletePolicy(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	id := c.Param("id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	var rolesRaw []byte
	var resource, action string
	_ = h.db.QueryRow(c.Request.Context(),
		`SELECT roles, resource, action FROM auth_permission_policies WHERE id = $1 AND tenant_id = $2`,
		id, tenantID,
	).Scan(&rolesRaw, &resource, &action)

	_, err := h.db.Exec(c.Request.Context(),
		`DELETE FROM auth_permission_policies WHERE id = $1 AND tenant_id = $2`, id, tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	var roles []string
	_ = json.Unmarshal(rolesRaw, &roles)
	for _, role := range roles {
		invalidatePermCache(tenantID, role, resource, action)
	}
	c.JSON(200, gin.H{"ok": true})
}
