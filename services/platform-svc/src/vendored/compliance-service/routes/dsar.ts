import { Router } from "express";
import { z } from "zod";
import { eq, and, inArray } from "drizzle-orm";
import { db } from "../db.js";
import {
  complianceDsarRequestsTable,
  complianceServiceRegistryTable,
  complianceDsarServiceResponsesTable,
  complianceAuditLogTable,
} from "../schema/index.js";

export const dsarRouter = Router();

const createDsarSchema = z.object({
  subjectUserId: z.string().uuid(),
  requestedById: z.string().uuid(),
  notes: z.string().optional(),
  requestType: z.enum(["access", "portability"]).optional(),
});

/**
 * Fan out HTTP POST to a single service endpoint with a per-service timeout.
 * Returns the parsed JSON body on success, or throws on timeout/error.
 */
async function callServiceWithTimeout(
  endpoint: string,
  payload: Record<string, unknown>,
  timeoutMs: number,
): Promise<unknown> {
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
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fire-and-forget fan-out: queries active services, creates pending response rows,
 * fans out HTTP calls concurrently, updates rows, then writes the audit log entry.
 */
async function fanOutDsarAndAudit(
  tenantId: string,
  dsarRequestId: string,
  actorId: string,
  subjectUserId: string,
  requestType: string | undefined,
): Promise<void> {
  // 1. Query all active services
  const activeServices = await db
    .select()
    .from(complianceServiceRegistryTable)
    .where(
      and(
        eq(complianceServiceRegistryTable.tenantId, tenantId),
        eq(complianceServiceRegistryTable.isActive, true),
      ),
    );

  // 2. Insert pending response rows for each service
  if (activeServices.length > 0) {
    await db.insert(complianceDsarServiceResponsesTable).values(
      activeServices.map((svc) => ({
        tenantId,
        dsarRequestId,
        serviceName: svc.serviceName,
        status: "pending" as const,
      })),
    );
  }

  // 3. Fan out HTTP calls concurrently with per-service timeouts
  const results = await Promise.allSettled(
    activeServices.map(async (svc) => {
      const timeoutMs = (svc.timeoutSeconds ?? 30) * 1000;
      const data = await callServiceWithTimeout(
        svc.dsarEndpoint,
        { dsarRequestId, subjectUserId, tenantId },
        timeoutMs,
      );
      return { serviceName: svc.serviceName, data };
    }),
  );

  // 4. Update each service response row based on outcome
  let anyTimedOut = false;
  for (let i = 0; i < activeServices.length; i++) {
    const svc = activeServices[i]!;
    const result = results[i]!;
    const now = new Date();

    if (result.status === "fulfilled") {
      await db
        .update(complianceDsarServiceResponsesTable)
        .set({
          status: "responded",
          responseData: result.value.data as Record<string, unknown>,
          respondedAt: now,
        })
        .where(
          and(
            eq(complianceDsarServiceResponsesTable.dsarRequestId, dsarRequestId),
            eq(complianceDsarServiceResponsesTable.serviceName, svc.serviceName),
          ),
        );
    } else {
      anyTimedOut = true;
      await db
        .update(complianceDsarServiceResponsesTable)
        .set({ status: "timed_out" })
        .where(
          and(
            eq(complianceDsarServiceResponsesTable.dsarRequestId, dsarRequestId),
            eq(complianceDsarServiceResponsesTable.serviceName, svc.serviceName),
          ),
        );
    }
  }

  // 5. Write audit log entry
  const outcome = anyTimedOut ? "partial_failure" : "success";
  await db.insert(complianceAuditLogTable).values({
    tenantId,
    actionType: "dsar_created",
    actorId,
    targetResourceId: dsarRequestId,
    targetResourceType: "dsar_request",
    outcome,
    metadata: {
      subjectUserId,
      requestType: requestType ?? null,
      partialFailure: anyTimedOut,
    },
  });
}

const updateDsarStatusSchema = z.object({
  status: z.enum(["in_progress", "completed", "failed"]),
  exportUrl: z.string().url().optional(),
});

// GET /dsar-requests
dsarRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const { status } = req.query as Record<string, string | undefined>;

  const statusFilter =
    status === "open"
      ? (["pending", "in_progress"] as const)
      : status === "completed"
        ? (["completed"] as const)
        : status === "failed"
          ? (["failed"] as const)
          : undefined;

  const whereClause = statusFilter
    ? and(
        eq(complianceDsarRequestsTable.tenantId, tenantId),
        inArray(complianceDsarRequestsTable.status, [...statusFilter]),
      )
    : eq(complianceDsarRequestsTable.tenantId, tenantId);

  const records = await db.select().from(complianceDsarRequestsTable).where(whereClause);

  return res.json(records);
});

