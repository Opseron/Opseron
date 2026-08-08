package handlers

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

type EventsHandler struct{ db *pgxpool.Pool }

func NewEventsHandler(db *pgxpool.Pool) *EventsHandler { return &EventsHandler{db} }

// ── POST /internal/events/publish ────────────────────────────────────────────

func (h *EventsHandler) Publish(c *gin.Context) {
	var body struct {
		TenantID      string                 `json:"tenantId" binding:"required,uuid"`
		EventType     string                 `json:"eventType" binding:"required"`
		AggregateType string                 `json:"aggregateType" binding:"required"`
		AggregateID   string                 `json:"aggregateId" binding:"required,uuid"`
		Payload       map[string]interface{} `json:"payload" binding:"required"`
		PublishedBy   string                 `json:"publishedBy" binding:"required"`
	}
	if err := c.ShouldBindJSON(&body); err != nil { c.JSON(400, gin.H{"error": err.Error()}); return }

	payloadJSON, _ := json.Marshal(body.Payload)
	contentHash := fmt.Sprintf("%x", sha256.Sum256(payloadJSON))

	var id string
	var seq int64
	err := h.db.QueryRow(c.Request.Context(),
		`INSERT INTO platform_events
			(tenant_id, event_type, aggregate_type, aggregate_id, payload, content_hash, published_by)
		 VALUES ($1,$2,$3,$4,$5,$6,$7)
		 RETURNING id, sequence_number`,
		body.TenantID, body.EventType, body.AggregateType, body.AggregateID,
		payloadJSON, contentHash, body.PublishedBy,
	).Scan(&id, &seq)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	c.JSON(http.StatusCreated, gin.H{"id": id, "sequenceNumber": seq, "contentHash": contentHash})
}

// ── GET /internal/events ──────────────────────────────────────────────────────

func (h *EventsHandler) List(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id header"}); return }

	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "50"))
	if limit > 200 { limit = 200 }
	cursor := c.Query("cursor")
	eventType := c.Query("eventType")
	aggregateType := c.Query("aggregateType")
	aggregateID := c.Query("aggregateId")

	query := `SELECT id, tenant_id, event_type, aggregate_type, aggregate_id,
	                 payload, content_hash, occurred_at, sequence_number, published_by
	          FROM platform_events WHERE tenant_id = $1`
	args := []interface{}{tenantID}
	i := 2

	if eventType != "" { query += fmt.Sprintf(" AND event_type = $%d", i); args = append(args, eventType); i++ }
	if aggregateType != "" { query += fmt.Sprintf(" AND aggregate_type = $%d", i); args = append(args, aggregateType); i++ }
	if aggregateID != "" { query += fmt.Sprintf(" AND aggregate_id = $%d", i); args = append(args, aggregateID); i++ }
	if cursor != "" {
		cursorInt, _ := strconv.ParseInt(cursor, 10, 64)
		query += fmt.Sprintf(" AND sequence_number < $%d", i); args = append(args, cursorInt); i++
	}
	query += fmt.Sprintf(" ORDER BY sequence_number DESC LIMIT $%d", i)
	args = append(args, limit)

	rows, err := h.db.Query(c.Request.Context(), query, args...)
	if err != nil { c.JSON(500, gin.H{"error": "Internal server error"}); return }
	defer rows.Close()

	var events []map[string]interface{}
	var lastSeq int64
	for rows.Next() {
		var id, tenantIDv, evType, aggType, aggID, contentHash, publishedBy string
		var payloadRaw []byte
		var occurredAt time.Time
		var seq int64
		if err := rows.Scan(&id, &tenantIDv, &evType, &aggType, &aggID, &payloadRaw, &contentHash, &occurredAt, &seq, &publishedBy); err != nil { continue }
		var payload interface{}
		_ = json.Unmarshal(payloadRaw, &payload)
		events = append(events, map[string]interface{}{
			"id": id, "tenantId": tenantIDv, "eventType": evType, "aggregateType": aggType,
			"aggregateId": aggID, "payload": payload, "contentHash": contentHash,
			"occurredAt": occurredAt, "sequenceNumber": seq, "publishedBy": publishedBy,
		})
		lastSeq = seq
	}

	var nextCursor interface{}
	if len(events) == limit { nextCursor = strconv.FormatInt(lastSeq, 10) }
	if events == nil { events = []map[string]interface{}{} }
	c.JSON(200, gin.H{"events": events, "nextCursor": nextCursor})
}

// ── GET /internal/events/:id ──────────────────────────────────────────────────

func (h *EventsHandler) GetByID(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	id := c.Param("id")
	if tenantID == "" { c.JSON(400, gin.H{"error": "Missing x-tenant-id header"}); return }

	var evID, tenantIDv, evType, aggType, aggID, contentHash, publishedBy string
	var payloadRaw []byte
	var occurredAt time.Time
	var seq int64
	err := h.db.QueryRow(c.Request.Context(),
		`SELECT id, tenant_id, event_type, aggregate_type, aggregate_id,
		        payload, content_hash, occurred_at, sequence_number, published_by
		 FROM platform_events WHERE id = $1 AND tenant_id = $2`, id, tenantID,
	).Scan(&evID, &tenantIDv, &evType, &aggType, &aggID, &payloadRaw, &contentHash, &occurredAt, &seq, &publishedBy)
	if err != nil { c.JSON(404, gin.H{"error": "Event not found"}); return }

	var payload interface{}
	_ = json.Unmarshal(payloadRaw, &payload)
	c.JSON(200, gin.H{
		"id": evID, "tenantId": tenantIDv, "eventType": evType, "aggregateType": aggType,
		"aggregateId": aggID, "payload": payload, "contentHash": contentHash,
		"occurredAt": occurredAt, "sequenceNumber": seq, "publishedBy": publishedBy,
	})
}
