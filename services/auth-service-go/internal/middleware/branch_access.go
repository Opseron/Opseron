package middleware

import (
	"fmt"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/rs/zerolog/log"
)

// BranchIDExtractor is a function that extracts the target branch ID from a gin context.
// Different routes may store the branch ID in different params or headers.
type BranchIDExtractor func(c *gin.Context) string

// RequireBranchAccess returns middleware that verifies the requesting user has access
// to the target branch. Access rules:
//   - Root/HQ users (admin role, or any user assigned to a branch with no parent)
//     can access all branches in the tenant.
//   - Branch users can access their own branch and descendants (via LTREE path check).
//   - Cross-branch grants provide temporary access.
//
// The branchIdExtractor parameter tells the middleware where to find the target branch ID.
func RequireBranchAccess(db *pgxpool.Pool, extractor BranchIDExtractor) gin.HandlerFunc {
	return func(c *gin.Context) {
		userID := c.GetHeader("x-user-id")
		tenantID := c.GetHeader("x-tenant-id")
		if userID == "" || tenantID == "" {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error": "Missing authentication context",
				"code":  "AUTH_REQUIRED",
			})
			return
		}

		branchID := extractor(c)
		if branchID == "" {
			c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{
				"error": "Missing branch identifier",
				"code":  "BRANCH_REQUIRED",
			})
			return
		}

		hasAccess, err := checkBranchAccess(c, db, userID, tenantID, branchID)
		if err != nil {
			log.Error().Err(err).Str("user_id", userID).Str("branch_id", branchID).
				Msg("branch access check failed")
			c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{
				"error": "Internal server error",
				"code":  "INTERNAL_ERROR",
			})
			return
		}

		if !hasAccess {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
				"error": "You do not have access to this branch",
				"code":  "AUTH_BRANCH_ACCESS_DENIED",
			})
			return
		}

		c.Next()
	}
}

// BranchIDFromParam returns an extractor that reads the branch ID from a URL param.
func BranchIDFromParam(param string) BranchIDExtractor {
	return func(c *gin.Context) string {
		return c.Param(param)
	}
}

// BranchIDFromHeader returns an extractor that reads the branch ID from a request header.
func BranchIDFromHeader(header string) BranchIDExtractor {
	return func(c *gin.Context) string {
		return c.GetHeader(header)
	}
}

// BranchIDFromQuery returns an extractor that reads the branch ID from a query parameter.
func BranchIDFromQuery(param string) BranchIDExtractor {
	return func(c *gin.Context) string {
		return c.Query(param)
	}
}

// HasBranchAccess is a public helper for programmatic branch access checks.
// Returns true if the user has any form of access to the given branch.
func HasBranchAccess(db *pgxpool.Pool, userID, tenantID, branchID string) bool {
	// Use a lightweight gin context for the DB call
	c := &gin.Context{}
	ok, err := checkBranchAccess(c, db, userID, tenantID, branchID)
	if err != nil {
		return false
	}
	return ok
}

