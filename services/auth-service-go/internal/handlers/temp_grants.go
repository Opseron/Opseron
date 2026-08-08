package handlers

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

type TempGrantHandler struct{ db *pgxpool.Pool }

var tempGrantCleanupOnce sync.Once

func NewTempGrantHandler(db *pgxpool.Pool) *TempGrantHandler {
	h := &TempGrantHandler{db}
	// FIX 6: Start background cleanup every 24 hours (ADR-007)
	tempGrantCleanupOnce.Do(func() {
		go func() {
			ticker := time.NewTicker(24 * time.Hour)
			defer ticker.Stop()
			// Run once on startup
			h.autoCleanup()
			for range ticker.C {
				h.autoCleanup()
			}
		}()
	})
	return h
}

// autoCleanup removes soft-deleted grants older than 30 days across all tenants.
func (h *TempGrantHandler) autoCleanup() {
	tag, err := h.db.Exec(context.Background(),
		`DELETE FROM auth_temporary_grants
		 WHERE valid_until < NOW() - INTERVAL '30 days'
		 AND revoked_at IS NOT NULL`)
	if err != nil {
		log.Printf("temp_grant auto-cleanup error: %v", err)
		return
	}
	if n := tag.RowsAffected(); n > 0 {
		log.Printf("temp_grant auto-cleanup: removed %d expired grants", n)
	}
}

// POST /grants
func (h *TempGrantHandler) Create(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	var body struct {
		GrantorID    string    `json:"grantorId" binding:"required,uuid"`
		GranteeID    string    `json:"granteeId" binding:"required,uuid"`
		Module       string    `json:"module" binding:"required"`
		ResourceType *string   `json:"resourceType"`
		ResourceID   *string   `json:"resourceId"`
		Action       *string   `json:"action"`
		Role         *string   `json:"role"`
		ValidUntil   time.Time `json:"validUntil" binding:"required"`
		MaxUses      *int      `json:"maxUses"`
		Reason       string    `json:"reason" binding:"required"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}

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
		c.JSON(403, gin.H{"error": "Forbidden: only admins and branch-managers can grant permissions"})
		return
	}

	var id string
	err = h.db.QueryRow(c.Request.Context(),
		`INSERT INTO auth_temporary_grants
			(tenant_id, grantor_id, grantee_id, module, resource_type, resource_id, action, role, valid_until, max_uses, reason)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
		tenantID, body.GrantorID, body.GranteeID, body.Module,
		body.ResourceType, body.ResourceID, body.Action, body.Role,
		body.ValidUntil, body.MaxUses, body.Reason,
	).Scan(&id)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(http.StatusCreated, gin.H{"id": id, "ok": true})
}

// GET /grants
func (h *TempGrantHandler) List(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	granteeID := c.Query("granteeId")
	module := c.Query("module")
	includeRevoked := c.Query("includeRevoked") == "true"

	query := `SELECT id, tenant_id, grantor_id, grantee_id, module, resource_type, resource_id,
	                  action, role, valid_from, valid_until, max_uses, use_count, reason, revoked_at, created_at
	           FROM auth_temporary_grants WHERE tenant_id = $1`
	args := []interface{}{tenantID}
	argIdx := 2

	if granteeID != "" {
		query += fmt.Sprintf(" AND grantee_id = $%d", argIdx)
		args = append(args, granteeID)
		argIdx++
	}
	if module != "" {
		query += fmt.Sprintf(" AND module = $%d", argIdx)
		args = append(args, module)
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
		var id, tenantIDv, grantorID, granteeID, module, reason string
		var resourceType, resourceID, action, role *string
		var validFrom, validUntil, createdAt time.Time
		var maxUses, useCount *int
		var revokedAt *time.Time

		if err := rows.Scan(&id, &tenantIDv, &grantorID, &granteeID, &module,
			&resourceType, &resourceID, &action, &role,
			&validFrom, &validUntil, &maxUses, &useCount, &reason, &revokedAt, &createdAt); err != nil {
			continue
		}
		grants = append(grants, map[string]interface{}{
			"id":           id,
			"tenantId":     tenantIDv,
			"grantorId":    grantorID,
			"granteeId":    granteeID,
			"module":       module,
			"resourceType": resourceType,
			"resourceId":   resourceID,
			"action":       action,
			"role":         role,
			"validFrom":    validFrom,
			"validUntil":   validUntil,
			"maxUses":      maxUses,
			"useCount":     useCount,
			"reason":       reason,
			"revokedAt":    revokedAt,
			"createdAt":    createdAt,
		})
	}
	if grants == nil {
		grants = []map[string]interface{}{}
	}
	c.JSON(200, grants)
}

