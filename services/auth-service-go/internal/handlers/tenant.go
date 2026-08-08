package handlers

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/opseron/auth-service/internal/config"
	"github.com/opseron/auth-service/internal/repository"
	"github.com/rs/zerolog/log"
)

type TenantHandler struct {
	cfg     *config.Config
	tenants *repository.TenantRepo
}

func NewTenantHandler(cfg *config.Config, tenants *repository.TenantRepo) *TenantHandler {
	return &TenantHandler{cfg, tenants}
}

// ── GET /tenants/current ──────────────────────────────────────────────────────

func (h *TenantHandler) GetCurrent(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	tenant, _ := h.tenants.FindByID(c.Request.Context(), tenantID)
	if tenant == nil || !tenant.IsActive {
		c.JSON(404, gin.H{"error": "Organization not found"})
		return
	}
	activeUserCount, _ := h.tenants.CountActiveUsers(c.Request.Context(), tenantID)
	effectivePaid := tenant.IsSandbox || tenant.Tier == "paid"
	var maxUsers interface{} = tenant.MaxUsers
	var maxStorageBytes interface{} = tenant.MaxStorageBytes
	var maxAutomations interface{} = tenant.MaxAutomations
	if effectivePaid {
		maxUsers = nil
		maxStorageBytes = nil
		maxAutomations = nil
	}

	c.JSON(200, gin.H{
		"id":       tenant.ID,
		"name":     tenant.Name,
		"slug":     tenant.Slug,
		"tier":     tenant.Tier,
		"subscriptionStatus": tenant.SubscriptionStatus,
		"maxUsers": maxUsers,
		"activeUserCount": activeUserCount,
		"maxStorageBytes": maxStorageBytes,
		"maxAutomations": maxAutomations,
		"storageUsedBytes": tenant.StorageUsedBytes,
		"timezone": tenant.Timezone,
		"currency": tenant.Currency,
		"website":  strVal(tenant.Website),
		"phone":    strVal(tenant.Phone),
		"address":  strVal(tenant.Address),
		"logoUrl":  strVal(tenant.LogoURL),
		"brandColors": tenant.BrandColors,
		"customDomain": strVal(tenant.CustomDomain),
		"domainStatus": tenant.DomainStatus,
		"domainVerifiedAt": tenant.DomainVerifiedAt,
		"domainVerificationMethod": strVal(tenant.DomainVerificationMethod),
	})
}

// ── GET /internal/tenants/:id ─────────────────────────────────────────────────
// Service-to-service tenant lookup used by the api-gateway tenant middleware.
// auth_tenants is the SSOT for tenant existence — every org created through the
// new-org flow lands here, so this endpoint lets the gateway resolve tenants
// that have not been provisioned in the platform tenant_registry yet.
// Guarded by RequireInternalToken (x-internal-token header).

