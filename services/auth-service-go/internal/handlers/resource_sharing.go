package handlers

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

type ResourceSharingHandler struct{ db *pgxpool.Pool }

func NewResourceSharingHandler(db *pgxpool.Pool) *ResourceSharingHandler {
	return &ResourceSharingHandler{db}
}

// POST /api/v1/branches/:branchID/share
func (h *ResourceSharingHandler) Share(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	userID := c.GetHeader("x-user-id")
	sourceBranchID := c.Param("branchID")
	if tenantID == "" || userID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id or x-user-id"})
		return
	}

	var body struct {
		TargetBranchID  string     `json:"targetBranchId" binding:"required,uuid"`
		ResourceType    string     `json:"resourceType" binding:"required"`
		ResourceID      string     `json:"resourceId" binding:"required,uuid"`
		PermissionLevel string     `json:"permissionLevel"`
		ExpiresAt       *time.Time `json:"expiresAt"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	if body.PermissionLevel == "" {
		body.PermissionLevel = "read"
	}
	if body.PermissionLevel != "read" && body.PermissionLevel != "write" && body.PermissionLevel != "admin" {
		c.JSON(400, gin.H{"error": "permissionLevel must be 'read', 'write', or 'admin'"})
		return
	}

	// Validate source branch exists in tenant
	var srcExists bool
	_ = h.db.QueryRow(c.Request.Context(),
		`SELECT EXISTS(SELECT 1 FROM auth_tenant_branches WHERE id=$1 AND root_tenant_id=$2)`,
		sourceBranchID, tenantID,
	).Scan(&srcExists)
	if !srcExists {
		c.JSON(400, gin.H{"error": "Source branch not found in tenant"})
		return
	}

	// Validate target branch exists in tenant
	var tgtExists bool
	_ = h.db.QueryRow(c.Request.Context(),
		`SELECT EXISTS(SELECT 1 FROM auth_tenant_branches WHERE id=$1 AND root_tenant_id=$2)`,
		body.TargetBranchID, tenantID,
	).Scan(&tgtExists)
	if !tgtExists {
		c.JSON(400, gin.H{"error": "Target branch not found in tenant"})
		return
	}

	// Check user has branch:share permission
	var userRole string
	_ = h.db.QueryRow(c.Request.Context(),
		`SELECT role FROM auth_users WHERE id=$1 AND tenant_id=$2 AND is_active=true`,
		userID, tenantID,
	).Scan(&userRole)
	if userRole != "admin" && userRole != "tenant_owner" && userRole != "branch-manager" {
		c.JSON(403, gin.H{"error": "Forbidden: requires admin, tenant_owner, or branch-manager role"})
		return
	}

	// Verify user is assigned to source branch (or is global admin)
	if userRole != "admin" && userRole != "tenant_owner" {
		var hasBranch bool
		_ = h.db.QueryRow(c.Request.Context(),
			`SELECT EXISTS(SELECT 1 FROM auth_tenant_branch_users WHERE user_id=$1 AND branch_id=$2 AND root_tenant_id=$3)`,
			userID, sourceBranchID, tenantID,
		).Scan(&hasBranch)
		if !hasBranch {
			c.JSON(403, gin.H{"error": "You must be assigned to the source branch to share resources"})
			return
		}
	}

	// Prevent sharing with itself
	if sourceBranchID == body.TargetBranchID {
		c.JSON(400, gin.H{"error": "Cannot share a resource with the source branch"})
		return
	}

	var id string
	err := h.db.QueryRow(c.Request.Context(),
		`INSERT INTO branch_resource_sharing
			(tenant_id, source_branch_id, target_branch_id, resource_type, resource_id, permission_level, shared_by, expires_at)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
		tenantID, sourceBranchID, body.TargetBranchID, body.ResourceType, body.ResourceID,
		body.PermissionLevel, userID, body.ExpiresAt,
	).Scan(&id)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	// Audit log
	_, _ = h.db.Exec(c.Request.Context(),
		`INSERT INTO auth_audit_log (tenant_id, actor_id, action, resource_type, resource_id, details)
		 VALUES ($1,$2,'branch_resource_share', $3, $4,
		   jsonb_build_object('source_branch_id', $5, 'target_branch_id', $6, 'permission_level', $7, 'share_id', $8))`,
		tenantID, userID, body.ResourceType, body.ResourceID, sourceBranchID, body.TargetBranchID, body.PermissionLevel, id)

	c.JSON(http.StatusCreated, gin.H{"id": id, "ok": true})
}

