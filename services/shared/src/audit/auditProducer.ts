/**
 * Kafka audit event producer with in-memory buffer and HTTP fallback.
 *
 * 1. Attempts to publish each AuditEvent to Kafka topic `platform.audit`
 * 2. If Kafka is unavailable, events are buffered in memory (max 1000)
 * 3. If Kafka remains unavailable for >30s, falls back to HTTP POST to
 *    the auth-service `/internal/audit` endpoint
 * 4. When Kafka recovers, the buffer is flushed
 *
 * Usage:
 *   import { publishAuditEvent } from "@Opseron/shared/audit/auditProducer.js";
 *   import type { AuditEvent } from "@Opseron/shared/audit/auditTypes.js";
 *
 *   await publishAuditEvent(event);
 */

import type { AuditEvent } from './auditTypes.js';
import { AUDIT_INGEST_PATH, authServiceBaseUrl } from './constants.js';
import { internalAuthHeaders } from '../middleware/requireInternalToken.js';

// ── Configuration ──────────────────────────────────────────────────────────────

const INTERNAL_AUDIT_URL = `${authServiceBaseUrl()}${AUDIT_INGEST_PATH}`;
const KAFKA_TOPIC = 'platform.audit';
const MAX_BUFFER_SIZE = 1000;
const KAFKA_UNAVAILABLE_THRESHOLD_MS = 30_000;
const KAFKA_BROKERS = (process.env['KAFKA_BROKERS'] ?? 'localhost:9092').split(',');
const KAFKA_CLIENT_ID = process.env['KAFKA_CLIENT_ID'] ?? 'audit-producer';

// ── State ──────────────────────────────────────────────────────────────────────

interface BufferedEvent {
  event: AuditEvent;
  queuedAt: number;
}

/**
 * Minimal structural type for a kafkajs Producer — imported dynamically to keep
 * kafkajs an optional dependency (graceful degradation when Kafka is absent).
 */
interface KafkaProducerLike {
  connect(): Promise<unknown>;
  send(payload: {
    topic: string;
    messages: Array<{
      key?: string;
      value: string;
      headers?: Record<string, string>;
    }>;
  }): Promise<unknown>;
}

let buffer: BufferedEvent[] = [];
let kafkaUnavailableSince: number | null = null;
let kafkaProducer: KafkaProducerLike | null = null;
let connecting = false;
let connectPromise: Promise<KafkaProducerLike | null> | null = null;

// ── Kafka (optional dependency — graceful degradation) ─────────────────────────

async function getKafkaProducerInstance(): Promise<KafkaProducerLike | null> {
  if (kafkaProducer) return kafkaProducer;
  if (connecting && connectPromise) return connectPromise;

  connecting = true;
  connectPromise = (async () => {
    try {
      const { Kafka } = await import('kafkajs');
      const kafka = new Kafka({
        clientId: KAFKA_CLIENT_ID,
        brokers: KAFKA_BROKERS,
      });
      const producer = kafka.producer();
      await producer.connect();
      kafkaProducer = producer;
      kafkaUnavailableSince = null;
      return producer;
    } catch (err) {
      console.warn('[AuditProducer] Kafka unavailable, will buffer events:', (err as Error).message);
      if (!kafkaUnavailableSince) {
        kafkaUnavailableSince = Date.now();
      }
      return null;
    } finally {
      connecting = false;
      connectPromise = null;
    }
  })();

  return connectPromise;
}

async function publishToKafka(event: AuditEvent): Promise<boolean> {
  try {
    const producer = await getKafkaProducerInstance();
    if (!producer) return false;

    await producer.send({
      topic: KAFKA_TOPIC,
      messages: [{
        key: event.tenantId,
        value: JSON.stringify(event),
        headers: {
          eventId: event.id,
          tenantId: event.tenantId,
          contentType: 'application/vnd.opseron.audit.v1+json',
        },
      }],
    });
    return true;
  } catch (err) {
    console.error('[AuditProducer] Kafka publish failed:', (err as Error).message);
    if (!kafkaUnavailableSince) {
      kafkaUnavailableSince = Date.now();
    }
    kafkaProducer = null; // force reconnection on next attempt
    return false;
  }
}

// ── HTTP fallback ───────────────────────────────────────────────────────────────

async function publishToHttp(event: AuditEvent): Promise<boolean> {
  try {
    const res = await fetch(INTERNAL_AUDIT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...internalAuthHeaders() },
      body: JSON.stringify({
        tenantId: event.tenantId,
        userId: event.userId || undefined,
        action: event.action,
        resource: event.resourceType,
        resourceId: event.resourceId || undefined,
        outcome: event.outcome,
        serviceName: process.env['SERVICE_NAME'] ?? 'unknown-service',
        ipAddress: 'internal',
        userAgent: null,
        metadata: {
          auditEventId: event.id,
          category: event.category,
          severity: event.severity,
          sessionId: event.sessionId,
          changes: event.changes,
          ...event.metadata,
        },
      }),
    });
    return res.ok;
  } catch (err) {
    console.error('[AuditProducer] HTTP fallback failed:', (err as Error).message);
    return false;
  }
}

// ── Buffer management ──────────────────────────────────────────────────────────

function enqueue(event: AuditEvent): void {
  if (buffer.length >= MAX_BUFFER_SIZE) {
    // Drop oldest event to keep buffer bounded
    const dropped = buffer.shift()!;
    console.warn('[AuditProducer] Buffer full, dropping audit event:', dropped.event.id);
  }
  buffer.push({ event, queuedAt: Date.now() });
}

async function flushBuffer(): Promise<void> {
  if (buffer.length === 0) return;

  const batch = buffer.splice(0, buffer.length);
  const useKafka = kafkaProducer !== null;

  for (const { event } of batch) {
    if (useKafka) {
      const ok = await publishToKafka(event);
      if (!ok) {
        // Kafka failed mid-flush — re-enqueue remaining
        enqueue(event);
        return;
      }
    } else {
      const ok = await publishToHttp(event);
      if (!ok) {
        enqueue(event);
      }
    }
  }
}

// ── Public API ─────────────────────────────────────────────────────────────────

/**
 * Publish an audit event.
 *
 * Tries Kafka first. If Kafka is unavailable, buffers the event in memory.
 * After 30s of Kafka unavailability, switches to HTTP POST fallback.
 * When Kafka recovers, the buffer is flushed automatically.
 */
export async function publishAuditEvent(event: AuditEvent): Promise<void> {
  const kafkaOk = await publishToKafka(event);
  if (kafkaOk) {
    // Kafka is healthy — flush any buffered events
    if (buffer.length > 0) {
      void flushBuffer();
    }
    return;
  }

  // Kafka unavailable — check if we should fall back to HTTP
  if (kafkaUnavailableSince && (Date.now() - kafkaUnavailableSince) > KAFKA_UNAVAILABLE_THRESHOLD_MS) {
    // Fallback to HTTP direct write
    const httpOk = await publishToHttp(event);
    if (httpOk) {
      // HTTP fallback worked, but still buffer for Kafka recovery
      // Don't buffer if HTTP also failed — the event is lost
      return;
    }
  }

  // Buffer the event for later delivery
  enqueue(event);
}

/**
 * Flush any buffered events to Kafka (blocking).
 * Useful during graceful shutdown.
 */
export async function flushAuditBuffer(): Promise<void> {
  await flushBuffer();
}

/**
 * Returns the current buffer size for monitoring.
 */
export function auditBufferSize(): number {
  return buffer.length;
}
