import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const FINANCE_URL = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";

// Default currency pairs to refresh per tenant (can be extended via config)
const DEFAULT_CURRENCY_PAIRS: { base: string; targets: string[] }[] = [
  { base: "USD", targets: ["EUR", "GBP", "JPY", "CAD", "AUD"] },
];

export async function exchangeRateRefreshWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running exchange rate refresh");

  const results = await Promise.allSettled(
    tenantIds.map(async (tenantId) => {
      for (const pair of DEFAULT_CURRENCY_PAIRS) {
        // 7.6.2: Idempotency check — skip if rate for today already exists
        const today = new Date().toISOString().slice(0, 10);
        const existing = await serviceCall(
          `${FINANCE_URL}/api/finance/exchange-rates?fromCurrency=${pair.base}&toCurrency=${pair.targets[0]}`,
          "GET",
          undefined,
          { "x-tenant-id": tenantId }
        ) as { data?: { effectiveDate: string }[] } | null;

        const alreadyFetched = existing?.data?.some(
          (r) => r.effectiveDate?.startsWith(today)
        );

        if (alreadyFetched) {
          logger.info({ tenantId, base: pair.base, today }, "Exchange rate already fetched today — skipping");
          continue;
        }

        // 7.6.1: Call POST /exchange-rates/fetch per tenant currency pair
        await serviceCall(
          `${FINANCE_URL}/api/finance/exchange-rates/fetch`,
          "POST",
          { baseCurrency: pair.base, targetCurrencies: pair.targets },
          { "x-tenant-id": tenantId }
        );
      }
    })
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    throw new Error(`Exchange rate refresh failed for ${failed.length}/${tenantIds.length} tenants`);
  }
}
