package kafka

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/audit"
	"github.com/rs/zerolog/log"
	"github.com/segmentio/kafka-go"
)

const (
	defaultTopic    = "platform.audit"
	defaultDLQTopic = "platform.audit.dlq"
	defaultGroupID  = "auth-service-audit-consumer"
	envKafkaBrokers = "KAFKA_BROKERS"
)

type AuditMessage struct {
	Version      string                 `json:"version"`
	ID           string                 `json:"id"`
	Timestamp    string                 `json:"timestamp"`
	TenantID     string                 `json:"tenantId"`
	UserID       string                 `json:"userId"`
	SessionID    string                 `json:"sessionId"`
	Action       string                 `json:"action"`
	Category     string                 `json:"category"`
	ResourceType string                 `json:"resourceType"`
	ResourceID   string                 `json:"resourceId"`
	Outcome      string                 `json:"outcome"`
	Severity     string                 `json:"severity"`
	Changes      []map[string]any       `json:"changes,omitempty"`
	Metadata     map[string]interface{} `json:"metadata"`
	ContentHash  string                 `json:"contentHash"`
}

type AuditConsumer struct {
	db       *pgxpool.Pool
	brokers  []string
	topic    string
	groupID  string
	dlqTopic string
	cancel   context.CancelFunc
	wg       sync.WaitGroup
	done     chan struct{}
}

func NewAuditConsumer(db *pgxpool.Pool, brokers []string, groupID string) *AuditConsumer {
	if groupID == "" {
		groupID = defaultGroupID
	}
	return &AuditConsumer{
		db:       db,
		brokers:  brokers,
		topic:    defaultTopic,
		groupID:  groupID,
		dlqTopic: defaultDLQTopic,
		done:     make(chan struct{}),
	}
}

func (c *AuditConsumer) Done() <-chan struct{} {
	return c.done
}

// Start launches the consume loop ONLY when Kafka is configured
// (KAFKA_BROKERS env or non-empty brokers passed in). When no brokers are
// configured the call is a no-op — this makes the unconditional start in
// internal/server/server.go harmless.
func (c *AuditConsumer) Start(ctx context.Context) {
	if c.brokers == nil || len(c.brokers) == 0 {
		if env := os.Getenv(envKafkaBrokers); env != "" {
			c.brokers = strings.Split(env, ",")
		}
	}
	if len(c.brokers) == 0 {
		log.Info().Msg("KAFKA_BROKERS not set — audit consumer disabled")
		close(c.done)
		return
	}

	if ctx == nil {
		ctx = context.Background()
	}
	ctx, c.cancel = context.WithCancel(ctx)
	c.wg.Add(1)
	go func() {
		c.run(ctx)
		close(c.done)
	}()
	log.Info().Str("topic", c.topic).Strs("brokers", c.brokers).Msg("audit consumer started")
}

func (c *AuditConsumer) Stop() {
	if c.cancel != nil {
		c.cancel()
	}
	c.wg.Wait()
	log.Info().Msg("audit consumer stopped")
}

func (c *AuditConsumer) run(ctx context.Context) {
	defer c.wg.Done()

	rdr := c.newReader()
	defer rdr.Close()

	for {
		select {
		case <-ctx.Done():
			return
		default:
		}

		msg, err := rdr.ReadMessage(ctx)
		if err != nil {
			if ctx.Err() != nil {
				return
			}
			log.Error().Err(err).Msg("kafka read error")
			time.Sleep(time.Second)
			continue
		}

		c.processMessage(ctx, msg.Value, string(msg.Key))
	}
}

func (c *AuditConsumer) processMessage(ctx context.Context, value []byte, key string) {
	var am AuditMessage
	if err := json.Unmarshal(value, &am); err != nil {
		log.Error().Err(err).Bytes("value", value).Msg("failed to deserialize audit message")
		c.sendToDLQ(ctx, value, "deserialize_error")
		return
	}
	if am.ID == "" {
		log.Error().Msg("audit message missing id")
		c.sendToDLQ(ctx, value, "missing_event_id")
		return
	}

	expectedHash := recomputeHash(&am)
	if expectedHash != am.ContentHash {
		log.Error().
			Str("eventId", am.ID).
			Str("expected", expectedHash).
			Str("actual", am.ContentHash).
			Msg("content hash mismatch — possible tampering")
		c.sendToDLQ(ctx, value, "hash_mismatch")
		return
	}

	if err := c.writeToDB(ctx, &am); err != nil {
		if errors.Is(err, errAlreadyProcessed) {
			log.Debug().Str("eventId", am.ID).Msg("audit event already processed — skipping duplicate")
			return
		}
		log.Error().Err(err).Str("eventId", am.ID).Msg("failed to write audit event to db")
		c.sendToDLQ(ctx, value, "db_write_error")
		return
	}
}

