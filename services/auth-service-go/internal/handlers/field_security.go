package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

// FieldSecurityPolicy defines which roles can read/write which fields
// on which object types, with optional conditions.
type FieldSecurityPolicy struct {
	ID         string                 `json:"id"`
	TenantID   string                 `json:"tenantId"`
	ObjectType string                 `json:"objectType"`
	FieldName  string                 `json:"fieldName"`
	Roles      []string               `json:"roles"`
	Permission string                 `json:"permission"` // "read" or "write"
	Condition  map[string]interface{} `json:"condition,omitempty"`
	Priority   int                    `json:"priority"`
	CreatedAt  time.Time              `json:"createdAt"`
}

// FieldSecurityResult holds the resolved field permissions for an object type.
type FieldSecurityResult struct {
	AllowedFields  []string `json:"allowedFields"`
	DeniedFields   []string `json:"deniedFields"`
	ReadOnlyFields []string `json:"readOnlyFields"`
}

type FieldSecurityHandler struct {
	db *pgxpool.Pool
}

func NewFieldSecurityHandler(db *pgxpool.Pool) *FieldSecurityHandler {
	return &FieldSecurityHandler{db}
}

// EvaluateFieldAccess checks which fields a user/role can read/write for a given object type.
// POST /field-security/evaluate
// Body: { "tenantId": "...", "role": "...", "objectType": "...", "fields": ["field1", "field2", ...] }
// Returns FieldSecurityResult with allowed, denied, and read-only fields.
func (h *FieldSecurityHandler) EvaluateFieldAccess(c *gin.Context) {
	var body struct {
		TenantID   string   `json:"tenantId" binding:"required,uuid"`
		Role       string   `json:"role" binding:"required"`
		ObjectType string   `json:"objectType" binding:"required"`
		Fields     []string `json:"fields" binding:"required"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}

	ctx := c.Request.Context()
	result := h.evaluateFields(ctx, body.TenantID, body.Role, body.ObjectType, body.Fields)
	c.JSON(200, result)
}

func (h *FieldSecurityHandler) evaluateFields(ctx context.Context, tenantID, role, objectType string, fields []string) FieldSecurityResult {
	rows, err := h.db.Query(ctx,
		`SELECT field_name, roles, permission, condition, priority
		 FROM auth_field_security_policies
		 WHERE tenant_id = $1 AND object_type = $2
		 ORDER BY priority ASC`,
		tenantID, objectType,
	)
	if err != nil {
		return FieldSecurityResult{
			AllowedFields:  fields,
			DeniedFields:   []string{},
			ReadOnlyFields: []string{},
		}
	}
	defer rows.Close()

	type policy struct {
		fieldName  string
		roles      []string
		permission string
		condition  map[string]interface{}
	}
	var policies []policy
	for rows.Next() {
		var p policy
		var rolesRaw, condRaw []byte
		var fieldName, permission string
		if err := rows.Scan(&fieldName, &rolesRaw, &permission, &condRaw); err != nil {
			continue
		}
		p.fieldName = fieldName
		p.permission = permission
		json.Unmarshal(rolesRaw, &p.roles)
		if len(condRaw) > 0 {
			json.Unmarshal(condRaw, &p.condition)
		}
		policies = append(policies, p)
	}

	roleSet := make(map[string]bool)
	roleSet[role] = true

	deniedFields := make(map[string]bool)
	readOnlyFields := make(map[string]bool)
	allowedFields := make(map[string]bool)

	for _, f := range fields {
		allowedFields[f] = true
	}

	for _, p := range policies {
		roleMatch := false
		for _, r := range p.roles {
			if roleSet[r] {
				roleMatch = true
				break
			}
		}
		if !roleMatch {
			continue
		}

		if p.condition != nil {
			if !evaluateFieldCondition(p.condition, nil) {
				continue
			}
		}

		targetFields := []string{p.fieldName}
		if p.fieldName == "*" {
			targetFields = fields
		}

		for _, tf := range targetFields {
			switch p.permission {
			case "deny":
				deniedFields[tf] = true
				delete(allowedFields, tf)
				delete(readOnlyFields, tf)
			case "read-only":
				readOnlyFields[tf] = true
				allowedFields[tf] = true
			}
		}
	}

	return FieldSecurityResult{
		AllowedFields:  keys(allowedFields),
		DeniedFields:   keys(deniedFields),
		ReadOnlyFields: keys(readOnlyFields),
	}
}

func keys(m map[string]bool) []string {
	var result []string
	for k := range m {
		result = append(result, k)
	}
	return result
}

func evaluateFieldCondition(cond map[string]interface{}, record interface{}) bool {
	if len(cond) == 0 {
		return true
	}
	recordMap, ok := record.(map[string]interface{})
	if !ok {
		return true
	}
	for key, expected := range cond {
		actual, exists := recordMap[key]
		if !exists {
			return false
		}
		actualStr := fmt.Sprintf("%v", actual)
		expectedStr := fmt.Sprintf("%v", expected)
		if actualStr != expectedStr {
			return false
		}
	}
	return true
}

// ── CRUD endpoints for field security policies ──────────────────────────────────

type FieldPolicyRequest struct {
	ObjectType string                 `json:"objectType" binding:"required"`
	FieldName  string                 `json:"fieldName" binding:"required"`
	Roles      []string               `json:"roles" binding:"required,min=1"`
	Permission string                 `json:"permission" binding:"required"` // "deny" or "read-only"
	Condition  map[string]interface{} `json:"condition,omitempty"`
	Priority   int                    `json:"priority"`
}

func (h *FieldSecurityHandler) ListPolicies(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}
	rows, err := h.db.Query(c.Request.Context(),
		`SELECT id, tenant_id, object_type, field_name, roles, permission, condition, priority, created_at
		 FROM auth_field_security_policies WHERE tenant_id = $1 ORDER BY priority ASC`, tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	defer rows.Close()
	var policies []map[string]interface{}
	for rows.Next() {
		var id, tenantIDv, objectType, fieldName, permission string
		var rolesRaw, condRaw []byte
		var priority int
		var createdAt time.Time
		if err := rows.Scan(&id, &tenantIDv, &objectType, &fieldName, &rolesRaw, &permission, &condRaw, &priority, &createdAt); err != nil {
			continue
		}
		var roles, cond interface{}
		json.Unmarshal(rolesRaw, &roles)
		if len(condRaw) > 0 {
			json.Unmarshal(condRaw, &cond)
		}
		policies = append(policies, map[string]interface{}{
			"id": id, "tenantId": tenantIDv, "objectType": objectType,
			"fieldName": fieldName, "roles": roles, "permission": permission,
			"condition": cond, "priority": priority, "createdAt": createdAt,
		})
	}
	if policies == nil {
		policies = []map[string]interface{}{}
	}
	c.JSON(200, policies)
}

func (h *FieldSecurityHandler) CreatePolicy(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}
	var body FieldPolicyRequest
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	if body.Permission != "deny" && body.Permission != "read-only" {
		c.JSON(400, gin.H{"error": "permission must be 'deny' or 'read-only'"})
		return
	}
	rolesJSON, _ := json.Marshal(body.Roles)
	condJSON, _ := json.Marshal(body.Condition)
	var id string
	err := h.db.QueryRow(c.Request.Context(),
		`INSERT INTO auth_field_security_policies (tenant_id, object_type, field_name, roles, permission, condition, priority)
		 VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
		tenantID, body.ObjectType, body.FieldName, rolesJSON, body.Permission, condJSON, body.Priority,
	).Scan(&id)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(http.StatusCreated, gin.H{"id": id, "ok": true})
}

func (h *FieldSecurityHandler) UpdatePolicy(c *gin.Context) {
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
	_, err := h.db.Exec(c.Request.Context(),
		`UPDATE auth_field_security_policies SET
			object_type = COALESCE($3, object_type),
			field_name = COALESCE($4, field_name),
			permission = COALESCE($5, permission),
			priority = COALESCE($6::int, priority)
		 WHERE id = $1 AND tenant_id = $2`,
		id, tenantID, nilStr(body, "objectType"), nilStr(body, "fieldName"),
		nilStr(body, "permission"), nilInt(body, "priority"),
	)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

func (h *FieldSecurityHandler) DeletePolicy(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	id := c.Param("id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}
	_, err := h.db.Exec(c.Request.Context(),
		`DELETE FROM auth_field_security_policies WHERE id = $1 AND tenant_id = $2`, id, tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}
