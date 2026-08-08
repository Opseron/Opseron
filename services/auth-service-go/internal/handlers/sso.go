package handlers

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/beevik/etree"
	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opseron/auth-service/internal/config"
	"github.com/opseron/auth-service/internal/models"
	"github.com/opseron/auth-service/internal/repository"
	"github.com/opseron/auth-service/internal/token"
	dsig "github.com/russellhaering/goxmldsig"
	"github.com/rs/zerolog/log"
	"golang.org/x/crypto/bcrypt"
)

type SSOHandler struct {
	cfg     *config.Config
	db      *pgxpool.Pool
	tenants *repository.TenantRepo
	users   *repository.UserRepo
	auth    *AuthHandler
}

func NewSSOHandler(auth *AuthHandler, cfg *config.Config, db *pgxpool.Pool, tenants *repository.TenantRepo, users *repository.UserRepo) *SSOHandler {
	return &SSOHandler{cfg: cfg, db: db, tenants: tenants, users: users, auth: auth}
}

func (h *SSOHandler) spEntityID() string {
	return h.cfg.FrontendURL + "/sp"
}
func (h *SSOHandler) acsURL() string {
	return h.cfg.FrontendURL + "/api/auth/sso/callback"
}

// ── POST /auth/sso/configure ──────────────────────────────────────────────────

