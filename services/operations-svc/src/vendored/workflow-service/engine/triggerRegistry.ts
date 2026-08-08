import crypto from "crypto";

export type TriggerType =
  | "record_created"
  | "record_updated"
  | "sla_breach"
  | "status_changed"
  | "webhook"
  | "ticket_created"
  | "form_submitted"              // marketing form submission
  | "lead_score_threshold"        // score crosses a defined value
  | "campaign_engaged"            // contact opens/clicks a campaign email
  | "deal_stage_changed"          // opportunity moves to a new stage
  | "quote_viewed"                // customer opens quote link
  | "goods_receipt_created"       // goods receipt recorded against a PO
  | "purchase_request_submitted"  // purchase request submitted for approval
  | "purchase_order_approved"     // purchase order approved by manager
  | "opportunity_closed_won";     // deal closed won in the sales pipeline

export interface TriggerFilter {
  field: string;
  operator: "eq" | "neq" | "gt" | "lt" | "contains";
  value: unknown;
}

export interface TriggerConfig {
  type: TriggerType;
  resourceType?: string;
  filters?: TriggerFilter[];
  webhookSecret?: string;
}

// ── Payload interfaces for new trigger types ──────────────────────────────────

/** Payload emitted when a marketing form is submitted. */
export interface FormSubmittedPayload {
  formId: string;
  formName: string;
  contactId?: string;
  leadId?: string;
  submittedAt: string; // ISO-8601
  fields: Record<string, unknown>;
}

/** Config for a lead_score_threshold trigger — fires when a lead's score crosses the threshold. */
export interface LeadScoreThresholdConfig {
  /** Minimum score value that must be reached to fire the trigger. */
  threshold: number;
  /** Optional scoring model ID to scope the check. */
  modelId?: string;
}

/** Payload emitted when a contact engages with a campaign (open or click). */
export interface CampaignEngagedPayload {
  campaignId: string;
  campaignName: string;
  contactId: string;
  engagementType: "open" | "click";
  linkUrl?: string;
  engagedAt: string; // ISO-8601
}

/** Payload emitted when an opportunity moves to a new pipeline stage. */
export interface DealStageChangedPayload {
  opportunityId: string;
  opportunityName: string;
  previousStage: string;
  newStage: string;
  changedBy: string;
  changedAt: string; // ISO-8601
}

/** Payload emitted when a customer opens a quote link. */
export interface QuoteViewedPayload {
  quoteId: string;
  quoteNumber: string;
  contactId?: string;
  viewedAt: string; // ISO-8601
  ipAddress?: string;
  userAgent?: string;
}

/** Payload emitted when a goods receipt is recorded against a purchase order. */
export interface GoodsReceiptCreatedPayload {
  goodsReceiptId: string;
  purchaseOrderId: string;
  supplierId: string;
  warehouseId: string;
  receivedAt: string; // ISO-8601
  lineItems: Array<{ productId: string; quantity: number; unitCost: number }>;
}

/** Payload emitted when a purchase request is submitted for approval. */
export interface PurchaseRequestSubmittedPayload {
  purchaseRequestId: string;
  requestedBy: string;
  departmentId: string;
  submittedAt: string; // ISO-8601
  lineItems: Array<{ productId: string; quantity: number; estimatedUnitCost: number }>;
}

/** Payload emitted when a purchase order is approved by a manager. */
export interface PurchaseOrderApprovedPayload {
  purchaseOrderId: string;
  approvedBy: string;
  supplierId: string;
  approvedAt: string; // ISO-8601
  totalAmount: number;
  currency: string;
}

/** Payload emitted when an opportunity is marked closed-won in the sales pipeline. */
export interface OpportunityClosedWonPayload {
  opportunityId: string;
  opportunityName: string;
  accountId: string;
  ownerId: string;
  closedAt: string; // ISO-8601
  amount: number;
  currency: string;
}

export interface WorkflowRegistration {
  workflowId: string;
  tenantId: string;
  triggerConfig: TriggerConfig;
  conditions: { field: string; operator: string; value: unknown; logicalOp?: string }[];
  actions: { type: string; name: string; config: unknown; executionMode?: string }[];
  versionNumber: number;
}

export type EventHandler = (payload: Record<string, unknown>) => Promise<void>;

/** Key: `${tenantId}:${triggerType}:${resourceType}` */
type ListenerKey = string;

interface ListenerEntry {
  workflowId: string;
  registration: WorkflowRegistration;
  handler: EventHandler;
}

