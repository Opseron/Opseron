/**
 * Equipment & Asset Assignment (3.3.10) — E5-owned router.
 *
 * CRUD + immutable assignment history on hr_employee_assets /
 * hr_asset_assignments, plus offboarding auto-recovery and a cross-service
 * finance notification (publishPlatformEvent "asset_assignment_changed").
 *
 * IMPORTANT — no hard deletes: `DELETE /employee-assets/:id` is a SOFT archive
 * (the schema has no archived/deleted column, so it marks the row status
 * "returned" + `[archived]` note) and only proceeds when no active assignment
 * exists (else 409). History rows in hr_asset_assignments are never deleted.
 *
 * NOTE for E1 (employees.ts termination flow): call
 * `POST /api/hr/employees/:employeeId/offboarding/recover-assets` after a
 * termination to mark every still-held asset returned and close the open
 * assignment rows. It is idempotent (already-returned assets are ignored).
 */
import { Router } from "express";
import { z } from "zod";
import { eq, and, isNull, notInArray } from "drizzle-orm";
import { db } from "../../db.js";
import {
  hrEmployeeAssetsTable,
  hrAssetAssignmentsTable,
  hrEmployeesTable,
} from "../../schema/hr/index.js";
import { emitAuditEvent, publishPlatformEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const assetsRouter = Router();

const ASSET_TYPES = ["laptop", "phone", "badge", "vehicle", "software_license", "other"] as const;
const ASSET_STATUSES = ["assigned", "transferred", "returned", "damaged", "maintenance"] as const;
/** Statuses considered "still held by the employee" for offboarding recovery. */
const ACTIVE_ASSET_STATUSES = ["assigned", "maintenance", "damaged"] as const;

const createAssetSchema = z.object({
  employeeId: z.string().uuid(),
  assetType: z.enum(ASSET_TYPES).default("other"),
  assetName: z.string().min(1),
  serialNumber: z.string().optional().nullable(),
  provider: z.string().optional().nullable(),
  status: z.enum(ASSET_STATUSES).optional(),
  assignedAt: z.string().datetime().optional(),
  condition: z.string().optional().nullable(),
  damageReport: z.record(z.unknown()).optional().nullable(),
  notes: z.string().optional().nullable(),
});

const patchAssetSchema = z.object({
  assetName: z.string().min(1).optional(),
  assetType: z.enum(ASSET_TYPES).optional(),
  serialNumber: z.string().optional().nullable(),
  provider: z.string().optional().nullable(),
  status: z.enum(ASSET_STATUSES).optional(),
  condition: z.string().optional().nullable(),
  damageReport: z.record(z.unknown()).optional().nullable(),
  notes: z.string().optional().nullable(),
});

const transferAssetSchema = z.object({
  toEmployeeId: z.string().uuid(),
  conditionOnAssign: z.string().optional().nullable(),
});

const returnAssetSchema = z.object({
  conditionOnReturn: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

const damageAssetSchema = z.object({
  description: z.string().min(1),
  severity: z.enum(["minor", "moderate", "severe", "total_loss"]).optional(),
});

function tid(req: import("express").Request): string {
  return (req.headers["x-tenant-id"] as string) ?? "";
}

/** Fires the finance-facing platform event + HR audit for an asset status change. */
function emitAssetChanged(
  req: import("express").Request,
  tenantId: string,
  asset: typeof hrEmployeeAssetsTable.$inferSelect,
  action: string,
  meta: Record<string, unknown>,
): void {
  void emitAuditEvent(
    tenantId,
    (req.headers["x-user-id"] as string) ?? null,
    action.toUpperCase(),
    "employee_asset",
    asset.id,
    "hr-service",
    "success",
    { assetName: asset.assetName, assetType: asset.assetType, ...meta },
  );
  publishPlatformEvent(
    tenantId,
    "asset_assignment_changed",
    "hr_asset",
    asset.id,
    {
      action,
      assetId: asset.id,
      assetName: asset.assetName,
      assetType: asset.assetType,
      serialNumber: asset.serialNumber ?? null,
      employeeId: asset.employeeId,
      ...meta,
      changedBy: (req.headers["x-user-id"] as string) ?? null,
    },
    "hr-service",
  ).catch(() => {});
}

// ── CRUD ─────────────────────────────────────────────────────────────────────

assetsRouter.get("/employee-assets", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = req.query["employeeId"] as string | undefined;
  const assetType = req.query["assetType"] as string | undefined;
  const status = req.query["status"] as string | undefined;
  const conditions = [eq(hrEmployeeAssetsTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (employeeId) conditions.push(eq(hrEmployeeAssetsTable.employeeId, employeeId));
  if (assetType) conditions.push(eq(hrEmployeeAssetsTable.assetType, assetType));
  if (status) conditions.push(eq(hrEmployeeAssetsTable.status, status));
  const rows = await db.select().from(hrEmployeeAssetsTable).where(and(...conditions)).orderBy(hrEmployeeAssetsTable.createdAt);
  return res.json(rows);
});

assetsRouter.post("/employee-assets", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createAssetSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [employee] = await db.select().from(hrEmployeesTable).where(and(eq(hrEmployeesTable.id, parsed.data.employeeId), eq(hrEmployeesTable.tenantId, tenantId)));
  if (!employee) return errorResponse(res, 404, "NOT_FOUND", "Employee not found");
  const assignedAt = parsed.data.assignedAt ? new Date(parsed.data.assignedAt) : new Date();
  const status = parsed.data.status ?? "assigned";
  const actor = (req.headers["x-user-id"] as string) ?? null;
  const asset = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(hrEmployeeAssetsTable)
      .values({
        tenantId,
        employeeId: parsed.data.employeeId,
        assetType: parsed.data.assetType,
        assetName: parsed.data.assetName,
        serialNumber: parsed.data.serialNumber ?? null,
        provider: parsed.data.provider ?? null,
        status,
        assignedAt: status === "assigned" ? assignedAt : null,
        condition: parsed.data.condition ?? null,
        damageReport: parsed.data.damageReport ?? null,
        notes: parsed.data.notes ?? null,
      })
      .returning();
    if (created && status === "assigned") {
      await tx.insert(hrAssetAssignmentsTable).values({
        tenantId,
        assetId: created.id,
        employeeId: parsed.data.employeeId,
        assignedAt,
        conditionOnAssign: parsed.data.condition ?? null,
        createdBy: actor,
      });
    }
    return created;
  });
  if (!asset) return errorResponse(res, 500, "INTERNAL_ERROR", "Failed to create asset");
  void emitAuditEvent(tenantId, actor, "CREATE", "employee_asset", asset.id, "hr-service", "success", {
    employeeId: asset.employeeId, assetName: asset.assetName, assetType: asset.assetType, status: asset.status,
  });
  return res.status(201).json(asset);
});

assetsRouter.get("/employee-assets/:id", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [asset] = await db.select().from(hrEmployeeAssetsTable).where(and(eq(hrEmployeeAssetsTable.id, req.params.id as string), eq(hrEmployeeAssetsTable.tenantId, tenantId)));
  if (!asset) return errorResponse(res, 404, "NOT_FOUND", "Asset not found");
  return res.json(asset);
});

