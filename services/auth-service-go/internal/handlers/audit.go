package handlers

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/audit"
	"github.com/rs/zerolog/log"
)

type AuditHandler struct {
	db      *pgxpool.Pool
	s3Store *audit.S3Store
}

func NewAuditHandler(db *pgxpool.Pool) *AuditHandler {
	return &AuditHandler{db: db}
}

func (h *AuditHandler) SetS3Store(s *audit.S3Store) {
	h.s3Store = s
}

// ── POST /internal/audit ──────────────────────────────────────────────────────

func (h *AuditHandler) WriteInternal(c *gin.Context) {
	var body struct {
		TenantID    string                 `json:"tenantId" binding:"required,uuid"`
		UserID      *string                `json:"userId"`
		SessionID   string                 `json:"sessionId"`
		Action      string                 `json:"action" binding:"required"`
		Category    string                 `json:"category"`
		Resource    string                 `json:"resource" binding:"required"`
		ResourceID  *string                `json:"resourceId"`
		Outcome     string                 `json:"outcome"`
		Severity    string                 `json:"severity"`
		ServiceName string                 `json:"serviceName" binding:"required"`
		IPAddress   string                 `json:"ipAddress"`
		UserAgent   *string                `json:"userAgent"`
		Changes     []map[string]any       `json:"changes"`
		Metadata    map[string]interface{} `json:"metadata"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "Validation error", "details": err.Error()})
		return
	}

	if body.Outcome == "" {
		body.Outcome = "success"
	}
	if body.IPAddress == "" {
		body.IPAddress = "internal"
	}
	if body.Category == "" {
		body.Category = "PLATFORM"
	}
	if body.Severity == "" {
		body.Severity = "info"
	}

	createdAt := time.Now().UTC().Format(time.RFC3339Nano)
	userID := ""
	if body.UserID != nil {
		userID = *body.UserID
	}
	resourceID := ""
	if body.ResourceID != nil {
		resourceID = *body.ResourceID
	}
	userAgent := ""
	if body.UserAgent != nil {
		userAgent = *body.UserAgent
	}

	// Single canonical hashing path (internal/audit).
	entry := audit.AuditEntry{
		Version: "1.0", TenantID: body.TenantID, UserID: userID,
		SessionID: body.SessionID, Action: body.Action, Category: body.Category,
		Resource: body.Resource, ResourceID: resourceID,
		Outcome: body.Outcome, Severity: body.Severity,
		ServiceName: body.ServiceName, IPAddress: body.IPAddress,
		UserAgent: userAgent, Changes: body.Changes,
		Metadata: body.Metadata, CreatedAt: createdAt,
	}
	contentHash := audit.ComputeAuditHash(entry)

	metaJSON, _ := json.Marshal(body.Metadata)
	changesJSON, _ := json.Marshal(body.Changes)

	var id string
	err := h.db.QueryRow(c.Request.Context(),
		`INSERT INTO auth_audit_logs
			(tenant_id, user_id, session_id, action, category, resource, resource_id,
			 outcome, severity, service_name, ip_address, user_agent,
			 version, changes, metadata, content_hash, created_at)
		 VALUES
			($1, NULLIF($2,'')::uuid, NULLIF($3,''), $4, $5, $6, NULLIF($7,''),
			 $8, $9, $10, $11, NULLIF($12,''),
			 $13, NULLIF($14,'')::jsonb, NULLIF($15,'')::jsonb, $16, $17)
		 RETURNING id`,
		body.TenantID, userID, body.SessionID,
		body.Action, body.Category, body.Resource, resourceID,
		body.Outcome, body.Severity, body.ServiceName, body.IPAddress, userAgent,
		"1.0", string(changesJSON), string(metaJSON), contentHash, createdAt,
	).Scan(&id)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(http.StatusCreated, gin.H{"id": id, "contentHash": contentHash, "createdAt": createdAt})
}

// ── GET /audit ────────────────────────────────────────────────────────────────

func (h *AuditHandler) List(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id header"})
		return
	}

	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "50"))
	if page < 1 {
		page = 1
	}
	if limit > 100 {
		limit = 100
	}
	offset := (page - 1) * limit
	search := c.Query("q")
	actionFilter := c.Query("action")
	categoryFilter := c.Query("category")
	severityFilter := c.Query("severity")

	baseQuery := `SELECT id, tenant_id, user_id, session_id, action, category, resource, resource_id,
	                 ip_address, user_agent, outcome, severity, service_name, version, content_hash, created_at
	          FROM auth_audit_logs WHERE tenant_id = $1`
	args := []interface{}{tenantID}
	i := 2

	if actionFilter != "" {
		baseQuery += fmt.Sprintf(" AND action ILIKE $%d", i)
		args = append(args, "%"+actionFilter+"%")
		i++
	}
	if categoryFilter != "" {
		baseQuery += fmt.Sprintf(" AND category = $%d", i)
		args = append(args, categoryFilter)
		i++
	}
	if severityFilter != "" {
		baseQuery += fmt.Sprintf(" AND severity = $%d", i)
		args = append(args, severityFilter)
		i++
	}
	if search != "" {
		baseQuery += fmt.Sprintf(" AND (action ILIKE $%d OR resource ILIKE $%d OR resource_id ILIKE $%d)", i, i+1, i+2)
		args = append(args, "%"+search+"%", "%"+search+"%", "%"+search+"%")
		i += 3
	}

	countQuery := strings.Replace(baseQuery, "SELECT id, tenant_id, user_id, session_id, action, category, resource, resource_id, ip_address, user_agent, outcome, severity, service_name, version, content_hash, created_at", "SELECT COUNT(*)", 1)
	var total int
	_ = h.db.QueryRow(c.Request.Context(), countQuery, args[:i-1]...).Scan(&total)

	baseQuery += fmt.Sprintf(" ORDER BY created_at DESC LIMIT $%d OFFSET $%d", i, i+1)
	args = append(args, limit, offset)

	rows, err := h.db.Query(c.Request.Context(), baseQuery, args...)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	defer rows.Close()

	var entries []map[string]interface{}
	for rows.Next() {
		var id, tenantIDv, action, resource, outcome, severity, serviceName, version string
		var userID, sessionID, resourceID, ip, userAgent, contentHash *string
		var createdAt time.Time
		if err := rows.Scan(&id, &tenantIDv, &userID, &sessionID, &action, &resource, &resourceID,
			&ip, &userAgent, &outcome, &severity, &serviceName, &version, &contentHash, &createdAt); err != nil {
			continue
		}
		entries = append(entries, map[string]interface{}{
			"id": id, "tenantId": tenantIDv, "userId": userID, "sessionId": sessionID,
			"action": action, "resource": resource, "resourceId": resourceID,
			"ipAddress": ip, "userAgent": userAgent, "outcome": outcome,
			"severity": severity, "serviceName": serviceName, "version": version,
			"contentHash": contentHash, "createdAt": createdAt,
		})
	}
	if entries == nil {
		entries = []map[string]interface{}{}
	}
	c.JSON(200, gin.H{"entries": entries, "total": total, "page": page, "limit": limit})
}

// ── GET /audit/verify ─────────────────────────────────────────────────────────

func (h *AuditHandler) Verify(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id header"})
		return
	}

	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "500"))
	if limit > 2000 {
		limit = 2000
	}
	cursor := c.Query("cursor")

	query := `SELECT id, tenant_id, user_id, session_id, action, category, resource, resource_id,
	                 outcome, severity, service_name, ip_address, user_agent, version, changes, content_hash, created_at
	          FROM auth_audit_logs WHERE tenant_id = $1`
	args := []interface{}{tenantID}
	if cursor != "" {
		query += " AND created_at < $2"
		args = append(args, cursor)
	}
	query += fmt.Sprintf(" ORDER BY created_at DESC LIMIT $%d", len(args)+1)
	args = append(args, limit)

	rows, err := h.db.Query(c.Request.Context(), query, args...)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	defer rows.Close()

	type entry struct {
		id, tenantID, action, resource, outcome, serviceName, ip, storedHash, version, category, severity, sessionID, userAgent string
		changes                                                                                                                     *string
		userID, resourceID                                                                                                          *string
		createdAt                                                                                                                   time.Time
	}
	var entries []entry
	for rows.Next() {
		var e entry
		if err := rows.Scan(&e.id, &e.tenantID, &e.userID, &e.sessionID, &e.action, &e.category, &e.resource,
			&e.resourceID, &e.outcome, &e.severity, &e.serviceName, &e.ip, &e.userAgent, &e.version, &e.changes, &e.storedHash, &e.createdAt); err != nil {
			continue
		}
		entries = append(entries, e)
	}

	// 1) Per-row content verification (recompute the canonical hash over the
	//    stored fields and compare against the stored content_hash).
	verified, tampered, missing := 0, 0, 0
	var tamperedList []map[string]interface{}
	var allHashes []string

	for _, e := range entries {
		if e.storedHash == "" {
			missing++
			continue
		}
		allHashes = append(allHashes, e.storedHash)

		uid := ""
		if e.userID != nil {
			uid = *e.userID
		}
		rid := ""
		if e.resourceID != nil {
			rid = *e.resourceID
		}

		entry := audit.AuditEntry{
			Version: e.version, TenantID: e.tenantID, UserID: uid,
			SessionID: e.sessionID, Action: e.action, Category: e.category,
			Resource: e.resource, ResourceID: rid,
			Outcome: e.outcome, Severity: e.severity,
			ServiceName: e.serviceName, IPAddress: e.ip,
			UserAgent: e.userAgent, CreatedAt: e.createdAt.UTC().Format(time.RFC3339Nano),
		}
		if e.changes != nil {
			var changes []map[string]any
			if err := json.Unmarshal([]byte(*e.changes), &changes); err == nil {
				entry.Changes = changes
			}
		}
		expected := audit.ComputeAuditHash(entry)
		if expected == e.storedHash {
			verified++
		} else {
			tampered++
			tamperedList = append(tamperedList, map[string]interface{}{
				"id": e.id, "action": e.action, "createdAt": e.createdAt, "reason": "hash_mismatch",
			})
		}
	}

	// 2) Chain verification against the stored ledger: rebuild the root chain
	//    from the current rows and compare every rebuilt root to its anchored
	//    audit_merkle_roots block.
	var chainVerification *audit.ChainVerification
	blocks, blockErr := audit.LoadChainBlocks(c.Request.Context(), h.db, tenantID)
	if blockErr != nil {
		log.Error().Err(blockErr).Str("tenantId", tenantID).Msg("audit verify: failed to load merkle blocks")
	} else {
		chainRows, rowErr := audit.LoadChainRows(c.Request.Context(), h.db, tenantID)
		if rowErr != nil {
			log.Error().Err(rowErr).Str("tenantId", tenantID).Msg("audit verify: failed to load chain rows")
		} else {
			v := audit.VerifyChainAgainstLedger(blocks, chainRows)
			chainVerification = &v
		}
	}

	status := "ok"
	if tampered > 0 || (chainVerification != nil && !chainVerification.Verified) {
		status = "compromised"
	}

	var nextCursor interface{}
	if len(entries) == limit {
		nextCursor = entries[len(entries)-1].createdAt.UTC().Format(time.RFC3339Nano)
	}

	response := gin.H{
		"totalChecked": len(entries), "verified": verified, "tampered": tampered,
		"missing": missing, "integrityStatus": status,
		"tamperedEntries": tamperedList, "nextCursor": nextCursor,
	}
	if chainVerification != nil {
		response["chain"] = chainVerification
	} else {
		response["chain"] = gin.H{"error": "chain_verification_unavailable", "detail": "failed to load merkle ledger"}
	}
	if len(allHashes) > 0 {
		response["merkleRootHash"] = audit.ComputeRootHashRaw(allHashes)
	}

	c.JSON(200, response)
}

// ── GET /audit/merkle/proof ──────────────────────────────────────────────────

func (h *AuditHandler) MerkleProof(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id header"})
		return
	}

	entryID := c.Query("id")
	if entryID == "" {
		c.JSON(400, gin.H{"error": "Query param 'id' is required"})
		return
	}

	var storedHash string
	var createdAt time.Time
	err := h.db.QueryRow(c.Request.Context(),
		`SELECT content_hash, created_at FROM auth_audit_logs WHERE id = $1 AND tenant_id = $2`,
		entryID, tenantID,
	).Scan(&storedHash, &createdAt)
	if err != nil {
		c.JSON(404, gin.H{"error": "Audit entry not found"})
		return
	}

	// Locate the anchored ledger block containing the row (by created_at
	// range) and rebuild that block's merkle tree from the rows anchored in
	// blocks [0..k]. Proof and chain root are both verified against the
	// STORED root for the block — never an ad-hoc last-N-rows tree.
	blocks, err := audit.LoadChainBlocks(c.Request.Context(), h.db, tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	chainRows, err := audit.LoadChainRows(c.Request.Context(), h.db, tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	proof := audit.BuildBlockMerkleProof(blocks, chainRows, entryID, storedHash)
	if proof == nil {
		c.JSON(404, gin.H{"error": "Audit entry has no anchored merkle block"})
		return
	}

	c.JSON(200, gin.H{
		"entryId":           entryID,
		"targetHash":        storedHash,
		"proof":             proof.Proof,
		"rootHash":          proof.StoredRoot,
		"computedRoot":      proof.ComputedRoot,
		"chainRootVerified": proof.ChainRootVerified,
		"blockTreeRoot":     proof.TreeRoot,
		"inclusionVerified": proof.InclusionVerified,
		"verified":          proof.ChainRootVerified && proof.InclusionVerified,
		"blockId":           proof.BlockID,
		"batchId":           proof.BatchID,
		"rangeStart":        proof.RangeStart,
		"rangeEnd":          proof.RangeEnd,
		"blockRowCount":     proof.BlockRowCount,
		"missingBlockRows":  proof.MissingBlockRows,
	})
}

// ── GET /audit/merkle/roots ──────────────────────────────────────────────────

func (h *AuditHandler) MerkleRoots(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id header"})
		return
	}

	rows, err := h.db.Query(c.Request.Context(),
		`SELECT batch_id, tenant_id, root_hash, entry_count, range_start, range_end, created_at
		 FROM audit_merkle_roots
		 WHERE tenant_id = $1
		 ORDER BY created_at DESC LIMIT 100`,
		tenantID,
	)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	defer rows.Close()

	var roots []map[string]interface{}
	for rows.Next() {
		var batchID int
		var tid, rootHash, rangeStart, rangeEnd, createdAt string
		var count int
		if err := rows.Scan(&batchID, &tid, &rootHash, &count, &rangeStart, &rangeEnd, &createdAt); err != nil {
			continue
		}
		roots = append(roots, map[string]interface{}{
			"batchId": batchID, "tenantId": tid, "rootHash": rootHash,
			"count": count, "rangeStart": rangeStart, "rangeEnd": rangeEnd,
			"createdAt": createdAt,
		})
	}
	if roots == nil {
		roots = []map[string]interface{}{}
	}
	c.JSON(200, gin.H{"roots": roots})
}

// ── POST /internal/audit/enforce-retention ─────────────────────────────────────

func (h *AuditHandler) EnforceRetention(c *gin.Context) {
	var body struct {
		TenantID string `json:"tenantId"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		body.TenantID = ""
	}

	ctx := c.Request.Context()

	if body.TenantID != "" {
		summary, err := audit.EnforceRetentionForTenant(ctx, h.db, h.s3Store, body.TenantID)
		if err != nil {
			c.JSON(500, gin.H{"error": err.Error()})
			return
		}
		c.JSON(200, summary)
		return
	}

	summary, err := audit.EnforceRetention(ctx, h.db, h.s3Store)
	if err != nil {
		c.JSON(500, gin.H{"error": err.Error()})
		return
	}
	c.JSON(200, summary)
}