// GET /grants/:id
func (h *TempGrantHandler) GetByID(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	id := c.Param("id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	var gid, tenantIDv, grantorID, granteeID, module, reason string
	var resourceType, resourceID, action, role *string
	var validFrom, validUntil, createdAt time.Time
	var maxUses, useCount *int
	var revokedAt *time.Time

	err := h.db.QueryRow(c.Request.Context(),
		`SELECT id, tenant_id, grantor_id, grantee_id, module, resource_type, resource_id,
		        action, role, valid_from, valid_until, max_uses, use_count, reason, revoked_at, created_at
		 FROM auth_temporary_grants WHERE id = $1 AND tenant_id = $2`,
		id, tenantID,
	).Scan(&gid, &tenantIDv, &grantorID, &granteeID, &module,
		&resourceType, &resourceID, &action, &role,
		&validFrom, &validUntil, &maxUses, &useCount, &reason, &revokedAt, &createdAt)
	if err != nil {
		c.JSON(404, gin.H{"error": "Grant not found"})
		return
	}

	c.JSON(200, gin.H{
		"id":           gid,
		"tenantId":     tenantIDv,
		"grantorId":    grantorID,
		"granteeId":    granteeID,
		"module":       module,
		"resourceType": resourceType,
		"resourceId":   resourceID,
		"action":       action,
		"role":         role,
		"validFrom":    validFrom,
		"validUntil":   validUntil,
		"maxUses":      maxUses,
		"useCount":     useCount,
		"reason":       reason,
		"revokedAt":    revokedAt,
		"createdAt":    createdAt,
	})
}

// DELETE /grants/:id
func (h *TempGrantHandler) Revoke(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	id := c.Param("id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	tag, err := h.db.Exec(c.Request.Context(),
		`UPDATE auth_temporary_grants SET revoked_at = NOW()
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

// POST /grants/check
func (h *TempGrantHandler) Check(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	var body struct {
		UserID       string `json:"userId" binding:"required,uuid"`
		Module       string `json:"module" binding:"required"`
		ResourceType string `json:"resourceType"`
		ResourceID   string `json:"resourceId"`
		Action       string `json:"action"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}

	var grantID string
	err := h.db.QueryRow(c.Request.Context(),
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
		tenantID, body.UserID, body.Module,
		body.ResourceType, body.ResourceID, body.Action,
	).Scan(&grantID)

	if err != nil {
		c.JSON(200, gin.H{"active": false, "grantId": nil})
		return
	}

	_, _ = h.db.Exec(c.Request.Context(),
		`UPDATE auth_temporary_grants SET use_count = use_count + 1 WHERE id = $1`, grantID)

	c.JSON(200, gin.H{"active": true, "grantId": grantID})
}

// POST /grants/cleanup
func (h *TempGrantHandler) CleanupExpired(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	tag, err := h.db.Exec(c.Request.Context(),
		`DELETE FROM auth_temporary_grants
		 WHERE tenant_id = $1
		   AND valid_until < NOW() - INTERVAL '30 days'
		   AND revoked_at IS NOT NULL`,
		tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, gin.H{"deleted": tag.RowsAffected()})
}