assetsRouter.patch("/employee-assets/:id", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = patchAssetSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [current] = await db.select().from(hrEmployeeAssetsTable).where(and(eq(hrEmployeeAssetsTable.id, req.params.id as string), eq(hrEmployeeAssetsTable.tenantId, tenantId)));
  if (!current) return errorResponse(res, 404, "NOT_FOUND", "Asset not found");
  const updateData: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
  const [updated] = await db.update(hrEmployeeAssetsTable).set(updateData).where(and(eq(hrEmployeeAssetsTable.id, current.id), eq(hrEmployeeAssetsTable.tenantId, tenantId))).returning();
  void emitAuditEvent(tenantId, (req.headers["x-user-id"] as string) ?? null, "UPDATE", "employee_asset", updated!.id, "hr-service", "success", {
    assetName: parsed.data.assetName ?? current.assetName, status: parsed.data.status ?? current.status,
  });
  return res.json(updated);
});

assetsRouter.delete("/employee-assets/:id", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [asset] = await db.select().from(hrEmployeeAssetsTable).where(and(eq(hrEmployeeAssetsTable.id, req.params.id as string), eq(hrEmployeeAssetsTable.tenantId, tenantId)));
  if (!asset) return errorResponse(res, 404, "NOT_FOUND", "Asset not found");
  const open = await db.select({ id: hrAssetAssignmentsTable.id }).from(hrAssetAssignmentsTable).where(and(eq(hrAssetAssignmentsTable.assetId, asset.id), isNull(hrAssetAssignmentsTable.returnedAt))).limit(1);
  if (open.length > 0) {
    return errorResponse(res, 409, "ASSET_ACTIVE_ASSIGNMENT", "Cannot archive an asset with an active assignment — return or transfer it first");
  }
  // Soft archive: no archive column exists on the physical table, so the row is
  // marked returned + a note. History (hr_asset_assignments) is never deleted.
  const archivedNote = [asset.notes, "[archived] soft-deleted"].filter(Boolean).join(" ");
  const [updated] = await db.update(hrEmployeeAssetsTable).set({
    status: "returned",
    returnedAt: asset.returnedAt ?? new Date(),
    notes: archivedNote,
    updatedAt: new Date(),
  }).where(and(eq(hrEmployeeAssetsTable.id, asset.id), eq(hrEmployeeAssetsTable.tenantId, tenantId))).returning();
  void emitAuditEvent(tenantId, (req.headers["x-user-id"] as string) ?? null, "DELETE", "employee_asset", asset.id, "hr-service", "success", {
    softArchive: true, assetName: asset.assetName,
  });
  return res.json({ archived: true, asset: updated });
});

