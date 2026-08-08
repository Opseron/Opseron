/**
 * KPI Computation Service
 *
 * Computes KPI values by calling each owning service's /internal/stats endpoint.
 * This preserves service boundary isolation — reports-service never queries
 * another service's database directly.
 *
 * Validates: Requirement 6.3 (KPI computation from domain events)
 */

// ── Service URL constants ─────────────────────────────────────────────────────
// Consolidated-service targets (ADR-001 freeze): commerce/leads/quotations are
// absorbed by sales-svc (3003), ticket by operations-svc (3007), procurement by
// finance-svc (3015). Env overrides preserved; defaults are the frozen ports.

const COMMERCE_SERVICE_URL =
  (process.env["COMMERCE_SERVICE_URL"] ?? "http://localhost:3003").replace(/\/$/, "");
const LEAD_SERVICE_URL =
  (process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003").replace(/\/$/, "");
const PROCUREMENT_SERVICE_URL =
  (process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015").replace(/\/$/, "");
const QUOTATION_SERVICE_URL =
  (process.env["QUOTATION_SERVICE_URL"] ?? "http://localhost:3003").replace(/\/$/, "");
const TICKET_SERVICE_URL =
  (process.env["TICKET_SERVICE_URL"] ?? "http://localhost:3007").replace(/\/$/, "");
const PROJECT_SERVICE_URL =
  (process.env["PROJECT_SERVICE_URL"] ?? "http://localhost:3007").replace(/\/$/, "");

// ── Types ─────────────────────────────────────────────────────────────────────

export interface KpiValue {
  metric: string;
  value: number;
  currency?: string;
  ts: string;
  stale?: boolean;
  staleAgeMs?: number;
}

export interface DomainEvent {
  type: string;
  tenantId: string;
  payload: Record<string, unknown>;
}

// ── Internal fetch helper ─────────────────────────────────────────────────────

import pino from "pino";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

const logger = pino({ level: process.env["LOG_LEVEL"] ?? "info", base: { service: "reports-service" } });

interface StatResponse {
  value: number;
  currency?: string;
}

async function fetchStat(url: string): Promise<StatResponse> {
  try {
    const res = await fetch(url, { headers: internalAuthHeaders(), signal: AbortSignal.timeout(5_000) });
    if (!res.ok) {
      logger.warn({ url, status: res.status }, "[reports-service] Internal stat fetch returned non-2xx");
      return { value: 0 };
    }
    return (await res.json()) as StatResponse;
  } catch (err) {
    logger.warn({ err, url }, "[reports-service] Internal stat fetch failed");
    return { value: 0 };
  }
}

// ── Domain event → affected metrics mapping ───────────────────────────────────

export function getAffectedMetrics(eventType: string): string[] {
  switch (eventType) {
    case "invoice.paid":
      return ["revenue", "accounts_receivable", "cashflow"];
    case "quote.accepted":
    case "order.confirmed":
      return ["pipeline", "pipeline_value", "quote_win_rate"];
    case "payment.succeeded":
      return ["cashflow", "revenue", "accounts_receivable"];
    case "payment.failed":
      return ["cashflow", "accounts_receivable"];
    case "stock.low":
      return ["inventory_turnover"];
    case "goods_receipt.recorded":
      return ["inventory_turnover", "order_fulfillment"];
    case "lead.score_threshold_crossed":
      return ["lead_conversion", "pipeline"];
    case "ticket.resolved":
      return ["ticket_sla"];
    case "project.completed":
    case "project.status_changed":
      return ["project_delivery"];
    default:
      return [];
  }
}

// ── KPI computation functions — each calls the owning service ─────────────────

async function computeRevenue(tenantId: string): Promise<KpiValue> {
  const stat = await fetchStat(
    `${COMMERCE_SERVICE_URL}/api/commerce/internal/stats/revenue?tenantId=${encodeURIComponent(tenantId)}&days=30`,
  );
  return { metric: "revenue", value: stat.value, currency: stat.currency ?? "USD", ts: new Date().toISOString() };
}

async function computePipeline(tenantId: string): Promise<KpiValue> {
  const stat = await fetchStat(
    `${LEAD_SERVICE_URL}/api/leads/internal/pipeline/value?tenantId=${encodeURIComponent(tenantId)}`,
  );
  return { metric: "pipeline", value: stat.value, currency: stat.currency ?? "USD", ts: new Date().toISOString() };
}

async function computeCashflow(tenantId: string): Promise<KpiValue> {
  const stat = await fetchStat(
    `${COMMERCE_SERVICE_URL}/api/commerce/internal/stats/cashflow?tenantId=${encodeURIComponent(tenantId)}&days=7`,
  );
  return { metric: "cashflow", value: stat.value, currency: stat.currency ?? "USD", ts: new Date().toISOString() };
}

async function computeAccountsReceivable(tenantId: string): Promise<KpiValue> {
  const stat = await fetchStat(
    `${COMMERCE_SERVICE_URL}/api/commerce/internal/stats/accounts-receivable?tenantId=${encodeURIComponent(tenantId)}`,
  );
  return { metric: "accounts_receivable", value: stat.value, currency: stat.currency ?? "USD", ts: new Date().toISOString() };
}

async function computeAccountsPayable(tenantId: string): Promise<KpiValue> {
  const stat = await fetchStat(
    `${PROCUREMENT_SERVICE_URL}/api/procurement/internal/stats/accounts-payable?tenantId=${encodeURIComponent(tenantId)}`,
  );
  return { metric: "accounts_payable", value: stat.value, currency: stat.currency ?? "USD", ts: new Date().toISOString() };
}

async function computeQuoteWinRate(tenantId: string): Promise<KpiValue> {
  const stat = await fetchStat(
    `${QUOTATION_SERVICE_URL}/internal/stats/win-rate?tenantId=${encodeURIComponent(tenantId)}`,
  );
  return { metric: "quote_win_rate", value: stat.value, ts: new Date().toISOString() };
}

async function computeLeadConversion(tenantId: string): Promise<KpiValue> {
  const stat = await fetchStat(
    `${LEAD_SERVICE_URL}/api/leads/internal/stats/conversion?tenantId=${encodeURIComponent(tenantId)}`,
  );
  return { metric: "lead_conversion", value: stat.value, ts: new Date().toISOString() };
}

async function computeInventoryTurnover(tenantId: string): Promise<KpiValue> {
  const stat = await fetchStat(
    `${PROCUREMENT_SERVICE_URL}/api/procurement/internal/stats/inventory-turnover?tenantId=${encodeURIComponent(tenantId)}`,
  );
  return { metric: "inventory_turnover", value: stat.value, ts: new Date().toISOString() };
}

async function computeTicketSla(tenantId: string): Promise<KpiValue> {
  const stat = await fetchStat(
    // `/internal/stats/sla` lives on operations-svc under the `/api/tickets` mount.
    `${TICKET_SERVICE_URL}/api/tickets/internal/stats/sla?tenantId=${encodeURIComponent(tenantId)}`,
  );
  return { metric: "ticket_sla", value: stat.value, ts: new Date().toISOString() };
}

async function computeProjectDelivery(tenantId: string): Promise<KpiValue> {
  try {
    const url = `${PROJECT_SERVICE_URL}/api/projects/stats/on-time-delivery?tenantId=${encodeURIComponent(tenantId)}`;
    const res = await fetch(url, { headers: internalAuthHeaders(), signal: AbortSignal.timeout(5_000) });
    if (!res.ok) {
      logger.warn({ url, status: res.status }, "[reports-service] project on-time-delivery fetch returned non-2xx");
      return { metric: "project_delivery", value: 0, ts: new Date().toISOString() };
    }
    const body = (await res.json()) as { rate?: number | string; pct?: number | string };
    const raw = body.pct ?? body.rate ?? 0;
    return { metric: "project_delivery", value: Number(raw) || 0, ts: new Date().toISOString() };
  } catch (err) {
    logger.warn({ err }, "[reports-service] project on-time-delivery fetch failed");
    return { metric: "project_delivery", value: 0, ts: new Date().toISOString() };
  }
}

// ── Public dispatcher ─────────────────────────────────────────────────────────

export async function computeKpiValue(
  metric: string,
  tenantId: string,
): Promise<KpiValue | null> {
  try {
    switch (metric) {
      case "revenue":              return await computeRevenue(tenantId);
      case "pipeline":
      case "pipeline_value":       return await computePipeline(tenantId);
      case "cashflow":             return await computeCashflow(tenantId);
      case "accounts_receivable":  return await computeAccountsReceivable(tenantId);
      case "accounts_payable":     return await computeAccountsPayable(tenantId);
      case "quote_win_rate":       return await computeQuoteWinRate(tenantId);
      case "lead_conversion":      return await computeLeadConversion(tenantId);
      case "inventory_turnover":   return await computeInventoryTurnover(tenantId);
      case "ticket_sla":           return await computeTicketSla(tenantId);
      case "project_delivery":     return await computeProjectDelivery(tenantId);
      default:                     return null;
    }
  } catch (err) {
    logger.error({ err, metric, tenantId }, "[reports-service] computeKpiValue failed");
    return null;
  }
}

// ── KPI cache helpers (unchanged — still use reports-service own DB) ──────────

import { pool } from "../db.js";

export async function upsertKpiCache(
  tenantId: string,
  metric: string,
  value: number,
  currency?: string,
): Promise<void> {
  await pool.query(
    `INSERT INTO kpi_cache (tenant_id, metric, value, currency, computed_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (tenant_id, metric)
     DO UPDATE SET value = EXCLUDED.value,
                   currency = EXCLUDED.currency,
                   computed_at = NOW()`,
    [tenantId, metric, value, currency ?? null],
  );
}

export async function getCachedKpiValues(
  tenantId: string,
  metrics: string[],
  maxAgeMs = 300_000,
): Promise<KpiValue[]> {
  if (metrics.length === 0) return [];

  const placeholders = metrics.map((_, i) => `$${i + 2}`).join(", ");
  const result = await pool.query(
    `SELECT metric, value::float AS value, currency, computed_at
     FROM kpi_cache
     WHERE tenant_id = $1 AND metric IN (${placeholders})`,
    [tenantId, ...metrics],
  );

  const now = Date.now();
  return (result.rows as Array<{ metric: string; value: string; currency: string | null; computed_at: Date }>).map((row) => {
    const computedAt = new Date(row.computed_at).getTime();
    const ageMs = now - computedAt;
    const isStale = ageMs > maxAgeMs;
    return {
      metric: row.metric,
      value: parseFloat(row.value),
      currency: row.currency ?? undefined,
      ts: new Date(row.computed_at).toISOString(),
      ...(isStale ? { stale: true, staleAgeMs: ageMs } : {}),
    };
  });
}
