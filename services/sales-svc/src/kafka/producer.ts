/**
 * Consolidated Kafka producer for sales-svc.
 * Publishes domain events using the standard PlatformEvent envelope.
 * Merged from: lead-service, presales-service, quotation-service, marketing-service, commerce-service
 */
import { KafkaProducer } from "@Opseron/kafka-client";
import { randomUUID } from "node:crypto";
import pino from "pino";
import type { PlatformEvent } from "@Opseron/shared/createService.js";

const logger = pino({ level: process.env["LOG_LEVEL"] ?? "info", base: { service: "sales-svc", module: "producer" } });
const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");

let producer: KafkaProducer | null = null;

function getProducer(): KafkaProducer {
  if (!producer) {
    producer = new KafkaProducer({
      clientId: "sales-svc",
      brokers: KAFKA_BROKERS,
    });
  }
  return producer;
}

// ── Lead / Opportunity events ─────────────────────────────────────────────────

/**
 * lead.converted — migrated from lead-service (was an inlined producer in
 * sales-svc/src/routes/leads/leads.ts). Envelope/topic/key preserved verbatim;
 * publishedBy stays "lead-service" for downstream consumer compatibility.
 */
export async function publishLeadConverted(payload: {
  leadId: string; tenantId: string; opportunityId: string;
  companyName: string; contactName: string; contactEmail?: string | null;
  contactPhone?: string | null; jobTitle?: string | null;
  leadScore: number; source?: string | null;
}): Promise<void> {
  const eventId = randomUUID();
  const envelope: PlatformEvent = {
    eventId,
    tenantId: payload.tenantId,
    eventType: "lead.converted",
    entityType: "lead",
    entityId: payload.leadId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "lead-service",
    eventVersion: "1.0",
  };
  try {
    const p = getProducer();
    await p.connect();
    await p.publish({ topic: "leads", key: payload.leadId, eventId, tenantId: payload.tenantId, schemaVersion: "1.0", payload: envelope });
  } catch (err) {
    logger.error({ err, leadId: payload.leadId }, "Failed to publish lead.converted");
  }
}

export interface OpportunityClosedWonPayload {
  eventId: string;
  eventType: "opportunity.closed_won";
  id: string;
  tenantId: string;
  opportunityId: string;
  opportunityName: string;
  accountId: string;
  ownerId: string;
  closedAt: string;
  amount: number;
  currency: string;
}

export async function publishOpportunityClosedWon(
  payload: OpportunityClosedWonPayload,
): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "opportunity.closed_won",
    entityType: "opportunity",
    entityId: payload.opportunityId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  p.connect()
    .then(() =>
      p.publish({
        topic: "opportunities",
        key: payload.opportunityId,
        eventId: payload.eventId,
        tenantId: payload.tenantId,
        schemaVersion: "1.0",
        payload: envelope,
      }),
    )
    .catch(() => {});
}

export interface OpportunityClosedLostPayload {
  eventId: string;
  eventType: "opportunity.closed_lost";
  id: string;
  tenantId: string;
  opportunityId: string;
  opportunityName: string;
  accountId: string | null;
  ownerId: string | null;
  closedAt: string;
  amount: number;
  currency: string;
  lostReason?: string | null;
}

export async function publishOpportunityClosedLost(
  payload: OpportunityClosedLostPayload,
): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "opportunity.closed_lost",
    entityType: "opportunity",
    entityId: payload.opportunityId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  p.connect()
    .then(() =>
      p.publish({
        topic: "opportunities",
        key: payload.opportunityId,
        eventId: payload.eventId,
        tenantId: payload.tenantId,
        schemaVersion: "1.0",
        payload: envelope,
      }),
    )
    .catch(() => {});
}

export interface OpportunityStageChangedPayload {
  eventId: string;
  eventType: "opportunity.stage_changed";
  id?: string;
  tenantId: string;
  opportunityId: string;
  opportunityName: string;
  fromStage: string | null;
  toStage: string;
  changedBy: string | null;
  changedAt: string;
}

