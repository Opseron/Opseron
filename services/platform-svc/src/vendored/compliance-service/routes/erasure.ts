import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import {
  complianceErasureRequestsTable,
  complianceErasureServiceResponsesTable,
  complianceServiceRegistryTable,
  complianceAuditLogTable,
} from "../schema/index.js";

export const erasureRouter = Router();

const createErasureSchema = z.object({
  subjectUserId: z.string().uuid(),
  requestedById: z.string().uuid(),
});

/**
 * Attempt a single HTTP DELETE/POST to a service's erasure endpoint.
 * Returns true on 2xx, throws on non-2xx or network error.
 */
async function callErasureEndpoint(
  endpoint: string,
  payload: Record<string, unknown>,
  timeoutMs: number,
): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Retry a service erasure call up to maxAttempts times with exponential backoff.
 * Updates the per-service response row after each attempt.
 * Returns true if eventually successful, false after exhaustion.
 */
async function retryErasureWithBackoff(
  tenantId: string,
  erasureRequestId: string,
  serviceName: string,
  endpoint: string,
  payload: Record<string, unknown>,
  timeoutMs: number,
  maxAttempts: number,
): Promise<boolean> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await callErasureEndpoint(endpoint, payload, timeoutMs);

      // Success — mark confirmed
      await db
        .update(complianceErasureServiceResponsesTable)
        .set({
          status: "confirmed",
          attemptCount: attempt,
          lastError: null,
          confirmedAt: new Date(),
        })
        .where(
          and(
            eq(complianceErasureServiceResponsesTable.erasureRequestId, erasureRequestId),
            eq(complianceErasureServiceResponsesTable.serviceName, serviceName),
            eq(complianceErasureServiceResponsesTable.tenantId, tenantId),
          ),
        );
      return true;
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);

      if (attempt < maxAttempts) {
        // Mark as retrying and wait with exponential backoff (1s, 2s, 4s…)
        await db
          .update(complianceErasureServiceResponsesTable)
          .set({ status: "retrying", attemptCount: attempt, lastError: errorMsg })
          .where(
            and(
              eq(complianceErasureServiceResponsesTable.erasureRequestId, erasureRequestId),
              eq(complianceErasureServiceResponsesTable.serviceName, serviceName),
              eq(complianceErasureServiceResponsesTable.tenantId, tenantId),
            ),
          );
        await new Promise((resolve) => setTimeout(resolve, Math.pow(2, attempt - 1) * 1000));
      } else {
        // Exhausted — mark as failed
        await db
          .update(complianceErasureServiceResponsesTable)
          .set({ status: "failed", attemptCount: attempt, lastError: errorMsg })
          .where(
            and(
              eq(complianceErasureServiceResponsesTable.erasureRequestId, erasureRequestId),
              eq(complianceErasureServiceResponsesTable.serviceName, serviceName),
              eq(complianceErasureServiceResponsesTable.tenantId, tenantId),
            ),
          );
      }
    }
  }
  return false;
}

/**
 * Stub for sending email notification to the requesting officer.
 * Replace with a real email provider (SES, SendGrid, etc.) as needed.
 */
async function sendErasureCompletionEmail(
  requestedById: string,
  erasureRequestId: string,
  finalStatus: string,
): Promise<void> {
  console.info("Erasure completion email", { requestedById, erasureRequestId, finalStatus });
}

/**
 * Fan-out erasure commands to all active registered services, retry on failure,
 * then update the erasure request status and notify the requesting officer.
 */
async function fanOutErasureAndFinalize(
  tenantId: string,
  erasureRequestId: string,
  requestedById: string,
  subjectUserId: string,
): Promise<void> {
  const MAX_ATTEMPTS = 3;

  // 1. Mark request as in_progress
  await db
    .update(complianceErasureRequestsTable)
    .set({ status: "in_progress", updatedAt: new Date() })
    .where(
      and(
        eq(complianceErasureRequestsTable.id, erasureRequestId),
        eq(complianceErasureRequestsTable.tenantId, tenantId),
      ),
    );

  // 2. Query all active services
  const activeServices = await db
    .select()
    .from(complianceServiceRegistryTable)
    .where(
      and(
        eq(complianceServiceRegistryTable.tenantId, tenantId),
        eq(complianceServiceRegistryTable.isActive, true),
      ),
    );

  // 3. Insert pending response rows for each service
  if (activeServices.length > 0) {
    await db.insert(complianceErasureServiceResponsesTable).values(
      activeServices.map((svc) => ({
        tenantId,
        erasureRequestId,
        serviceName: svc.serviceName,
        status: "pending" as const,
        attemptCount: 0,
      })),
    );
  }

  // 4. Dispatch deletion commands concurrently with per-service retry logic
  const payload = { erasureRequestId, subjectUserId, tenantId };
  const results = await Promise.all(
    activeServices.map((svc) =>
      retryErasureWithBackoff(
        tenantId,
        erasureRequestId,
        svc.serviceName,
        svc.erasureEndpoint,
        payload,
        (svc.timeoutSeconds ?? 30) * 1000,
        MAX_ATTEMPTS,
      ),
    ),
  );

  // 5. Determine final status
  const anyFailed = results.some((ok) => !ok);
  const finalStatus = anyFailed ? "partially_failed" : "completed";

  // Map "partially_failed" to the enum value "failed" for the erasure request status
  const erasureStatus = anyFailed ? ("failed" as const) : ("completed" as const);

  await db
    .update(complianceErasureRequestsTable)
    .set({
      status: erasureStatus,
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(complianceErasureRequestsTable.id, erasureRequestId),
        eq(complianceErasureRequestsTable.tenantId, tenantId),
      ),
    );

  // 6. Write audit log entry
  await db.insert(complianceAuditLogTable).values({
    tenantId,
    actionType: "erasure_completed",
    actorId: requestedById,
    targetResourceId: erasureRequestId,
    targetResourceType: "erasure_request",
    outcome: anyFailed ? "partial_failure" : "success",
    metadata: {
      subjectUserId,
      totalServices: activeServices.length,
      failedServices: results.filter((ok) => !ok).length,
    },
  });

  // 7. Notify requesting officer by email
  await sendErasureCompletionEmail(requestedById, erasureRequestId, finalStatus);
}

