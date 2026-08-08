import { Router } from "express";
import { z } from "zod";
import { eq, and, isNull } from "drizzle-orm";
import { db } from "../db.js";
import {
  financeCompaniesTable,
  financeCompanyConfigsTable,
  financeCurrenciesTable,
  financeAccountsTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

export const companiesRouter = Router();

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

const createCompanySchema = z.object({
  name: z.string().min(1),
  legalName: z.string().optional(),
  registrationNumber: z.string().optional(),
  taxId: z.string().optional(),
  country: z.string().optional(),
  baseCurrency: z.string().default("USD"),
  accountingStandard: z.string().default("local"),
  fiscalYearEndMonth: z.number().int().min(1).max(12).default(12),
});

const updateCompanySchema = z.object({
  name: z.string().min(1).optional(),
  legalName: z.string().optional(),
  registrationNumber: z.string().optional(),
  taxId: z.string().optional(),
  country: z.string().optional(),
  baseCurrency: z.string().optional(),
  accountingStandard: z.string().optional(),
  fiscalYearEndMonth: z.number().int().min(1).max(12).optional(),
  isActive: z.boolean().optional(),
});

const companyConfigSchema = z.object({
  branchId: z.string().uuid().optional(),
  arControlAccountId: z.string().uuid().optional(),
  apControlAccountId: z.string().uuid().optional(),
  bankAccountId: z.string().uuid().optional(),
  cashAccountId: z.string().uuid().optional(),
  taxOutputAccountId: z.string().uuid().optional(),
  taxInputAccountId: z.string().uuid().optional(),
  retainedEarningsAccountId: z.string().uuid().optional(),
  paymentTermsDays: z.number().int().default(30),
});

const ACCOUNT_CONFIG_FIELDS = [
  "arControlAccountId",
  "apControlAccountId",
  "bankAccountId",
  "cashAccountId",
  "taxOutputAccountId",
  "taxInputAccountId",
  "retainedEarningsAccountId",
] as const;

// GET /companies — list tenant companies (optional ?active=true)
companiesRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const active = req.query.active === "true";
  const conditions = [eq(financeCompaniesTable.tenantId, tenantId)];
  if (active) conditions.push(eq(financeCompaniesTable.isActive, true));

  const companies = await db
    .select()
    .from(financeCompaniesTable)
    .where(and(...conditions));

  res.json(companies);
});

// GET /companies/:id — company + its config (global config preferred) + base currency
companiesRouter.get("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const rows = await db
    .select({
      company: financeCompaniesTable,
      config: financeCompanyConfigsTable,
    })
    .from(financeCompaniesTable)
    .leftJoin(
      financeCompanyConfigsTable,
      and(
        eq(financeCompanyConfigsTable.companyId, financeCompaniesTable.id),
        eq(financeCompanyConfigsTable.tenantId, tenantId),
        isNull(financeCompanyConfigsTable.branchId)
      )
    )
    .where(
      and(
        eq(financeCompaniesTable.id, req.params.id as string),
        eq(financeCompaniesTable.tenantId, tenantId)
      )
    );

  if (rows.length === 0) {
    errorResponse(res, 404, "NOT_FOUND", "Company not found");
    return;
  }

  const company = rows[0]!.company;
  const config = rows[0]!.config ?? null;

  const [baseCurrency] = await db
    .select()
    .from(financeCurrenciesTable)
    .where(
      and(
        eq(financeCurrenciesTable.tenantId, tenantId),
        eq(financeCurrenciesTable.code, company.baseCurrency)
      )
    )
    .limit(1);

  res.json({ ...company, config, baseCurrency: baseCurrency ?? null });
});

// POST /companies
companiesRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = createCompanySchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const [currency] = await db
    .select({ id: financeCurrenciesTable.id })
    .from(financeCurrenciesTable)
    .where(
      and(
        eq(financeCurrenciesTable.tenantId, tenantId),
        eq(financeCurrenciesTable.code, parsed.data.baseCurrency)
      )
    )
    .limit(1);
  if (!currency) {
    errorResponse(res, 409, "UNKNOWN_CURRENCY", "Base currency does not exist for this tenant");
    return;
  }

  const [created] = await db
    .insert(financeCompaniesTable)
    .values({ tenantId, ...parsed.data })
    .returning();

  void emitAuditEvent(tenantId, getUserId(req), "CREATE", "company", created.id, "finance-service", "success", {
    name: created.name,
    baseCurrency: created.baseCurrency,
    accountingStandard: created.accountingStandard,
  });

  res.status(201).json(created);
});