func recomputeHash(am *AuditMessage) string {
	entry := audit.AuditEntry{
		Version:     am.Version,
		TenantID:    am.TenantID,
		UserID:      am.UserID,
		SessionID:   am.SessionID,
		Action:      am.Action,
		Category:    am.Category,
		Resource:    am.ResourceType,
		ResourceID:  am.ResourceID,
		Outcome:     am.Outcome,
		Severity:    am.Severity,
		ServiceName: "",
		IPAddress:   "",
		UserAgent:   "",
		CreatedAt:   am.Timestamp,
		Changes:     am.Changes,
	}
	if m, ok := am.Metadata["serviceName"].(string); ok {
		entry.ServiceName = m
	}
	if m, ok := am.Metadata["ipAddress"].(string); ok {
		entry.IPAddress = m
	}
	if m, ok := am.Metadata["userAgent"].(string); ok {
		entry.UserAgent = m
	}
	return audit.ComputeAuditHash(entry)
}

var errAlreadyProcessed = errors.New("audit event already processed")

// writeToDB persists the verified event and its idempotency marker in a single
// transaction, guarded by kafka_processed_events (unique event_id+consumer_id).
// The auth_audit_logs row is anchored into the Merkle chain afterwards.
func (c *AuditConsumer) writeToDB(ctx context.Context, am *AuditMessage) error {
	tx, err := c.db.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	defer tx.Rollback(ctx)

	var exists bool
	if err := tx.QueryRow(ctx,
		`SELECT EXISTS(SELECT 1 FROM kafka_processed_events
		                WHERE event_id = $1 AND consumer_id = $2)`,
		am.ID, c.groupID,
	).Scan(&exists); err != nil {
		return fmt.Errorf("idempotency check: %w", err)
	}
	if exists {
		return errAlreadyProcessed
	}

	changesJSON, _ := json.Marshal(am.Changes)
	metaJSON, _ := json.Marshal(am.Metadata)
	serviceName, _ := am.Metadata["serviceName"].(string)
	ipAddress, _ := am.Metadata["ipAddress"].(string)
	userAgent, _ := am.Metadata["userAgent"].(string)

	_, err = tx.Exec(ctx,
		`INSERT INTO auth_audit_logs
			(id, user_id, tenant_id, session_id, action, category, resource, resource_id,
			 outcome, severity, service_name, ip_address, user_agent,
			 version, changes, metadata, content_hash, created_at)
		 VALUES
			($1, NULLIF($2,'')::uuid, NULLIF($3,'')::uuid, NULLIF($4,''),
			 $5, $6, $7, NULLIF($8,''),
			 $9, $10, $11, $12, NULLIF($13,''),
			 $14, NULLIF($15,'')::jsonb, NULLIF($16,'')::jsonb, $17, $18)
		 ON CONFLICT (id) DO NOTHING`,
		am.ID, am.UserID, am.TenantID, am.SessionID,
		am.Action, am.Category, am.ResourceType, am.ResourceID,
		am.Outcome, am.Severity,
		serviceName, ipAddress, userAgent,
		am.Version, string(changesJSON), string(metaJSON), am.ContentHash, am.Timestamp,
	)
	if err != nil {
		return fmt.Errorf("insert audit row: %w", err)
	}

	if _, err := tx.Exec(ctx,
		`INSERT INTO kafka_processed_events (event_id, consumer_id, topic)
		 VALUES ($1, $2, $3)
		 ON CONFLICT (event_id, consumer_id) DO NOTHING`,
		am.ID, c.groupID, c.topic,
	); err != nil {
		return fmt.Errorf("mark processed: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit: %w", err)
	}

	// Anchor the row into the tenant's Merkle root chain (best-effort, one
	// inline retry) so consumer-written rows participate in verification.
	if am.TenantID != "" {
		if err := audit.AppendRootChain(ctx, c.db, am.TenantID, am.ContentHash, am.Timestamp); err != nil {
			time.Sleep(50 * time.Millisecond)
			if retryErr := audit.AppendRootChain(ctx, c.db, am.TenantID, am.ContentHash, am.Timestamp); retryErr != nil {
				log.Error().Err(err).Str("tenantId", am.TenantID).Msg("audit merkle root append failed (1st attempt)")
				log.Error().Err(retryErr).Str("tenantId", am.TenantID).Msg("audit merkle root append failed after retry — audit row remains unanchored")
			}
		}
	}

	return nil
}