// checkBranchAccess performs the actual branch access verification.
// Returns true if the user can access the branch.
func checkBranchAccess(c *gin.Context, db *pgxpool.Pool, userID, tenantID, branchID string) (bool, error) {
	// 1. Check if user is a tenant admin (full access to all branches)
	var userRole string
	err := db.QueryRow(c.Request.Context(),
		`SELECT role FROM auth_users WHERE id = $1 AND tenant_id = $2 AND is_active = true`,
		userID, tenantID,
	).Scan(&userRole)
	if err != nil {
		return false, nil // user not found or inactive
	}

	// Admins and tenant_owners have access to all branches
	if userRole == "admin" || userRole == "tenant_owner" {
		return true, nil
	}

	// 2. Convert legacy parent_branch_id references to parent_id if needed
	// Ensure the branch itself exists
	var branchExists bool
	err = db.QueryRow(c.Request.Context(),
		`SELECT EXISTS(SELECT 1 FROM auth_tenant_branches WHERE id = $1 AND root_tenant_id = $2)`,
		branchID, tenantID,
	).Scan(&branchExists)
	if err != nil || !branchExists {
		return false, nil
	}

	// 3. Check direct branch assignment (user assigned to this exact branch)
	var hasDirect bool
	err = db.QueryRow(c.Request.Context(),
		`SELECT EXISTS(
		   SELECT 1 FROM auth_tenant_branch_users
		   WHERE user_id = $1 AND branch_id = $2 AND root_tenant_id = $3
		 )`, userID, branchID, tenantID,
	).Scan(&hasDirect)
	if err != nil {
		return false, err
	}
	if hasDirect {
		return true, nil
	}

	// 4. Check inherited access via can_see_children:
	//    User is assigned to an ancestor branch with can_see_children=true,
	//    and the target branch is a descendant of that ancestor.
	var hasInherited bool
	err = db.QueryRow(c.Request.Context(),
		`SELECT EXISTS(
		   SELECT 1 FROM auth_tenant_branch_users bu
		   JOIN auth_tenant_branches b ON b.id = bu.branch_id
		   JOIN auth_tenant_branches target ON target.id = $2
		   WHERE bu.user_id = $1
		     AND bu.root_tenant_id = $3
		     AND bu.can_see_children = true
		     AND target.path <@ b.path
		 )`, userID, branchID, tenantID,
	).Scan(&hasInherited)
	if err != nil {
		return false, err
	}
	if hasInherited {
		return true, nil
	}

	// 5. Check parent access: user is assigned to a descendant branch and the
	//    ancestor (target) branch has a user with can_see_children = true
	//    that covers this scope. This handles upward visibility where the
	//    requester is asking about a parent branch.
	var hasParentAccess bool
	err = db.QueryRow(c.Request.Context(),
		`SELECT EXISTS(
		   SELECT 1 FROM auth_tenant_branch_users bu
		   JOIN auth_tenant_branches b ON b.id = bu.branch_id
		   JOIN auth_tenant_branches target ON target.id = $2
		   WHERE bu.user_id = $1
		     AND bu.root_tenant_id = $3
		     AND (b.id = $2 OR b.path @> target.path)
		 )`, userID, branchID, tenantID,
	).Scan(&hasParentAccess)
	if err != nil {
		return false, err
	}
	if hasParentAccess {
		return true, nil
	}

	// 6. Check cross-branch grant (active, not revoked, not expired)
	var hasGrant bool
	err = db.QueryRow(c.Request.Context(),
		`SELECT EXISTS(
		   SELECT 1 FROM auth_cross_branch_grants
		   WHERE tenant_id = $1 AND grantee_id = $2 AND branch_id = $3
		     AND revoked_at IS NULL AND valid_until > NOW()
		 )`, tenantID, userID, branchID,
	).Scan(&hasGrant)
	if err != nil {
		return false, err
	}
	if hasGrant {
		return true, nil
	}

	return false, nil
}

// RequireBranchWriteAccess is a stricter variant that also verifies the user
// has write-level access (access_level = 'write' or 'admin', or cross-branch grant with 'write').
func RequireBranchWriteAccess(db *pgxpool.Pool, extractor BranchIDExtractor) gin.HandlerFunc {
	return func(c *gin.Context) {
		userID := c.GetHeader("x-user-id")
		tenantID := c.GetHeader("x-tenant-id")
		if userID == "" || tenantID == "" {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{
				"error": "Missing authentication context",
				"code":  "AUTH_REQUIRED",
			})
			return
		}

		branchID := extractor(c)
		if branchID == "" {
			c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{
				"error": "Missing branch identifier",
				"code":  "BRANCH_REQUIRED",
			})
			return
		}

		hasWrite, err := checkBranchWriteAccess(c, db, userID, tenantID, branchID)
		if err != nil {
			log.Error().Err(err).Str("user_id", userID).Str("branch_id", branchID).
				Msg("branch write access check failed")
			c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{
				"error": "Internal server error",
				"code":  "INTERNAL_ERROR",
			})
			return
		}

		if !hasWrite {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
				"error": "You do not have write access to this branch",
				"code":  "AUTH_BRANCH_WRITE_DENIED",
			})
			return
		}

		c.Next()
	}
}

// HasBranchWriteAccess is a public helper for programmatic write-access checks.
func HasBranchWriteAccess(db *pgxpool.Pool, userID, tenantID, branchID string) bool {
	c := &gin.Context{}
	ok, err := checkBranchWriteAccess(c, db, userID, tenantID, branchID)
	if err != nil {
		return false
	}
	return ok
}

