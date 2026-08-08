package handlers

import (
	"fmt"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

type CrossBranchGrantHandler struct{ db *pgxpool.Pool }

func NewCrossBranchGrantHandler(db *pgxpool.Pool) *CrossBranchGrantHandler {
	return &CrossBranchGrantHandler{db}
}

// POST /grants/cross-branch
func (h *CrossBranchGrantHandler) Create(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	var body struct {
		GrantorID    string    `json:"grantorId" binding:"required,uuid"`
		GranteeID    string    `json:"granteeId" binding:"required,uuid"`
		BranchID     string    `json:"branchId" binding:"required,uuid"`
		AccessLevel  string    `json:"accessLevel" binding:"required"`
		Reason       string    `json:"reason" binding:"required"`
		ValidUntil   time.Time `json:"validUntil" binding:"required"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	if body.AccessLevel != "read" && body.AccessLevel != "write" {
		c.JSON(400, gin.H{"error": "accessLevel must be 'read' or 'write'"})
		return
	}

	// Verify grantor is admin or branch-manager
	var grantorRole string
	err := h.db.QueryRow(c.Request.Context(),
		`SELECT role FROM auth_users WHERE id = $1 AND tenant_id = $2 AND is_active = true`,
		body.GrantorID, tenantID,
	).Scan(&grantorRole)
	if err != nil {
		c.JSON(403, gin.H{"error": "Forbidden: grantor not found or inactive"})
		return
	}
	if grantorRole != "admin" && grantorRole != "branch-manager" {
		c.JSON(403, gin.H{"error": "Forbidden: only admins and branch-managers can grant cross-branch access"})
		return
	}

	// Verify branch belongs to tenant
	var branchExists bool
	_ = h.db.QueryRow(c.Request.Context(),
		`SELECT EXISTS(SELECT 1 FROM auth_tenant_branches WHERE id = $1 AND root_tenant_id = $2)`,
		body.BranchID, tenantID,
	).Scan(&branchExists)
	if !branchExists {
		c.JSON(400, gin.H{"error": "Branch not found in this tenant"})
		return
	}

	var id string
	err = h.db.QueryRow(c.Request.Context(),
		`INSERT INTO auth_cross_branch_grants
			(tenant_id, grantor_id, grantee_id, branch_id, access_level, reason, valid_until)
		 VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
		tenantID, body.GrantorID, body.GranteeID, body.BranchID,
		body.AccessLevel, body.Reason, body.ValidUntil,
	).Scan(&id)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(http.StatusCreated, gin.H{"id": id, "ok": true})
}

// GET /grants/cross-branch
func (h *CrossBranchGrantHandler) List(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	granteeID := c.Query("granteeId")
	branchID := c.Query("branchId")
	includeRevoked := c.Query("includeRevoked") == "true"

	query := `SELECT id, tenant_id, grantor_id, grantee_id, branch_id,
	                  access_level, reason, valid_from, valid_until, revoked_at, created_at
	           FROM auth_cross_branch_grants WHERE tenant_id = $1`
	args := []interface{}{tenantID}
	argIdx := 2

	if granteeID != "" {
		query += fmt.Sprintf(" AND grantee_id = $%d", argIdx)
		args = append(args, granteeID)
		argIdx++
	}
	if branchID != "" {
		query += fmt.Sprintf(" AND branch_id = $%d", argIdx)
		args = append(args, branchID)
		argIdx++
	}
	if !includeRevoked {
		query += " AND revoked_at IS NULL"
	}

	query += " ORDER BY created_at DESC"

	rows, err := h.db.Query(c.Request.Context(), query, args...)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	defer rows.Close()

	var grants []map[string]interface{}
	for rows.Next() {
		var id, tenantIDv, grantorID, granteeID, branchIDv, accessLevel, reason string
		var validFrom, validUntil, createdAt time.Time
		var revokedAt *time.Time

		if err := rows.Scan(&id, &tenantIDv, &grantorID, &granteeID, &branchIDv,
			&accessLevel, &reason, &validFrom, &validUntil, &revokedAt, &createdAt); err != nil {
			continue
		}
		grants = append(grants, map[string]interface{}{
			"id":          id,
			"tenantId":    tenantIDv,
			"grantorId":   grantorID,
			"granteeId":   granteeID,
			"branchId":    branchIDv,
			"accessLevel": accessLevel,
			"reason":      reason,
			"validFrom":   validFrom,
			"validUntil":  validUntil,
			"revokedAt":   revokedAt,
			"createdAt":   createdAt,
		})
	}
	if grants == nil {
		grants = []map[string]interface{}{}
	}
	c.JSON(200, grants)
}

// GET /grants/cross-branch/:id
func (h *CrossBranchGrantHandler) GetByID(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	id := c.Param("id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	var gid, tenantIDv, grantorID, granteeID, branchIDv, accessLevel, reason string
	var validFrom, validUntil, createdAt time.Time
	var revokedAt *time.Time

	err := h.db.QueryRow(c.Request.Context(),
		`SELECT id, tenant_id, grantor_id, grantee_id, branch_id,
		        access_level, reason, valid_from, valid_until, revoked_at, created_at
		 FROM auth_cross_branch_grants WHERE id = $1 AND tenant_id = $2`,
		id, tenantID,
	).Scan(&gid, &tenantIDv, &grantorID, &granteeID, &branchIDv,
		&accessLevel, &reason, &validFrom, &validUntil, &revokedAt, &createdAt)
	if err != nil {
		c.JSON(404, gin.H{"error": "Grant not found"})
		return
	}

	c.JSON(200, gin.H{
		"id":          gid,
		"tenantId":    tenantIDv,
		"grantorId":   grantorID,
		"granteeId":   granteeID,
		"branchId":    branchIDv,
		"accessLevel": accessLevel,
		"reason":      reason,
		"validFrom":   validFrom,
		"validUntil":  validUntil,
		"revokedAt":   revokedAt,
		"createdAt":   createdAt,
	})
}

// DELETE /grants/cross-branch/:id
func (h *CrossBranchGrantHandler) Revoke(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	id := c.Param("id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	tag, err := h.db.Exec(c.Request.Context(),
		`UPDATE auth_cross_branch_grants SET revoked_at = NOW()
		 WHERE id = $1 AND tenant_id = $2 AND revoked_at IS NULL`,
		id, tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if tag.RowsAffected() == 0 {
		c.JSON(404, gin.H{"error": "Grant not found or already revoked"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

// POST /grants/cross-branch/check
func (h *CrossBranchGrantHandler) Check(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	var body struct {
		UserID      string `json:"userId" binding:"required,uuid"`
		BranchID    string `json:"branchId" binding:"required,uuid"`
		AccessLevel string `json:"accessLevel"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}

	// Check if user has a direct assignment on the branch
	var directLevel string
	err := h.db.QueryRow(c.Request.Context(),
		`SELECT access_level FROM auth_tenant_branch_users
		 WHERE branch_id = $1 AND user_id = $2 AND root_tenant_id = $3`,
		body.BranchID, body.UserID, tenantID,
	).Scan(&directLevel)
	if err == nil {
		if body.AccessLevel == "" || directLevel == body.AccessLevel || directLevel == "admin" {
			c.JSON(200, gin.H{"active": true, "source": "direct", "accessLevel": directLevel})
			return
		}
	}

	// Check cross-branch grant (active, not revoked, not expired)
	var grantID, grantLevel string
	err = h.db.QueryRow(c.Request.Context(),
		`SELECT id, access_level FROM auth_cross_branch_grants
		 WHERE tenant_id = $1 AND grantee_id = $2 AND branch_id = $3
		   AND revoked_at IS NULL AND valid_until > NOW()
		 ORDER BY created_at DESC LIMIT 1`,
		tenantID, body.UserID, body.BranchID,
	).Scan(&grantID, &grantLevel)

	if err != nil {
		c.JSON(200, gin.H{"active": false, "source": nil, "accessLevel": nil})
		return
	}

	if body.AccessLevel != "" && grantLevel != body.AccessLevel && grantLevel != "admin" {
		c.JSON(200, gin.H{"active": false, "source": "cross_branch", "accessLevel": grantLevel, "reason": "insufficient access level"})
		return
	}

	c.JSON(200, gin.H{"active": true, "source": "cross_branch", "grantId": grantID, "accessLevel": grantLevel})
}

// POST /grants/cross-branch/effective
func (h *CrossBranchGrantHandler) EffectiveBranches(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	var body struct {
		UserID string `json:"userId" binding:"required,uuid"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}

	// Direct branch assignments + cross-branch grants via LTREE inheritance
	rows, err := h.db.Query(c.Request.Context(),
		`SELECT DISTINCT b.id, b.name, b.slug, b.path::text, b.level,
		        COALESCE(bu.access_level, cbg.access_level) as effective_level,
		        CASE WHEN bu.id IS NOT NULL THEN 'direct'
		             WHEN cbg.id IS NOT NULL THEN 'cross_branch'
		        END as source
		 FROM auth_tenant_branches b
		 LEFT JOIN auth_tenant_branch_users bu
		   ON bu.branch_id = b.id AND bu.user_id = $2 AND bu.root_tenant_id = $1
		 LEFT JOIN auth_cross_branch_grants cbg
		   ON cbg.branch_id = b.id AND cbg.grantee_id = $2 AND cbg.tenant_id = $1
		   AND cbg.revoked_at IS NULL AND cbg.valid_until > NOW()
		 WHERE b.root_tenant_id = $1
		   AND (bu.id IS NOT NULL OR cbg.id IS NOT NULL)
		 ORDER BY b.path`,
		tenantID, body.UserID,
	)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	defer rows.Close()

	var branches []map[string]interface{}
	for rows.Next() {
		var id, name, slug, pathStr string
		var level int
		var effectiveLevel, source string
		if err := rows.Scan(&id, &name, &slug, &pathStr, &level, &effectiveLevel, &source); err != nil {
			continue
		}
		branches = append(branches, map[string]interface{}{
			"id": id, "name": name, "slug": slug,
			"path": pathStr, "level": level,
			"effectiveLevel": effectiveLevel, "source": source,
		})
	}
	if branches == nil {
		branches = []map[string]interface{}{}
	}
	c.JSON(200, branches)
}
