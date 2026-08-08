import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const FINANCE_URL = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";
const COPILOT_URL = process.env["COPILOT_SERVICE_URL"] ?? "http://localhost:3009";

interface JournalEntry {
  id: string;
  description?: string;
  amount?: number;
  accountId?: string;
  createdAt?: string;
}

interface AnomalyResult {
  entryId: string;
  anomalyType?: string;
  severity?: string;
  score: number;
  description?: string;
  requiresReview?: boolean;
}

export async function anomalyDetectionWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running anomaly detection");

  const results = await Promise.allSettled(
    tenantIds.map(async (tenantId) => {
      // Fetch journal entries from last 24 hours
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      let entries: JournalEntry[];
      try {
        const entriesData = await serviceCall(
          `${FINANCE_URL}/api/finance/internal/journal-entries/recent?tenantId=${tenantId}&since=${since}`,
          "GET"
        ) as { entries?: JournalEntry[] } | JournalEntry[] | null;
        entries = Array.isArray(entriesData) ? entriesData : (entriesData?.entries ?? []);
      } catch (err) {
        logger.warn({ err, tenantId }, "Failed to fetch journal entries for anomaly detection");
        return;
      }

      if (entries.length === 0) return;

      // Score entries via Copilot Service using the anomaly_detection skill
      const prompt = `You are a financial anomaly detection AI using the anomaly_detection skill.

Analyze these journal entries and identify anomalies. Return ONLY valid JSON:
{
  "anomalies": [
    {
      "entryId": "string",
      "anomalyType": "amount_spike | unusual_account | duplicate | timing | round_number",
      "severity": "critical | high | medium | low",
      "score": 0.0,
      "description": "string",
      "requiresReview": true
    }
  ],
  "summary": { "totalAnalyzed": 0, "anomaliesFound": 0, "criticalCount": 0, "highCount": 0 }
}

Journal entries to analyze:
${JSON.stringify(entries.slice(0, 50), null, 2)}

Only flag entries with anomaly score > 0.4. Respond with ONLY the JSON object.`;

      let anomalies: AnomalyResult[] = [];
      try {
        const aiRes = await fetch(`${COPILOT_URL}/copilot/chat`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-tenant-id": tenantId,
            "x-user-id": "system",
          },
          body: JSON.stringify({
            messages: [{ role: "user", content: prompt }],
            sessionId: `anomaly-detection-${tenantId}-${Date.now()}`,
          }),
        });

        if (aiRes.ok) {
          const rawText = await aiRes.text();
          const lines = rawText.split("\n").filter(l => l.startsWith("data: "));
          let fullText = "";
          for (const line of lines) {
            try {
              const data = JSON.parse(line.slice(6)) as { type?: string; content?: string; text?: string };
              if (data.type === "text" || data.type === "content") {
                fullText += data.content ?? data.text ?? "";
              }
            } catch { /* skip */ }
          }
          const cleaned = fullText.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "").trim();
          const parsed = JSON.parse(cleaned) as { anomalies?: AnomalyResult[] };
          anomalies = parsed.anomalies ?? [];
        }
      } catch (err) {
        logger.warn({ err, tenantId }, "Copilot AI anomaly scoring failed — using rule-based fallback");
        // Rule-based fallback: flag round numbers and high amounts
        anomalies = entries
          .filter(e => {
            const amount = e.amount ?? 0;
            return amount > 10000 || (amount > 0 && amount % 1000 === 0);
          })
          .map(e => ({
            entryId: e.id,
            anomalyType: "round_number",
            severity: "low",
            score: 0.5,
            description: `Entry amount ${e.amount} flagged for review`,
            requiresReview: true,
          }));
      }

      // Create alert records for anomalies with score > 0.8
      const criticalAnomalies = anomalies.filter(a => a.score > 0.8);
      if (criticalAnomalies.length > 0) {
        await serviceCall(
          `${FINANCE_URL}/api/finance/internal/anomaly-alerts`,
          "POST",
          { tenantId, anomalies: criticalAnomalies }
        ).catch(err => logger.warn({ err, tenantId }, "Failed to create anomaly alerts"));
      }

      logger.info({ tenantId, total: entries.length, anomalies: anomalies.length, critical: criticalAnomalies.length }, "Anomaly detection complete");
    })
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    throw new Error(`Anomaly detection failed for ${failed.length}/${tenantIds.length} tenants`);
  }
}
