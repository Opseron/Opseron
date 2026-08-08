import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const CRM_URL = process.env["CRM_SERVICE_URL"] ?? "http://localhost:3003";
const PROCUREMENT_URL = process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015";
const COPILOT_URL = process.env["COPILOT_SERVICE_URL"] ?? "http://localhost:3009";

// Expiry: insight cards expire after 24 hours
function expiresAt(): string {
  const d = new Date();
  d.setHours(d.getHours() + 24);
  return d.toISOString();
}

interface ProductRecord {
  id: string;
  name?: string;
  currentStock?: number;
  reorderThreshold?: number;
  dailyConsumptionRate?: number;
}

export async function aiRecommendationRefreshWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running AI recommendation refresh");

  const results = await Promise.allSettled(
    tenantIds.map(async (tenantId) => {
      // 1. Refresh CRM AI recommendations (existing behaviour)
      await serviceCall(
        `${CRM_URL}/api/crm/internal/opportunities/refresh-ai-recommendations`,
        "POST",
        { tenantId },
      ).catch((err) => logger.warn({ err, tenantId }, "CRM AI refresh failed — continuing"));

      // 2. Account health scoring: /api/crm/internal/customers/overdue-balances
      // does not exist in sales-svc internal.ts. The equivalent existing
      // endpoint /accounts/recompute-health triggers the health-scoring pass
      // but returns only {processed, message} — no per-customer balance data —
      // so per-customer risky_client insights cannot be computed and are
      // skipped with a logged warning.
      try {
        const healthResult = await serviceCall(
          `${CRM_URL}/api/crm/internal/accounts/recompute-health`,
          "POST",
          { tenantId },
        ) as { processed?: number; message?: string } | null;

        if (!healthResult || typeof healthResult.processed !== "number") {
          logger.warn({ tenantId }, "Account health recompute returned no result — risky-client insights skipped");
        } else {
          logger.info({ tenantId, processed: healthResult.processed }, "Account health recompute triggered");
        }
      } catch (err) {
        logger.warn({ err, tenantId }, "Account health recompute failed — risky-client insights skipped");
      }

      // 3. Stock forecast alerts: products projected to fall below reorder threshold within 14 days
      try {
        const productsData = await serviceCall(
          `${PROCUREMENT_URL}/api/procurement/internal/inventory/forecast?tenantId=${tenantId}&days=14`,
          "GET",
        ) as { products?: ProductRecord[] } | null;

        const products: ProductRecord[] = productsData?.products ?? [];
        const stockAlerts = products.filter((p) => {
          const dailyRate = p.dailyConsumptionRate ?? 0;
          const projectedStock = (p.currentStock ?? 0) - dailyRate * 14;
          return projectedStock < (p.reorderThreshold ?? 0);
        });

        for (const product of stockAlerts) {
          const projectedStock = (product.currentStock ?? 0) - (product.dailyConsumptionRate ?? 0) * 14;
          await serviceCall(`${COPILOT_URL}/internal/insights/upsert`, "POST", {
            tenantId,
            insightType: "stock_forecast",
            entityType: "product",
            entityId: product.id,
            title: `Stock Alert: ${product.name ?? product.id}`,
            body: `Projected stock (${Math.max(0, Math.round(projectedStock))} units) will fall below reorder threshold (${product.reorderThreshold ?? 0} units) within 14 days.`,
            severity: "warning",
            score: Math.max(0, Math.min(1, 1 - projectedStock / Math.max(1, product.reorderThreshold ?? 1))),
            expiresAt: expiresAt(),
          });
        }
      } catch (err) {
        logger.warn({ err, tenantId }, "Stock forecast insight generation failed");
      }

      // 4. Stalled deals: /api/crm/internal/opportunities/stalled does not
      // exist in sales-svc internal.ts and no internal endpoint exposes
      // per-opportunity stage-age data, so deal_probability insights are
      // skipped with a logged warning (safe disable).
      logger.warn({ tenantId }, "Stalled-deal insights skipped: no /internal/opportunities/stalled endpoint");
    }),
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    throw new Error(`AI recommendation refresh failed for ${failed.length}/${tenantIds.length} tenants`);
  }
}
