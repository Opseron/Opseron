package handlers

import (
	"encoding/json"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

type BranchHandler struct{ db *pgxpool.Pool }

func NewBranchHandler(db *pgxpool.Pool) *BranchHandler { return &BranchHandler{db} }

// Roles whose scope spans the whole tenant (all-branches mode + arbitrary
// branch targeting). Mirrors the gateway BRANCH_OVERRIDE_ROLES default set.
var branchOverrideRoles = map[string]bool{
	"admin":          true,
	"tenant_owner":   true,
	"super_admin":    true,
	"branch-manager": true,
	"manager":        true,
}

// ── GET /me/branches ──────────────────────────────────────────────────────────
// Returns the calling user's effective branch set (direct memberships +
// active cross-branch grants), their home branch, and whether their role
// spans the whole tenant. The frontend branch switcher consumes this.

func (h *BranchHandler) MeBranches(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	tenantID := c.GetHeader("x-tenant-id")
	if userID == "" || tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	var role string
	if err := h.db.QueryRow(c.Request.Context(),
		`SELECT role FROM auth_users WHERE id = $1 AND tenant_id = $2 AND is_active = true`,
		userID, tenantID).Scan(&role); err != nil {
		c.JSON(404, gin.H{"error": "User not found"})
		return
	}

	// Hierarchy roles see every branch of the tenant (all-branches default).
	if branchOverrideRoles[role] {
		rows, err := h.db.Query(c.Request.Context(),
			`SELECT id, name, slug, COALESCE(path::text,''), level
			 FROM auth_tenant_branches WHERE root_tenant_id = $1 AND is_active = true
			 ORDER BY path`, tenantID)
		if err != nil {
			c.JSON(500, gin.H{"error": "Internal server error"})
			return
		}
		defer rows.Close()

		var branches []map[string]interface{}
		for rows.Next() {
			var id, name, slug, pathStr string
			var level int
			if err := rows.Scan(&id, &name, &slug, &pathStr, &level); err != nil {
				continue
			}
			branches = append(branches, map[string]interface{}{
				"id": id, "name": name, "slug": slug,
				"path": pathStr, "level": level,
				"accessLevel": "member", "source": "hierarchy", "isDefault": false,
			})
		}
		if branches == nil {
			branches = []map[string]interface{}{}
		}
		c.JSON(200, gin.H{
			"branches":           branches,
			"homeBranchId":       nil,
			"canViewAllBranches": true,
		})
		return
	}

	// Direct memberships + active cross-branch grants, LTREE-ordered.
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
		tenantID, userID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	defer rows.Close()

	var branches []map[string]interface{}
	var firstBranch, firstNonRead string
	for rows.Next() {
		var id, name, slug, pathStr string
		var level int
		var effectiveLevel, source string
		if err := rows.Scan(&id, &name, &slug, &pathStr, &level, &effectiveLevel, &source); err != nil {
			continue
		}
		if firstBranch == "" {
			firstBranch = id
		}
		if firstNonRead == "" && effectiveLevel != "read" {
			firstNonRead = id
		}
		branches = append(branches, map[string]interface{}{
			"id": id, "name": name, "slug": slug,
			"path": pathStr, "level": level,
			"accessLevel": effectiveLevel, "source": source, "isDefault": false,
		})
	}
	if branches == nil {
		branches = []map[string]interface{}{}
	}
	var homeBranchID *string
	if firstNonRead != "" {
		homeBranchID = &firstNonRead
	} else if firstBranch != "" {
		homeBranchID = &firstBranch
	}
	if homeBranchID != nil {
		for _, b := range branches {
			if b["id"] == *homeBranchID {
				b["isDefault"] = true
			}
		}
	}
	c.JSON(200, gin.H{
		"branches":           branches,
		"homeBranchId":       homeBranchID,
		"canViewAllBranches": false,
	})
}

// ── GET /tenants/branches ─────────────────────────────────────────────────────

func (h *BranchHandler) List(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id"}); return }

	rows, err := h.db.Query(c.Request.Context(),
		`SELECT id, root_tenant_id, parent_id, name, slug, branch_type,
		        region, branch_code, domain_hint, country, lat, lng,
		        is_active, metadata, path::text, level, created_at, updated_at
		 FROM auth_tenant_branches WHERE root_tenant_id = $1`, tenantID)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	defer rows.Close()
	c.JSON(200, scanBranches(rows))
}

// ── GET /tenants/branches/tree ────────────────────────────────────────────────

func (h *BranchHandler) Tree(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id"}); return }

	rows, err := h.db.Query(c.Request.Context(),
		`SELECT id, root_tenant_id, parent_id, name, slug, branch_type,
		        region, branch_code, domain_hint, country, lat, lng,
		        is_active, metadata, path::text, level, created_at, updated_at
		 FROM auth_tenant_branches WHERE root_tenant_id = $1`, tenantID)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	defer rows.Close()

	branches := scanBranches(rows)
	byID := map[string]map[string]interface{}{}
	for _, b := range branches {
		m := b
		m["children"] = []interface{}{}
		byID[m["id"].(string)] = m
	}

	var roots []interface{}
	for _, m := range byID {
		parentID, _ := m["parentId"].(string)
		if parentID != "" {
			if parent, ok := byID[parentID]; ok {
				parent["children"] = append(parent["children"].([]interface{}), m)
				continue
			}
		}
		roots = append(roots, m)
	}
	if roots == nil { roots = []interface{}{} }
	c.JSON(200, roots)
}

// ── GET /tenants/branches/:id/subtree ─────────────────────────────────────────

func (h *BranchHandler) Subtree(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	branchID := c.Param("id")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id"}); return }

	rows, err := h.db.Query(c.Request.Context(),
		`SELECT id, root_tenant_id, parent_id, name, slug, branch_type,
		        region, branch_code, domain_hint, country, lat, lng,
		        is_active, metadata, path::text, level, created_at, updated_at
		 FROM auth_tenant_branches
		 WHERE root_tenant_id = $1 AND path <@ (SELECT path FROM auth_tenant_branches WHERE id = $2)
		 ORDER BY level, name`, tenantID, branchID)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	defer rows.Close()
	c.JSON(200, scanBranches(rows))
}

// ── GET /tenants/branches/:id/ancestors ───────────────────────────────────────

func (h *BranchHandler) Ancestors(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	branchID := c.Param("id")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id"}); return }

	rows, err := h.db.Query(c.Request.Context(),
		`SELECT a.id, a.root_tenant_id, a.parent_id, a.name, a.slug, a.branch_type,
		        a.region, a.branch_code, a.domain_hint, a.country, a.lat, a.lng,
		        a.is_active, a.metadata, a.path::text, a.level, a.created_at, a.updated_at
		 FROM auth_tenant_branches a
		 JOIN auth_tenant_branches b ON b.path <@ a.path
		 WHERE a.root_tenant_id = $1 AND b.id = $2
		 ORDER BY a.level`, tenantID, branchID)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	defer rows.Close()
	c.JSON(200, scanBranches(rows))
}

// ── POST /tenants/branches ────────────────────────────────────────────────────

func (h *BranchHandler) Create(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id"}); return }
	var tier string
	var isSandbox bool
	if err := h.db.QueryRow(c.Request.Context(), `SELECT tier, is_sandbox FROM auth_tenants WHERE id = $1`, tenantID).Scan(&tier, &isSandbox); err == nil {
		if !isSandbox && tier == "free" {
			c.JSON(403, gin.H{"error": "tier.multi_branch_not_available"})
			return
		}
	}

	var body struct {
		Name           string      `json:"name" binding:"required"`
		Slug           string      `json:"slug" binding:"required"`
		ParentBranchID *string     `json:"parentBranchId"`
		BranchType     string      `json:"branchType"`
		Region         *string     `json:"region"`
		BranchCode     *string     `json:"branchCode"`
		DomainHint     *string     `json:"domainHint"`
		Country        *string     `json:"country"`
		Lat            *float64    `json:"lat"`
		Lng            *float64    `json:"lng"`
		Metadata       interface{} `json:"metadata"`
	}
	if err := c.ShouldBindJSON(&body); err != nil { c.JSON(400, gin.H{"error": err.Error()}); return }
	if body.BranchType == "" { body.BranchType = "branch" }

	// Validate parent exists in same tenant
	if body.ParentBranchID != nil && *body.ParentBranchID != "" {
		var parentExists bool
		_ = h.db.QueryRow(c.Request.Context(),
			`SELECT EXISTS(SELECT 1 FROM auth_tenant_branches WHERE id=$1 AND root_tenant_id=$2)`,
			*body.ParentBranchID, tenantID,
		).Scan(&parentExists)
		if !parentExists {
			c.JSON(400, gin.H{"error": "Parent branch not found in this tenant"})
			return
		}
	}

	// Slug uniqueness check
	var exists bool
	_ = h.db.QueryRow(c.Request.Context(),
		`SELECT EXISTS(SELECT 1 FROM auth_tenant_branches WHERE root_tenant_id=$1 AND slug=$2)`,
		tenantID, body.Slug,
	).Scan(&exists)
	if exists {
		c.JSON(409, gin.H{"error": "SLUG_TAKEN", "message": "Branch slug '" + body.Slug + "' is already in use"})
		return
	}

	metaJSON, _ := json.Marshal(body.Metadata)
	var id string
	err := h.db.QueryRow(c.Request.Context(),
		`INSERT INTO auth_tenant_branches
			(root_tenant_id, parent_id, name, slug, branch_type,
			 region, branch_code, domain_hint, country, lat, lng, metadata)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
		tenantID, body.ParentBranchID, body.Name, body.Slug, body.BranchType,
		body.Region, body.BranchCode, body.DomainHint, body.Country, body.Lat, body.Lng, metaJSON,
	).Scan(&id)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	c.JSON(http.StatusCreated, gin.H{"id": id, "ok": true})
}

// ── PATCH /tenants/branches/:id ───────────────────────────────────────────────

func (h *BranchHandler) Update(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	id := c.Param("id")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id"}); return }

	var body struct {
		Name           *string `json:"name"`
		Slug           *string `json:"slug"`
		BranchType     *string `json:"branchType"`
		ParentBranchID *string `json:"parentBranchId"`
	}
	if err := c.ShouldBindJSON(&body); err != nil { c.JSON(400, gin.H{"error": err.Error()}); return }

	// Validate parent exists in same tenant if reparenting
	if body.ParentBranchID != nil && *body.ParentBranchID != "" {
		// Prevent circular reference
		if *body.ParentBranchID == id {
			c.JSON(400, gin.H{"error": "A branch cannot be its own parent"})
			return
		}
		// Check parent exists and is not a descendant
		var valid bool
		err := h.db.QueryRow(c.Request.Context(),
			`SELECT EXISTS(
			   SELECT 1 FROM auth_tenant_branches
			   WHERE id=$1 AND root_tenant_id=$2
			     AND (path IS NULL OR NOT path <@ (SELECT COALESCE(path,'') FROM auth_tenant_branches WHERE id=$3))
			 )`, *body.ParentBranchID, tenantID, id,
		).Scan(&valid)
		if err != nil || !valid {
			c.JSON(400, gin.H{"error": "Invalid parent branch (circular reference or not found)"})
			return
		}
	}

	tag, err := h.db.Exec(c.Request.Context(),
		`UPDATE auth_tenant_branches SET
			name        = COALESCE($3, name),
			slug        = COALESCE($4, slug),
			branch_type = COALESCE($5, branch_type),
			parent_id   = COALESCE($6, parent_id),
			updated_at  = NOW()
		 WHERE id = $1 AND root_tenant_id = $2`,
		id, tenantID, body.Name, body.Slug, body.BranchType, body.ParentBranchID,
	)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	if tag.RowsAffected() == 0 { c.JSON(404, gin.H{"error": "Branch not found"}); return }
	c.JSON(200, gin.H{"ok": true})
}

// ── DELETE /tenants/branches/:id ──────────────────────────────────────────────

func (h *BranchHandler) Delete(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	id := c.Param("id")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id"}); return }
	tag, err := h.db.Exec(c.Request.Context(),
		`DELETE FROM auth_tenant_branches WHERE id = $1 AND root_tenant_id = $2`, id, tenantID)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	if tag.RowsAffected() == 0 {
		c.JSON(404, gin.H{"error": "Branch not found"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

// ── GET /tenants/branches/:id/users (with effective access) ──────────────────

func (h *BranchHandler) ListUsers(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	branchID := c.Param("id")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id"}); return }

	rows, err := h.db.Query(c.Request.Context(),
		`SELECT bu.id, bu.branch_id, bu.user_id, bu.access_level, bu.can_see_children, bu.created_at,
		        u.email, u.first_name, u.last_name, u.role
		 FROM auth_tenant_branch_users bu
		 JOIN auth_users u ON u.id = bu.user_id
		 WHERE bu.branch_id = $1 AND bu.root_tenant_id = $2`, branchID, tenantID)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	defer rows.Close()

	var result []map[string]interface{}
	for rows.Next() {
		var id, bID, uID, accessLevel, email, firstName, lastName, role string
		var canSeeChildren bool
		var createdAt time.Time
		if err := rows.Scan(&id, &bID, &uID, &accessLevel, &canSeeChildren, &createdAt,
			&email, &firstName, &lastName, &role); err != nil { continue }
		result = append(result, map[string]interface{}{
			"id": id, "branchId": bID, "userId": uID, "accessLevel": accessLevel,
			"canSeeChildren": canSeeChildren, "createdAt": createdAt,
			"user": map[string]interface{}{"id": uID, "email": email, "firstName": firstName, "lastName": lastName, "role": role},
		})
	}
	if result == nil { result = []map[string]interface{}{} }
	c.JSON(200, result)
}

// ── GET /tenants/branches/:id/effective-users ────────────────────────────────

func (h *BranchHandler) EffectiveUsers(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	branchID := c.Param("id")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id"}); return }

	rows, err := h.db.Query(c.Request.Context(),
		`SELECT DISTINCT u.id, u.email, u.first_name, u.last_name, u.role,
		        bu.branch_id, bu.access_level, bu.can_see_children,
		        CASE WHEN bu.branch_id != $2 THEN true ELSE false END as inherited
		 FROM auth_tenant_branch_users bu
		 JOIN auth_users u ON u.id = bu.user_id
		 JOIN auth_tenant_branches b ON b.id = bu.branch_id
		 WHERE bu.root_tenant_id = $1
		   AND (bu.branch_id = $2
		     OR (bu.can_see_children = true AND b.path <@ (SELECT path FROM auth_tenant_branches WHERE id = $2))
		     OR (b.path @> (SELECT path FROM auth_tenant_branches WHERE id = $2) AND bu.can_see_children = true))
		 ORDER BY u.last_name, u.first_name`, tenantID, branchID)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	defer rows.Close()

	var result []map[string]interface{}
	for rows.Next() {
		var id, email, firstName, lastName, role, bID, accessLevel string
		var canSeeChildren, inherited bool
		if err := rows.Scan(&id, &email, &firstName, &lastName, &role, &bID, &accessLevel, &canSeeChildren, &inherited); err != nil {
			continue
		}
		result = append(result, map[string]interface{}{
			"id": id, "email": email, "firstName": firstName, "lastName": lastName, "role": role,
			"branchId": bID, "accessLevel": accessLevel, "canSeeChildren": canSeeChildren,
			"inherited": inherited,
		})
	}
	if result == nil { result = []map[string]interface{}{} }
	c.JSON(200, result)
}

// ── POST /tenants/branches/:id/users ─────────────────────────────────────────

func (h *BranchHandler) AssignUser(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	branchID := c.Param("id")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id"}); return }

	var body struct {
		UserID         string `json:"userId" binding:"required,uuid"`
		AccessLevel    string `json:"accessLevel"`
		CanSeeChildren bool   `json:"canSeeChildren"`
	}
	if err := c.ShouldBindJSON(&body); err != nil { c.JSON(400, gin.H{"error": err.Error()}); return }
	if body.AccessLevel == "" { body.AccessLevel = "member" }

	// Verify the target user belongs to this tenant before assigning
	var userExists bool
	_ = h.db.QueryRow(c.Request.Context(),
		`SELECT EXISTS(SELECT 1 FROM auth_users WHERE id = $1 AND tenant_id = $2)`,
		body.UserID, tenantID).Scan(&userExists)
	if !userExists {
		c.JSON(400, gin.H{"error": "User not found in this tenant"})
		return
	}

	var id string
	err := h.db.QueryRow(c.Request.Context(),
		`INSERT INTO auth_tenant_branch_users (root_tenant_id, branch_id, user_id, access_level, can_see_children)
		 VALUES ($1,$2,$3,$4,$5)
		 ON CONFLICT (branch_id, user_id) DO UPDATE SET access_level=$4, can_see_children=$5
		 RETURNING id`,
		tenantID, branchID, body.UserID, body.AccessLevel, body.CanSeeChildren,
	).Scan(&id)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	c.JSON(http.StatusCreated, gin.H{"id": id, "ok": true})
}

// ── DELETE /tenants/branches/:id/users/:userId ────────────────────────────────

func (h *BranchHandler) RemoveUser(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	branchID := c.Param("id")
	userID := c.Param("userId")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id"}); return }
	tag, err := h.db.Exec(c.Request.Context(),
		`DELETE FROM auth_tenant_branch_users WHERE branch_id=$1 AND user_id=$2 AND root_tenant_id=$3`,
		branchID, userID, tenantID)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	if tag.RowsAffected() == 0 {
		c.JSON(404, gin.H{"error": "Branch membership not found"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

// ── helpers ───────────────────────────────────────────────────────────────────

type branchRows interface {
	Next() bool
	Scan(...interface{}) error
}

func scanBranches(rows branchRows) []map[string]interface{} {
	var result []map[string]interface{}
	for rows.Next() {
		var id, rootTenantID, name, slug, branchType string
		var parentID, region, branchCode, domainHint, country *string
		var lat, lng *float64
		var isActive bool
		var metaRaw []byte
		var pathStr *string
		var level int
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&id, &rootTenantID, &parentID, &name, &slug, &branchType,
			&region, &branchCode, &domainHint, &country, &lat, &lng,
			&isActive, &metaRaw, &pathStr, &level, &createdAt, &updatedAt); err != nil {
			continue
		}
		var meta interface{}
		_ = json.Unmarshal(metaRaw, &meta)
		result = append(result, map[string]interface{}{
			"id": id, "rootTenantId": rootTenantID, "parentId": parentID,
			"name": name, "slug": slug, "branchType": branchType,
			"region": region, "branchCode": branchCode, "domainHint": domainHint,
			"country": country, "lat": lat, "lng": lng,
			"isActive": isActive, "metadata": meta,
			"path": pathStr, "level": level,
			"createdAt": createdAt, "updatedAt": updatedAt,
		})
	}
	if result == nil { result = []map[string]interface{}{} }
	return result
}



