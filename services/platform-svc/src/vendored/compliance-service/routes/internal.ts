import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import { complianceServiceRegistryTable } from "../schema/index.js";

export const internalRouter = Router();

const registerServiceSchema = z.object({
  serviceName: z.string().min(1),
  dsarEndpoint: z.string().url(),
  erasureEndpoint: z.string().url(),
  timeoutSeconds: z.number().int().positive().optional().default(30),
  isActive: z.boolean().optional().default(true),
});

// POST /internal/register-service
// Upserts a service entry in compliance_service_registry
internalRouter.post("/register-service", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = registerServiceSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  // Check if a registry entry already exists for this tenant + serviceName
  const [existing] = await db
    .select()
    .from(complianceServiceRegistryTable)
    .where(
      and(
        eq(complianceServiceRegistryTable.tenantId, tenantId),
        eq(complianceServiceRegistryTable.serviceName, parsed.data.serviceName),
      ),
    );

  if (existing) {
    // Update existing entry
    const [updated] = await db
      .update(complianceServiceRegistryTable)
      .set({
        dsarEndpoint: parsed.data.dsarEndpoint,
        erasureEndpoint: parsed.data.erasureEndpoint,
        timeoutSeconds: parsed.data.timeoutSeconds,
        isActive: parsed.data.isActive,
      })
      .where(
        and(
          eq(complianceServiceRegistryTable.tenantId, tenantId),
          eq(complianceServiceRegistryTable.serviceName, parsed.data.serviceName),
        ),
      )
      .returning();

    return res.json(updated);
  }

  // Insert new entry
  const [created] = await db
    .insert(complianceServiceRegistryTable)
    .values({
      tenantId,
      serviceName: parsed.data.serviceName,
      dsarEndpoint: parsed.data.dsarEndpoint,
      erasureEndpoint: parsed.data.erasureEndpoint,
      timeoutSeconds: parsed.data.timeoutSeconds,
      isActive: parsed.data.isActive,
    })
    .returning();

  return res.status(201).json(created);
});