// DELETE /api/v1/branches/:branchID/share/:shareID
func (h *ResourceSharingHandler) Revoke(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	userID := c.GetHeader("x-user-id")
	shareID := c.Param("shareID")
	if tenantID == "" || userID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id or x-user-id"})
		return
	}

	// Verify user has admin/branch-manager role
	var userRole string
	_ = h.db.QueryRow(c.Request.Context(),
		`SELECT role FROM auth_users WHERE id=$1 AND tenant_id=$2 AND is_active=true`,
		userID, tenantID,
	).Scan(&userRole)
	if userRole != "admin" && userRole != "tenant_owner" && userRole != "branch-manager" {
		c.JSON(403, gin.H{"error": "Forbidden: requires admin, tenant_owner, or branch-manager role"})
		return
	}

	tag, err := h.db.Exec(c.Request.Context(),
		`DELETE FROM branch_resource_sharing WHERE id=$1 AND tenant_id=$2`, shareID, tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if tag.RowsAffected() == 0 {
		c.JSON(404, gin.H{"error": "Share record not found"})
		return
	}

	_, _ = h.db.Exec(c.Request.Context(),
		`INSERT INTO auth_audit_log (tenant_id, actor_id, action, resource_type, resource_id, details)
		 VALUES ($1,$2,'branch_resource_share_revoke', 'branch_resource_sharing', $3,
		   jsonb_build_object('share_id', $3))`,
		tenantID, userID, shareID)

	c.JSON(200, gin.H{"ok": true})
}

// GET /api/v1/branches/:branchID/shared-to-me
// Returns all resources shared TO the current user's branch.
func (h *ResourceSharingHandler) ListSharedToBranch(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	userID := c.GetHeader("x-user-id")
	branchID := c.Param("branchID")
	if tenantID == "" || userID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id or x-user-id"})
		return
	}

	permFilter := c.Query("minPermission")
	if permFilter == "" {
		permFilter = "read"
	}

	rows, err := h.db.Query(c.Request.Context(),
		`SELECT brs.id, brs.source_branch_id, brs.target_branch_id,
		        brs.resource_type, brs.resource_id, brs.permission_level,
		        brs.shared_by, brs.expires_at, brs.created_at,
		        src.name AS source_branch_name
		 FROM branch_resource_sharing brs
		 JOIN auth_tenant_branches src ON src.id = brs.source_branch_id
		 WHERE brs.tenant_id = $1 AND brs.target_branch_id = $2
		   AND (brs.expires_at IS NULL OR brs.expires_at > NOW())
		   AND (
		     ($3 = 'read')
		     OR ($3 = 'write' AND brs.permission_level IN ('write', 'admin'))
		     OR ($3 = 'admin' AND brs.permission_level = 'admin')
		   )
		 ORDER BY brs.created_at DESC`, tenantID, branchID, permFilter)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	defer rows.Close()

	var result []map[string]interface{}
	for rows.Next() {
		var id, sourceBranchID, targetBranchID, resourceType, resourceID, permissionLevel, sharedBy, srcName string
		var expiresAt *time.Time
		var createdAt time.Time
		if err := rows.Scan(&id, &sourceBranchID, &targetBranchID, &resourceType, &resourceID,
			&permissionLevel, &sharedBy, &expiresAt, &createdAt, &srcName); err != nil {
			continue
		}
		result = append(result, map[string]interface{}{
			"id":               id,
			"sourceBranchId":   sourceBranchID,
			"targetBranchId":   targetBranchID,
			"resourceType":     resourceType,
			"resourceId":       resourceID,
			"permissionLevel":  permissionLevel,
			"sharedBy":         sharedBy,
			"expiresAt":        expiresAt,
			"createdAt":        createdAt,
			"sourceBranchName": srcName,
		})
	}
	if result == nil {
		result = []map[string]interface{}{}
	}
	c.JSON(200, result)
}

// GET /api/v1/resources/shared?type=X&id=Y
// Returns all branches a specific resource is shared with.
func (h *ResourceSharingHandler) ListSharedResources(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	resourceType := c.Query("type")
	resourceID := c.Query("id")
	if resourceType == "" || resourceID == "" {
		c.JSON(400, gin.H{"error": "Query params 'type' and 'id' are required"})
		return
	}

	rows, err := h.db.Query(c.Request.Context(),
		`SELECT brs.id, brs.source_branch_id, brs.target_branch_id,
		        brs.permission_level, brs.shared_by, brs.expires_at, brs.created_at,
		        tgt.name AS target_branch_name
		 FROM branch_resource_sharing brs
		 JOIN auth_tenant_branches tgt ON tgt.id = brs.target_branch_id
		 WHERE brs.tenant_id = $1 AND brs.resource_type = $2 AND brs.resource_id = $3::uuid
		   AND (brs.expires_at IS NULL OR brs.expires_at > NOW())
		 ORDER BY brs.created_at DESC`, tenantID, resourceType, resourceID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	defer rows.Close()

	var result []map[string]interface{}
	for rows.Next() {
		var id, sourceBranchID, targetBranchID, permissionLevel, sharedBy, tgtName string
		var expiresAt *time.Time
		var createdAt time.Time
		if err := rows.Scan(&id, &sourceBranchID, &targetBranchID, &permissionLevel,
			&sharedBy, &expiresAt, &createdAt, &tgtName); err != nil {
			continue
		}
		result = append(result, map[string]interface{}{
			"id":               id,
			"sourceBranchId":   sourceBranchID,
			"targetBranchId":   targetBranchID,
			"permissionLevel":  permissionLevel,
			"sharedBy":         sharedBy,
			"expiresAt":        expiresAt,
			"createdAt":        createdAt,
			"targetBranchName": tgtName,
		})
	}
	if result == nil {
		result = []map[string]interface{}{}
	}
	c.JSON(200, result)
}