export async function publishOpportunityStageChanged(
  payload: OpportunityStageChangedPayload,
): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "opportunity.stage_changed",
    entityType: "opportunity",
    entityId: payload.opportunityId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  p.connect()
    .then(() =>
      p.publish({
        topic: "opportunities",
        key: payload.opportunityId,
        eventId: payload.eventId,
        tenantId: payload.tenantId,
        schemaVersion: "1.0",
        payload: envelope,
      }),
    )
    .catch(() => {});
}

export interface LeadMergedPayload {
  eventId: string;
  eventType: "lead.merged";
  tenantId: string;
  primaryId: string;
  mergedIntoId: string;
  fieldChoices: Record<string, string> | null;
  mergedBy: string | null;
  mergedAt: string;
}

export async function publishLeadMerged(payload: LeadMergedPayload): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "lead.merged",
    entityType: "lead",
    entityId: payload.primaryId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  p.connect()
    .then(() =>
      p.publish({
        topic: "leads",
        key: payload.primaryId,
        eventId: payload.eventId,
        tenantId: payload.tenantId,
        schemaVersion: "1.0",
        payload: envelope,
      }),
    )
    .catch(() => {});
}

export interface PresalesEngagementWonPayload {
  eventId: string;
  eventType: "presales.engagement_won";
  tenantId: string;
  engagementId: string;
  opportunityId: string;
  wonAt: string;
  accountName: string | null;
}

export async function publishEngagementWon(params: {
  tenantId: string;
  engagementId: string;
  opportunityId: string;
  accountName: string | null;
}): Promise<void> {
  const eventId = randomUUID();
  const payload: PresalesEngagementWonPayload = {
    eventId,
    eventType: "presales.engagement_won",
    tenantId: params.tenantId,
    engagementId: params.engagementId,
    opportunityId: params.opportunityId,
    wonAt: new Date().toISOString(),
    accountName: params.accountName,
  };

  try {
    const p = getProducer();
    await p.connect();
    await p.publish({
      topic: "opportunities",
      key: params.engagementId,
      eventId,
      tenantId: params.tenantId,
      schemaVersion: "1.0",
      payload,
    });
    logger.info(
      { eventId, engagementId: params.engagementId, opportunityId: params.opportunityId, tenantId: params.tenantId },
      "Published presales.engagement_won event",
    );
  } catch (err) {
    logger.error(
      { err, engagementId: params.engagementId, opportunityId: params.opportunityId },
      "Failed to publish presales.engagement_won event",
    );
  }
}

// ── Quotation events ──────────────────────────────────────────────────────────

export interface QuoteAcceptedPayload {
  eventId: string;
  eventType: "quote.accepted";
  id: string;
  tenantId: string;
  quoteId: string;
  quoteNumber: string;
  lineItems?: Array<{
    description: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
  }>;
  totalAmount?: string | number;
  currency: string;
  customerId: string | null;
  opportunityId: string | null;
  acceptedAt: string;
}

export async function publishQuoteAccepted(
  payload: QuoteAcceptedPayload,
): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "quote.accepted",
    entityType: "quotation",
    entityId: payload.quoteId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  p.connect()
    .then(() =>
      p.publish({
        topic: "quotes",
        key: `${payload.tenantId}:${payload.quoteId}`,
        eventId: payload.eventId,
        tenantId: payload.tenantId,
        schemaVersion: "1.0",
        payload: envelope,
      }),
    )
    .catch(() => {});
}

export interface QuoteExpiryEventPayload {
  eventId: string;
  tenantId: string;
  quoteId: string;
  quoteNumber: string;
  opportunityId: string | null;
  validUntil: string | null;
}

function publishQuoteLifecycleEvent(
  eventType: "quote.expired" | "quote.expiring",
  payload: QuoteExpiryEventPayload & { eventAt: string },
): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType,
    entityType: "quotation",
    entityId: payload.quoteId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  return p.connect()
    .then(() =>
      p.publish({
        topic: "quotes",
        key: `${payload.tenantId}:${payload.quoteId}`,
        eventId: payload.eventId,
        tenantId: payload.tenantId,
        schemaVersion: "1.0",
        payload: envelope,
      }),
    )
    .catch((err: unknown) => {
      logger.error({ err, quoteId: payload.quoteId, eventType }, `Failed to publish ${eventType}`);
    });
}

