# ADR-006: Enterprise Authentication

**Status**: PROPOSED  
**Date**: 2026-07-30  
**Author**: Agent 1.1 — Authentication Architect  

## Context

The current authentication system works but has gaps that block enterprise adoption. JWT signing uses a single HMAC secret. MFA is absent. Session revocation is per-session only (no admin "revoke all"). SSO is implemented but the callback flow needs hardening. No refresh token binding to client fingerprints.

## Current State Assessment

| Control | Status | Score |
|---------|--------|-------|
| JWT (HS256, 15min TTL) | ✅ Implemented | B |
| Refresh token (HttpOnly, bcrypt, rotation) | ✅ Implemented | A- |
| Password hashing (bcrypt cost 12) | ✅ Implemented | A |
| Lock screen PIN | ✅ Implemented | B- |
| SAML 2.0 SSO | ✅ Implemented | B- |
| OIDC SSO | ✅ Implemented | B- |
| SSO enforcement | ✅ Implemented | B |
| Rate limiting (in-memory) | ✅ Implemented | B- |
| MFA/2FA | ❌ Missing | F |
| Refresh token binding (device/browser fingerprint) | ❌ Missing | F |
| Admin session revocation | ❌ Missing | F |
| JWT key rotation | ❌ Missing | D |
| Brute force protection (account lockout) | ❌ Missing | F |
| Passkeys/WebAuthn | ❌ Missing | F |

## Decisions

### 1. JWT Key Rotation & RS256 Migration

**Current**: HS256 with single `JWT_SECRET` environment variable. Key rotation requires coordinated secret change and invalidates all tokens.

**Decision**: Migrate from HS256 to **RS256** (asymmetric) using a JWKS endpoint.

- Private key signs tokens (auth-service only)
- Public key distributed via `GET /.well-known/jwks.json` in-memory cache
- Key rotation: generate new key pair, add to JWKS with new `kid`, retire old key after max token TTL (15min)

**Implementation priority**: Phase 1.1 (immediate)

### 2. MFA/2FA

**Decision**: Implement TOTP-based MFA (Time-based One-Time Password) as the primary factor.

- **Enrollment**: User enables via settings → scan QR code (provisioning URI) → verify with one code
- **Login flow**: After password verification, if MFA enabled, prompt for TOTP code
- **Recovery codes**: Generate 8 single-use recovery codes on enrollment
- **Trusted devices**: Optional "don't ask again for 30 days" cookie (signed, includes device fingerprint)
- **Backup factor**: SMS/email fallback for Enterprise tier

**Secondary MFA methods to consider for Phase 1.2**:
- WebAuthn/passkeys for Enterprise tier
- Push notification via mobile app (future)

### 3. Refresh Token Binding (Anti-Replay)

**Current**: Refresh tokens are opaque random values stored bcrypt-hashed. No client binding.

**Decision**: Bind refresh tokens to client fingerprints.

- On login, capture: `SHA256(User-Agent + Accept-Language + IP prefix /24)`
- Store fingerprint hash alongside refresh token in `auth_refresh_tokens` table
- On refresh: verify fingerprint match
- On mismatch: revoke token, notify user, require re-authentication

**Note**: IP binding is advisory only (mobile users change networks). IP mismatch triggers notification but doesn't block; User-Agent mismatch is blocking.

### 4. Session Revocation

**Current**: Single-session logout. `DELETE /sessions/:id` for specific sessions. Password reset revokes all.

**Decision**:
- **Admin Revoke All**: `POST /admin/users/:userId/revoke-sessions` — revokes all sessions for a target user (audit-logged)
- **Admin Revoke Tenant**: `POST /admin/tenants/:tenantId/revoke-all-sessions` — emergency break-glass (audit-logged)
- **User "Revoke other sessions"**: `POST /sessions/revoke-others` — keeps current session, revokes all others
- **Session listing**: Already exists (`GET /sessions`) — extend with created-at, last-used-at, device info, IP

### 5. Brute Force Protection

**Decision**: Implement account lockout with exponential backoff.

- Track failed login attempts per `(tenant_id, email)` in Redis
- After 5 failures: 1-minute lockout
- After 10 failures: 5-minute lockout
- After 15 failures: 15-minute lockout
- After 20 failures: 1-hour lockout, notify admin
- Lockout applies per-IP-address as secondary signal (to prevent distributed brute force)
- Reset on successful login

### 6. SSO Hardening

**Current**: SAML callback extracts NameID via regex. OIDC callback decodes JWT manually.

**Decision**:
- **SAML**: Use a proper SAML library (`crewjam/saml`) for response validation (signature verification, assertion encryption, audience restriction)
- **OIDC**: Use `coreos/go-oidc` for provider discovery, token verification, and claim extraction
- **Just-in-Time (JIT) provisioning**: Auto-create user account on first SSO login (if domain matches tenant's allowed domains)
- **SCIM**: Implement SCIM 2.0 for user provisioning/deprovisioning from IdP (Phase 1.2)

### 7. Passwordless / Passkeys

**Decision**: Defer to Phase 1.2. WebAuthn is the preferred approach but requires:
- Frontend WebAuthn API support
- Authenticator attestation verification
- Resident credential storage
- Fallback to password + TOTP

## Migration Plan

| Step | Time | Impact |
|------|------|--------|
| 1. RS256 migration (add JWKS, dual-sign) | 3 days | Zero-downtime, old tokens valid until expiry |
| 2. MFA enrollment + verification | 5 days | New feature, no breaking changes |
| 3. Refresh token binding | 2 days | New field in table, existing tokens get null binding |
| 4. Session revocation endpoints | 1 day | New endpoints, admin-only |
| 5. Brute force protection | 2 days | Redis-backed, no schema change |
| 6. SSO hardening | 3 days | Library swap, same endpoints |
| 7. Passkeys | 5 days | Phase 1.2 |

## Consequences

- +Enterprise customers get SSO they can trust
- +MFA reduces account takeover risk
- +Refresh token binding prevents token replay from stolen cookies
- -JWKS adds operational complexity (key rotation ceremony)
- -TOTP adds friction to login flow (mitigated by trusted devices)
- -Brute force protection requires Redis (already deployed)
