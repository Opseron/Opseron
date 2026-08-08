import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, ne, desc } from "drizzle-orm";
import { db } from "../../db.js";
import { emailSignaturesTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

export const emailSignaturesRouter = Router();

const tid = (req: { headers: Record<string, unknown> }): string => String(req.headers["x-tenant-id"] ?? "");
const uid = (req: { headers: Record<string, unknown> }): string => String(req.headers["x-user-id"] ?? "");
const pathId = (req: Request): string => String(req.params["id"] ?? "");

const createSignatureSchema = z.object({
  name: z.string().min(1).max(200),
  bodyHtml: z.string().min(1),
  bodyText: z.string().optional().nullable(),
  isDefault: z.boolean().optional().default(false),
});

const updateSignatureSchema = createSignatureSchema.partial();

async function clearOtherDefaults(tenantId: string, userId: string, excludeId?: string): Promise<void> {
  const where = and(
    eq(emailSignaturesTable.tenantId, tenantId),
    eq(emailSignaturesTable.userId, userId),
    eq(emailSignaturesTable.isDefault, true),
    ...(excludeId ? [ne(emailSignaturesTable.id, excludeId)] : []),
  );
  await db.update(emailSignaturesTable).set({ isDefault: false, updatedAt: new Date() }).where(where);
}

emailSignaturesRouter.get("/", requirePermission("crm", "read"), async (req: Request, res: Response) => {
  const tenantId = tid(req);
  const userId = uid(req);
  if (!tenantId || !userId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenant or user context");
  const signatures = await db.query.emailSignaturesTable.findMany({
    where: and(eq(emailSignaturesTable.tenantId, tenantId), eq(emailSignaturesTable.userId, userId)),
    orderBy: [desc(emailSignaturesTable.isDefault), desc(emailSignaturesTable.updatedAt)],
  });
  return res.json(signatures);
});

emailSignaturesRouter.get("/:id", requirePermission("crm", "read"), async (req: Request, res: Response) => {
  const tenantId = tid(req);
  const userId = uid(req);
  if (!tenantId || !userId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenant or user context");
  const [signature] = await db.select().from(emailSignaturesTable).where(
    and(eq(emailSignaturesTable.id, pathId(req)), eq(emailSignaturesTable.tenantId, tenantId), eq(emailSignaturesTable.userId, userId)),
  );
  if (!signature) return errorResponse(res, 404, "NOT_FOUND", "Email signature not found");
  return res.json(signature);
});

emailSignaturesRouter.post("/", requirePermission("crm", "write"), async (req: Request, res: Response) => {
  const tenantId = tid(req);
  const userId = uid(req);
  if (!tenantId || !userId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenant or user context");
  const parsed = createSignatureSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 422, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [signature] = await db.insert(emailSignaturesTable).values({
    tenantId,
    userId,
    name: parsed.data.name,
    bodyHtml: parsed.data.bodyHtml,
    bodyText: parsed.data.bodyText ?? null,
    isDefault: parsed.data.isDefault,
  }).returning();

  if (signature.isDefault) {
    await clearOtherDefaults(tenantId, userId);
    await db.update(emailSignaturesTable).set({ isDefault: true }).where(eq(emailSignaturesTable.id, signature.id));
  }

  void emitAuditEvent(tenantId, userId, "CREATE", "email_signature", signature.id, "sales-svc", "success", { name: signature.name });
  return res.status(201).json(signature);
});

emailSignaturesRouter.patch("/:id", requirePermission("crm", "write"), async (req: Request, res: Response) => {
  const tenantId = tid(req);
  const userId = uid(req);
  if (!tenantId || !userId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenant or user context");
  const parsed = updateSignatureSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 422, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [existing] = await db.select().from(emailSignaturesTable).where(
    and(eq(emailSignaturesTable.id, pathId(req)), eq(emailSignaturesTable.tenantId, tenantId), eq(emailSignaturesTable.userId, userId)),
  );
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Email signature not found");

  const [updated] = await db.update(emailSignaturesTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(and(eq(emailSignaturesTable.id, existing.id), eq(emailSignaturesTable.tenantId, tenantId), eq(emailSignaturesTable.userId, userId)))
    .returning();

  if (updated.isDefault) {
    await clearOtherDefaults(tenantId, userId, updated.id);
    await db.update(emailSignaturesTable).set({ isDefault: true }).where(eq(emailSignaturesTable.id, updated.id));
  }

  void emitAuditEvent(tenantId, userId, "UPDATE", "email_signature", updated.id, "sales-svc", "success", { name: updated.name, isDefault: updated.isDefault });
  return res.json(updated);
});

emailSignaturesRouter.delete("/:id", requirePermission("crm", "write"), async (req: Request, res: Response) => {
  const tenantId = tid(req);
  const userId = uid(req);
  if (!tenantId || !userId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenant or user context");
  const [deleted] = await db.delete(emailSignaturesTable).where(
    and(eq(emailSignaturesTable.id, pathId(req)), eq(emailSignaturesTable.tenantId, tenantId), eq(emailSignaturesTable.userId, userId)),
  ).returning();
  if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "Email signature not found");
  void emitAuditEvent(tenantId, userId, "DELETE", "email_signature", deleted.id, "sales-svc", "success", { name: deleted.name });
  return res.status(204).send();
});
