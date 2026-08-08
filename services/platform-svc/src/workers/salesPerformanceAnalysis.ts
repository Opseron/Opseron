import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const LEAD_URL = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";
const REPORTS_URL = process.env["REPORTS_SERVICE_URL"] ?? "http://localhost:3009";

export async function salesPerformanceAnalysisWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running sales performance analysis");

  const results = await Promise.allSettled(
    tenantIds.map(async (tenantId) => {
      // 7.5.1: Fetch pipeline activity per sales rep for current week
      const weekStart = getWeekStart();
      const activity = await serviceCall(
        `${LEAD_URL}/api/leads/internal/pipeline/weekly-activity?tenantId=${tenantId}&since=${weekStart}`,
        "GET"
      );
      // 7.5.2: Generate AI analysis of win rate and deal velocity
      const analysis = await serviceCall(
        `${LEAD_URL}/api/leads/internal/ai/sales-performance-analysis`,
        "POST",
        { tenantId, activity }
      );
      // 7.5.3: Persist analysis to reports-service
      await serviceCall(
        `${REPORTS_URL}/api/reports/internal/ai-analysis`,
        "POST",
        { tenantId, jobName: "sales-performance-analysis", analysis }
      );
    })
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    throw new Error(`Sales performance analysis failed for ${failed.length}/${tenantIds.length} tenants`);
  }
}

function getWeekStart(): string {
  const now = new Date();
  const day = now.getDay(); // 0=Sun, 1=Mon, ...
  const diff = now.getDate() - day + (day === 0 ? -6 : 1); // Monday
  const monday = new Date(now.setDate(diff));
  monday.setHours(0, 0, 0, 0);
  return monday.toISOString();
}
