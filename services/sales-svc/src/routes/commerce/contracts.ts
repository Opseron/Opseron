import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, or, isNull, lte, gte, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../../db.js";
import {
  commerceContractsTable,
  commerceBillingSchedulesTable,
  commerceInvoicesTable,
} from "../../schema/index.js";
import { emitWorkflowEvent, publishPlatformEvent, emitAuditEvent } from "@Opseron/shared/createService.js";
import { publishContractExpiring } from "../../kafka/contractProducer.js";
import pino from "pino";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { checkOptimisticLock, buildConflictResponse } from "@Opseron/shared/optimisticLock.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

export const contractsRouter = Router();

const logger = pino({ base: { service: "commerce-service" } });

const createContractSchema = z.object({
  customerId: z.string().uuid().optional(),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  value: z.string().regex(/^\d+(\.\d{1,2})?$/),
  paymentTerms: z.string().optional(),
  billingFrequency: z.enum(["monthly", "quarterly", "annual"]).optional(),
  renewalNoticeDays: z.number().int().positive().default(30),
});

const renewContractSchema = z.object({
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  value: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
});

// GET /contracts
contractsRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const branchId = req.headers["x-branch-id"];
  const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
  const conditions = [eq(commerceContractsTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (branchIdStr) conditions.push(or(eq(commerceContractsTable.branchId, branchIdStr), isNull(commerceContractsTable.branchId)));

  const contracts = await db
    .select()
    .from(commerceContractsTable)
    .where(and(...conditions));

  return res.json(contracts);
});

// POST /contracts
contractsRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createContractSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const branchId = req.headers["x-branch-id"] as string | undefined;

  const [contract] = await db
    .insert(commerceContractsTable)
    .values({
      ...parsed.data,
      tenantId,
      branchId: branchId ?? null,
      startDate: new Date(parsed.data.startDate),
      endDate: new Date(parsed.data.endDate),
    })
    .returning();

  // If billingFrequency provided, create initial billing schedule
  if (parsed.data.billingFrequency && contract) {
    await db.insert(commerceBillingSchedulesTable).values({
      tenantId,
      contractId: contract.id,
      frequency: parsed.data.billingFrequency,
      nextBillingDate: new Date(parsed.data.startDate),
    });
  }

  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "commerce_contract", contract!.id, "commerce-service", "success", { value: contract!.value, startDate: contract!.startDate, endDate: contract!.endDate });

  return res.status(201).json(contract);
});

// POST /contracts/:id/renew
contractsRouter.post("/:id/renew", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = renewContractSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [predecessor] = await db
    .select()
    .from(commerceContractsTable)
    .where(
      and(
        eq(commerceContractsTable.id, String(req.params["id"] ?? "")),
        eq(commerceContractsTable.tenantId, tenantId),
      ),
    );

  if (!predecessor) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (predecessor.status === "renewed") {
    return errorResponse(res, 422, "ERROR_422", "Contract has already been renewed");
  }

  // Create new contract linked to predecessor
  const [newContract] = await db
    .insert(commerceContractsTable)
    .values({
      tenantId,
      customerId: predecessor.customerId,
      branchId: predecessor.branchId,
      predecessorContractId: predecessor.id,
      startDate: new Date(parsed.data.startDate),
      endDate: new Date(parsed.data.endDate),
      value: parsed.data.value ?? predecessor.value,
      paymentTerms: predecessor.paymentTerms,
      billingFrequency: predecessor.billingFrequency,
      renewalNoticeDays: predecessor.renewalNoticeDays,
      status: "active",
    })
    .returning();

  // Update predecessor status to renewed
  await db
    .update(commerceContractsTable)
    .set({ status: "renewed", updatedAt: new Date() })
    .where(eq(commerceContractsTable.id, predecessor.id));

  return res.status(201).json(newContract);
});

