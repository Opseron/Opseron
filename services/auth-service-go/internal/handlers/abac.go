package handlers

import (
	"context"
	"encoding/json"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

type ABACHandler struct{ db *pgxpool.Pool }

func NewABACHandler(db *pgxpool.Pool) *ABACHandler { return &ABACHandler{db} }

// ── POST /abac/evaluate ───────────────────────────────────────────────────────

func (h *ABACHandler) Evaluate(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id"})
		return
	}

	var body struct {
		UserID          string                 `json:"userId" binding:"required,uuid"`
		Resource        string                 `json:"resource" binding:"required"`
		Action          string                 `json:"action" binding:"required"`
		ResourceContext map[string]interface{} `json:"resourceContext"`
		EnvContext      map[string]interface{} `json:"envContext"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}

	ctx := c.Request.Context()

	var userRole string
	err := h.db.QueryRow(ctx,
		`SELECT role FROM auth_users WHERE id = $1 AND tenant_id = $2`, body.UserID, tenantID,
	).Scan(&userRole)
	if err != nil {
		c.JSON(404, gin.H{"error": "User not found"})
		return
	}

	decision, err := EvaluateABACWithDB(h.db, ctx, tenantID, body.UserID, userRole,
		body.Resource, body.Action, body.ResourceContext, body.EnvContext)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	c.JSON(200, gin.H{
		"allowed":  decision == "allow",
		"decision": decision,
		"userId":   body.UserID,
		"resource": body.Resource,
		"action":   body.Action,
		"userRole": userRole,
	})
}

// ── EvaluateABACWithDB ─────────────────────────────────────────────────────────
// Reusable ABAC evaluator callable from permissions.Check (FIX 3).
// Returns "allow", "deny", or "not_applicable".

func EvaluateABACWithDB(db *pgxpool.Pool, ctx context.Context, tenantID, userID, role, resource, action string, resourceCtx, envCtx map[string]interface{}) (string, error) {
	userAttrs, err := fetchUserAttrs(db, ctx, userID, tenantID)
	if err != nil {
		return "not_applicable", err
	}

	if resourceCtx == nil {
		resourceCtx = map[string]interface{}{}
	}
	if envCtx == nil {
		envCtx = map[string]interface{}{}
	}

	type abacPolicy struct {
		ID            string
		SubjectRoles  []string
		SubjectAttrs  map[string]interface{}
		ResourceAttrs map[string]interface{}
		EnvAttrs      map[string]interface{}
		Effect        string
		Priority      int
	}

	pRows, err := db.Query(ctx,
		`SELECT id, subject_roles, subject_attrs, resource_attrs, env_attrs, effect, priority
		 FROM auth_abac_policies
		 WHERE tenant_id = $1 AND resource = $2 AND action = $3 AND is_active = true`,
		tenantID, resource, action,
	)
	if err != nil {
		return "not_applicable", err
	}
	defer pRows.Close()

	var policies []abacPolicy
	for pRows.Next() {
		var p abacPolicy
		var rolesRaw, subjectRaw, resourceRaw, envRaw []byte
		if err := pRows.Scan(&p.ID, &rolesRaw, &subjectRaw, &resourceRaw, &envRaw, &p.Effect, &p.Priority); err != nil {
			continue
		}
		_ = json.Unmarshal(rolesRaw, &p.SubjectRoles)
		_ = json.Unmarshal(subjectRaw, &p.SubjectAttrs)
		_ = json.Unmarshal(resourceRaw, &p.ResourceAttrs)
		_ = json.Unmarshal(envRaw, &p.EnvAttrs)
		policies = append(policies, p)
	}

	// Sort by priority desc (highest priority first)
	sort.Slice(policies, func(i, j int) bool { return policies[i].Priority > policies[j].Priority })

	for _, p := range policies {
		if len(p.SubjectRoles) > 0 && !roleInList(role, p.SubjectRoles) {
			continue
		}
		if !matchAttrs(p.SubjectAttrs, userAttrs, userAttrs, resourceCtx, envCtx) {
			continue
		}
		if !matchAttrs(p.ResourceAttrs, resourceCtx, userAttrs, resourceCtx, envCtx) {
			continue
		}
		if !matchAttrs(p.EnvAttrs, envCtx, userAttrs, resourceCtx, envCtx) {
			continue
		}
		return p.Effect, nil
	}
	return "not_applicable", nil
}

func fetchUserAttrs(db *pgxpool.Pool, ctx context.Context, userID, tenantID string) (map[string]interface{}, error) {
	rows, err := db.Query(ctx,
		`SELECT attribute_key, attribute_value FROM auth_user_attributes WHERE user_id = $1 AND tenant_id = $2`,
		userID, tenantID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	attrs := map[string]interface{}{}
	for rows.Next() {
		var k string
		var v []byte
		if err := rows.Scan(&k, &v); err == nil {
			var val interface{}
			_ = json.Unmarshal(v, &val)
			attrs[k] = val
		}
	}

	// ── Derived attributes (item 12b/12d) ────────────────────────────────────
	// subject.region — the region of the user's branch (first non-null).
	var region string
	err = db.QueryRow(ctx,
		`SELECT b.region FROM auth_tenant_branch_users bu
		   JOIN auth_tenant_branches b ON b.id = bu.branch_id
		  WHERE bu.user_id = $1 AND b.root_tenant_id = $2
		    AND b.region IS NOT NULL AND b.region <> ''
		  LIMIT 1`,
		userID, tenantID,
	).Scan(&region)
	if err == nil && region != "" {
		attrs["region"] = region
	}

	// subject.departments — names of every department the user belongs to.
	deptRows, err := db.Query(ctx,
		`SELECT DISTINCT d.name
		   FROM branch_department_members dm
		   JOIN branch_departments d ON d.id = dm.department_id
		   JOIN auth_tenant_branches b ON b.id = d.branch_id
		  WHERE dm.user_id = $1 AND b.root_tenant_id = $2
		  ORDER BY d.name`,
		userID, tenantID,
	)
	if err == nil {
		defer deptRows.Close()
		var departments []string
		for deptRows.Next() {
			var name string
			if err := deptRows.Scan(&name); err == nil {
				departments = append(departments, name)
			}
		}
		if departments == nil {
			departments = []string{}
		}
		attrs["departments"] = departments
	}

	return attrs, nil
}

func roleInList(role string, roles []string) bool {
	for _, r := range roles {
		if r == role {
			return true
		}
	}
	return false
}

// resolveTemplateExpr resolves a "{{source.path}}" expression against the
// evaluation context: {{subject.X}} → user attributes, {{resource.X}} →
// resource context, {{env.X}} → environment context. Nested paths are
// walked when intermediate values are maps. Returns (value, found).
func resolveTemplateExpr(expr string, userAttrs, resourceCtx, envCtx map[string]interface{}) (interface{}, bool) {
	expr = strings.TrimSpace(expr)
	if !strings.HasPrefix(expr, "{{") || !strings.HasSuffix(expr, "}}") {
		return nil, false
	}
	path := strings.TrimSpace(expr[2 : len(expr)-2])
	parts := strings.Split(path, ".")
	if len(parts) < 2 {
		return nil, false
	}
	var src map[string]interface{}
	switch parts[0] {
	case "subject":
		src = userAttrs
	case "resource":
		src = resourceCtx
	case "env":
		src = envCtx
	default:
		return nil, false
	}
	var val interface{} = src[parts[1]]
	ok := true
	for _, p := range parts[2:] {
		m, isMap := val.(map[string]interface{})
		if !isMap {
			return nil, false
		}
		val, ok = m[p]
		if !ok {
			return nil, false
		}
	}
	if val == nil {
		return nil, false
	}
	return val, true
}

// matchAttrs evaluates a policy attribute set against the concrete context.
// Template values ("{{subject.department}}", "{{resource.owner}}",
// "{{env.region}}") are resolved from userAttrs / resourceCtx / envCtx; an
// unresolvable template makes the policy not match (fail-closed).
func matchAttrs(policyAttrs, contextAttrs, userAttrs, resourceCtx, envCtx map[string]interface{}) bool {
	for k, expected := range policyAttrs {
		if s, ok := expected.(string); ok && strings.HasPrefix(s, "{{") {
			resolved, found := resolveTemplateExpr(s, userAttrs, resourceCtx, envCtx)
			if !found {
				return false
			}
			expected = resolved
		}
		if contextAttrs[k] != expected {
			return false
		}
	}
	return true
}

// ── CRUD /abac/policies ───────────────────────────────────────────────────────

func (h *ABACHandler) ListPolicies(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id"}); return }

	rows, err := h.db.Query(c.Request.Context(),
		`SELECT id, tenant_id, name, description, resource, action,
		        subject_roles, subject_attrs, resource_attrs, env_attrs,
		        effect, priority, is_active, created_at, updated_at
		 FROM auth_abac_policies WHERE tenant_id = $1 ORDER BY priority DESC`, tenantID)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	defer rows.Close()
	var result []map[string]interface{}
	for rows.Next() {
		var id, tenantIDv, name, resource, action, effect string
		var description *string
		var subjectRolesRaw, subjectAttrsRaw, resourceAttrsRaw, envAttrsRaw []byte
		var priority int
		var isActive bool
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&id, &tenantIDv, &name, &description, &resource, &action,
			&subjectRolesRaw, &subjectAttrsRaw, &resourceAttrsRaw, &envAttrsRaw,
			&effect, &priority, &isActive, &createdAt, &updatedAt); err != nil { continue }
		var subjectRoles, subjectAttrs, resourceAttrs, envAttrs interface{}
		_ = json.Unmarshal(subjectRolesRaw, &subjectRoles)
		_ = json.Unmarshal(subjectAttrsRaw, &subjectAttrs)
		_ = json.Unmarshal(resourceAttrsRaw, &resourceAttrs)
		_ = json.Unmarshal(envAttrsRaw, &envAttrs)
		result = append(result, map[string]interface{}{
			"id": id, "tenantId": tenantIDv, "name": name, "description": description,
			"resource": resource, "action": action, "subjectRoles": subjectRoles,
			"subjectAttrs": subjectAttrs, "resourceAttrs": resourceAttrs, "envAttrs": envAttrs,
			"effect": effect, "priority": priority, "isActive": isActive,
			"createdAt": createdAt, "updatedAt": updatedAt,
		})
	}
	if result == nil { result = []map[string]interface{}{} }
	c.JSON(200, result)
}

func (h *ABACHandler) CreatePolicy(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id"}); return }

	var body map[string]interface{}
	if err := c.ShouldBindJSON(&body); err != nil { c.JSON(400, gin.H{"error": err.Error()}); return }

	subjectRoles, _ := json.Marshal(body["subjectRoles"])
	subjectAttrs, _ := json.Marshal(body["subjectAttrs"])
	resourceAttrs, _ := json.Marshal(body["resourceAttrs"])
	envAttrs, _ := json.Marshal(body["envAttrs"])

	priority := 0
	if p, ok := body["priority"].(float64); ok { priority = int(p) }
	effect := "allow"
	if e, ok := body["effect"].(string); ok { effect = e }
	isActive := true
	if a, ok := body["isActive"].(bool); ok { isActive = a }

	var id string
	err := h.db.QueryRow(c.Request.Context(),
		`INSERT INTO auth_abac_policies
			(tenant_id, name, description, resource, action,
			 subject_roles, subject_attrs, resource_attrs, env_attrs,
			 effect, priority, is_active)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
		 RETURNING id`,
		tenantID, body["name"], body["description"], body["resource"], body["action"],
		subjectRoles, subjectAttrs, resourceAttrs, envAttrs,
		effect, priority, isActive,
	).Scan(&id)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	c.JSON(http.StatusCreated, gin.H{"id": id, "ok": true})
}

func (h *ABACHandler) UpdatePolicy(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	id := c.Param("id")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id"}); return }

	var body map[string]interface{}
	if err := c.ShouldBindJSON(&body); err != nil { c.JSON(400, gin.H{"error": err.Error()}); return }

	_, err := h.db.Exec(c.Request.Context(),
		`UPDATE auth_abac_policies SET
			name           = COALESCE($3, name),
			description    = COALESCE($4, description),
			resource       = COALESCE($5, resource),
			action         = COALESCE($6, action),
			effect         = COALESCE($7, effect),
			priority       = COALESCE($8, priority),
			is_active      = COALESCE($9, is_active),
			updated_at     = NOW()
		 WHERE id = $1 AND tenant_id = $2`,
		id, tenantID,
		nilStr(body, "name"), nilStr(body, "description"),
		nilStr(body, "resource"), nilStr(body, "action"),
		nilStr(body, "effect"), nilInt(body, "priority"), nilBool(body, "isActive"),
	)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	c.JSON(200, gin.H{"ok": true})
}

func (h *ABACHandler) DeletePolicy(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	id := c.Param("id")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id"}); return }
	_, err := h.db.Exec(c.Request.Context(),
		`DELETE FROM auth_abac_policies WHERE id = $1 AND tenant_id = $2`, id, tenantID)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	c.JSON(200, gin.H{"ok": true})
}

// ── User attributes ───────────────────────────────────────────────────────────

func (h *ABACHandler) ListUserAttributes(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	userID := c.Param("userId")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id"}); return }

	rows, err := h.db.Query(c.Request.Context(),
		`SELECT id, tenant_id, user_id, attribute_key, attribute_value, created_at, updated_at
		 FROM auth_user_attributes WHERE user_id = $1 AND tenant_id = $2`, userID, tenantID)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	defer rows.Close()
	var result []map[string]interface{}
	for rows.Next() {
		var id, tenantIDv, uID, attrKey string
		var attrValRaw []byte
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&id, &tenantIDv, &uID, &attrKey, &attrValRaw, &createdAt, &updatedAt); err != nil { continue }
		var attrVal interface{}
		_ = json.Unmarshal(attrValRaw, &attrVal)
		result = append(result, map[string]interface{}{
			"id": id, "tenantId": tenantIDv, "userId": uID,
			"attributeKey": attrKey, "attributeValue": attrVal,
			"createdAt": createdAt, "updatedAt": updatedAt,
		})
	}
	if result == nil { result = []map[string]interface{}{} }
	c.JSON(200, result)
}

func (h *ABACHandler) SetUserAttribute(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	userID := c.Param("userId")
	key := c.Param("key")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id"}); return }

	var body struct {
		Value interface{} `json:"value"`
	}
	if err := c.ShouldBindJSON(&body); err != nil || body.Value == nil {
		c.JSON(400, gin.H{"error": "value is required"})
		return
	}

	valJSON, _ := json.Marshal(body.Value)
	_, err := h.db.Exec(c.Request.Context(),
		`INSERT INTO auth_user_attributes (tenant_id, user_id, attribute_key, attribute_value)
		 VALUES ($1, $2, $3, $4)
		 ON CONFLICT (tenant_id, user_id, attribute_key)
		 DO UPDATE SET attribute_value = $4, updated_at = NOW()`,
		tenantID, userID, key, valJSON,
	)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	c.JSON(200, gin.H{"ok": true})
}

func (h *ABACHandler) DeleteUserAttribute(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	userID := c.Param("userId")
	key := c.Param("key")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id"}); return }
	_, err := h.db.Exec(c.Request.Context(),
		`DELETE FROM auth_user_attributes WHERE tenant_id = $1 AND user_id = $2 AND attribute_key = $3`,
		tenantID, userID, key)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	c.JSON(200, gin.H{"ok": true})
}

// ── helpers ───────────────────────────────────────────────────────────────────

func nilStr(m map[string]interface{}, k string) *string {
	if v, ok := m[k].(string); ok { return &v }
	return nil
}
func nilInt(m map[string]interface{}, k string) *int {
	if v, ok := m[k].(float64); ok { i := int(v); return &i }
	return nil
}
func nilBool(m map[string]interface{}, k string) *bool {
	if v, ok := m[k].(bool); ok { return &v }
	return nil
}

// suppress unused import
var _ = time.Now