func (h *TenantHandler) InternalGetTenant(c *gin.Context) {
	tenantID := c.Param("id")
	if tenantID == "" {
		c.JSON(400, gin.H{"error": "Missing tenant id"})
		return
	}

	tenant, err := h.tenants.FindByID(c.Request.Context(), tenantID)
	if err != nil {
		log.Error().Err(err).Str("tenant_id", tenantID).Msg("internal get tenant")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if tenant == nil {
		c.JSON(404, gin.H{"error": "Tenant not found"})
		return
	}

	status := "active"
	if !tenant.IsActive {
		status = "suspended"
	}

	c.JSON(200, gin.H{
		"id":                 tenant.ID,
		"slug":               tenant.Slug,
		"name":               tenant.Name,
		"tier":               tenant.Tier,
		"status":             status,
		"subscriptionStatus": tenant.SubscriptionStatus,
		"isSandbox":          tenant.IsSandbox,
		"productionTenantId": tenant.ProductionTenantID,
	})
}

func (h *TenantHandler) UpdateDomain(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}
	if c.GetHeader("x-user-role") != "admin" {
		c.JSON(403, gin.H{"error": "domain.error_admin_only"})
		return
	}
	var req struct {
		VerificationMethod string `json:"verificationMethod"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Validation Error"})
		return
	}
	updated, err := h.tenants.UpdateDomain(c.Request.Context(), tenantID, c.Param("id"), req.VerificationMethod)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if updated == nil {
		c.JSON(404, gin.H{"error": "Domain not found"})
		return
	}
	c.JSON(200, gin.H{
		"id": updated.ID,
		"domain": updated.Domain,
		"domainStatus": updated.DomainStatus,
		"domainVerificationMethod": updated.DomainVerificationMethod,
		"domainVerifiedAt": updated.DomainVerifiedAt,
		"domainVerificationLastError": updated.DomainVerificationLastError,
	})
}

// ── PATCH /tenants/current ────────────────────────────────────────────────────

type updateTenantReq struct {
	Name     *string `json:"name"`
	Timezone *string `json:"timezone"`
	Currency *string `json:"currency"`
	Website  *string `json:"website"`
	Phone    *string `json:"phone"`
	Address  *string `json:"address"`
	LogoURL  *string `json:"logoUrl"`
}

func (h *TenantHandler) UpdateCurrent(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	var req updateTenantReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Validation Error", "details": err.Error()})
		return
	}

	updated, err := h.tenants.Update(c.Request.Context(), tenantID, repository.UpdateTenantParams{
		Name:     req.Name,
		Timezone: req.Timezone,
		Currency: req.Currency,
		Website:  req.Website,
		Phone:    req.Phone,
		Address:  req.Address,
		LogoURL:  req.LogoURL,
	})
	if err != nil || updated == nil {
		c.JSON(404, gin.H{"error": "Organization not found"})
		return
	}

	c.JSON(200, gin.H{
		"id":       updated.ID,
		"name":     updated.Name,
		"slug":     updated.Slug,
		"timezone": updated.Timezone,
		"currency": updated.Currency,
		"website":  strVal(updated.Website),
		"phone":    strVal(updated.Phone),
		"address":  strVal(updated.Address),
		"logoUrl":  strVal(updated.LogoURL),
	})
}

// ── GET /tenants/onboarding ───────────────────────────────────────────────────

func (h *TenantHandler) GetOnboarding(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}

	tenant, _ := h.tenants.FindByID(c.Request.Context(), tenantID)
	if tenant == nil {
		c.JSON(404, gin.H{"error": "Tenant not found"})
		return
	}

	data := tenant.OnboardingData
	if data == nil {
		data = map[string]interface{}{}
	}
	c.JSON(200, gin.H{
		"onboardingStatus": tenant.OnboardingStatus,
		"onboardingData":   data,
	})
}

// ── PATCH /tenants/onboarding ─────────────────────────────────────────────────

type updateOnboardingReq struct {
	Status          *string                `json:"status"`
	CompletedSteps  []string               `json:"completedSteps"`
	SelectedModules []string               `json:"selectedModules"`
	SelectedTier    *string                `json:"selectedTier"`
	DomainMode      *string                `json:"domainMode"`
	CustomDomain    *string                `json:"customDomain"`
	Questionnaire   map[string]interface{} `json:"questionnaire"`
}

var moduleDependencies = map[string][]string{
	"quotations": {"leads"},
	"commerce":   {"finance"},
	"service":    {"tickets"},
	"knowledge":  {"tickets"},
	"mrp":        {"catalog", "procurement"},
	"marketing":  {"crm"},
}

func (h *TenantHandler) UpdateOnboarding(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	role := c.GetHeader("x-user-role")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}
	if role != "admin" {
		c.JSON(403, gin.H{"error": "Admin access required"})
		return
	}

	var req updateOnboardingReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Validation Error", "details": err.Error()})
		return
	}

	// Validate module dependencies - if a module requires others, they must also be enabled
	if req.SelectedModules != nil {
		selectedSet := make(map[string]bool, len(req.SelectedModules))
		for _, m := range req.SelectedModules {
			selectedSet[m] = true
		}
		var missingDeps []string
		for _, mod := range req.SelectedModules {
			if deps, ok := moduleDependencies[mod]; ok {
				for _, dep := range deps {
					if !selectedSet[dep] {
						missingDeps = append(missingDeps, dep)
					}
				}
			}
		}
		if len(missingDeps) > 0 {
			c.JSON(400, gin.H{
				"error":           "Missing required module dependencies",
				"missingModules":  missingDeps,
				"message":         "The following modules must also be enabled: " + strings.Join(missingDeps, ", "),
			})
			return
		}
	}

	ctx := c.Request.Context()
	if err := h.tenants.UpdateOnboarding(ctx, tenantID, repository.UpdateOnboardingParams{
		Status:          req.Status,
		CompletedSteps:  req.CompletedSteps,
		SelectedModules: req.SelectedModules,
		SelectedTier:    req.SelectedTier,
		DomainMode:      req.DomainMode,
		CustomDomain:    req.CustomDomain,
		Questionnaire:   req.Questionnaire,
	}); err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	tenant, _ := h.tenants.FindByID(ctx, tenantID)
	status := ""
	if tenant != nil {
		status = tenant.OnboardingStatus
	}
	if req.Status != nil {
		status = *req.Status
	}

	data := map[string]interface{}{}
	if tenant != nil && tenant.OnboardingData != nil {
		data = tenant.OnboardingData
	}

	c.JSON(200, gin.H{"ok": true, "onboardingStatus": status, "onboardingData": data})
}

// ── GET /internal/tenants/active ──────────────────────────────────────────────

func (h *TenantHandler) ListActiveIDs(c *gin.Context) {
	ids, err := h.tenants.ListActiveIDs(c.Request.Context())
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if ids == nil {
		ids = []string{}
	}
	c.JSON(200, gin.H{"tenantIds": ids})
}

func (h *TenantHandler) ResolveByHost(c *gin.Context) {
	host := c.GetHeader("Host")
	if host == "" {
		host = c.Query("host")
	}
	tenant, err := h.tenants.ResolveTenantByHost(c.Request.Context(), host)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	if tenant == nil {
		c.JSON(404, gin.H{"error": "domain.error_domain_not_found"})
		return
	}
	c.JSON(200, gin.H{"tenantId": tenant.ID, "slug": tenant.Slug})
}

func (h *TenantHandler) ListDomains(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}
	domains, err := h.tenants.ListDomains(c.Request.Context(), tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, domains)
}

func (h *TenantHandler) AddDomain(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}
	if c.GetHeader("x-user-role") != "admin" {
		c.JSON(403, gin.H{"error": "domain.error_admin_only"})
		return
	}
	tenant, _ := h.tenants.FindByID(c.Request.Context(), tenantID)
	if tenant == nil {
		c.JSON(404, gin.H{"error": "Organization not found"})
		return
	}
	if !tenant.IsSandbox && tenant.Tier != "paid" {
		c.JSON(403, gin.H{"error": "tier.custom_domain_not_available"})
		return
	}
	var req struct {
		Domain             string `json:"domain"`
		VerificationMethod string `json:"verificationMethod"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || req.Domain == "" {
		c.JSON(400, gin.H{"error": "Validation Error"})
		return
	}
	method := req.VerificationMethod
	if method == "" {
		method = "dns_txt"
	}
	token, err := genVerificationToken(32)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	expiresAt := time.Now().Add(72 * time.Hour)
	domain, err := h.tenants.CreateDomain(c.Request.Context(), tenantID, req.Domain, method, token, expiresAt)
	if err != nil {
		c.JSON(422, gin.H{"error": "domain.error_verification_failed", "reason": "dns_value_mismatch"})
		return
	}
	c.JSON(201, gin.H{
		"id":                     domain.ID,
		"domain":                 domain.Domain,
		"domainStatus":           domain.DomainStatus,
		"domainVerificationToken": token,
		"domainVerificationMethod": method,
		"domainVerificationExpiresAt": expiresAt,
	})
}

func (h *TenantHandler) ReverifyDomain(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}
	if c.GetHeader("x-user-role") != "admin" {
		c.JSON(403, gin.H{"error": "domain.error_admin_only"})
		return
	}
	domainID := c.Param("id")
	domain, _ := h.tenants.FindDomainByID(c.Request.Context(), tenantID, domainID)
	if domain == nil {
		c.JSON(404, gin.H{"error": "Domain not found"})
		return
	}
	token, err := genVerificationToken(32)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	expiresAt := time.Now().Add(72 * time.Hour)
	if err := h.tenants.SetDomainPending(c.Request.Context(), tenantID, domainID, token, domain.DomainVerificationMethod, expiresAt); err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, gin.H{"ok": true, "domainVerificationToken": token, "domainVerificationExpiresAt": expiresAt})
}