func checkBranchWriteAccess(c *gin.Context, db *pgxpool.Pool, userID, tenantID, branchID string) (bool, error) {
	var userRole string
	err := db.QueryRow(c.Request.Context(),
		`SELECT role FROM auth_users WHERE id = $1 AND tenant_id = $2 AND is_active = true`,
		userID, tenantID,
	).Scan(&userRole)
	if err != nil {
		return false, nil
	}

	if userRole == "admin" || userRole == "tenant_owner" {
		return true, nil
	}

	// Check direct assignment with write or admin access
	var hasWriteDirect bool
	err = db.QueryRow(c.Request.Context(),
		`SELECT EXISTS(
		   SELECT 1 FROM auth_tenant_branch_users
		   WHERE user_id = $1 AND branch_id = $2 AND root_tenant_id = $3
		     AND (access_level = 'write' OR access_level = 'admin')
		 )`, userID, branchID, tenantID,
	).Scan(&hasWriteDirect)
	if err != nil {
		return false, err
	}
	if hasWriteDirect {
		return true, nil
	}

	// Check inherited write access via can_see_children on an ancestor
	var hasInheritedWrite bool
	err = db.QueryRow(c.Request.Context(),
		`SELECT EXISTS(
		   SELECT 1 FROM auth_tenant_branch_users bu
		   JOIN auth_tenant_branches b ON b.id = bu.branch_id
		   JOIN auth_tenant_branches target ON target.id = $2
		   WHERE bu.user_id = $1 AND bu.root_tenant_id = $3
		     AND bu.can_see_children = true
		     AND (bu.access_level = 'write' OR bu.access_level = 'admin')
		     AND target.path <@ b.path
		 )`, userID, branchID, tenantID,
	).Scan(&hasInheritedWrite)
	if err != nil {
		return false, err
	}
	if hasInheritedWrite {
		return true, nil
	}

	// Check cross-branch grant with write access
	var hasGrantWrite bool
	err = db.QueryRow(c.Request.Context(),
		`SELECT EXISTS(
		   SELECT 1 FROM auth_cross_branch_grants
		   WHERE tenant_id = $1 AND grantee_id = $2 AND branch_id = $3
		     AND access_level = 'write'
		     AND revoked_at IS NULL AND valid_until > NOW()
		 )`, tenantID, userID, branchID,
	).Scan(&hasGrantWrite)
	if err != nil {
		return false, err
	}

	return hasGrantWrite, nil
}

// FilterBranchesByAccess filters a list of branch IDs to only those the user can access.
// Useful for bulk operations where you already have a list of candidate branches.
func FilterBranchesByAccess(db *pgxpool.Pool, userID, tenantID string, branchIDs []string) ([]string, error) {
	if len(branchIDs) == 0 {
		return branchIDs, nil
	}

	c := &gin.Context{}

	// Check admin status first (fast path)
	var userRole string
	err := db.QueryRow(c.Request.Context(),
		`SELECT role FROM auth_users WHERE id = $1 AND tenant_id = $2 AND is_active = true`,
		userID, tenantID,
	).Scan(&userRole)
	if err != nil {
		return nil, nil
	}
	if userRole == "admin" || userRole == "tenant_owner" {
		return branchIDs, nil
	}

	// Build parameterized query
	placeholders := make([]string, len(branchIDs))
	args := make([]interface{}, 0, len(branchIDs)+3)
	args = append(args, userID, tenantID)
	for i, bid := range branchIDs {
		placeholders[i] = fmt.Sprintf("$%d", i+3)
		args = append(args, bid)
	}

	query := fmt.Sprintf(
		`SELECT DISTINCT b.id FROM auth_tenant_branches b
		 WHERE b.root_tenant_id = $2
		   AND b.id IN (%s)
		   AND (
		     EXISTS(SELECT 1 FROM auth_tenant_branch_users bu
		       WHERE bu.user_id = $1 AND bu.branch_id = b.id AND bu.root_tenant_id = $2)
		     OR
		     EXISTS(SELECT 1 FROM auth_tenant_branch_users bu
		       JOIN auth_tenant_branches anc ON anc.id = bu.branch_id
		       WHERE bu.user_id = $1 AND bu.root_tenant_id = $2
		         AND bu.can_see_children = true
		         AND b.path <@ anc.path)
		     OR
		     EXISTS(SELECT 1 FROM auth_cross_branch_grants cbg
		       WHERE cbg.tenant_id = $2 AND cbg.grantee_id = $1 AND cbg.branch_id = b.id
		         AND cbg.revoked_at IS NULL AND cbg.valid_until > NOW())
		   )`,
		strings.Join(placeholders, ","),
	)

	rows, err := db.Query(c.Request.Context(), query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var accessible []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			continue
		}
		accessible = append(accessible, id)
	}
	return accessible, nil
}
