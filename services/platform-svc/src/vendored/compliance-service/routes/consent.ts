import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import { complianceConsentRecordsTable, complianceAuditLogTable } from "../schema/index.js";

export const consentRouter = Router();

const createConsentSchema = z.object({
  userId: z.string().uuid(),
  purpose: z.string().min(1),
  consented: z.boolean(),
  ipAddress: z.string().optional(),
});

// GET /consent-records
consentRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const userId = req.query["userId"] as string | undefined;

  const conditions = [eq(complianceConsentRecordsTable.tenantId, tenantId)];
  if (userId) {
    conditions.push(eq(complianceConsentRecordsTable.userId, userId));
  }

  const records = await db
    .select()
    .from(complianceConsentRecordsTable)
    .where(and(...conditions));

  return res.json(records);
});

// POST /consent-records
consentRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = createConsentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const now = new Date();
  const consentedAt = parsed.data.consented ? now : null;
  const withdrawnAt = parsed.data.consented ? null : now;

  const [record] = await db
    .insert(complianceConsentRecordsTable)
    .values({
      tenantId,
      userId: parsed.data.userId,
      purpose: parsed.data.purpose,
      consented: parsed.data.consented,
      consentedAt: consentedAt ?? undefined,
      withdrawnAt: withdrawnAt ?? undefined,
      ipAddress: parsed.data.ipAddress,
    })
    .returning();

  return res.status(201).json(record);
});

// DELETE /consent-records/:id
consentRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [existing] = await db
    .select()
    .from(complianceConsentRecordsTable)
    .where(
      and(
        eq(complianceConsentRecordsTable.id, req.params.id!),
        eq(complianceConsentRecordsTable.tenantId, tenantId),
      ),
    );

  if (!existing) return res.status(404).json({ error: "Consent record not found" });

  const actorId = (req.headers["x-user-id"] as string) || "unknown";

  await db.delete(complianceConsentRecordsTable).where(
    and(
      eq(complianceConsentRecordsTable.id, req.params.id!),
      eq(complianceConsentRecordsTable.tenantId, tenantId),
    ),
  );

  await db.insert(complianceAuditLogTable).values({
    tenantId,
    actionType: "consent_deleted",
    actorId,
    targetResourceId: existing.id,
    targetResourceType: "consent_record",
    outcome: "success",
  });

  return res.status(204).send();
});
