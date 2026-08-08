package audit

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
	"github.com/rs/zerolog/log"
)

const AuditStoreModePostgres = "postgres"
const AuditStoreModeS3 = "s3"
const AuditStoreModeBoth = "both"

// ErrS3NotConfigured is returned by uploads when no S3-compatible endpoint has
// been configured. Callers (retention) must treat this as an archive FAILURE,
// never silently skip — audit history must not be purged unarchived.
var ErrS3NotConfigured = errors.New("s3 not configured: set AUDIT_S3_ENDPOINT/AUDIT_S3_ACCESS_KEY/AUDIT_S3_SECRET_KEY/AUDIT_S3_BUCKET")

// S3 env overrides. These are read directly at store construction; when an env
// var is unset the value passed via S3Config (config.go wiring) is used.
const (
	envS3Endpoint   = "AUDIT_S3_ENDPOINT"
	envS3AccessKey  = "AUDIT_S3_ACCESS_KEY"
	envS3SecretKey  = "AUDIT_S3_SECRET_KEY"
	envS3Bucket     = "AUDIT_S3_BUCKET"
	envS3Region     = "AUDIT_S3_REGION"
	envS3UseSSL     = "AUDIT_S3_USE_SSL"
	defaultS3Region = "us-east-1"
)

type S3Store struct {
	db        *pgxpool.Pool
	client    *minio.Client
	bucket    string
	region    string
	endpoint  string
	accessKey string
	secretKey string
	useSSL    bool
	mu        sync.Mutex
}

type S3Config struct {
	Bucket    string
	Region    string
	Endpoint  string
	AccessKey string
	SecretKey string
}

func NewS3Store(db *pgxpool.Pool, cfg S3Config) *S3Store {
	endpoint := envOr(cfg.Endpoint, envS3Endpoint)
	accessKey := envOr(cfg.AccessKey, envS3AccessKey)
	secretKey := envOr(cfg.SecretKey, envS3SecretKey)
	bucket := envOr(cfg.Bucket, envS3Bucket)
	region := envOr(cfg.Region, envS3Region)
	if region == "" {
		region = defaultS3Region
	}
	useSSL := true
	if v := os.Getenv(envS3UseSSL); v != "" {
		useSSL = !strings.EqualFold(v, "false") && v != "0" && !strings.EqualFold(v, "no")
	}
	return &S3Store{
		db:        db,
		bucket:    bucket,
		region:    region,
		endpoint:  endpoint,
		accessKey: accessKey,
		secretKey: secretKey,
		useSSL:    useSSL,
	}
}

// envOr prefers the environment variable; falls back to the wired config value.
func envOr(current, key string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return current
}

// Configured reports whether a real S3-compatible target is available.
func (s *S3Store) Configured() bool {
	return s != nil && s.endpoint != "" && s.accessKey != "" && s.secretKey != "" && s.bucket != ""
}

func (s *S3Store) clientOrCreate() (*minio.Client, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.client != nil {
		return s.client, nil
	}
	client, err := minio.New(s.endpoint, &minio.Options{
		Creds:  credentials.NewStaticV4(s.accessKey, s.secretKey, ""),
		Secure: s.useSSL,
		Region: s.region,
	})
	if err != nil {
		return nil, fmt.Errorf("create minio client: %w", err)
	}
	s.client = client
	return client, nil
}

type AuditExportRecord struct {
	Version     string                 `json:"version"`
	ID          string                 `json:"id"`
	TenantID    string                 `json:"tenantId"`
	UserID      string                 `json:"userId"`
	SessionID   string                 `json:"sessionId"`
	Action      string                 `json:"action"`
	Category    string                 `json:"category"`
	Resource    string                 `json:"resource"`
	ResourceID  string                 `json:"resourceId"`
	Outcome     string                 `json:"outcome"`
	Severity    string                 `json:"severity"`
	ServiceName string                 `json:"serviceName"`
	IPAddress   string                 `json:"ipAddress"`
	UserAgent   string                 `json:"userAgent"`
	Changes     []map[string]any       `json:"changes,omitempty"`
	Metadata    map[string]interface{} `json:"metadata,omitempty"`
	ContentHash string                 `json:"contentHash"`
	CreatedAt   string                 `json:"createdAt"`
}