function makeKey(tenantId: string, triggerType: string, resourceType?: string): ListenerKey {
  return `${tenantId}:${triggerType}:${resourceType ?? "*"}`;
}

function evaluateFilter(filter: TriggerFilter, payload: Record<string, unknown>): boolean {
  const actual = payload[filter.field];
  switch (filter.operator) {
    case "eq":
      return actual === filter.value;
    case "neq":
      return actual !== filter.value;
    case "gt":
      return typeof actual === "number" && typeof filter.value === "number" && actual > filter.value;
    case "lt":
      return typeof actual === "number" && typeof filter.value === "number" && actual < filter.value;
    case "contains":
      return typeof actual === "string" && typeof filter.value === "string" && actual.includes(filter.value);
    default:
      return true;
  }
}

function filtersMatch(filters: TriggerFilter[] | undefined, payload: Record<string, unknown>): boolean {
  if (!filters || filters.length === 0) return true;
  return filters.every((f) => evaluateFilter(f, payload));
}

/**
 * In-process trigger listener registry.
 * Workflows register listeners keyed by (tenantId, triggerType, resourceType).
 * Platform services emit events via dispatchEvent(); the registry evaluates
 * matching workflows and invokes their handlers.
 */
class TriggerRegistry {
  private listeners = new Map<ListenerKey, Map<string, ListenerEntry>>();

  /**
   * Register a workflow's trigger listener.
   * Called when a workflow is activated.
   */
  register(registration: WorkflowRegistration, handler: EventHandler): void {
    const { workflowId, tenantId, triggerConfig } = registration;
    const key = makeKey(tenantId, triggerConfig.type, triggerConfig.resourceType);

    if (!this.listeners.has(key)) {
      this.listeners.set(key, new Map());
    }
    this.listeners.get(key)!.set(workflowId, { workflowId, registration, handler });
  }

  /**
   * Deregister all listeners for a workflow.
   * Called when a workflow is deactivated. Completes synchronously (in-process).
   */
  deregister(tenantId: string, workflowId: string): void {
    for (const [, entries] of this.listeners) {
      entries.delete(workflowId);
    }
    // Clean up empty maps
    for (const [key, entries] of this.listeners) {
      if (entries.size === 0) this.listeners.delete(key);
    }
  }

  /**
   * Dispatch a platform event to all matching registered listeners.
   * Filters are evaluated before invoking each handler.
   */
  async dispatchEvent(
    tenantId: string,
    triggerType: TriggerType,
    resourceType: string | undefined,
    payload: Record<string, unknown>
  ): Promise<{ workflowId: string; outcome: "triggered" | "filtered" | "error"; error?: string }[]> {
    const results: { workflowId: string; outcome: "triggered" | "filtered" | "error"; error?: string }[] = [];

    // Match specific resourceType and wildcard
    const keys = [
      makeKey(tenantId, triggerType, resourceType),
      makeKey(tenantId, triggerType, undefined),
    ];

    const seen = new Set<string>();

    for (const key of keys) {
      const entries = this.listeners.get(key);
      if (!entries) continue;

      for (const [workflowId, entry] of entries) {
        if (seen.has(workflowId)) continue;
        seen.add(workflowId);

        const { registration, handler } = entry;
        if (!filtersMatch(registration.triggerConfig.filters, payload)) {
          results.push({ workflowId, outcome: "filtered" });
          continue;
        }

        try {
          await handler(payload);
          results.push({ workflowId, outcome: "triggered" });
        } catch (err) {
          results.push({
            workflowId,
            outcome: "error",
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    return results;
  }

  /**
   * Validate an HMAC-SHA256 webhook signature.
   * Returns true if the signature matches; false otherwise.
   * Used for webhook trigger type authentication.
   */
  validateWebhookSignature(secret: string, rawBody: string, signatureHeader: string): boolean {
    const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
    const provided = signatureHeader.replace(/^sha256=/, "");
    try {
      return crypto.timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(provided, "hex"));
    } catch {
      return false;
    }
  }

  /** Return all registered workflow IDs for a given tenant (for diagnostics). */
  listRegistered(tenantId: string): string[] {
    const ids = new Set<string>();
    for (const [key, entries] of this.listeners) {
      if (key.startsWith(`${tenantId}:`)) {
        for (const id of entries.keys()) ids.add(id);
      }
    }
    return [...ids];
  }
}

// Singleton shared across the process
export const triggerRegistry = new TriggerRegistry();