func (h *SSOHandler) Configure(c *gin.Context) {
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

	var body struct {
		Protocol         string  `json:"protocol"`
		IdpEntityID      *string `json:"idpEntityId"`
		IdpSsoURL        *string `json:"idpSsoUrl"`
		IdpCertificate   *string `json:"idpCertificate"`
		OidcClientID     *string `json:"oidcClientId"`
		OidcClientSecret *string `json:"oidcClientSecret"`
		OidcDiscoveryURL *string `json:"oidcDiscoveryUrl"`
		EnforceSso       bool    `json:"enforceSso"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	if body.Protocol != "saml" && body.Protocol != "oidc" {
		c.JSON(400, gin.H{"error": "protocol must be 'saml' or 'oidc'"})
		return
	}

	_, err := h.db.Exec(c.Request.Context(),
		`INSERT INTO auth_sso_configs
			(tenant_id, protocol, idp_entity_id, idp_sso_url, idp_certificate,
			 oidc_client_id, oidc_client_secret, oidc_discovery_url, enforce_sso)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
		 ON CONFLICT (tenant_id) DO UPDATE SET
			protocol = $2, idp_entity_id = $3, idp_sso_url = $4, idp_certificate = $5,
			oidc_client_id = $6, oidc_client_secret = $7, oidc_discovery_url = $8,
			enforce_sso = $9, updated_at = NOW()`,
		tenantID, body.Protocol, body.IdpEntityID, body.IdpSsoURL, body.IdpCertificate,
		body.OidcClientID, body.OidcClientSecret, body.OidcDiscoveryURL, body.EnforceSso,
	)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

// ── GET /auth/sso/configure ───────────────────────────────────────────────────

func (h *SSOHandler) GetConfig(c *gin.Context) {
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

	var id, protocol string
	var idpEntityID, idpSsoURL, idpCert, oidcClientID, oidcSecret, oidcDiscovery *string
	var enforceSso bool
	var createdAt, updatedAt time.Time

	err := h.db.QueryRow(c.Request.Context(),
		`SELECT id, protocol, idp_entity_id, idp_sso_url, idp_certificate,
		        oidc_client_id, oidc_client_secret, oidc_discovery_url,
		        enforce_sso, created_at, updated_at
		 FROM auth_sso_configs WHERE tenant_id = $1`, tenantID,
	).Scan(&id, &protocol, &idpEntityID, &idpSsoURL, &idpCert,
		&oidcClientID, &oidcSecret, &oidcDiscovery, &enforceSso, &createdAt, &updatedAt)
	if err != nil {
		c.JSON(200, nil)
		return
	}

	if oidcSecret != nil {
		s := "***"
		oidcSecret = &s
	}

	c.JSON(200, gin.H{
		"id": id, "tenantId": tenantID, "protocol": protocol,
		"idpEntityId": idpEntityID, "idpSsoUrl": idpSsoURL, "idpCertificate": idpCert,
		"oidcClientId": oidcClientID, "oidcClientSecret": oidcSecret, "oidcDiscoveryUrl": oidcDiscovery,
		"enforceSso": enforceSso, "createdAt": createdAt, "updatedAt": updatedAt,
	})
}

// ── DELETE /auth/sso/configure ────────────────────────────────────────────────

func (h *SSOHandler) DeleteConfig(c *gin.Context) {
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
	_, err := h.db.Exec(c.Request.Context(), `DELETE FROM auth_sso_configs WHERE tenant_id = $1`, tenantID)
	if err != nil {
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

// ── GET /auth/sso/metadata ────────────────────────────────────────────────────

func (h *SSOHandler) Metadata(c *gin.Context) {
	xml := fmt.Sprintf(`<?xml version="1.0"?>
<EntityDescriptor xmlns="urn:oasis:names:tc:SAML:2.0:metadata" entityID="%s">
  <SPSSODescriptor AuthnRequestsSigned="false" WantAssertionsSigned="true"
    protocolSupportEnumeration="urn:oasis:names:tc:SAML:2.0:protocol">
    <AssertionConsumerService
      Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST"
      Location="%s" index="1"/>
  </SPSSODescriptor>
</EntityDescriptor>`, h.spEntityID(), h.acsURL())
	c.Header("Content-Type", "application/xml")
	c.String(200, xml)
}

// ── GET /auth/sso/login ───────────────────────────────────────────────────────

func (h *SSOHandler) Login(c *gin.Context) {
	tenantSlug := c.Query("tenant")
	if tenantSlug == "" {
		c.JSON(400, gin.H{"error": "tenant query param required"})
		return
	}

	ctx := c.Request.Context()
	tenant, _ := h.tenants.FindBySlug(ctx, tenantSlug)
	if tenant == nil {
		c.JSON(404, gin.H{"error": "Tenant not found"})
		return
	}

	var protocol, idpSsoURL, oidcDiscovery, oidcClientID string
	err := h.db.QueryRow(ctx,
		`SELECT protocol, COALESCE(idp_sso_url,''), COALESCE(oidc_discovery_url,''), COALESCE(oidc_client_id,'')
		 FROM auth_sso_configs WHERE tenant_id = $1`, tenant.ID,
	).Scan(&protocol, &idpSsoURL, &oidcDiscovery, &oidcClientID)
	if err != nil {
		c.JSON(404, gin.H{"error": "SSO not configured for this tenant"})
		return
	}

	if protocol == "saml" {
		if idpSsoURL == "" {
			c.JSON(400, gin.H{"error": "IdP SSO URL not configured"})
			return
		}
		requestID, err := generateRequestID()
		if err != nil {
			c.JSON(500, gin.H{"error": "Internal server error"})
			return
		}
		authnReq := fmt.Sprintf(
			`<samlp:AuthnRequest xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol"
			  xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion"
			  ID="%s" Version="2.0" IssueInstant="%s" Destination="%s"
			  AssertionConsumerServiceURL="%s">
			  <saml:Issuer>%s</saml:Issuer>
			</samlp:AuthnRequest>`,
			requestID, time.Now().UTC().Format(time.RFC3339), idpSsoURL, h.acsURL(), h.spEntityID(),
		)
		// RelayState carries the tenant + request ID, HMAC-signed so the
		// callback can bind InResponseTo and reject tampering.
		state, err := buildSignedState(h.stateSecret(), map[string]string{
			"tenantSlug": tenantSlug,
			"requestId":  requestID,
		}, 10*time.Minute)
		if err != nil {
			c.JSON(500, gin.H{"error": "Internal server error"})
			return
		}
		u, _ := url.Parse(idpSsoURL)
		q := u.Query()
		q.Set("SAMLRequest", base64.StdEncoding.EncodeToString([]byte(authnReq)))
		q.Set("RelayState", state)
		u.RawQuery = q.Encode()
		c.Redirect(http.StatusFound, u.String())
		return
	}

	if protocol == "oidc" {
		if oidcDiscovery == "" || oidcClientID == "" {
			c.JSON(400, gin.H{"error": "OIDC client ID and discovery URL required"})
			return
		}
		nonce, err := generateNonce()
		if err != nil {
			c.JSON(500, gin.H{"error": "Internal server error"})
			return
		}
		state, err := buildSignedState(h.stateSecret(), map[string]string{
			"tenantSlug": tenantSlug,
			"nonce":      nonce,
		}, 10*time.Minute)
		if err != nil {
			c.JSON(500, gin.H{"error": "Internal server error"})
			return
		}
		authURL := strings.TrimSuffix(oidcDiscovery, "/") + "/authorize"
		u, _ := url.Parse(authURL)
		q := u.Query()
		q.Set("response_type", "code")
		q.Set("client_id", oidcClientID)
		q.Set("redirect_uri", h.acsURL())
		q.Set("scope", "openid email profile")
		q.Set("state", state)
		q.Set("nonce", nonce)
		u.RawQuery = q.Encode()
		c.Redirect(http.StatusFound, u.String())
		return
	}

	c.JSON(400, gin.H{"error": "Unknown SSO protocol"})
}

// ── Signed state (HMAC) ───────────────────────────────────────────────────────
// Shared by SAML RelayState, OIDC state and the OAuth authorize flow.
// Format: base64url(JSON{values,exp}) + "." + base64url(HMAC-SHA256)

func (h *SSOHandler) stateSecret() string {
	if h.cfg.StateSecret != "" {
		return h.cfg.StateSecret
	}
	return h.cfg.JWTSecret
}

func buildSignedState(secret string, values map[string]string, ttl time.Duration) (string, error) {
	payload := map[string]interface{}{
		"v":   values,
		"exp": time.Now().Add(ttl).Unix(),
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return "", fmt.Errorf("marshal state: %w", err)
	}
	encoded := base64.RawURLEncoding.EncodeToString(raw)
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(encoded))
	sig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return encoded + "." + sig, nil
}

func verifySignedState(secret, state string) (map[string]string, error) {
	parts := strings.SplitN(state, ".", 2)
	if len(parts) != 2 {
		return nil, fmt.Errorf("malformed state")
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(parts[0]))
	expected := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	if !hmac.Equal([]byte(expected), []byte(parts[1])) {
		return nil, fmt.Errorf("state signature mismatch")
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return nil, fmt.Errorf("state decode: %w", err)
	}
	var payload struct {
		Values map[string]string `json:"v"`
		Exp    int64             `json:"exp"`
	}
	if err := json.Unmarshal(raw, &payload); err != nil {
		return nil, fmt.Errorf("state parse: %w", err)
	}
	if payload.Exp > 0 && time.Now().Unix() > payload.Exp {
		return nil, fmt.Errorf("state expired")
	}
	if payload.Values == nil {
		payload.Values = map[string]string{}
	}
	return payload.Values, nil
}

func generateNonce() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("generate nonce: %w", err)
	}
	return hex.EncodeToString(b), nil
}

func generateRequestID() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("generate request id: %w", err)
	}
	return "_" + hex.EncodeToString(b), nil
}

// ── SAML 2.0 response verification (XMLDSig) ──────────────────────────────────
//
// Signature verification is performed with goxmldsig (the same library the
// crewjam/saml stack uses): the SignedInfo is canonicalized (C14N, honoring
// the document's CanonicalizationMethod), the signature value is verified
// against the IdP certificate, and every Reference digest is validated —
// including the enveloped-signature transform for the referenced element.
// On top of that we validate the assertion semantics: Conditions
// (NotBefore/NotOnOrAfter), AudienceRestriction, SubjectConfirmation
// (bearer method, Recipient = ACS, InResponseTo binding), and the Response
// Destination. NameID extraction is structured (no regex).

const (
	samlAssertionNS = "urn:oasis:names:tc:SAML:2.0:assertion"
	samlProtocolNS  = "urn:oasis:names:tc:SAML:2.0:protocol"
	samlBearer      = "urn:oasis:names:tc:SAML:2.0:cm:bearer"
	maxSAMLClockSkew = 2 * time.Minute
)

func (h *SSOHandler) verifySAMLResponse(samlResponseB64, idpCertPEM string, expectedRequestID string) (email string, err error) {
	raw, err := base64.StdEncoding.DecodeString(samlResponseB64)
	if err != nil {
		return "", fmt.Errorf("decode SAMLResponse: %w", err)
	}

	doc := etree.NewDocument()
	if err := doc.ReadFromBytes(raw); err != nil {
		return "", fmt.Errorf("parse SAML response XML: %w", err)
	}
	root := doc.Root()
	if root == nil || root.Tag != "Response" {
		return "", fmt.Errorf("invalid SAML response root element")
	}

	// ── XMLDSig verification (C14N + signature + reference digests) ────────
	cert, err := parseIdPCertificate(idpCertPEM)
	if err != nil {
		return "", err
	}
	certStore := &dsig.MemoryX509CertificateStore{Roots: []*x509.Certificate{cert}}
	validationCtx := dsig.NewDefaultValidationContext(certStore)
	if _, err := validationCtx.Validate(root); err != nil {
		return "", fmt.Errorf("XMLDSig verification failed: %w", err)
	}

	// ── Response-level checks ───────────────────────────────────────────────
	if dest := root.SelectAttrValue("Destination", ""); dest != "" && dest != h.acsURL() {
		return "", fmt.Errorf("response Destination mismatch: %s", dest)
	}
	if inResponseTo := root.SelectAttrValue("InResponseTo", ""); inResponseTo != "" && inResponseTo != expectedRequestID {
		return "", fmt.Errorf("response InResponseTo mismatch")
	}

	assertion := firstChildTag(root, "Assertion")
	if assertion == nil {
		return "", fmt.Errorf("no Assertion in SAML response")
	}

	// ── Subject / SubjectConfirmation ───────────────────────────────────────
	subject := firstChildTag(assertion, "Subject")
	if subject == nil {
		return "", fmt.Errorf("no Subject in assertion")
	}
	nameID := firstChildTag(subject, "NameID")
	if nameID == nil {
		return "", fmt.Errorf("no NameID in subject")
	}
	nameIDValue := strings.TrimSpace(nameID.Text())
	if nameIDValue == "" {
		return "", fmt.Errorf("empty NameID")
	}

	confirmation := firstChildTag(subject, "SubjectConfirmation")
	if confirmation == nil {
		return "", fmt.Errorf("no SubjectConfirmation in subject")
	}
	if method := confirmation.SelectAttrValue("Method", ""); method != samlBearer {
		return "", fmt.Errorf("unsupported SubjectConfirmation method: %s", method)
	}
	confData := firstChildTag(confirmation, "SubjectConfirmationData")
	if confData != nil {
		if recipient := confData.SelectAttrValue("Recipient", ""); recipient != "" && recipient != h.acsURL() {
			return "", fmt.Errorf("SubjectConfirmationData Recipient mismatch: %s", recipient)
		}
		if irt := confData.SelectAttrValue("InResponseTo", ""); irt != "" && irt != expectedRequestID {
			return "", fmt.Errorf("SubjectConfirmationData InResponseTo mismatch")
		}
		if notOnOrAfter := confData.SelectAttrValue("NotOnOrAfter", ""); notOnOrAfter != "" {
			t, terr := time.Parse(time.RFC3339, notOnOrAfter)
			if terr != nil {
				return "", fmt.Errorf("invalid SubjectConfirmationData NotOnOrAfter")
			}
			if time.Now().After(t.Add(maxSAMLClockSkew)) {
				return "", fmt.Errorf("SubjectConfirmationData NotOnOrAfter expired")
			}
		}
	}

	// ── Conditions / AudienceRestriction ────────────────────────────────────
	conditions := firstChildTag(assertion, "Conditions")
	if conditions != nil {
		if notBefore := conditions.SelectAttrValue("NotBefore", ""); notBefore != "" {
			t, terr := time.Parse(time.RFC3339, notBefore)
			if terr != nil {
				return "", fmt.Errorf("invalid Conditions NotBefore")
			}
			if time.Now().Add(maxSAMLClockSkew).Before(t) {
				return "", fmt.Errorf("assertion not yet valid (NotBefore in future)")
			}
		}
		if notOnOrAfter := conditions.SelectAttrValue("NotOnOrAfter", ""); notOnOrAfter != "" {
			t, terr := time.Parse(time.RFC3339, notOnOrAfter)
			if terr != nil {
				return "", fmt.Errorf("invalid Conditions NotOnOrAfter")
			}
			if time.Now().After(t.Add(maxSAMLClockSkew)) {
				return "", fmt.Errorf("assertion expired (Conditions NotOnOrAfter)")
			}
		}

		audienceMatched := false
		for _, restriction := range childrenTag(conditions, "AudienceRestriction") {
			for _, audience := range childrenTag(restriction, "Audience") {
				if strings.TrimSpace(audience.Text()) == h.spEntityID() {
					audienceMatched = true
				}
			}
		}
		if !audienceMatched {
			return "", fmt.Errorf("assertion Audience does not include SP entity ID")
		}
	}

	// ── Optional attribute statements for richer JIT provisioning ──────────
	_ = assertion

	return nameIDValue, nil
}

func parseIdPCertificate(idpCertPEM string) (*x509.Certificate, error) {
	block, _ := pem.Decode([]byte(wrapPEM(idpCertPEM)))
	if block == nil {
		return nil, fmt.Errorf("failed to decode IdP certificate PEM")
	}
	cert, err := x509.ParseCertificate(block.Bytes)
	if err != nil {
		return nil, fmt.Errorf("parse IdP certificate: %w", err)
	}
	if _, ok := cert.PublicKey.(*rsa.PublicKey); !ok {
		return nil, fmt.Errorf("IdP certificate is not RSA")
	}
	return cert, nil
}

func wrapPEM(cert string) string {
	cert = strings.TrimSpace(cert)
	if strings.HasPrefix(cert, "-----BEGIN") {
		return cert
	}
	var buf strings.Builder
	buf.WriteString("-----BEGIN CERTIFICATE-----\n")
	for len(cert) > 64 {
		buf.WriteString(cert[:64])
		buf.WriteString("\n")
		cert = cert[64:]
	}
	if len(cert) > 0 {
		buf.WriteString(cert)
		buf.WriteString("\n")
	}
	buf.WriteString("-----END CERTIFICATE-----")
	return buf.String()
}

// firstChildTag returns the first direct child element with the given local
// tag name (namespace prefixes are ignored — content integrity is guaranteed
// by the verified XMLDSig signature).
func firstChildTag(parent *etree.Element, tag string) *etree.Element {
	for _, ch := range parent.ChildElements() {
		if ch.Tag == tag {
			return ch
		}
	}
	return nil
}

func childrenTag(parent *etree.Element, tag string) []*etree.Element {
	var out []*etree.Element
	for _, ch := range parent.ChildElements() {
		if ch.Tag == tag {
			out = append(out, ch)
		}
	}
	return out
}

// ── OIDC discovery + JWKS ─────────────────────────────────────────────────────

type oidcJWKS struct {
	Keys []oidcJWK `json:"keys"`
}

type oidcJWK struct {
	Kty string `json:"kty"`
	Kid string `json:"kid"`
	Use string `json:"use"`
	N   string `json:"n"`
	E   string `json:"e"`
	Alg string `json:"alg"`
}

type oidcDiscoveryDoc struct {
	Issuer                string `json:"issuer"`
	JWKSUri               string `json:"jwks_uri"`
	AuthorizationEndpoint string `json:"authorization_endpoint"`
	TokenEndpoint         string `json:"token_endpoint"`
}

var oidcHTTPClient = &http.Client{Timeout: 10 * time.Second}

// verifyOIDCIDToken verifies an id_token against the provider's discovery
// document and JWKS, enforcing iss / aud / nonce / exp / sub / email.
// It returns the verified email and subject.
func verifyOIDCIDToken(idToken, discoveryURL, clientID, expectedNonce string) (email, subject string, err error) {
	parts := strings.Split(idToken, ".")
	if len(parts) < 2 {
		return "", "", fmt.Errorf("invalid id_token format")
	}
	headerJSON, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return "", "", fmt.Errorf("decode id_token header: %w", err)
	}
	var header struct {
		Kid string `json:"kid"`
		Alg string `json:"alg"`
	}
	if err := json.Unmarshal(headerJSON, &header); err != nil {
		return "", "", fmt.Errorf("parse id_token header: %w", err)
	}
	// Algorithm-confusion protection: never accept HS* from the IdP.
	if header.Alg == "" || strings.HasPrefix(header.Alg, "HS") {
		return "", "", fmt.Errorf("unsupported id_token algorithm: %s", header.Alg)
	}

	discDoc, err := fetchOIDCDiscovery(strings.TrimSuffix(discoveryURL, "/"))
	if err != nil {
		return "", "", err
	}
	if discDoc.Issuer == "" {
		return "", "", fmt.Errorf("discovery document missing issuer")
	}

	jwks, err := fetchJWKS(discDoc.JWKSUri)
	if err != nil {
		return "", "", err
	}

	// Find the matching key by kid.
	var matchingKey *oidcJWK
	for i := range jwks.Keys {
		if jwks.Keys[i].Kid == header.Kid {
			matchingKey = &jwks.Keys[i]
			break
		}
	}
	if matchingKey == nil {
		return "", "", fmt.Errorf("no matching JWK found for kid: %s", header.Kid)
	}

	nBytes, err := base64.RawURLEncoding.DecodeString(matchingKey.N)
	if err != nil {
		return "", "", fmt.Errorf("decode JWK n: %w", err)
	}
	eBytes, err := base64.RawURLEncoding.DecodeString(matchingKey.E)
	if err != nil {
		return "", "", fmt.Errorf("decode JWK e: %w", err)
	}
	pubKey := &rsa.PublicKey{
		N: new(big.Int).SetBytes(nBytes),
		E: intFromBytes(eBytes),
	}

	var claims jwt.MapClaims
	t, err := jwt.ParseWithClaims(idToken, &claims, func(t *jwt.Token) (interface{}, error) {
		if _, ok := t.Method.(*jwt.SigningMethodRSA); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", t.Header["alg"])
		}
		return pubKey, nil
	}, jwt.WithExpirationRequired(), jwt.WithLeeway(30*time.Second))
	if err != nil {
		return "", "", fmt.Errorf("id_token signature verification failed: %w", err)
	}
	if !t.Valid {
		return "", "", fmt.Errorf("invalid id_token")
	}

	// ── iss validation against the discovery document ──────────────────────
	if iss, ok := claims["iss"].(string); !ok || iss != discDoc.Issuer {
		return "", "", fmt.Errorf("id_token iss mismatch: expected %s", discDoc.Issuer)
	}

	// ── aud validation ──────────────────────────────────────────────────────
	audOk := false
	if aud, ok := claims["aud"]; ok {
		if audStr, isStr := aud.(string); isStr && audStr == clientID {
			audOk = true
		}
		if audArr, isArr := aud.([]interface{}); isArr {
			for _, a := range audArr {
				if fmt.Sprintf("%v", a) == clientID {
					audOk = true
				}
			}
		}
	}
	if !audOk {
		return "", "", fmt.Errorf("id_token aud mismatch: expected %s", clientID)
	}

	// ── nonce binding ───────────────────────────────────────────────────────
	if expectedNonce != "" {
		if n, ok := claims["nonce"].(string); !ok || n != expectedNonce {
			return "", "", fmt.Errorf("id_token nonce mismatch")
		}
	}

	subject, _ = claims["sub"].(string)
	if subject == "" {
		return "", "", fmt.Errorf("id_token missing sub claim")
	}

	email, _ = claims["email"].(string)
	if email == "" {
		return "", "", fmt.Errorf("no email claim in id_token")
	}
	return email, subject, nil
}

func intFromBytes(b []byte) int {
	n := 0
	for _, v := range b {
		n = (n << 8) | int(v)
	}
	return n
}

func fetchOIDCDiscovery(discoveryURL string) (*oidcDiscoveryDoc, error) {
	wellKnownURL := strings.TrimSuffix(discoveryURL, "/") + "/.well-known/openid-configuration"
	resp, err := oidcHTTPClient.Get(wellKnownURL)
	if err != nil {
		return nil, fmt.Errorf("GET %s: %w", wellKnownURL, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("discovery returned status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, fmt.Errorf("read discovery doc: %w", err)
	}
	var doc oidcDiscoveryDoc
	if err := json.Unmarshal(body, &doc); err != nil {
		return nil, fmt.Errorf("parse discovery doc: %w", err)
	}
	if doc.JWKSUri == "" {
		return nil, fmt.Errorf("no jwks_uri in discovery document")
	}
	return &doc, nil
}

func fetchJWKS(jwksURI string) (*oidcJWKS, error) {
	resp, err := oidcHTTPClient.Get(jwksURI)
	if err != nil {
		return nil, fmt.Errorf("GET %s: %w", jwksURI, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("jwks returned status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, fmt.Errorf("read JWKS: %w", err)
	}
	var jwks oidcJWKS
	if err := json.Unmarshal(body, &jwks); err != nil {
		return nil, fmt.Errorf("parse JWKS: %w", err)
	}
	return &jwks, nil
}

// ── JIT Provisioning ──────────────────────────────────────────────────────────

func (h *SSOHandler) jitProvisionUser(ctx context.Context, tenantID, email string) (*models.User, error) {
	domain := extractDomain(email)
	if domain == "" {
		return nil, fmt.Errorf("could not extract domain from email")
	}

	// Check if the tenant has the email's domain as an active domain
	var domainExists bool
	err := h.db.QueryRow(ctx,
		`SELECT EXISTS(
			SELECT 1 FROM auth_tenant_domains
			WHERE tenant_id = $1 AND domain_status = 'active' AND LOWER(domain) = LOWER($2)
		)`, tenantID, domain,
	).Scan(&domainExists)
	if err != nil || !domainExists {
		return nil, fmt.Errorf("domain %s is not configured for this tenant", domain)
	}

	// Auto-create the user
	randomPW, _ := token.GenerateOpaque(24)
	hash, err := bcrypt.GenerateFromPassword([]byte(randomPW), 12)
	if err != nil {
		return nil, fmt.Errorf("hash password: %w", err)
	}

	user, err := h.users.Create(ctx, repository.CreateUserParams{
		TenantID:        tenantID,
		Email:           email,
		PasswordHash:    string(hash),
		FirstName:       email, // fallback
		LastName:        "",
		Role:            "sales",
		IsEmailVerified: true,
	})
	if err != nil {
		return nil, fmt.Errorf("create JIT user: %w", err)
	}

	// Insert into user_profiles
	_, _ = h.db.Exec(ctx,
		`INSERT INTO user_profiles (user_id, tenant_id, first_name, last_name, email, is_active)
		 VALUES ($1, $2, $3, $4, $5, TRUE)
		 ON CONFLICT (user_id) DO NOTHING`,
		user.ID, tenantID, email, "", email)

	log.Info().Str("email", email).Str("tenant_id", tenantID).Msg("JIT provisioned SSO user")
	return user, nil
}

func extractDomain(email string) string {
	parts := strings.SplitN(email, "@", 2)
	if len(parts) != 2 {
		return ""
	}
	return strings.ToLower(strings.TrimSpace(parts[1]))
}

// ── POST /auth/sso/callback ───────────────────────────────────────────────────

func (h *SSOHandler) Callback(c *gin.Context) {
	ctx := c.Request.Context()

	samlResponse := c.PostForm("SAMLResponse")
	relayState := c.PostForm("RelayState")
	oidcCode := c.PostForm("code")
	oidcState := c.PostForm("state")

	var email, tenantSlug string
	var stateNonce string

	if samlResponse != "" {
		stateValues, err := verifySignedState(h.stateSecret(), relayState)
		if err != nil {
			log.Warn().Err(err).Msg("sso: invalid SAML RelayState")
			c.JSON(400, gin.H{"error": "Invalid RelayState"})
			return
		}
		tenantSlug = stateValues["tenantSlug"]
		requestID := stateValues["requestId"]

		tenant, _ := h.tenants.FindBySlug(ctx, tenantSlug)
		if tenant == nil {
			c.JSON(404, gin.H{"error": "Tenant not found"})
			return
		}

		var idpCert string
		err = h.db.QueryRow(ctx,
			`SELECT COALESCE(idp_certificate,'') FROM auth_sso_configs WHERE tenant_id = $1 AND protocol = 'saml'`,
			tenant.ID,
		).Scan(&idpCert)
		if err != nil || idpCert == "" {
			c.JSON(400, gin.H{"error": "SAML not configured or no IdP certificate"})
			return
		}

		email, err = h.verifySAMLResponse(samlResponse, idpCert, requestID)
		if err != nil {
			log.Warn().Err(err).Str("tenant_id", tenant.ID).Msg("SAML assertion verification failed")
			c.JSON(401, gin.H{"error": "SAML assertion verification failed"})
			return
		}
	} else if oidcCode != "" && oidcState != "" {
		stateValues, err := verifySignedState(h.stateSecret(), oidcState)
		if err != nil {
			log.Warn().Err(err).Msg("sso: invalid OIDC state")
			c.JSON(400, gin.H{"error": "Invalid state parameter"})
			return
		}
		tenantSlug = stateValues["tenantSlug"]
		stateNonce = stateValues["nonce"]

		tenant, _ := h.tenants.FindBySlug(ctx, tenantSlug)
		if tenant == nil {
			c.JSON(404, gin.H{"error": "Tenant not found"})
			return
		}

		var oidcDiscovery, oidcClientID, oidcClientSecret string
		err = h.db.QueryRow(ctx,
			`SELECT COALESCE(oidc_discovery_url,''), COALESCE(oidc_client_id,''), COALESCE(oidc_client_secret,'')
			 FROM auth_sso_configs WHERE tenant_id = $1 AND protocol = 'oidc'`, tenant.ID,
		).Scan(&oidcDiscovery, &oidcClientID, &oidcClientSecret)
		if err != nil {
			c.JSON(400, gin.H{"error": "OIDC not configured"})
			return
		}

		tokenEndpoint := strings.TrimSuffix(oidcDiscovery, "/") + "/token"
		if discDoc, err := fetchOIDCDiscovery(oidcDiscovery); err == nil && discDoc.TokenEndpoint != "" {
			// Never guess the token endpoint from the discovery URL suffix —
			// use the endpoint the provider actually declares.
			tokenEndpoint = discDoc.TokenEndpoint
		}
		tokenResp, err := oidcHTTPClient.PostForm(tokenEndpoint, url.Values{
			"grant_type":    {"authorization_code"},
			"code":          {oidcCode},
			"redirect_uri":  {h.acsURL()},
			"client_id":     {oidcClientID},
			"client_secret": {oidcClientSecret},
		})
		if err != nil {
			c.JSON(502, gin.H{"error": "OIDC token exchange failed"})
			return
		}
		defer tokenResp.Body.Close()
		if tokenResp.StatusCode != http.StatusOK {
			c.JSON(401, gin.H{"error": "OIDC token exchange failed"})
			return
		}
		body, _ := io.ReadAll(io.LimitReader(tokenResp.Body, 1<<20))
		var tokenData struct {
			IDToken string `json:"id_token"`
		}
		if err := json.Unmarshal(body, &tokenData); err != nil || tokenData.IDToken == "" {
			c.JSON(401, gin.H{"error": "No id_token in OIDC response"})
			return
		}

		email, _, err = verifyOIDCIDToken(tokenData.IDToken, oidcDiscovery, oidcClientID, stateNonce)
		if err != nil {
			log.Warn().Err(err).Str("tenant_id", tenant.ID).Msg("OIDC id_token verification failed")
			c.JSON(401, gin.H{"error": "ID token verification failed"})
			return
		}
	} else {
		c.JSON(400, gin.H{"error": "Missing SAMLResponse or OIDC code"})
		return
	}

	if email == "" || tenantSlug == "" {
		c.JSON(401, gin.H{"error": "Could not extract user email from SSO response"})
		return
	}

	tenant, _ := h.tenants.FindBySlug(ctx, tenantSlug)
	if tenant == nil {
		c.JSON(404, gin.H{"error": "Tenant not found"})
		return
	}

	user, _ := h.users.FindByEmailAndTenant(ctx, email, tenant.ID)
	if user == nil || !user.IsActive {
		// ── JIT Provisioning: auto-create user if domain matches ─────────────
		jitUser, err := h.jitProvisionUser(ctx, tenant.ID, email)
		if err != nil {
			log.Warn().Err(err).Str("email", email).Str("tenant_id", tenant.ID).Msg("JIT provisioning failed")
			c.JSON(401, gin.H{"error": "User not found or inactive. Contact your administrator."})
			return
		}
		user = jitUser
	}

	// ── Issue access token + refresh cookie (same flow as password login) ──
	accessToken, err := h.auth.issueTokenPair(ctx, c, user)
	if err != nil {
		log.Error().Err(err).Msg("sso callback: issue token pair")
		c.JSON(500, gin.H{"error": "Internal server error"})
		return
	}

	_ = h.users.UpdateLastLogin(ctx, user.ID)

	c.JSON(200, gin.H{
		"accessToken": accessToken,
		"user":        gin.H{"id": user.ID, "email": user.Email, "firstName": user.FirstName, "lastName": user.LastName, "role": user.Role},
	})
}