func SerializeToNDJSON(records []AuditExportRecord) ([]byte, error) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	for _, r := range records {
		if err := enc.Encode(r); err != nil {
			return nil, fmt.Errorf("serialize audit record: %w", err)
		}
	}
	return buf.Bytes(), nil
}

func S3Key(tenantID string, createdAt time.Time, filename string) string {
	return fmt.Sprintf("%s/%s/%s/%s/%s",
		tenantID,
		createdAt.Format("2006"),
		createdAt.Format("01"),
		createdAt.Format("02"),
		filename,
	)
}

type AuditLogIndex struct {
	ID         string    `json:"id"`
	TenantID   string    `json:"tenantId"`
	S3Key      string    `json:"s3Key"`
	DateStart  time.Time `json:"dateStart"`
	DateEnd    time.Time `json:"dateEnd"`
	EntryCount int       `json:"entryCount"`
	RootHash   string    `json:"rootHash"`
	CreatedAt  time.Time `json:"createdAt"`
}

// UploadBatch serializes records to NDJSON and uploads them to S3 under
// {tenantId}/{date}/{id}.ndjson. It then records an audit_log_index row.
// The caller (retention) marks auth_audit_logs.archived_at inside its own
// transaction afterwards — UploadBatch never touches auth_audit_logs.
func (s *S3Store) UploadBatch(ctx context.Context, tenantID string, records []AuditExportRecord) (string, error) {
	if !s.Configured() {
		return "", ErrS3NotConfigured
	}

	data, err := SerializeToNDJSON(records)
	if err != nil {
		return "", err
	}

	now := time.Now().UTC()
	s3key := S3Key(tenantID, now, fmt.Sprintf("audit-%d.ndjson", now.UnixMilli()))

	if err := s.uploadToS3(ctx, s3key, data); err != nil {
		return "", fmt.Errorf("s3 upload: %w", err)
	}

	hashes := make([]string, len(records))
	for i, r := range records {
		hashes[i] = r.ContentHash
	}
	rootHash := ComputeRootHashRaw(hashes)

	_, err = s.db.Exec(ctx,
		`INSERT INTO audit_log_index
			(tenant_id, s3_key, date_start, date_end, entry_count, root_hash)
		 VALUES ($1, $2, $3, $4, $5, $6)`,
		tenantID, s3key, now, now, len(records), rootHash,
	)
	if err != nil {
		log.Error().Err(err).Msg("failed to write audit_log_index entry")
	}

	return s3key, nil
}

func (s *S3Store) uploadToS3(ctx context.Context, key string, data []byte) error {
	if !s.Configured() {
		return ErrS3NotConfigured
	}

	client, err := s.clientOrCreate()
	if err != nil {
		return err
	}

	exists, err := client.BucketExists(ctx, s.bucket)
	if err != nil {
		return fmt.Errorf("bucket exists check: %w", err)
	}
	if !exists {
		if err := client.MakeBucket(ctx, s.bucket, minio.MakeBucketOptions{Region: s.region}); err != nil {
			return fmt.Errorf("create bucket %q: %w", s.bucket, err)
		}
	}

	_, err = client.PutObject(ctx, s.bucket, key, bytes.NewReader(data), int64(len(data)),
		minio.PutObjectOptions{ContentType: "application/x-ndjson"})
	if err != nil {
		return fmt.Errorf("put object %s: %w", key, err)
	}

	log.Info().Str("key", key).Str("bucket", s.bucket).Int("bytes", len(data)).Msg("audit batch archived to s3")
	return nil
}

