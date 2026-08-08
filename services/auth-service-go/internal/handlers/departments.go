package handlers

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

type DepartmentHandler struct{ db *pgxpool.Pool }

func NewDepartmentHandler(db *pgxpool.Pool) *DepartmentHandler {
	return &DepartmentHandler{db}
}

// ── Department CRUD ───────────────────────────────────────────────────────────

// GET /api/v1/branches/:branchID/departments
func (h *DepartmentHandler) List(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	branchID := c.Param("branchID")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	rows, err := h.db.Query(c.Request.Context(),
		`SELECT d.id, d.tenant_id, d.branch_id, d.name, d.description, d.head_user_id, d.created_at,
		        u.email AS head_email, u.first_name AS head_first_name, u.last_name AS head_last_name
		 FROM branch_departments d
		 LEFT JOIN auth_users u ON u.id = d.head_user_id
		 WHERE d.tenant_id = $1 AND d.branch_id = $2
		 ORDER BY d.name`, tenantID, branchID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	defer rows.Close()

	var result []map[string]interface{}
	for rows.Next() {
		var id, tenantIDv, branchIDv, name string
		var description, headUserID, headEmail, headFirstName, headLastName *string
		var createdAt time.Time
		if err := rows.Scan(&id, &tenantIDv, &branchIDv, &name, &description, &headUserID,
			&createdAt, &headEmail, &headFirstName, &headLastName); err != nil {
			continue
		}
		entry := map[string]interface{}{
			"id":          id,
			"tenantId":    tenantIDv,
			"branchId":    branchIDv,
			"name":        name,
			"description": description,
			"headUserId":  headUserID,
			"createdAt":   createdAt,
		}
		if headUserID != nil {
			entry["head"] = map[string]interface{}{
				"id":        *headUserID,
				"email":     headEmail,
				"firstName": headFirstName,
				"lastName":  headLastName,
			}
		}
		result = append(result, entry)
	}
	if result == nil {
		result = []map[string]interface{}{}
	}
	c.JSON(200, result)
}

// GET /api/v1/branches/:branchID/departments/:deptID
func (h *DepartmentHandler) Get(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	branchID := c.Param("branchID")
	deptID := c.Param("deptID")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	var id, tenantIDv, branchIDv, name string
	var description, headUserID *string
	var createdAt time.Time
	err := h.db.QueryRow(c.Request.Context(),
		`SELECT id, tenant_id, branch_id, name, description, head_user_id, created_at
		 FROM branch_departments WHERE id = $1 AND tenant_id = $2 AND branch_id = $3`,
		deptID, tenantID, branchID,
	).Scan(&id, &tenantIDv, &branchIDv, &name, &description, &headUserID, &createdAt)
	if err != nil {
		c.JSON(404, gin.H{"error": "Department not found"})
		return
	}
	c.JSON(200, gin.H{
		"id": id, "tenantId": tenantIDv, "branchId": branchIDv,
		"name": name, "description": description,
		"headUserId": headUserID, "createdAt": createdAt,
	})
}

// POST /api/v1/branches/:branchID/departments
func (h *DepartmentHandler) Create(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	branchID := c.Param("branchID")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	var body struct {
		Name        string  `json:"name" binding:"required"`
		Description *string `json:"description"`
		HeadUserID  *string `json:"headUserId"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}

	var id string
	err := h.db.QueryRow(c.Request.Context(),
		`INSERT INTO branch_departments (tenant_id, branch_id, name, description, head_user_id)
		 VALUES ($1,$2,$3,$4,$5) RETURNING id`,
		tenantID, branchID, body.Name, body.Description, body.HeadUserID,
	).Scan(&id)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(http.StatusCreated, gin.H{"id": id, "ok": true})
}

// PATCH /api/v1/branches/:branchID/departments/:deptID
func (h *DepartmentHandler) Update(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	branchID := c.Param("branchID")
	deptID := c.Param("deptID")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	var body struct {
		Name        *string `json:"name"`
		Description *string `json:"description"`
		HeadUserID  *string `json:"headUserId"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}

	tag, err := h.db.Exec(c.Request.Context(),
		`UPDATE branch_departments SET
			name        = COALESCE($4, name),
			description = COALESCE($5, description),
			head_user_id = COALESCE($6, head_user_id)
		 WHERE id = $1 AND tenant_id = $2 AND branch_id = $3`,
		deptID, tenantID, branchID, body.Name, body.Description, body.HeadUserID,
	)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if tag.RowsAffected() == 0 {
		c.JSON(404, gin.H{"error": "Department not found"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

// DELETE /api/v1/branches/:branchID/departments/:deptID
func (h *DepartmentHandler) Delete(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	branchID := c.Param("branchID")
	deptID := c.Param("deptID")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	tag, err := h.db.Exec(c.Request.Context(),
		`DELETE FROM branch_departments WHERE id=$1 AND tenant_id=$2 AND branch_id=$3`,
		deptID, tenantID, branchID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if tag.RowsAffected() == 0 {
		c.JSON(404, gin.H{"error": "Department not found"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

// ── Department Membership CRUD ────────────────────────────────────────────────

// GET /api/v1/branches/:branchID/departments/:deptID/members
func (h *DepartmentHandler) ListMembers(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	deptID := c.Param("deptID")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	rows, err := h.db.Query(c.Request.Context(),
		`SELECT dm.department_id, dm.user_id, dm.role,
		        u.email, u.first_name, u.last_name, u.role AS user_role
		 FROM branch_department_members dm
		 JOIN auth_users u ON u.id = dm.user_id
		 JOIN branch_departments d ON d.id = dm.department_id
		 WHERE dm.department_id = $1 AND d.tenant_id = $2
		 ORDER BY u.last_name, u.first_name`, deptID, tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	defer rows.Close()

	var result []map[string]interface{}
	for rows.Next() {
		var departmentID, userID, role, email, firstName, lastName, userRole string
		if err := rows.Scan(&departmentID, &userID, &role, &email, &firstName, &lastName, &userRole); err != nil {
			continue
		}
		result = append(result, map[string]interface{}{
			"departmentId": departmentID,
			"userId":       userID,
			"role":         role,
			"user": map[string]interface{}{
				"id": userID, "email": email,
				"firstName": firstName, "lastName": lastName,
				"role": userRole,
			},
		})
	}
	if result == nil {
		result = []map[string]interface{}{}
	}
	c.JSON(200, result)
}

// POST /api/v1/branches/:branchID/departments/:deptID/members
func (h *DepartmentHandler) AddMember(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	deptID := c.Param("deptID")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	var body struct {
		UserID string `json:"userId" binding:"required,uuid"`
		Role   string `json:"role"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	if body.Role == "" {
		body.Role = "member"
	}
	if body.Role != "member" && body.Role != "head" && body.Role != "admin" {
		c.JSON(400, gin.H{"error": "role must be 'member', 'head', or 'admin'"})
		return
	}

	_, err := h.db.Exec(c.Request.Context(),
		`INSERT INTO branch_department_members (department_id, user_id, role)
		 VALUES ($1,$2,$3)
		 ON CONFLICT (department_id, user_id) DO UPDATE SET role = $3`,
		deptID, body.UserID, body.Role)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(http.StatusCreated, gin.H{"ok": true})
}

// PATCH /api/v1/branches/:branchID/departments/:deptID/members/:userID
func (h *DepartmentHandler) UpdateMember(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	deptID := c.Param("deptID")
	userID := c.Param("userID")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	var body struct {
		Role string `json:"role" binding:"required"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	if body.Role != "member" && body.Role != "head" && body.Role != "admin" {
		c.JSON(400, gin.H{"error": "role must be 'member', 'head', or 'admin'"})
		return
	}

	tag, err := h.db.Exec(c.Request.Context(),
		`UPDATE branch_department_members SET role = $3
		 WHERE department_id = $1 AND user_id = $2`,
		deptID, userID, body.Role)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if tag.RowsAffected() == 0 {
		c.JSON(404, gin.H{"error": "Member not found"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

// DELETE /api/v1/branches/:branchID/departments/:deptID/members/:userID
func (h *DepartmentHandler) RemoveMember(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	deptID := c.Param("deptID")
	userID := c.Param("userID")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	tag, err := h.db.Exec(c.Request.Context(),
		`DELETE FROM branch_department_members WHERE department_id=$1 AND user_id=$2`,
		deptID, userID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if tag.RowsAffected() == 0 {
		c.JSON(404, gin.H{"error": "Member not found"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}