export function publishQuoteExpired(payload: QuoteExpiryEventPayload & { expiredAt: string }): Promise<void> {
  return publishQuoteLifecycleEvent("quote.expired", { ...payload, eventAt: payload.expiredAt });
}

export function publishQuoteExpiring(payload: QuoteExpiryEventPayload & { remindedAt: string }): Promise<void> {
  return publishQuoteLifecycleEvent("quote.expiring", { ...payload, eventAt: payload.remindedAt });
}

export async function publishLeadScoreThresholdCrossed(payload: {
  eventId: string;
  tenantId: string;
  leadId: string;
  score: number;
  qualificationThreshold: number;
  ownerId?: string;
}): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "lead.score_threshold_crossed",
    entityType: "lead",
    entityId: payload.leadId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  try {
    await p.connect();
    await p.publish({
      topic: "leads",
      key: payload.leadId,
      eventId: payload.eventId,
      tenantId: payload.tenantId,
      schemaVersion: "1.0",
      payload: envelope,
    });
  } catch (err) {
    logger.error({ err, leadId: payload.leadId }, "Failed to publish lead.score_threshold_crossed");
  }
}

export async function publishLeadScoreUpdated(payload: {
  eventId: string;
  tenantId: string;
  leadId: string;
  score: number;
  scoringModelId?: string;
  triggeredBy?: string;
}): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "lead.score_updated",
    entityType: "lead",
    entityId: payload.leadId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  try {
    await p.connect();
    const message = {
      topic: "leads",
      key: payload.leadId,
      eventId: payload.eventId,
      tenantId: payload.tenantId,
      schemaVersion: "1.0",
      payload: envelope,
    } as const;
    await p.publish(message);
    await p.publish({ ...message, topic: "lead.score.updated" });
  } catch (err) {
    logger.error({ err, leadId: payload.leadId }, "Failed to publish lead.score_updated");
  }
}

// ── Commerce events ───────────────────────────────────────────────────────────

export async function publishOrderConfirmed(payload: {
  eventId: string;
  tenantId: string;
  orderId: string;
  orderNumber: string;
  customerId?: string;
  lineItems: Array<{
    skuId?: string;
    description: string;
    quantity: number;
    unitPrice: string;
  }>;
  total: string;
  currency: string;
  confirmedAt: string;
}): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "order.confirmed",
    entityType: "order",
    entityId: payload.orderId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  try {
    await p.connect();
    await p.publish({
      topic: "orders",
      key: payload.orderId,
      eventId: payload.eventId,
      tenantId: payload.tenantId,
      schemaVersion: "1.0",
      payload: envelope,
    });
  } catch (err) {
    logger.error({ err, orderId: payload.orderId }, "Failed to publish order.confirmed");
  }
}

export interface OrderLifecyclePayload {
  eventId: string;
  eventType: "order.cancelled" | "order.status_changed" | "order.shipped";
  tenantId: string;
  orderId: string;
  orderNumber: string;
  customerId?: string;
  total: string;
  currency: string;
  fromStatus?: string;
  toStatus?: string;
  cancellationReason?: string;
  changedAt: string;
}

/**
 * Publish an order lifecycle event (cancelled / status_changed / shipped) on
 * the `orders` topic using the standard PlatformEvent envelope. Added for the
 * P3.6.1 order-cancel / status-transition side effects (previously silent).
 */
export async function publishOrderLifecycleEvent(payload: OrderLifecyclePayload): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: payload.eventType,
    entityType: "order",
    entityId: payload.orderId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  try {
    await p.connect();
    await p.publish({
      topic: "orders",
      key: payload.orderId,
      eventId: payload.eventId,
      tenantId: payload.tenantId,
      schemaVersion: "1.0",
      payload: envelope,
    });
  } catch (err) {
    logger.error({ err, orderId: payload.orderId, eventType: payload.eventType }, `Failed to publish ${payload.eventType}`);
  }
}

export function publishOrderCancelled(payload: Omit<OrderLifecyclePayload, "eventType">): Promise<void> {
  return publishOrderLifecycleEvent({ ...payload, eventType: "order.cancelled" });
}

export function publishOrderStatusChanged(payload: Omit<OrderLifecyclePayload, "eventType">): Promise<void> {
  return publishOrderLifecycleEvent({ ...payload, eventType: "order.status_changed" });
}