// POST /erasure-requests
erasureRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = createErasureSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const [record] = await db
    .insert(complianceErasureRequestsTable)
    .values({
      tenantId,
      subjectUserId: parsed.data.subjectUserId,
      requestedById: parsed.data.requestedById,
      status: "pending",
      servicesProcessed: [],
    })
    .returning();

  // Fire-and-forget: fan out to registered services asynchronously
  fanOutErasureAndFinalize(
    tenantId,
    record!.id,
    parsed.data.requestedById,
    parsed.data.subjectUserId,
  ).catch((err) => {
    console.error("Erasure fan-out error", { erasureRequestId: record!.id, err });
  });

  return res.status(201).json(record);
});

// GET /erasure-requests
erasureRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const records = await db
    .select()
    .from(complianceErasureRequestsTable)
    .where(eq(complianceErasureRequestsTable.tenantId, tenantId));

  return res.json(records);
});

// GET /erasure-requests/:id/service-responses
erasureRouter.get("/:id/service-responses", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const rows = await db
    .select()
    .from(complianceErasureServiceResponsesTable)
    .where(
      and(
        eq(complianceErasureServiceResponsesTable.erasureRequestId, req.params.id!),
        eq(complianceErasureServiceResponsesTable.tenantId, tenantId),
      ),
    );

  return res.json(rows);
});

const patchErasureSchema = z.object({
  status: z.enum(["pending", "in_progress", "completed", "failed"]).optional(),
  subjectUserId: z.string().uuid().optional(),
  requestedById: z.string().uuid().optional(),
});

// PATCH /erasure-requests/:id
erasureRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = patchErasureSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const [existing] = await db
    .select()
    .from(complianceErasureRequestsTable)
    .where(
      and(
        eq(complianceErasureRequestsTable.id, req.params.id!),
        eq(complianceErasureRequestsTable.tenantId, tenantId),
      ),
    );

  if (!existing) return res.status(404).json({ error: "Erasure request not found" });

  const actorId = (req.headers["x-user-id"] as string) || "unknown";

  const [updated] = await db
    .update(complianceErasureRequestsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(
      and(
        eq(complianceErasureRequestsTable.id, req.params.id!),
        eq(complianceErasureRequestsTable.tenantId, tenantId),
      ),
    )
    .returning();

  await db.insert(complianceAuditLogTable).values({
    tenantId,
    actionType: "erasure_updated",
    actorId,
    targetResourceId: updated!.id,
    targetResourceType: "erasure_request",
    outcome: "success",
    metadata: { changes: parsed.data },
  });

  return res.json(updated);
});

// DELETE /erasure-requests/:id
erasureRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [existing] = await db
    .select()
    .from(complianceErasureRequestsTable)
    .where(
      and(
        eq(complianceErasureRequestsTable.id, req.params.id!),
        eq(complianceErasureRequestsTable.tenantId, tenantId),
      ),
    );

  if (!existing) return res.status(404).json({ error: "Erasure request not found" });

  const actorId = (req.headers["x-user-id"] as string) || "unknown";

  await db.delete(complianceErasureServiceResponsesTable).where(
    and(
      eq(complianceErasureServiceResponsesTable.erasureRequestId, req.params.id!),
      eq(complianceErasureServiceResponsesTable.tenantId, tenantId),
    ),
  );

  await db.delete(complianceErasureRequestsTable).where(
    and(
      eq(complianceErasureRequestsTable.id, req.params.id!),
      eq(complianceErasureRequestsTable.tenantId, tenantId),
    ),
  );

  await db.insert(complianceAuditLogTable).values({
    tenantId,
    actionType: "erasure_deleted",
    actorId,
    targetResourceId: existing.id,
    targetResourceType: "erasure_request",
    outcome: "success",
  });

  return res.status(204).send();
});

// GET /erasure-requests/:id
erasureRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [record] = await db
    .select()
    .from(complianceErasureRequestsTable)
    .where(
      and(
        eq(complianceErasureRequestsTable.id, req.params.id!),
        eq(complianceErasureRequestsTable.tenantId, tenantId),
      ),
    );

  if (!record) return res.status(404).json({ error: "Erasure request not found" });
  return res.json(record);
});
