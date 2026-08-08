import { Router } from "express";
import { z } from "zod";
import { eq, and, sql } from "drizzle-orm";
import { db } from "../db.js";
import {
  financeFinancialDimensionsTable,
  financeAnalyticAccountsTable,
  dimensionTypeEnum,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

export const financialDimensionsRouter = Router();

function getTenantId(req: import("express").Request): string | null {
  const header = req.headers["x-tenant-id"];
  if (!header || Array.isArray(header)) return null;
  return header;
}

function getUserId(req: import("express").Request): string {
  const header = req.headers["x-user-id"];
  if (!header || Array.isArray(header)) return "system";
  return header;
}

const dimensionTypeSchema = z.enum(dimensionTypeEnum.enumValues);

const createDimensionSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  type: dimensionTypeSchema.default("cost_center"),
  parentId: z.string().uuid().optional(),
});

const updateDimensionSchema = z.object({
  code: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  type: dimensionTypeSchema.optional(),
  parentId: z.string().uuid().optional(),
  isActive: z.boolean().optional(),
});

// GET /financial-dimensions (optional ?type=)
financialDimensionsRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const type = typeof req.query.type === "string" ? req.query.type : undefined;
  const conditions = [eq(financeFinancialDimensionsTable.tenantId, tenantId)];
  if (type) conditions.push(eq(financeFinancialDimensionsTable.type, type as typeof dimensionTypeEnum.enumValues[number]));

  const dimensions = await db
    .select()
    .from(financeFinancialDimensionsTable)
    .where(and(...conditions));

  res.json(dimensions);
});

// GET /financial-dimensions/analytic-accounts
// List analytic accounts joined with their dimension (dimensionCode/dimensionName)
financialDimensionsRouter.get("/analytic-accounts", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const rows = await db
    .select({
      id: financeAnalyticAccountsTable.id,
      tenantId: financeAnalyticAccountsTable.tenantId,
      code: financeAnalyticAccountsTable.code,
      name: financeAnalyticAccountsTable.name,
      type: financeAnalyticAccountsTable.type,
      parentId: financeAnalyticAccountsTable.parentId,
      dimensionId: financeAnalyticAccountsTable.dimensionId,
      dimensionType: financeAnalyticAccountsTable.dimensionType,
      isActive: financeAnalyticAccountsTable.isActive,
      dimensionCode: financeFinancialDimensionsTable.code,
      dimensionName: financeFinancialDimensionsTable.name,
    })
    .from(financeAnalyticAccountsTable)
    .leftJoin(
      financeFinancialDimensionsTable,
      eq(financeAnalyticAccountsTable.dimensionId, financeFinancialDimensionsTable.id)
    )
    .where(eq(financeAnalyticAccountsTable.tenantId, tenantId));

  res.json(rows);
});

// POST /financial-dimensions
financialDimensionsRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = createDimensionSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { code, name, type, parentId } = parsed.data;

  const [duplicate] = await db
    .select({ id: financeFinancialDimensionsTable.id })
    .from(financeFinancialDimensionsTable)
    .where(
      and(
        eq(financeFinancialDimensionsTable.tenantId, tenantId),
        eq(financeFinancialDimensionsTable.code, code)
      )
    )
    .limit(1);
  if (duplicate) {
    errorResponse(res, 409, "DIMENSION_EXISTS", `Dimension ${code} already exists for this tenant`);
    return;
  }

  const [created] = await db
    .insert(financeFinancialDimensionsTable)
    .values({ tenantId, code, name, type, parentId })
    .returning();

  void emitAuditEvent(tenantId, getUserId(req), "CREATE", "financial_dimension", created.id, "finance-service", "success", {
    code: created.code,
    type: created.type,
  });

  res.status(201).json(created);
});

// PATCH /financial-dimensions/:id
financialDimensionsRouter.patch("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = updateDimensionSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { id } = req.params;
  const [existing] = await db
    .select()
    .from(financeFinancialDimensionsTable)
    .where(
      and(
        eq(financeFinancialDimensionsTable.id, id),
        eq(financeFinancialDimensionsTable.tenantId, tenantId)
      )
    )
    .limit(1);
  if (!existing) {
    errorResponse(res, 404, "NOT_FOUND", "Dimension not found");
    return;
  }

  if (parsed.data.code !== undefined) {
    const [duplicate] = await db
      .select({ id: financeFinancialDimensionsTable.id })
      .from(financeFinancialDimensionsTable)
      .where(
        and(
          eq(financeFinancialDimensionsTable.tenantId, tenantId),
          eq(financeFinancialDimensionsTable.code, parsed.data.code),
          sql`${financeFinancialDimensionsTable.id} <> ${id}`
        )
      )
      .limit(1);
    if (duplicate) {
      errorResponse(res, 409, "DIMENSION_EXISTS", `Dimension ${parsed.data.code} already exists for this tenant`);
      return;
    }
  }

  const updateData: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed.data)) {
    if (value !== undefined) updateData[key] = value;
  }
  updateData["updatedAt"] = new Date();

  const [updated] = await db
    .update(financeFinancialDimensionsTable)
    .set(updateData)
    .where(
      and(
        eq(financeFinancialDimensionsTable.id, id),
        eq(financeFinancialDimensionsTable.tenantId, tenantId)
      )
    )
    .returning();

  void emitAuditEvent(tenantId, getUserId(req), "UPDATE", "financial_dimension", updated!.id, "finance-service", "success", {
    code: updated!.code,
    changedFields: Object.keys(parsed.data),
  });

  res.json(updated);
});

// DELETE /financial-dimensions/:id — soft delete
financialDimensionsRouter.delete("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id } = req.params;
  const [existing] = await db
    .select()
    .from(financeFinancialDimensionsTable)
    .where(
      and(
        eq(financeFinancialDimensionsTable.id, id),
        eq(financeFinancialDimensionsTable.tenantId, tenantId)
      )
    )
    .limit(1);
  if (!existing) {
    errorResponse(res, 404, "NOT_FOUND", "Dimension not found");
    return;
  }

  const [lineCount] = await db
    .select({ count: sql<string>`COUNT(*)` })
    .from(financeAnalyticAccountsTable)
    .where(
      and(
        eq(financeAnalyticAccountsTable.dimensionId, id),
        eq(financeAnalyticAccountsTable.tenantId, tenantId)
      )
    );

  if (parseInt(lineCount?.count ?? "0") > 0) {
    errorResponse(res, 409, "DIMENSION_IN_USE", "Dimension is referenced by analytic accounts");
    return;
  }

  await db
    .update(financeFinancialDimensionsTable)
    .set({ isActive: false, updatedAt: new Date() })
    .where(
      and(
        eq(financeFinancialDimensionsTable.id, id),
        eq(financeFinancialDimensionsTable.tenantId, tenantId)
      )
    );

  void emitAuditEvent(tenantId, getUserId(req), "DELETE", "financial_dimension", existing.id, "finance-service", "success", {
    code: existing.code,
    softDelete: true,
  });

  res.status(204).send();
});