export function publishOrderShipped(payload: Omit<OrderLifecyclePayload, "eventType">): Promise<void> {
  return publishOrderLifecycleEvent({ ...payload, eventType: "order.shipped" });
}

export async function publishAccountCreated(payload: {
  tenantId: string;
  accountId: string;
  companyName: string;
  industry?: string | null;
  customerType?: string | null;
  ownerId?: string | null;
  createdById?: string | null;
}): Promise<void> {
  const eventId = randomUUID();
  const envelope: PlatformEvent = {
    eventId,
    tenantId: payload.tenantId,
    eventType: "account.created",
    entityType: "account",
    entityId: payload.accountId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  try {
    const p = getProducer();
    await p.connect();
    await p.publish({
      topic: "accounts",
      key: payload.accountId,
      eventId,
      tenantId: payload.tenantId,
      schemaVersion: "1.0",
      payload: envelope,
    });
  } catch (err) {
    logger.error({ err, accountId: payload.accountId }, "Failed to publish account.created");
  }
}

export async function publishInvoiceCreated(payload: {
  eventId: string;
  tenantId: string;
  commerceInvoiceId: string;
  accountId?: string;
  orderId?: string;
  total: string;
  currency: string;
  dueDate?: string;
}): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "commerce.invoice_created",
    entityType: "invoice",
    entityId: payload.commerceInvoiceId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  try {
    await p.connect();
    await p.publish({
      topic: "invoices",
      key: payload.commerceInvoiceId,
      eventId: payload.eventId,
      tenantId: payload.tenantId,
      schemaVersion: "1.0",
      payload: envelope,
    });
  } catch (err) {
    logger.error({ err, invoiceId: payload.commerceInvoiceId }, "Failed to publish commerce.invoice_created");
  }
}

export async function publishInvoicePaid(payload: {
  eventId: string;
  tenantId: string;
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  orderId?: string;
  customerId?: string;
  total: string;
  currency: string;
  paidAt: string;
}): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "invoice.paid",
    entityType: "invoice",
    entityId: payload.invoiceId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  try {
    await p.connect();
    await p.publish({
      topic: "invoices",
      key: payload.invoiceId,
      eventId: payload.eventId,
      tenantId: payload.tenantId,
      schemaVersion: "1.0",
      payload: envelope,
    });
  } catch (err) {
    logger.error({ err, invoiceId: payload.invoiceId }, "Failed to publish invoice.paid");
  }
}

// ── Contract events ───────────────────────────────────────────────────────────

export async function publishContractExpiring(payload: {
  eventId: string;
  tenantId: string;
  contractId: string;
  endDate: string;
  daysUntilExpiry: number;
  accountOwnerId?: string;
}): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "contract.expiring",
    entityType: "contract",
    entityId: payload.contractId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  try {
    await p.connect();
    await p.publish({
      topic: "contracts",
      key: payload.contractId,
      eventId: payload.eventId,
      tenantId: payload.tenantId,
      schemaVersion: "1.0",
      payload: envelope,
    });
  } catch (err) {
    logger.error({ err, contractId: payload.contractId }, "Failed to publish contract.expiring");
  }
}

// ── Marketing events ──────────────────────────────────────────────────────────
// campaign.engaged — emitted on email open/click ingestion (emailEvents.ts).
// Topic "campaigns" mirrors the consolidated producer pattern; the event is
// the workflow trigger source for campaign_engaged automation sequences.