// PATCH /contracts/:id — partial update with optimistic lock check
contractsRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const patchSchema = z.object({
    status: z.enum(["draft", "active", "expired", "terminated", "renewed"]).optional(),
    value: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
    paymentTerms: z.string().optional(),
    billingFrequency: z.enum(["monthly", "quarterly", "annual"]).optional(),
    renewalNoticeDays: z.number().int().positive().optional(),
    endDate: z.string().datetime().optional(),
  });

  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [current] = await db
    .select()
    .from(commerceContractsTable)
    .where(and(eq(commerceContractsTable.id, String(req.params["id"] ?? "")), eq(commerceContractsTable.tenantId, tenantId)));

  if (!current) return errorResponse(res, 404, "NOT_FOUND", "Contract not found");

  // Optimistic lock check
  const submittedUpdatedAt = (req.body as Record<string, unknown>)["updatedAt"] as string | undefined;
  if (submittedUpdatedAt) {
    const lockResult = checkOptimisticLock(current as unknown as Record<string, unknown>, submittedUpdatedAt);
    if (lockResult.isConflict) {
      return res.status(409).json(buildConflictResponse(lockResult, parsed.data as Record<string, unknown>));
    }
  }

  const updates: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
  if (parsed.data.endDate) updates["endDate"] = new Date(parsed.data.endDate);

  const [updated] = await db
    .update(commerceContractsTable)
    .set(updates)
    .where(and(eq(commerceContractsTable.id, String(req.params["id"] ?? "")), eq(commerceContractsTable.tenantId, tenantId)))
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "Contract not found");

  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "commerce_contract", updated.id, "commerce-service", "success", { status: updated.status });

  return res.json(updated);
});

/**
 * GET /contracts/internal/expiring?days=30
 * Internal endpoint: returns contracts expiring within `days` days across all tenants.
 * Used by workflow-service scheduled job to trigger contract_renewal_due workflows.
 */
