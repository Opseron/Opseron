import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import {
  financeTaxRatesTable,
  financeFiscalPositionsTable,
  financeAccountsTable,
} from "../schema/index.js";
import type { FinanceTaxRate } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const taxRatesRouter = Router();
export const fiscalPositionsRouter = Router();

function getTenantId(req: import("express").Request): string | null {
  const header = req.headers["x-tenant-id"];
  if (!header || Array.isArray(header)) return null;
  return header;
}

/**
 * Pure function: compute tax amount for a line total given a tax rate record.
 * Returns the tax amount rounded to 4 decimal places.
 */
export function computeTax(lineTotal: number, taxRate: FinanceTaxRate): number {
  return parseFloat((lineTotal * (parseFloat(taxRate.rate) / 100)).toFixed(4));
}

/**
 * Resolve effective tax rate IDs after applying fiscal position substitution.
 * Returns a map of original taxRateId → effective taxRateId.
 */
export function applyFiscalPosition(
  taxRateIds: string[],
  taxMappings: { fromTaxId: string; toTaxId: string }[] | null | undefined
): Map<string, string> {
  const result = new Map<string, string>();
  for (const id of taxRateIds) {
    const mapping = taxMappings?.find((m) => m.fromTaxId === id);
    result.set(id, mapping ? mapping.toTaxId : id);
  }
  return result;
}

// ─── Tax Rates CRUD ──────────────────────────────────────────────────────────

const createTaxRateSchema = z.object({
  name: z.string().min(1),
  rate: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  taxType: z.enum(["vat", "sales_tax", "withholding", "custom"]).default("vat"),
  accountId: z.string().uuid().optional(),
  isActive: z.boolean().default(true),
  country: z.string().optional(),
  region: z.string().optional(),
});

const updateTaxRateSchema = createTaxRateSchema.partial();

// GET /tax-rates
taxRatesRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const rows = await db
    .select()
    .from(financeTaxRatesTable)
    .where(eq(financeTaxRatesTable.tenantId, tenantId));

  res.json(rows);
});

// POST /tax-rates
taxRatesRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const parsed = createTaxRateSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }

  const { name, rate, taxType, accountId, isActive, country, region } = parsed.data;

  // Validate accountId belongs to tenant if provided
  if (accountId) {
    const [acct] = await db
      .select({ id: financeAccountsTable.id })
      .from(financeAccountsTable)
      .where(and(eq(financeAccountsTable.id, accountId), eq(financeAccountsTable.tenantId, tenantId)))
      .limit(1);
    if (!acct) { errorResponse(res, 422, "ERROR_422", "Account not found for this tenant"); return; }
  }

  const [created] = await db
    .insert(financeTaxRatesTable)
    .values({ tenantId, name, rate, taxType, accountId, isActive, country, region })
    .returning();

  res.status(201).json(created);
});

// PATCH /tax-rates/:id
taxRatesRouter.patch("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const { id } = req.params;
  const parsed = updateTaxRateSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }

  const [existing] = await db
    .select()
    .from(financeTaxRatesTable)
    .where(and(eq(financeTaxRatesTable.id, id), eq(financeTaxRatesTable.tenantId, tenantId)))
    .limit(1);
  if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Tax rate not found"); return; }

  const [updated] = await db
    .update(financeTaxRatesTable)
    .set(parsed.data)
    .where(and(eq(financeTaxRatesTable.id, id), eq(financeTaxRatesTable.tenantId, tenantId)))
    .returning();

  res.json(updated);
});

// DELETE /tax-rates/:id
taxRatesRouter.delete("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const { id } = req.params;
  const [existing] = await db
    .select()
    .from(financeTaxRatesTable)
    .where(and(eq(financeTaxRatesTable.id, id), eq(financeTaxRatesTable.tenantId, tenantId)))
    .limit(1);
  if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Tax rate not found"); return; }

  await db
    .delete(financeTaxRatesTable)
    .where(and(eq(financeTaxRatesTable.id, id), eq(financeTaxRatesTable.tenantId, tenantId)));

  res.status(204).send();
});

// ─── Fiscal Positions CRUD ───────────────────────────────────────────────────

const taxMappingSchema = z.object({
  fromTaxId: z.string().uuid(),
  toTaxId: z.string().uuid(),
});

const createFiscalPositionSchema = z.object({
  name: z.string().min(1),
  country: z.string().optional(),
  region: z.string().optional(),
  taxMappings: z.array(taxMappingSchema).optional(),
});

const updateFiscalPositionSchema = createFiscalPositionSchema.partial();

// GET /fiscal-positions
fiscalPositionsRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const rows = await db
    .select()
    .from(financeFiscalPositionsTable)
    .where(eq(financeFiscalPositionsTable.tenantId, tenantId));

  res.json(rows);
});

// POST /fiscal-positions
fiscalPositionsRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const parsed = createFiscalPositionSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }

  const { name, country, region, taxMappings } = parsed.data;

  const [created] = await db
    .insert(financeFiscalPositionsTable)
    .values({ tenantId, name, country, region, taxMappings: taxMappings ?? null })
    .returning();

  res.status(201).json(created);
});

// PATCH /fiscal-positions/:id
fiscalPositionsRouter.patch("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const { id } = req.params;
  const parsed = updateFiscalPositionSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }

  const [existing] = await db
    .select()
    .from(financeFiscalPositionsTable)
    .where(and(eq(financeFiscalPositionsTable.id, id), eq(financeFiscalPositionsTable.tenantId, tenantId)))
    .limit(1);
  if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Fiscal position not found"); return; }

  const updateData: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.taxMappings !== undefined) {
    updateData.taxMappings = parsed.data.taxMappings;
  }

  const [updated] = await db
    .update(financeFiscalPositionsTable)
    .set(updateData)
    .where(and(eq(financeFiscalPositionsTable.id, id), eq(financeFiscalPositionsTable.tenantId, tenantId)))
    .returning();

  res.json(updated);
});

// DELETE /fiscal-positions/:id
fiscalPositionsRouter.delete("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const { id } = req.params;
  const [existing] = await db
    .select()
    .from(financeFiscalPositionsTable)
    .where(and(eq(financeFiscalPositionsTable.id, id), eq(financeFiscalPositionsTable.tenantId, tenantId)))
    .limit(1);
  if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Fiscal position not found"); return; }

  await db
    .delete(financeFiscalPositionsTable)
    .where(and(eq(financeFiscalPositionsTable.id, id), eq(financeFiscalPositionsTable.tenantId, tenantId)));

  res.status(204).send();
});
