/**
 * Centralized audit event schema for the Opseron platform.
 *
 * Every state-changing operation across all services emits an AuditEvent.
 * Events are published to Kafka topic `platform.audit` and persisted in
 * the auth-service `auth_audit_logs` table for integrity verification.
 *
 * Usage:
 *   import { createAuditEvent, AuditCategory, AuditSeverity, AuditOutcome } from "@Opseron/shared/audit/auditTypes.js";
 */

import { createHash } from 'node:crypto';

// ── Enums ──────────────────────────────────────────────────────────────────────

export enum AuditCategory {
  AUTH = 'AUTH',
  CRM = 'CRM',
  FINANCE = 'FINANCE',
  HR = 'HR',
  OPERATIONS = 'OPERATIONS',
  PLATFORM = 'PLATFORM',
  SECURITY = 'SECURITY',
  ADMIN = 'ADMIN',
}

export enum AuditSeverity {
  INFO = 'info',
  WARNING = 'warning',
  CRITICAL = 'critical',
}

export enum AuditOutcome {
  SUCCESS = 'success',
  FAILURE = 'failure',
  DENIED = 'denied',
}

// ── Interfaces ─────────────────────────────────────────────────────────────────

export interface AuditChange {
  field: string;
  oldValue: unknown;
  newValue: unknown;
}

export interface AuditEvent {
  version: '1.0';
  id: string;
  timestamp: string;
  tenantId: string;
  userId: string;
  sessionId: string;
  action: string;
  category: AuditCategory;
  resourceType: string;
  resourceId: string;
  outcome: AuditOutcome;
  severity: AuditSeverity;
  changes?: AuditChange[];
  metadata: Record<string, unknown>;
  contentHash: string;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

/**
 * Canonical SHA-256 hash over all AuditEvent fields (excluding contentHash).
 * The canonical JSON uses sorted keys for deterministic output,
 * matching the approach used by auth-service-go's ComputeAuditHash.
 */
export function computeAuditHash(event: Omit<AuditEvent, 'contentHash'>): string {
  const canonical = JSON.stringify(event, Object.keys(event).sort());
  return createHash('sha256').update(canonical).digest('hex');
}

let _crypto: typeof globalThis.crypto | undefined;
try {
  _crypto = globalThis.crypto;
} catch {
  // fallback — crypto may not be available in all runtimes
}

/**
 * Create a fully-formed AuditEvent with auto-generated id, timestamp, and contentHash.
 */
export function createAuditEvent(params: {
  tenantId: string;
  userId: string;
  sessionId: string;
  action: string;
  category: AuditCategory;
  resourceType: string;
  resourceId: string;
  outcome: AuditOutcome;
  severity: AuditSeverity;
  changes?: AuditChange[];
  metadata?: Record<string, unknown>;
}): AuditEvent {
  const id = _crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const event = {
    version: '1.0' as const,
    id,
    timestamp: new Date().toISOString(),
    ...params,
    metadata: params.metadata ?? {},
    changes: params.changes,
    contentHash: '',
  };
  event.contentHash = computeAuditHash(event);
  return event;
}
