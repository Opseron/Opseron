package handlers

import (
	"github.com/gin-gonic/gin"
	"github.com/opseron/auth-service/internal/models"
	"github.com/opseron/auth-service/internal/repository"
)

// UserModuleRolesHandler manages per-user module role overrides.
type UserModuleRolesHandler struct {
	repo *repository.UserModuleRoleRepo
}

func NewUserModuleRolesHandler(repo *repository.UserModuleRoleRepo) *UserModuleRolesHandler {
	return &UserModuleRolesHandler{repo: repo}
}

// GET /users/:userId/module-roles
// Returns the module role map for a user: { "leads": "sales_rep", "presales": "sales_engineer" }
func (h *UserModuleRolesHandler) Get(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}
	userID := c.Param("userId")
	roles, err := h.repo.GetForUser(c.Request.Context(), userID, tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, roles)
}

// PUT /users/:userId/module-roles/:moduleId
// Body: { "role": "sales_rep" }
func (h *UserModuleRolesHandler) Set(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	callerRole := c.GetHeader("x-user-role")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}
	if callerRole != "admin" && callerRole != "manager" {
		c.JSON(403, gin.H{"error": "Only admins and managers can assign module roles"})
		return
	}

	userID := c.Param("userId")
	moduleID := c.Param("moduleId")

	var body struct {
		Role string `json:"role" binding:"required"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "role is required"})
		return
	}

	if err := h.repo.Set(c.Request.Context(), tenantID, userID, moduleID, body.Role); err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, gin.H{"ok": true, "userId": userID, "moduleId": moduleID, "role": body.Role})
}

// DELETE /users/:userId/module-roles/:moduleId
func (h *UserModuleRolesHandler) Delete(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	callerRole := c.GetHeader("x-user-role")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}
	if callerRole != "admin" && callerRole != "manager" {
		c.JSON(403, gin.H{"error": "Only admins and managers can remove module roles"})
		return
	}

	userID := c.Param("userId")
	moduleID := c.Param("moduleId")

	if err := h.repo.Delete(c.Request.Context(), tenantID, userID, moduleID); err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

// GET /users/module-roles  (tenant-wide list for admin UI)
func (h *UserModuleRolesHandler) ListForTenant(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}
	roles, err := h.repo.ListForTenant(c.Request.Context(), tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if roles == nil {
		roles = []models.UserModuleRole{}
	}
	c.JSON(200, roles)
}