// ── GET /audit/legal-hold ──────────────────────────────────────────────────────

func (h *AuditHandler) ListLegalHolds(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}
	holds, err := audit.ListLegalHolds(c.Request.Context(), h.db, tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": err.Error()})
		return
	}
	if holds == nil {
		holds = []audit.LegalHold{}
	}
	c.JSON(200, gin.H{"legalHolds": holds})
}

// ── PUT /audit/legal-hold ──────────────────────────────────────────────────────

func (h *AuditHandler) SetLegalHold(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}
	var body struct {
		UserID  *string `json:"userId"`
		Reason  string  `json:"reason" binding:"required"`
		Enabled bool    `json:"enabled"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "Validation Error", "details": err.Error()})
		return
	}
	if err := audit.SetLegalHold(c.Request.Context(), h.db, tenantID, body.UserID, body.Reason, body.Enabled); err != nil {
		c.JSON(500, gin.H{"error": err.Error()})
		return
	}
	subject := "tenant-wide"
	if body.UserID != nil {
		subject = *body.UserID
	}
	log.Info().Str("tenant_id", tenantID).Str("subject", subject).
		Bool("enabled", body.Enabled).Msg("audit legal hold updated")
	c.JSON(200, gin.H{"ok": true})
}

// ── GET /audit/export ─────────────────────────────────────────────────────────

func (h *AuditHandler) Export(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id header"})
		return
	}

	rows, err := h.db.Query(c.Request.Context(),
		`SELECT id, content_hash FROM auth_audit_logs WHERE tenant_id = $1 ORDER BY created_at DESC`, tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	defer rows.Close()

	var ids, hashes []string
	for rows.Next() {
		var id, hash string
		if err := rows.Scan(&id, &hash); err == nil {
			ids = append(ids, id)
			hashes = append(hashes, hash)
		}
	}

	exportedAt := time.Now().UTC().Format(time.RFC3339Nano)
	rootHash := audit.ComputeRootHashRaw(hashes)
	sigInput := tenantID + ":" + rootHash + ":" + exportedAt
	sig := fmt.Sprintf("%x", sha256.Sum256([]byte(sigInput)))

	c.Header("Content-Disposition",
		fmt.Sprintf(`attachment; filename="audit-export-%s-%d.json"`, tenantID[:8], time.Now().UnixMilli()))
	c.JSON(200, gin.H{
		"tenantId": tenantID, "exportedAt": exportedAt,
		"totalEntries": len(ids), "rootHash": rootHash, "signature": sig,
	})
}

// ── GET /audit/alerts ─────────────────────────────────────────────────────────

func (h *AuditHandler) ListAlerts(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id header"})
		return
	}

	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "50"))
	offset, _ := strconv.Atoi(c.DefaultQuery("offset", "0"))
	if limit > 100 {
		limit = 100
	}

	alerts, err := audit.ListAlerts(c.Request.Context(), h.db, tenantID, limit, offset)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if alerts == nil {
		alerts = []audit.AuditAlert{}
	}
	c.JSON(200, gin.H{"alerts": alerts})
}

// ── POST /audit/alerts/:id/acknowledge ────────────────────────────────────────

func (h *AuditHandler) AcknowledgeAlert(c *gin.Context) {
	id := c.Param("id")
	if id == "" {
		c.JSON(400, gin.H{"error": "Missing alert id"})
		return
	}

	if err := audit.AcknowledgeAlert(c.Request.Context(), h.db, id); err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

// ── GET /audit/s3-index ──────────────────────────────────────────────────────

func (h *AuditHandler) ListS3Index(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing x-tenant-id header"})
		return
	}

	if h.s3Store == nil {
		c.JSON(400, gin.H{"error": "S3 store not configured"})
		return
	}

	indices, err := h.s3Store.QueryIndex(c.Request.Context(), tenantID, 50, 0)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if indices == nil {
		indices = []audit.AuditLogIndex{}
	}
	c.JSON(200, gin.H{"indices": indices})
}

// ── POST /internal/audit/run-alert-detection ──────────────────────────────────

func (h *AuditHandler) RunAlertDetection(c *gin.Context) {
	if err := audit.RunAlertDetection(c.Request.Context(), h.db); err != nil {
		log.Error().Err(err).Msg("alert detection failed")
		c.JSON(500, gin.H{"error": err.Error()})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}