// ── Immutable assignment history / lifecycle ─────────────────────────────────

assetsRouter.get("/employee-assets/:id/history", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [asset] = await db.select({ id: hrEmployeeAssetsTable.id }).from(hrEmployeeAssetsTable).where(and(eq(hrEmployeeAssetsTable.id, req.params.id as string), eq(hrEmployeeAssetsTable.tenantId, tenantId)));
  if (!asset) return errorResponse(res, 404, "NOT_FOUND", "Asset not found");
  const history = await db.select().from(hrAssetAssignmentsTable).where(and(eq(hrAssetAssignmentsTable.assetId, asset.id), eq(hrAssetAssignmentsTable.tenantId, tenantId))).orderBy(hrAssetAssignmentsTable.assignedAt);
  return res.json(history);
});

assetsRouter.post("/employee-assets/:id/transfer", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = transferAssetSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [asset] = await db.select().from(hrEmployeeAssetsTable).where(and(eq(hrEmployeeAssetsTable.id, req.params.id as string), eq(hrEmployeeAssetsTable.tenantId, tenantId)));
  if (!asset) return errorResponse(res, 404, "NOT_FOUND", "Asset not found");
  if (asset.status !== "assigned") {
    return errorResponse(res, 409, "ASSET_NOT_ACTIVE", "Asset must be currently assigned to be transferred");
  }
  const [toEmployee] = await db.select().from(hrEmployeesTable).where(and(eq(hrEmployeesTable.id, parsed.data.toEmployeeId), eq(hrEmployeesTable.tenantId, tenantId)));
  if (!toEmployee) return errorResponse(res, 404, "NOT_FOUND", "Destination employee not found");
  const now = new Date();
  const actor = (req.headers["x-user-id"] as string) ?? null;
  const { asset: updated, assignment } = await db.transaction(async (tx) => {
    const openAssignments = await tx.select().from(hrAssetAssignmentsTable).where(and(eq(hrAssetAssignmentsTable.assetId, asset.id), isNull(hrAssetAssignmentsTable.returnedAt)));
    for (const open of openAssignments) {
      await tx.update(hrAssetAssignmentsTable).set({ returnedAt: now, conditionOnReturn: parsed.data.conditionOnAssign ?? open.conditionOnReturn }).where(eq(hrAssetAssignmentsTable.id, open.id));
    }
    const [assignment] = await tx.insert(hrAssetAssignmentsTable).values({
      tenantId, assetId: asset.id, employeeId: parsed.data.toEmployeeId,
      assignedAt: now, conditionOnAssign: parsed.data.conditionOnAssign ?? null, createdBy: actor,
    }).returning();
    const [updated] = await tx.update(hrEmployeeAssetsTable).set({
      employeeId: parsed.data.toEmployeeId, status: "assigned", assignedAt: now, returnedAt: null,
      condition: parsed.data.conditionOnAssign ?? asset.condition, updatedAt: now,
    }).where(eq(hrEmployeeAssetsTable.id, asset.id)).returning();
    return { asset: updated, assignment };
  });
  emitAssetChanged(req, tenantId, asset, "transferred", {
    fromEmployeeId: asset.employeeId, toEmployeeId: parsed.data.toEmployeeId, assignmentId: assignment!.id,
  });
  return res.json(updated);
});

assetsRouter.post("/employee-assets/:id/return", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = returnAssetSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [asset] = await db.select().from(hrEmployeeAssetsTable).where(and(eq(hrEmployeeAssetsTable.id, req.params.id as string), eq(hrEmployeeAssetsTable.tenantId, tenantId)));
  if (!asset) return errorResponse(res, 404, "NOT_FOUND", "Asset not found");
  if (asset.status !== "assigned") {
    return errorResponse(res, 409, "ASSET_NOT_ACTIVE", "Asset must be currently assigned to be returned");
  }
  const now = new Date();
  const updated = await db.transaction(async (tx) => {
    const openAssignments = await tx.select().from(hrAssetAssignmentsTable).where(and(eq(hrAssetAssignmentsTable.assetId, asset.id), isNull(hrAssetAssignmentsTable.returnedAt)));
    for (const open of openAssignments) {
      await tx.update(hrAssetAssignmentsTable).set({ returnedAt: now, conditionOnReturn: parsed.data.conditionOnReturn ?? open.conditionOnReturn }).where(eq(hrAssetAssignmentsTable.id, open.id));
    }
    const [updated] = await tx.update(hrEmployeeAssetsTable).set({
      status: "returned", returnedAt: now,
      condition: parsed.data.conditionOnReturn ?? asset.condition,
      notes: parsed.data.notes ?? asset.notes, updatedAt: now,
    }).where(eq(hrEmployeeAssetsTable.id, asset.id)).returning();
    return updated;
  });
  emitAssetChanged(req, tenantId, asset, "returned", { returnedAt: now.toISOString() });
  return res.json(updated);
});

