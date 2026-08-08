import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const FINANCE_URL = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";

export async function cashFlowForecastWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running cash flow forecast");

  const results = await Promise.allSettled(
    tenantIds.map(async (tenantId) => {
      // 7.1.1: Fetch 52 weeks of transactions
      const history = await serviceCall(
        `${FINANCE_URL}/api/finance/internal/transactions/weekly-summary?tenantId=${tenantId}&weeks=52`,
        "GET"
      );
      // 7.1.2: Call AI model for 13-week rolling forecast
      const forecast = await serviceCall(
        `${FINANCE_URL}/api/finance/internal/ai/cash-flow-forecast`,
        "POST",
        { tenantId, history }
      );
      // 7.1.3: Persist forecast results
      await serviceCall(
        `${FINANCE_URL}/api/finance/internal/cash-flow-forecasts`,
        "POST",
        { tenantId, forecast }
      );
    })
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    throw new Error(`Cash flow forecast failed for ${failed.length}/${tenantIds.length} tenants`);
  }
}