func (s *S3Store) QueryIndex(ctx context.Context, tenantID string, limit, offset int) ([]AuditLogIndex, error) {
	rows, err := s.db.Query(ctx,
		`SELECT id, tenant_id, s3_key, date_start, date_end, entry_count, root_hash, created_at
		 FROM audit_log_index
		 WHERE tenant_id = $1
		 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
		tenantID, limit, offset,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var indices []AuditLogIndex
	for rows.Next() {
		var idx AuditLogIndex
		if err := rows.Scan(&idx.ID, &idx.TenantID, &idx.S3Key, &idx.DateStart,
			&idx.DateEnd, &idx.EntryCount, &idx.RootHash, &idx.CreatedAt); err != nil {
			return nil, err
		}
		indices = append(indices, idx)
	}
	return indices, nil
}

func StoreAuditEntry(ctx context.Context, db *pgxpool.Pool, entry AuditExportRecord) error {
	changesJSON, _ := json.Marshal(entry.Changes)
	metaJSON, _ := json.Marshal(entry.Metadata)
	_, err := db.Exec(ctx,
		`INSERT INTO auth_audit_logs
			(id, tenant_id, user_id, session_id, action, category, resource, resource_id,
			 outcome, severity, service_name, ip_address, user_agent,
			 version, changes, metadata, content_hash, created_at)
		 VALUES
			(gen_random_uuid(), $1, NULLIF($2,'')::uuid, NULLIF($3,''),
			 $4, $5, $6, NULLIF($7,''),
			 $8, $9, $10, $11, NULLIF($12,''),
			 $13, NULLIF($14,'')::jsonb, NULLIF($15,'')::jsonb, $16, $17)`,
		entry.TenantID, entry.UserID, entry.SessionID,
		entry.Action, entry.Category, entry.Resource, entry.ResourceID,
		entry.Outcome, entry.Severity, entry.ServiceName, entry.IPAddress, entry.UserAgent,
		entry.Version, string(changesJSON), string(metaJSON), entry.ContentHash, entry.CreatedAt,
	)
	return err
}

func BatchStoreAuditEntries(ctx context.Context, db *pgxpool.Pool, entries []AuditExportRecord) error {
	batch := &pgx.Batch{}
	for _, entry := range entries {
		changesJSON, _ := json.Marshal(entry.Changes)
		metaJSON, _ := json.Marshal(entry.Metadata)
		batch.Queue(
			`INSERT INTO auth_audit_logs
				(id, tenant_id, user_id, session_id, action, category, resource, resource_id,
				 outcome, severity, service_name, ip_address, user_agent,
				 version, changes, metadata, content_hash, created_at)
			 VALUES
				(gen_random_uuid(), $1, NULLIF($2,'')::uuid, NULLIF($3,''),
				 $4, $5, $6, NULLIF($7,''),
				 $8, $9, $10, $11, NULLIF($12,''),
				 $13, NULLIF($14,'')::jsonb, NULLIF($15,'')::jsonb, $16, $17)`,
			entry.TenantID, entry.UserID, entry.SessionID,
			entry.Action, entry.Category, entry.Resource, entry.ResourceID,
			entry.Outcome, entry.Severity, entry.ServiceName, entry.IPAddress, entry.UserAgent,
			entry.Version, string(changesJSON), string(metaJSON), entry.ContentHash, entry.CreatedAt,
		)
	}
	br := db.SendBatch(ctx, batch)
	defer br.Close()

	var lastErr error
	for range entries {
		if _, err := br.Exec(); err != nil {
			lastErr = err
		}
	}

	if lastErr != nil {
		return fmt.Errorf("batch store: %w", lastErr)
	}

	return br.Close()
}

func ParseAuditStoreMode(mode string) string {
	switch strings.ToLower(mode) {
	case "s3":
		return AuditStoreModeS3
	case "both":
		return AuditStoreModeBoth
	default:
		return AuditStoreModePostgres
	}
}
