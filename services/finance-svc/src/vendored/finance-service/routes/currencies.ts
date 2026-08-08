import { Router } from "express";
import { z } from "zod";
import { eq, and, ne } from "drizzle-orm";
import { db } from "../db.js";
import { financeCurrenciesTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

export const currenciesRouter = Router();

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

const createCurrencySchema = z.object({
  code: z.string().min(1).max(8),
  name: z.string().optional(),
  symbol: z.string().optional(),
  isBase: z.boolean().optional().default(false),
  isReporting: z.boolean().optional().default(false),
  decimalPlaces: z.number().int().min(0).max(6).optional().default(2),
});

const updateCurrencySchema = z.object({
  code: z.string().min(1).max(8).optional(),
  name: z.string().optional(),
  symbol: z.string().optional(),
  isBase: z.boolean().optional(),
  isReporting: z.boolean().optional(),
  decimalPlaces: z.number().int().min(0).max(6).optional(),
  isActive: z.boolean().optional(),
});

async function assertNoBaseExists(tenantId: string, excludeId?: string): Promise<boolean> {
  const conditions = [
    eq(financeCurrenciesTable.tenantId, tenantId),
    eq(financeCurrenciesTable.isBase, true),
  ];
  if (excludeId) conditions.push(ne(financeCurrenciesTable.id, excludeId));
  const [row] = await db
    .select({ id: financeCurrenciesTable.id })
    .from(financeCurrenciesTable)
    .where(and(...conditions))
    .limit(1);
  return !row;
}

async function assertNoReportingExists(tenantId: string, excludeId?: string): Promise<boolean> {
  const conditions = [
    eq(financeCurrenciesTable.tenantId, tenantId),
    eq(financeCurrenciesTable.isReporting, true),
  ];
  if (excludeId) conditions.push(ne(financeCurrenciesTable.id, excludeId));
  const [row] = await db
    .select({ id: financeCurrenciesTable.id })
    .from(financeCurrenciesTable)
    .where(and(...conditions))
    .limit(1);
  return !row;
}

// GET /currencies
currenciesRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const currencies = await db
    .select()
    .from(financeCurrenciesTable)
    .where(eq(financeCurrenciesTable.tenantId, tenantId));

  res.json(currencies);
});

// POST /currencies
currenciesRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = createCurrencySchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { code, name, symbol, isBase, isReporting, decimalPlaces } = parsed.data;

  const [duplicate] = await db
    .select({ id: financeCurrenciesTable.id })
    .from(financeCurrenciesTable)
    .where(
      and(
        eq(financeCurrenciesTable.tenantId, tenantId),
        eq(financeCurrenciesTable.code, code)
      )
    )
    .limit(1);
  if (duplicate) {
    errorResponse(res, 409, "CURRENCY_EXISTS", `Currency ${code} already exists for this tenant`);
    return;
  }

  if (isBase && !(await assertNoBaseExists(tenantId))) {
    errorResponse(res, 409, "BASE_CURRENCY_EXISTS", "A base currency already exists for this tenant");
    return;
  }

  if (isReporting && !(await assertNoReportingExists(tenantId))) {
    errorResponse(res, 409, "REPORTING_CURRENCY_EXISTS", "A reporting currency already exists for this tenant");
    return;
  }

  const [created] = await db
    .insert(financeCurrenciesTable)
    .values({ tenantId, code, name, symbol, isBase, isReporting, decimalPlaces })
    .returning();

  void emitAuditEvent(tenantId, getUserId(req), "CREATE", "currency", created.id, "finance-service", "success", {
    code: created.code,
    isBase: created.isBase,
    isReporting: created.isReporting,
  });

  res.status(201).json(created);
});

// PATCH /currencies/:id
currenciesRouter.patch("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = updateCurrencySchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { id } = req.params;
  const [existing] = await db
    .select()
    .from(financeCurrenciesTable)
    .where(and(eq(financeCurrenciesTable.id, id), eq(financeCurrenciesTable.tenantId, tenantId)))
    .limit(1);
  if (!existing) {
    errorResponse(res, 404, "NOT_FOUND", "Currency not found");
    return;
  }

  if (parsed.data.code !== undefined) {
    const [duplicate] = await db
      .select({ id: financeCurrenciesTable.id })
      .from(financeCurrenciesTable)
      .where(
        and(
          eq(financeCurrenciesTable.tenantId, tenantId),
          eq(financeCurrenciesTable.code, parsed.data.code),
          ne(financeCurrenciesTable.id, id)
        )
      )
      .limit(1);
    if (duplicate) {
      errorResponse(res, 409, "CURRENCY_EXISTS", `Currency ${parsed.data.code} already exists for this tenant`);
      return;
    }
  }

  if (parsed.data.isBase === true && !(await assertNoBaseExists(tenantId, id))) {
    errorResponse(res, 409, "BASE_CURRENCY_EXISTS", "A base currency already exists for this tenant");
    return;
  }

  if (parsed.data.isReporting === true && !(await assertNoReportingExists(tenantId, id))) {
    errorResponse(res, 409, "REPORTING_CURRENCY_EXISTS", "A reporting currency already exists for this tenant");
    return;
  }

  const updateData: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed.data)) {
    if (value !== undefined) updateData[key] = value;
  }
  updateData["updatedAt"] = new Date();

  const [updated] = await db
    .update(financeCurrenciesTable)
    .set(updateData)
    .where(and(eq(financeCurrenciesTable.id, id), eq(financeCurrenciesTable.tenantId, tenantId)))
    .returning();

  void emitAuditEvent(tenantId, getUserId(req), "UPDATE", "currency", updated!.id, "finance-service", "success", {
    code: updated!.code,
    changedFields: Object.keys(parsed.data),
  });

  res.json(updated);
});

// DELETE /currencies/:id — soft delete
currenciesRouter.delete("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id } = req.params;
  const [existing] = await db
    .select()
    .from(financeCurrenciesTable)
    .where(and(eq(financeCurrenciesTable.id, id), eq(financeCurrenciesTable.tenantId, tenantId)))
    .limit(1);
  if (!existing) {
    errorResponse(res, 404, "NOT_FOUND", "Currency not found");
    return;
  }

  if (existing.isBase) {
    errorResponse(res, 409, "BASE_CURRENCY", "Cannot delete the base currency");
    return;
  }

  await db
    .update(financeCurrenciesTable)
    .set({ isActive: false, updatedAt: new Date() })
    .where(and(eq(financeCurrenciesTable.id, id), eq(financeCurrenciesTable.tenantId, tenantId)));

  void emitAuditEvent(tenantId, getUserId(req), "DELETE", "currency", existing.id, "finance-service", "success", {
    code: existing.code,
    softDelete: true,
  });

  res.status(204).send();
});