// PATCH /companies/:id
companiesRouter.patch("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = updateCompanySchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const [existing] = await db
    .select()
    .from(financeCompaniesTable)
    .where(
      and(
        eq(financeCompaniesTable.id, req.params.id as string),
        eq(financeCompaniesTable.tenantId, tenantId)
      )
    )
    .limit(1);
  if (!existing) {
    errorResponse(res, 404, "NOT_FOUND", "Company not found");
    return;
  }

  const updateData: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed.data)) {
    if (value !== undefined) updateData[key] = value;
  }

  if (updateData["baseCurrency"] !== undefined) {
    const [currency] = await db
      .select({ id: financeCurrenciesTable.id })
      .from(financeCurrenciesTable)
      .where(
        and(
          eq(financeCurrenciesTable.tenantId, tenantId),
          eq(financeCurrenciesTable.code, String(updateData["baseCurrency"]))
        )
      )
      .limit(1);
    if (!currency) {
      errorResponse(res, 409, "UNKNOWN_CURRENCY", "Base currency does not exist for this tenant");
      return;
    }
  }

  updateData["updatedAt"] = new Date();

  const [updated] = await db
    .update(financeCompaniesTable)
    .set(updateData)
    .where(
      and(
        eq(financeCompaniesTable.id, req.params.id as string),
        eq(financeCompaniesTable.tenantId, tenantId)
      )
    )
    .returning();

  void emitAuditEvent(tenantId, getUserId(req), "UPDATE", "company", updated!.id, "finance-service", "success", {
    name: updated!.name,
    changedFields: Object.keys(parsed.data),
  });

  res.json(updated);
});

// DELETE /companies/:id — soft delete
companiesRouter.delete("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const [existing] = await db
    .select()
    .from(financeCompaniesTable)
    .where(
      and(
        eq(financeCompaniesTable.id, req.params.id as string),
        eq(financeCompaniesTable.tenantId, tenantId)
      )
    )
    .limit(1);
  if (!existing) {
    errorResponse(res, 404, "NOT_FOUND", "Company not found");
    return;
  }

  const [config] = await db
    .select({ id: financeCompanyConfigsTable.id })
    .from(financeCompanyConfigsTable)
    .where(
      and(
        eq(financeCompanyConfigsTable.companyId, req.params.id as string),
        eq(financeCompanyConfigsTable.tenantId, tenantId)
      )
    )
    .limit(1);
  if (config) {
    errorResponse(res, 409, "HAS_CONFIG", "Company has a configuration; cannot delete it");
    return;
  }

  await db
    .update(financeCompaniesTable)
    .set({ isActive: false, updatedAt: new Date() })
    .where(
      and(
        eq(financeCompaniesTable.id, req.params.id as string),
        eq(financeCompaniesTable.tenantId, tenantId)
      )
    );

  void emitAuditEvent(tenantId, getUserId(req), "DELETE", "company", existing.id, "finance-service", "success", {
    name: existing.name,
    softDelete: true,
  });

  res.status(204).send();
});

// GET /companies/:id/config
companiesRouter.get("/:id/config", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const [company] = await db
    .select({ id: financeCompaniesTable.id })
    .from(financeCompaniesTable)
    .where(
      and(
        eq(financeCompaniesTable.id, req.params.id as string),
        eq(financeCompaniesTable.tenantId, tenantId)
      )
    )
    .limit(1);
  if (!company) {
    errorResponse(res, 404, "NOT_FOUND", "Company not found");
    return;
  }

  const [config] = await db
    .select()
    .from(financeCompanyConfigsTable)
    .where(
      and(
        eq(financeCompanyConfigsTable.companyId, req.params.id as string),
        eq(financeCompanyConfigsTable.tenantId, tenantId),
        isNull(financeCompanyConfigsTable.branchId)
      )
    )
    .limit(1);

  res.json(config ?? {});
});

// PUT /companies/:id/config — upsert config
companiesRouter.put("/:id/config", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = companyConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const [company] = await db
    .select({ id: financeCompaniesTable.id })
    .from(financeCompaniesTable)
    .where(
      and(
        eq(financeCompaniesTable.id, req.params.id as string),
        eq(financeCompaniesTable.tenantId, tenantId)
      )
    )
    .limit(1);
  if (!company) {
    errorResponse(res, 404, "NOT_FOUND", "Company not found");
    return;
  }

  const { branchId } = parsed.data;

  for (const field of ACCOUNT_CONFIG_FIELDS) {
    const value = parsed.data[field];
    if (!value) continue;
    const [acct] = await db
      .select({ id: financeAccountsTable.id })
      .from(financeAccountsTable)
      .where(and(eq(financeAccountsTable.id, value), eq(financeAccountsTable.tenantId, tenantId)))
      .limit(1);
    if (!acct) {
      errorResponse(res, 409, "INVALID_ACCOUNT", `Account ${field} does not belong to this tenant`);
      return;
    }
  }

  const branchMatch = branchId ?? null;
  const branchCondition = branchId
    ? eq(financeCompanyConfigsTable.branchId, branchId)
    : isNull(financeCompanyConfigsTable.branchId);

  const [existing] = await db
    .select()
    .from(financeCompanyConfigsTable)
    .where(
      and(
        eq(financeCompanyConfigsTable.companyId, req.params.id as string),
        eq(financeCompanyConfigsTable.tenantId, tenantId),
        branchCondition
      )
    )
    .limit(1);

  let config;
  if (existing) {
    [config] = await db
      .update(financeCompanyConfigsTable)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(financeCompanyConfigsTable.id, existing.id))
      .returning();
  } else {
    [config] = await db
      .insert(financeCompanyConfigsTable)
      .values({ tenantId, companyId: req.params.id as string, branchId: branchMatch, ...parsed.data })
      .returning();
  }

  void emitAuditEvent(tenantId, getUserId(req), "UPDATE", "company_config", config!.id, "finance-service", "success", {
    companyId: req.params.id as string,
    branchId: branchMatch,
    paymentTermsDays: config!.paymentTermsDays,
  });

  res.json(config);
});