func (h *TenantHandler) DeleteDomain(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}
	if c.GetHeader("x-user-role") != "admin" {
		c.JSON(403, gin.H{"error": "domain.error_admin_only"})
		return
	}
	if err := h.tenants.DeleteDomain(c.Request.Context(), tenantID, c.Param("id")); err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

func (h *TenantHandler) VerifyDomain(c *gin.Context) {
	tenantID := c.GetHeader("x-tenant-id")
	if tenantID == "" {
		c.JSON(401, gin.H{"error": "Unauthorized"})
		return
	}
	if c.GetHeader("x-user-role") != "admin" {
		c.JSON(403, gin.H{"error": "domain.error_admin_only"})
		return
	}
	domainID := c.Param("id")
	domain, _ := h.tenants.FindDomainByID(c.Request.Context(), tenantID, domainID)
	if domain == nil {
		c.JSON(404, gin.H{"error": "Domain not found"})
		return
	}
	if domain.DomainVerificationExpiresAt != nil && domain.DomainVerificationExpiresAt.Before(time.Now()) {
		_ = h.tenants.SetDomainFailed(c.Request.Context(), tenantID, domain.ID, "domain.error_token_expired")
		c.JSON(422, gin.H{"error": "domain.error_token_expired"})
		return
	}
	token := ""
	if domain.DomainVerificationToken != nil {
		token = *domain.DomainVerificationToken
	}
	reason := ""
	ctx, cancel := context.WithTimeout(c.Request.Context(), 10*time.Second)
	defer cancel()
	switch domain.DomainVerificationMethod {
	case "file":
		url := fmt.Sprintf("https://%s/.well-known/opseron-verify.txt", domain.Domain)
		req, _ := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
		resp, err := (&http.Client{Timeout: 10 * time.Second}).Do(req)
		if err != nil {
			reason = "http_unreachable"
			break
		}
		defer resp.Body.Close()
		body, _ := io.ReadAll(resp.Body)
		if resp.StatusCode != 200 {
			reason = "http_non_200"
		} else if strings.TrimSpace(string(body)) != token {
			reason = "dns_value_mismatch"
		}
	default:
		txt, err := net.LookupTXT("_opseron-verify." + domain.Domain)
		if err != nil {
			reason = "dns_record_not_found"
			break
		}
		expected := "opseron-verify=" + token
		matched := false
		for _, v := range txt {
			if strings.TrimSpace(v) == expected {
				matched = true
				break
			}
		}
		if !matched {
			reason = "dns_value_mismatch"
		}
	}
	if reason != "" {
		_ = h.tenants.SetDomainFailed(c.Request.Context(), tenantID, domain.ID, reason)
		c.JSON(422, gin.H{"error": "domain.error_verification_failed", "reason": reason})
		return
	}
	if err := h.tenants.SetDomainActive(c.Request.Context(), tenantID, domain.ID); err != nil {
		c.JSON(500, gin.H{"error": "domain.error_cloudflare_provisioning_failed"})
		return
	}
	c.JSON(200, gin.H{"ok": true, "domainStatus": "active"})
}

// ── helpers ───────────────────────────────────────────────────────────────────

func strVal(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func genVerificationToken(byteLen int) (string, error) {
	b := make([]byte, byteLen)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}