func (c *AuditConsumer) sendToDLQ(ctx context.Context, value []byte, reason string) {
	dlqMsg := map[string]any{
		"original":   json.RawMessage(value),
		"reason":     reason,
		"rejectedAt": time.Now().UTC().Format(time.RFC3339Nano),
	}
	payload, _ := json.Marshal(dlqMsg)

	dlqWriter := c.newDLQWriter()
	defer dlqWriter.Close()

	if err := dlqWriter.WriteMessages(ctx, msg{
		Topic: c.dlqTopic,
		Value: payload,
	}); err != nil {
		log.Error().Err(err).Str("reason", reason).Msg("failed to send to DLQ")
	}
}

// ── Kafka reader/writer abstraction (testable) ───────────────────────────────

type reader interface {
	ReadMessage(ctx context.Context) (msg, error)
	Close() error
}

type msg struct {
	Topic string
	Value []byte
	Key   []byte
}

type kafkaReader struct {
	inner interface {
		ReadMessage(context.Context) (msg, error)
		Close() error
	}
}

func (r *kafkaReader) ReadMessage(ctx context.Context) (msg, error) {
	return r.inner.ReadMessage(ctx)
}

func (r *kafkaReader) Close() error { return r.inner.Close() }

func (c *AuditConsumer) newReader() reader {
	return &kafkaReader{inner: &realKafkaReader{
		brokers: c.brokers, topic: c.topic, groupID: c.groupID,
	}}
}

func (c *AuditConsumer) newDLQWriter() writer {
	return &realKafkaWriter{brokers: c.brokers, topic: c.dlqTopic}
}

type writer interface {
	WriteMessages(ctx context.Context, msgs ...msg) error
	Close() error
}

// ── realKafkaWriter ──────────────────────────────────────────────────────────

type realKafkaWriter struct {
	brokers []string
	topic   string
	inner   *kafka.Writer
}

func (w *realKafkaWriter) WriteMessages(ctx context.Context, msgs ...msg) error {
	if w.inner == nil {
		w.inner = &kafka.Writer{
			Addr:         kafka.TCP(w.brokers...),
			Topic:        w.topic,
			Balancer:     &kafka.LeastBytes{},
			RequiredAcks: kafka.RequireAll,
			Async:        false,
		}
	}

	kmsgs := make([]kafka.Message, len(msgs))
	for i, m := range msgs {
		kmsgs[i] = kafka.Message{
			Topic: m.Topic,
			Key:   m.Key,
			Value: m.Value,
		}
	}
	return w.inner.WriteMessages(ctx, kmsgs...)
}

func (w *realKafkaWriter) Close() error {
	if w.inner == nil {
		return nil
	}
	return w.inner.Close()
}

// ── realKafkaReader ──────────────────────────────────────────────────────────

type realKafkaReader struct {
	brokers []string
	topic   string
	groupID string
	inner   *kafka.Reader
}

func (r *realKafkaReader) ReadMessage(ctx context.Context) (msg, error) {
	if r.inner == nil {
		r.inner = kafka.NewReader(kafka.ReaderConfig{
			Brokers:     r.brokers,
			Topic:       r.topic,
			GroupID:     r.groupID,
			MinBytes:    1,
			MaxBytes:    10e6,
			MaxWait:     500 * time.Millisecond,
			StartOffset: kafka.FirstOffset,
		})
	}

	km, err := r.inner.ReadMessage(ctx)
	if err != nil {
		return msg{}, err
	}
	return msg{
		Topic: km.Topic,
		Key:   km.Key,
		Value: km.Value,
	}, nil
}

func (r *realKafkaReader) Close() error {
	if r.inner == nil {
		return nil
	}
	return r.inner.Close()
}