// POST /dsar-requests
dsarRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = createDsarSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const now = new Date();
  const dueAt = new Date(now.getTime() + 72 * 60 * 60 * 1000); // 72 hours from now

  const [record] = await db
    .insert(complianceDsarRequestsTable)
    .values({
      tenantId,
      subjectUserId: parsed.data.subjectUserId,
      requestedById: parsed.data.requestedById,
      status: "pending",
      notes: parsed.data.notes,
      requestType: parsed.data.requestType,
      initiatedAt: now,
      dueAt,
    })
    .returning();

  // Fire-and-forget: fan out to registered services and write audit log.
  // The response is returned immediately; fan-out happens asynchronously.
  fanOutDsarAndAudit(
    tenantId,
    record!.id,
    parsed.data.requestedById,
    parsed.data.subjectUserId,
    parsed.data.requestType,
  ).catch((err) => {
    console.error("DSAR fan-out error", { dsarRequestId: record!.id, err });
  });

  return res.status(201).json(record);
});

// GET /dsar-requests/:id/service-responses
dsarRouter.get("/:id/service-responses", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const rows = await db
    .select()
    .from(complianceDsarServiceResponsesTable)
    .where(
      and(
        eq(complianceDsarServiceResponsesTable.dsarRequestId, req.params.id!),
        eq(complianceDsarServiceResponsesTable.tenantId, tenantId),
      ),
    );

  return res.json(rows);
});

// GET /dsar-requests/:id/download
dsarRouter.get("/:id/download", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [record] = await db
    .select()
    .from(complianceDsarRequestsTable)
    .where(
      and(
        eq(complianceDsarRequestsTable.id, req.params.id!),
        eq(complianceDsarRequestsTable.tenantId, tenantId),
      ),
    );

  if (!record) return res.status(404).json({ error: "DSAR request not found" });
  if (record.status !== "completed") return res.status(404).json({ error: "Export package not ready" });

  const actorId = (req.headers["x-user-id"] as string) || "unknown";

  await db.insert(complianceAuditLogTable).values({
    tenantId,
    actionType: "dsar_downloaded",
    actorId,
    targetResourceId: record.id,
    targetResourceType: "dsar_request",
    outcome: "success",
    metadata: { exportUrl: record.exportUrl },
  });

  await db
    .update(complianceDsarRequestsTable)
    .set({ downloadedAt: new Date() })
    .where(
      and(
        eq(complianceDsarRequestsTable.id, record.id),
        eq(complianceDsarRequestsTable.tenantId, tenantId),
      ),
    );

  return res.json({ downloadUrl: record.exportUrl });
});

// GET /dsar-requests/:id
dsarRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [record] = await db
    .select()
    .from(complianceDsarRequestsTable)
    .where(
      and(
        eq(complianceDsarRequestsTable.id, req.params.id!),
        eq(complianceDsarRequestsTable.tenantId, tenantId),
      ),
    );

  if (!record) return res.status(404).json({ error: "DSAR request not found" });
  return res.json(record);
});

// PATCH /dsar-requests/:id/status
dsarRouter.patch("/:id/status", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = updateDsarStatusSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const updates: Record<string, unknown> = {
    status: parsed.data.status,
    updatedAt: new Date(),
  };

  if (parsed.data.status === "completed") {
    updates["completedAt"] = new Date();
  }
  if (parsed.data.exportUrl) {
    updates["exportUrl"] = parsed.data.exportUrl;
  }

  const [updated] = await db
    .update(complianceDsarRequestsTable)
    .set(updates)
    .where(
      and(
        eq(complianceDsarRequestsTable.id, req.params.id!),
        eq(complianceDsarRequestsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return res.status(404).json({ error: "DSAR request not found" });
  return res.json(updated);
});