export async function publishCampaignEngaged(payload: {
  tenantId: string;
  campaignId: string;
  campaignName: string;
  contactId: string;
  engagementType: "open" | "click";
  linkUrl?: string;
  engagedAt: string;
}): Promise<void> {
  const eventId = randomUUID();
  const envelope: PlatformEvent = {
    eventId,
    tenantId: payload.tenantId,
    eventType: "campaign.engaged",
    entityType: "campaign",
    entityId: payload.campaignId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  try {
    const p = getProducer();
    await p.connect();
    await p.publish({
      topic: "campaigns",
      key: payload.campaignId,
      eventId,
      tenantId: payload.tenantId,
      schemaVersion: "1.0",
      payload: envelope,
    });
  } catch (err) {
    logger.error({ err, campaignId: payload.campaignId }, "Failed to publish campaign.engaged");
  }
}

// ── Campaign lifecycle events ─────────────────────────────────────────────────
// campaign.status_changed — emitted on any campaign status transition
// (PATCH /campaigns/:id). campaign.launched — emitted when a campaign is
// launched (POST /campaigns/:id/launch). Both use the PlatformEvent envelope
// (eventVersion "1.0") on the "campaigns" topic.

export interface CampaignStatusChangedPayload {
  eventId: string;
  eventType: "campaign.status_changed";
  campaignId: string;
  tenantId: string;
  campaignName: string;
  fromStatus: string | null;
  toStatus: string;
  changedBy?: string | null;
  changedAt: string;
}

export async function publishCampaignStatusChanged(payload: CampaignStatusChangedPayload): Promise<void> {
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "campaign.status_changed",
    entityType: "campaign",
    entityId: payload.campaignId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  try {
    const p = getProducer();
    await p.connect();
    await p.publish({
      topic: "campaigns",
      key: payload.campaignId,
      eventId: payload.eventId,
      tenantId: payload.tenantId,
      schemaVersion: "1.0",
      payload: envelope,
    });
  } catch (err) {
    logger.error({ err, campaignId: payload.campaignId, toStatus: payload.toStatus }, "Failed to publish campaign.status_changed");
  }
}

export interface CampaignLaunchedPayload {
  eventId: string;
  eventType: "campaign.launched";
  campaignId: string;
  tenantId: string;
  campaignName: string;
  recipientsQueued: number;
  launchedBy?: string | null;
  launchedAt: string;
}

export interface ForecastFrozenPayload {
  eventId: string;
  eventType: "sales.forecast.frozen";
  forecastId: string;
  tenantId: string;
  period: string;
  frozenBy: string | null;
  frozenAt: string;
  totals: Record<string, unknown>;
}

export async function publishForecastFrozen(payload: ForecastFrozenPayload): Promise<void> {
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "sales.forecast.frozen",
    entityType: "sales_forecast",
    entityId: payload.forecastId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  try {
    const p = getProducer();
    await p.connect();
    await p.publish({
      topic: "opportunities",
      key: payload.forecastId,
      eventId: payload.eventId,
      tenantId: payload.tenantId,
      schemaVersion: "1.0",
      payload: envelope,
    });
  } catch (err) {
    logger.error({ err, forecastId: payload.forecastId, period: payload.period }, "Failed to publish sales.forecast.frozen");
  }
}

export interface ForecastApprovedPayload {
  eventId: string;
  eventType: "sales.forecast.approved" | "sales.forecast.rejected";
  forecastId: string;
  tenantId: string;
  period: string;
  decidedBy: string | null;
  decidedAt: string;
  reason?: string | null;
}

export async function publishForecastApproved(payload: ForecastApprovedPayload): Promise<void> {
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: payload.eventType,
    entityType: "sales_forecast",
    entityId: payload.forecastId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  try {
    const p = getProducer();
    await p.connect();
    await p.publish({
      topic: "opportunities",
      key: payload.forecastId,
      eventId: payload.eventId,
      tenantId: payload.tenantId,
      schemaVersion: "1.0",
      payload: envelope,
    });
  } catch (err) {
    logger.error({ err, forecastId: payload.forecastId, period: payload.period, eventType: payload.eventType }, `Failed to publish ${payload.eventType}`);
  }
}

export async function publishCampaignLaunched(payload: CampaignLaunchedPayload): Promise<void> {
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "campaign.launched",
    entityType: "campaign",
    entityId: payload.campaignId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "sales-svc",
    eventVersion: "1.0",
  };
  try {
    const p = getProducer();
    await p.connect();
    await p.publish({
      topic: "campaigns",
      key: payload.campaignId,
      eventId: payload.eventId,
      tenantId: payload.tenantId,
      schemaVersion: "1.0",
      payload: envelope,
    });
  } catch (err) {
    logger.error({ err, campaignId: payload.campaignId, recipientsQueued: payload.recipientsQueued }, "Failed to publish campaign.launched");
  }
}
