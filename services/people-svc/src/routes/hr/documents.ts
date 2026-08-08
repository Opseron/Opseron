/**
 * Employee documents (Task C4 / 3.3.2 #5) — GET list + POST create for
 * `/employees/:employeeId/documents` plus PATCH/DELETE and an internal
 * expiring-documents listing for the scheduler.
 *
 * Uses the Drizzle model `hrEmployeeDocumentsTable` (lib/db/src/schema/hr.ts,
 * created by migration 023_hr_erp_hardening.sql). The physical table carries:
 *   document_type, title, file_id, expires_at, reminder_days_before,
 *   is_verified — no `name`/`file_url`/`status` columns.
 */
import { Router } from "express";
import { z } from "zod";
import { and, eq, gte, lte, desc } from "drizzle-orm";
import { db } from "../../db.js";
import { hrEmployeeDocumentsTable } from "../../schema/hr/index.js";
import { emitAuditEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const documentsRouter = Router();

const createDocumentSchema = z.object({
  documentType: z.string().min(1),
  title: z.string().optional().nullable(),
  /** Back-compat alias for `title` (older clients sent `name`). */
  name: z.string().optional().nullable(),
  fileId: z.string().uuid().optional().nullable(),
  expiresAt: z.string().datetime().optional().nullable(),
  reminderDaysBefore: z.number().int().optional().nullable(),
  isVerified: z.boolean().optional(),
});

const updateDocumentSchema = z.object({
  title: z.string().optional().nullable(),
  documentType: z.string().optional(),
  fileId: z.string().uuid().optional().nullable(),
  expiresAt: z.string().datetime().optional().nullable(),
  reminderDaysBefore: z.number().int().optional().nullable(),
  isVerified: z.boolean().optional(),
});

documentsRouter.get("/employees/:employeeId/documents", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrEmployeeDocumentsTable)
    .where(and(eq(hrEmployeeDocumentsTable.tenantId, tenantId), eq(hrEmployeeDocumentsTable.employeeId, req.params.employeeId as string)))
    .orderBy(desc(hrEmployeeDocumentsTable.createdAt));
  return res.json(rows.map((r) => ({ ...r, name: r.title })));
});

documentsRouter.post("/employees/:employeeId/documents", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createDocumentSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [doc] = await db.insert(hrEmployeeDocumentsTable).values({
    tenantId,
    employeeId: req.params.employeeId as string,
    documentType: parsed.data.documentType,
    title: parsed.data.title ?? parsed.data.name ?? null,
    fileId: parsed.data.fileId ?? null,
    expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null,
    reminderDaysBefore: parsed.data.reminderDaysBefore ?? null,
    isVerified: parsed.data.isVerified ?? false,
  }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "employee_document", doc!.id, "hr-service", "success", {
    employeeId: req.params.employeeId, documentType: parsed.data.documentType, title: doc!.title,
  });
  return res.status(201).json({ ...doc, name: doc!.title });
});

documentsRouter.patch("/documents/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrEmployeeDocumentsTable).where(and(eq(hrEmployeeDocumentsTable.id, req.params.id as string), eq(hrEmployeeDocumentsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Document not found");
  const parsed = updateDocumentSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.title !== undefined) updates["title"] = parsed.data.title ?? null;
  if (parsed.data.documentType !== undefined) updates["documentType"] = parsed.data.documentType;
  if (parsed.data.fileId !== undefined) updates["fileId"] = parsed.data.fileId ?? null;
  if (parsed.data.expiresAt !== undefined) updates["expiresAt"] = parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null;
  if (parsed.data.reminderDaysBefore !== undefined) updates["reminderDaysBefore"] = parsed.data.reminderDaysBefore ?? null;
  if (parsed.data.isVerified !== undefined) updates["isVerified"] = parsed.data.isVerified;
  const [updated] = await db.update(hrEmployeeDocumentsTable).set(updates).where(eq(hrEmployeeDocumentsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "employee_document", existing.id, "hr-service", "success", {
    employeeId: existing.employeeId, isVerified: updates["isVerified"] as boolean | undefined, expiresAt: updates["expiresAt"] instanceof Date ? updates["expiresAt"].toISOString() : null,
  });
  return res.json(updated);
});

documentsRouter.delete("/documents/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrEmployeeDocumentsTable).where(and(eq(hrEmployeeDocumentsTable.id, req.params.id as string), eq(hrEmployeeDocumentsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Document not found");
  await db.delete(hrEmployeeDocumentsTable).where(eq(hrEmployeeDocumentsTable.id, existing.id));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "employee_document", existing.id, "hr-service", "success", { employeeId: existing.employeeId, documentType: existing.documentType });
  return res.json({ success: true });
});

/** Internal: documents expiring within N days (consumed later by a scheduler). */
documentsRouter.get("/internal/documents-expiring", async (req, res) => {
  const tenantId = (req.headers["x-tenant-id"] as string | undefined) ?? (req.body?.tenantId as string | undefined);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenantId");
  const withinDays = Math.max(0, parseInt(String(req.query["withinDays"] ?? "30"), 10) || 30);
  const now = new Date();
  const horizon = new Date(now.getTime() + withinDays * 24 * 60 * 60 * 1000);
  const rows = await db.select().from(hrEmployeeDocumentsTable)
    .where(and(
      eq(hrEmployeeDocumentsTable.tenantId, tenantId),
      gte(hrEmployeeDocumentsTable.expiresAt, now),
      lte(hrEmployeeDocumentsTable.expiresAt, horizon),
    ));
  return res.json(rows.map((r) => ({
    id: r.id,
    employeeId: r.employeeId,
    title: r.title,
    documentType: r.documentType,
    expiresAt: r.expiresAt,
    daysUntilExpiry: r.expiresAt ? Math.ceil((new Date(r.expiresAt).getTime() - now.getTime()) / (24 * 60 * 60 * 1000)) : null,
  })));
});

export default documentsRouter;
