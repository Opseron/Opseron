package tenant

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
)

type TenantInfo struct {
	ID       string                 `json:"id"`
	Name     string                 `json:"name"`
	Slug     string                 `json:"slug"`
	Tier     string                 `json:"tier"`
	Features map[string]interface{} `json:"features"`
	Config   map[string]interface{} `json:"config,omitempty"`
}

type Resolver struct {
	db       *pgxpool.Pool
	redis    *redis.Client
	cacheTTL time.Duration
}

func NewResolver(db *pgxpool.Pool, redisClient *redis.Client) *Resolver {
	if redisClient == nil {
		redisClient = redis.NewClient(&redis.Options{Addr: "localhost:6379"})
	}
	return &Resolver{
		db:       db,
		redis:    redisClient,
		cacheTTL: 5 * time.Minute,
	}
}

func (r *Resolver) ResolveDomain(ctx context.Context, domain string) (*TenantInfo, error) {
	if domain == "" {
		return nil, fmt.Errorf("empty domain")
	}

	cacheKey := "domain:" + domain

	cached, err := r.redis.Get(ctx, cacheKey).Result()
	if err == nil && cached != "" {
		var info TenantInfo
		if json.Unmarshal([]byte(cached), &info) == nil {
			return &info, nil
		}
	}

	info, err := r.queryDomain(ctx, domain)
	if err != nil {
		return nil, err
	}
	if info == nil {
		return nil, nil
	}

	cacheJSON, _ := json.Marshal(info)
	r.redis.Set(ctx, cacheKey, string(cacheJSON), r.cacheTTL)

	return info, nil
}

func (r *Resolver) InvalidateCache(ctx context.Context, tenantID string) error {
	var domains []string
	rows, err := r.db.Query(ctx, `SELECT domain FROM auth_tenant_domains WHERE tenant_id = $1`, tenantID)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var d string
		if err := rows.Scan(&d); err != nil {
			return err
		}
		domains = append(domains, d)
	}

	pipe := r.redis.Pipeline()
	for _, domain := range domains {
		pipe.Del(ctx, "domain:"+domain)
	}
	_, err = pipe.Exec(ctx)
	return err
}

func (r *Resolver) queryDomain(ctx context.Context, domain string) (*TenantInfo, error) {
	var info TenantInfo
	var featuresRaw, configRaw []byte

	err := r.db.QueryRow(ctx, `
		SELECT id, name, slug, tier, features, onboarding_data
		FROM auth_tenants
		WHERE is_active = true
		  AND (
		    custom_domain IS NOT NULL AND LOWER(custom_domain) = LOWER($1)
		    OR EXISTS (SELECT 1 FROM auth_tenant_domains d WHERE d.tenant_id = auth_tenants.id AND d.domain_status = 'active' AND LOWER(d.domain) = LOWER($1))
		  )
		LIMIT 1`, domain,
	).Scan(&info.ID, &info.Name, &info.Slug, &info.Tier, &featuresRaw, &configRaw)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, fmt.Errorf("query domain %s: %w", domain, err)
	}

	if featuresRaw != nil {
		json.Unmarshal(featuresRaw, &info.Features)
	}
	if configRaw != nil {
		json.Unmarshal(configRaw, &info.Config)
	}
	if info.Features == nil {
		info.Features = map[string]interface{}{}
	}

	return &info, nil
}
