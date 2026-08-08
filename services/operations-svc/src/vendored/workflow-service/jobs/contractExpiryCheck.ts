/**
 * Task 2.7.1 — Scheduled check for contracts expiring within 30 days.
 * Calls commerce-service internal endpoint, then triggers contract_renewal_due
 * workflows via the workflow-service /internal/trigger endpoint.
 */
import pino from "pino";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

const logger = pino({ base: { service: "workflow-service" } });

interface ExpiringContract {
  contractId: string;
  tenantId: string;
  endDate: string;
  daysUntilExpiry: number;
  customerId?: string;
}

export async function checkContractExpiry(): Promise<void> {
  const commerceUrl = process.env["COMMERCE_SERVICE_URL"] ?? "http://localhost:3003";
  const selfUrl = `http://localhost:${process.env["PORT"] ?? "3007"}/api/workflows`;

  try {
    const resp = await fetch(`${commerceUrl}/api/commerce/contracts/internal/expiring?days=30`, { headers: internalAuthHeaders() });
    if (!resp.ok) {
      logger.warn({ status: resp.status }, "[contract-expiry] Failed to fetch expiring contracts");
      return;
    }

    const contracts = (await resp.json()) as ExpiringContract[];
    logger.info({ count: contracts.length }, "[contract-expiry] Contracts expiring within 30 days");

    for (const contract of contracts) {
      try {
        // Trigger contract_renewal_due workflow for this tenant
        await fetch(`${selfUrl}/internal/trigger`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...internalAuthHeaders() },
          body: JSON.stringify({
            tenantId: contract.tenantId,
            eventType: "contract_renewal_due",
            payload: {
              contractId: contract.contractId,
              daysUntilExpiry: contract.daysUntilExpiry,
              endDate: contract.endDate,
            },
          }),
        });
      } catch (err) {
        logger.warn({ err, contractId: contract.contractId }, "[contract-expiry] Failed to trigger workflow");
      }
    }
  } catch (err) {
    logger.error({ err }, "[contract-expiry] Contract expiry check failed");
  }
}