assetsRouter.post("/employee-assets/:id/damage", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = damageAssetSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [asset] = await db.select().from(hrEmployeeAssetsTable).where(and(eq(hrEmployeeAssetsTable.id, req.params.id as string), eq(hrEmployeeAssetsTable.tenantId, tenantId)));
  if (!asset) return errorResponse(res, 404, "NOT_FOUND", "Asset not found");
  if (asset.status !== "assigned") {
    return errorResponse(res, 409, "ASSET_NOT_ACTIVE", "Asset must be currently assigned to report damage");
  }
  const now = new Date();
  const actor = (req.headers["x-user-id"] as string) ?? null;
  const damageReport = {
    description: parsed.data.description,
    severity: parsed.data.severity ?? "unknown",
    reportedAt: now.toISOString(),
    reportedBy: actor,
  };
  const [updated] = await db.update(hrEmployeeAssetsTable).set({ status: "damaged", damageReport, updatedAt: now }).where(and(eq(hrEmployeeAssetsTable.id, asset.id), eq(hrEmployeeAssetsTable.tenantId, tenantId))).returning();
  emitAssetChanged(req, tenantId, asset, "damaged", { severity: damageReport.severity, description: parsed.data.description });
  return res.json(updated);
});

// ── Employee-scoped aggregation + offboarding recovery ───────────────────────

assetsRouter.get("/employees/:employeeId/assets", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrEmployeeAssetsTable).where(and(eq(hrEmployeeAssetsTable.tenantId, tenantId), eq(hrEmployeeAssetsTable.employeeId, req.params.employeeId as string))).orderBy(hrEmployeeAssetsTable.createdAt);
  return res.json(rows);
});

/**
 * Offboarding auto-recovery — safe to call from E1's termination flow.
 * Lists every asset the employee still holds (assigned/maintenance/damaged),
 * marks it returned and closes the open assignment rows. Idempotent: already
 * returned/transferred assets are untouched.
 */
assetsRouter.post("/employees/:employeeId/offboarding/recover-assets", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [employee] = await db.select({ id: hrEmployeesTable.id }).from(hrEmployeesTable).where(and(eq(hrEmployeesTable.id, req.params.employeeId as string), eq(hrEmployeesTable.tenantId, tenantId)));
  if (!employee) return errorResponse(res, 404, "NOT_FOUND", "Employee not found");
  const activeAssets = await db.select().from(hrEmployeeAssetsTable).where(and(
    eq(hrEmployeeAssetsTable.tenantId, tenantId),
    eq(hrEmployeeAssetsTable.employeeId, employee.id),
    notInArray(hrEmployeeAssetsTable.status, ["returned", "transferred"]),
  ));
  const now = new Date();
  const actor = (req.headers["x-user-id"] as string) ?? null;
  const recovered: (typeof hrEmployeeAssetsTable.$inferSelect)[] = [];
  for (const asset of activeAssets) {
    await db.transaction(async (tx) => {
      const open = await tx.select().from(hrAssetAssignmentsTable).where(and(eq(hrAssetAssignmentsTable.assetId, asset.id), isNull(hrAssetAssignmentsTable.returnedAt)));
      for (const a of open) {
        await tx.update(hrAssetAssignmentsTable).set({ returnedAt: now, conditionOnReturn: "returned_offboarding" }).where(eq(hrAssetAssignmentsTable.id, a.id));
      }
      const [updated] = await tx.update(hrEmployeeAssetsTable).set({ status: "returned", returnedAt: now, condition: asset.condition ?? "returned", notes: [asset.notes, "[recovered] offboarding"].filter(Boolean).join(" "), updatedAt: now }).where(eq(hrEmployeeAssetsTable.id, asset.id)).returning();
      recovered.push(updated);
    });
    emitAssetChanged(req, tenantId, asset, "recovered", { reason: "offboarding", recoveredAt: now.toISOString() });
  }
  void emitAuditEvent(tenantId, actor, "OFFBOARDING_RECOVER_ASSETS", "employee", employee.id, "hr-service", "success", { recoveredCount: recovered.length });
  return res.json({ recoveredCount: recovered.length, assets: recovered });
});

export default assetsRouter;