contractsRouter.get("/internal/expiring", async (req: Request, res: Response) => {
  const days = parseInt(String(req.query["days"] ?? "30"), 10);
  const now = new Date();

  try {
    const contracts = await db
      .select()
      .from(commerceContractsTable)
      .where(
        and(
          eq(commerceContractsTable.status, "active"),
          lte(
            commerceContractsTable.endDate,
            sql`now() + (${days} * interval '1 day')`,
          ),
          gte(commerceContractsTable.endDate, sql`now()`),
        ),
      );

    return res.json(
      contracts.map((c) => ({
        contractId: c.id,
        tenantId: c.tenantId,
        endDate: c.endDate,
        daysUntilExpiry: Math.ceil(
          (new Date(c.endDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
        ),
        customerId: c.customerId,
      })),
    );
  } catch (err) {
    logger.error({ err }, "Failed to fetch expiring contracts");
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/**
 * POST /internal/contracts/check-renewals
 * Called by job-service contractRenewalWorker (daily at 06:00 UTC) to trigger
 * contract renewal checks for a specific tenant (REQ-BE-10 / task 36.3).
 */
contractsRouter.post("/internal/contracts/check-renewals", async (req: Request, res: Response) => {
  const tenantId = (req.headers["x-tenant-id"] as string | undefined) ?? (req.body?.tenantId as string | undefined);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenantId");

  try {
    await checkContractRenewals(tenantId);
    return res.json({ ok: true, tenantId });
  } catch (err) {
    logger.error({ err, tenantId }, "Contract renewal check failed");
    return errorResponse(res, 500, "INTERNAL_ERROR", "Contract renewal check failed");
  }
});

/**
 * POST /internal/billing-schedules/process
 * Called by job-service billingScheduleWorker (hourly) to process due billing
 * schedules and auto-generate invoices for a specific tenant (REQ-BE-10 / task 36.4).
 */
contractsRouter.post("/internal/billing-schedules/process", async (req: Request, res: Response) => {
  const tenantId = (req.headers["x-tenant-id"] as string | undefined) ?? (req.body?.tenantId as string | undefined);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenantId");

  try {
    await processBillingSchedules(tenantId);
    return res.json({ ok: true, tenantId });
  } catch (err) {
    logger.error({ err, tenantId }, "Billing schedule processing failed");
    return errorResponse(res, 500, "INTERNAL_ERROR", "Billing schedule processing failed");
  }
});

/**
 * Background job: check contracts within renewal notice period and emit renewal_due events.
 * Accepts an optional tenantId to scope the check to a single tenant (called by job-service).
 * When tenantId is omitted, checks all tenants (legacy behaviour — no longer used).
 */
export async function checkContractRenewals(tenantId?: string): Promise<void> {
  const notificationUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";

  try {
    const now = new Date();
    // Build query conditions
    const conditions = [
      eq(commerceContractsTable.status, "active"),
      lte(
        commerceContractsTable.endDate,
        sql`now() + (${commerceContractsTable.renewalNoticeDays} * interval '1 day')`,
      ),
      gte(commerceContractsTable.endDate, sql`now()`),
    ] as Parameters<typeof and>;

    if (tenantId) {
      conditions.push(eq(commerceContractsTable.tenantId, tenantId));
    }

    // Find active contracts whose endDate is within the next renewalNoticeDays
    const contracts = await db
      .select()
      .from(commerceContractsTable)
      .where(and(...conditions));

    for (const contract of contracts) {
      try {
        await fetch(`${notificationUrl}/api/notifications/emit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tenantId: contract.tenantId,
            event: "renewal_due",
            payload: { contractId: contract.id, endDate: contract.endDate },
          }),
        });
      } catch (err) {
        logger.warn({ err, contractId: contract.id }, "Failed to emit renewal_due event");
      }

      const daysUntilExpiry = Math.ceil(
        (new Date(contract.endDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
      );
      emitWorkflowEvent(contract.tenantId, "contract_renewal_due", {
        contractId: contract.id,
        daysUntilExpiry,
      }).catch((err) =>
        logger.warn({ err, contractId: contract.id }, "Failed to emit contract_renewal_due workflow event"),
      );
      publishPlatformEvent(contract.tenantId, "contract_renewal_due", "contract", contract.id, { daysUntilExpiry }, "commerce-service").catch(() => {});

      // Publish contract.expiring to Kafka contracts topic for notification-service consumer
      publishContractExpiring({
        eventId: randomUUID(),
        tenantId: contract.tenantId,
        contractId: contract.id,
        endDate: contract.endDate.toISOString(),
        daysUntilExpiry,
        accountOwnerId: contract.customerId ?? undefined,
      }).catch(() => {});
    }
  } catch (err) {
    logger.error({ err }, "Contract renewal check failed");
  }
}

/**
 * Background job: process due billing schedules and auto-generate invoices.
 * Accepts an optional tenantId to scope the run to a single tenant (called by job-service).
 */
export async function processBillingSchedules(tenantId?: string): Promise<void> {
  const financeUrl = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";

  try {
    const now = new Date();
    const conditions = [
      eq(commerceBillingSchedulesTable.isActive, true),
      lte(commerceBillingSchedulesTable.nextBillingDate, now),
    ] as Parameters<typeof and>;

    if (tenantId) {
      conditions.push(eq(commerceBillingSchedulesTable.tenantId, tenantId));
    }

    const dueSchedules = await db
      .select()
      .from(commerceBillingSchedulesTable)
      .where(and(...conditions));

    for (const schedule of dueSchedules) {
      // Fetch contract for value/currency
      const [contract] = await db
        .select()
        .from(commerceContractsTable)
        .where(eq(commerceContractsTable.id, schedule.contractId));

      if (!contract || contract.status !== "active") continue;

      const invoiceNumber = `INV-${contract.tenantId.slice(0, 4).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;

      const [invoice] = await db
        .insert(commerceInvoicesTable)
        .values({
          tenantId: contract.tenantId,
          contractId: contract.id,
          invoiceNumber,
          invoiceDate: now,
          currency: "USD",
          total: contract.value,
          outstandingBalance: contract.value,
          status: "issued",
        })
        .returning();

      // Emit invoice_created to finance-service
      try {
        await fetch(`${financeUrl}/api/finance/internal/journal-entries`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-tenant-id": contract.tenantId,
            ...internalAuthHeaders(),
          },
          body: JSON.stringify({
            referenceType: "recurring_invoice",
            referenceId: invoice!.id,
            description: `Recurring billing: ${invoiceNumber}`,
            periodYear: now.getFullYear(),
            periodMonth: now.getMonth() + 1,
            lines: [
              { accountCode: "accounts_receivable", debit: contract.value, credit: "0", description: "Recurring billing AR" },
              { accountCode: "sales_revenue", debit: "0", credit: contract.value, description: "Recurring billing revenue" },
            ],
          }),
        });
      } catch (err) {
        logger.warn({ err, invoiceId: invoice!.id }, "Failed to emit invoice_created to finance-service");
      }

      // Advance nextBillingDate
      const next = new Date(schedule.nextBillingDate);
      if (schedule.frequency === "monthly") next.setMonth(next.getMonth() + 1);
      else if (schedule.frequency === "quarterly") next.setMonth(next.getMonth() + 3);
      else if (schedule.frequency === "annual") next.setFullYear(next.getFullYear() + 1);

      await db
        .update(commerceBillingSchedulesTable)
        .set({ nextBillingDate: next })
        .where(eq(commerceBillingSchedulesTable.id, schedule.id));
    }
  } catch (err) {
    logger.error({ err }, "Billing schedule processing failed");
  }
}
