package handlers

import (
	"encoding/json"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

type DashboardHandler struct{ db *pgxpool.Pool }

func NewDashboardHandler(db *pgxpool.Pool) *DashboardHandler { return &DashboardHandler{db} }

// ── GET /dashboard/layout ─────────────────────────────────────────────────────

func (h *DashboardHandler) GetLayout(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	tenantID := c.GetHeader("x-tenant-id")
	branchID := c.GetHeader("x-branch-id")
	if userID == "" || tenantID == "" { c.JSON(401, gin.H{"error": "Missing authentication context"}); return }

	module := c.DefaultQuery("module", "main")

	var layoutRaw []byte
	var err error

	if branchID != "" {
		err = h.db.QueryRow(c.Request.Context(),
			`SELECT layout FROM auth_user_dashboard_layouts WHERE user_id = $1 AND tenant_id = $2 AND module = $3 AND branch_id = $4`,
			userID, tenantID, module, branchID,
		).Scan(&layoutRaw)
		if err != nil {
			err = h.db.QueryRow(c.Request.Context(),
				`SELECT layout FROM auth_user_dashboard_layouts WHERE user_id = $1 AND tenant_id = $2 AND module = $3 AND branch_id IS NULL`,
				userID, tenantID, module,
			).Scan(&layoutRaw)
		}
	} else {
		err = h.db.QueryRow(c.Request.Context(),
			`SELECT layout FROM auth_user_dashboard_layouts WHERE user_id = $1 AND tenant_id = $2 AND module = $3 AND branch_id IS NULL`,
			userID, tenantID, module,
		).Scan(&layoutRaw)
	}

	var layout interface{} = []interface{}{}
	if err == nil && layoutRaw != nil {
		_ = json.Unmarshal(layoutRaw, &layout)
	}
	c.JSON(200, gin.H{"layout": layout})
}

// ── PUT /dashboard/layout ─────────────────────────────────────────────────────

func (h *DashboardHandler) PutLayout(c *gin.Context) {
	userID := c.GetHeader("x-user-id")
	tenantID := c.GetHeader("x-tenant-id")
	branchID := c.GetHeader("x-branch-id")
	if userID == "" || tenantID == "" { c.JSON(401, gin.H{"error": "Missing authentication context"}); return }

	module := c.DefaultQuery("module", "main")

	var body struct {
		Layout interface{} `json:"layout" binding:"required"`
	}
	if err := c.ShouldBindJSON(&body); err != nil { c.JSON(400, gin.H{"error": err.Error()}); return }

	layoutJSON, _ := json.Marshal(body.Layout)

	var resultRaw []byte
	var err error
	if branchID != "" {
		err = h.db.QueryRow(c.Request.Context(),
			`INSERT INTO auth_user_dashboard_layouts (user_id, tenant_id, branch_id, module, layout, updated_at)
			 VALUES ($1, $2, $3, $4, $5, NOW())
			 ON CONFLICT (user_id, module, branch_id) DO UPDATE SET layout = $5, updated_at = NOW()
			 RETURNING layout`,
			userID, tenantID, branchID, module, layoutJSON,
		).Scan(&resultRaw)
	} else {
		// NULL branch_id: UPDATE first since ON CONFLICT treats NULLs as distinct
		err = h.db.QueryRow(c.Request.Context(),
			`UPDATE auth_user_dashboard_layouts
			 SET layout = $1, updated_at = NOW()
			 WHERE user_id = $2 AND tenant_id = $3 AND module = $4 AND branch_id IS NULL
			 RETURNING layout`,
			layoutJSON, userID, tenantID, module,
		).Scan(&resultRaw)
		if err != nil {
			err = h.db.QueryRow(c.Request.Context(),
				`INSERT INTO auth_user_dashboard_layouts (user_id, tenant_id, branch_id, module, layout, updated_at)
				 VALUES ($1, $2, NULL, $3, $4, NOW())
				 RETURNING layout`,
				userID, tenantID, module, layoutJSON,
			).Scan(&resultRaw)
		}
	}
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }

	var result interface{}
	_ = json.Unmarshal(resultRaw, &result)
	c.JSON(200, gin.H{"layout": result})
}
