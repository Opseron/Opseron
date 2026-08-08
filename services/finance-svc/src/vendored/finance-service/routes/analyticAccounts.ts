import { Router } from "express";
import { z } from "zod";
import { eq, and, sql } from "drizzle-orm";
import { db } from "../db.js";
import {
  financeAnalyticAccountsTable,
  financeJournalLinesTable,
  financeJournalEntriesTable,
  financeAccountsTable,
  financeFinancialDimensionsTable,
  dimensionTypeEnum,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

export const analyticAccountsRouter = Router();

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

const createSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(["cost_center", "profit_center", "project"]).optional().default("cost_center"),
  parentId: z.string().uuid().optional(),
  dimensionId: z.string().uuid().optional(),
  dimensionType: dimensionTypeSchema.optional(),
  isActive: z.boolean().optional().default(true),
});

const updateSchema = createSchema.partial();

type DimensionTypeValue = typeof dimensionTypeEnum.enumValues[number];

async function resolveDimension(
  tenantId: string,
  dimensionId: string | undefined,
  dimensionType: string | undefined,
  res: import("express").Response
): Promise<DimensionTypeValue | undefined | null> {
  // null = resolved with no dimensionType to persist; string = resolved dimensionType
  if (!dimensionId) {
    if (dimensionType === undefined) return null;
    return dimensionType as DimensionTypeValue;
  }
  const [dimension] = await db
    .select({ type: financeFinancialDimensionsTable.type })
    .from(financeFinancialDimensionsTable)
    .where(
      and(
        eq(financeFinancialDimensionsTable.id, dimensionId),
        eq(financeFinancialDimensionsTable.tenantId, tenantId)
      )
    )
    .limit(1);
  if (!dimension) {
    errorResponse(res, 409, "INVALID_DIMENSION", "Dimension not found for this tenant");
    return undefined;
  }
  if (dimensionType !== undefined && dimensionType !== dimension.type) {
    errorResponse(res, 422, "DIMENSION_TYPE_MISMATCH", `Dimension type is ${dimension.type}, got ${dimensionType}`);
    return undefined;
  }
  return dimension.type;
}

// GET /analytic-accounts
analyticAccountsRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const rows = await db
    .select()
    .from(financeAnalyticAccountsTable)
    .where(eq(financeAnalyticAccountsTable.tenantId, tenantId));

  res.json(rows);
});

// POST /analytic-accounts
analyticAccountsRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { code, name, type, parentId, isActive, dimensionId, dimensionType: requestedDimensionType } = parsed.data;

  const resolvedDimensionType = await resolveDimension(tenantId, dimensionId, requestedDimensionType, res);
  if (resolvedDimensionType === undefined) return;

  const [created] = await db
    .insert(financeAnalyticAccountsTable)
    .values({
      tenantId,
      code,
      name,
      type,
      parentId,
      isActive,
      dimensionId,
      dimensionType: resolvedDimensionType ?? undefined,
    })
    .returning();

  void emitAuditEvent(tenantId, getUserId(req), "CREATE", "analytic_account", created.id, "finance-service", "success", {
    code: created.code,
    dimensionId: created.dimensionId ?? null,
    dimensionType: created.dimensionType ?? null,
  });

  res.status(201).json(created);
});

// PATCH /analytic-accounts/:id
analyticAccountsRouter.patch("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { dimensionId, dimensionType: requestedDimensionType } = parsed.data;

  const resolvedDimensionType = await resolveDimension(tenantId, dimensionId, requestedDimensionType, res);
  if (resolvedDimensionType === undefined) return;

  const updateData: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed.data)) {
    if (value === undefined) continue;
    if (key === "force") continue;
    updateData[key] = value;
  }

  if (dimensionId) {
    updateData["dimensionId"] = dimensionId;
    updateData["dimensionType"] = resolvedDimensionType;
  } else {
    delete updateData["dimensionType"];
    if (requestedDimensionType !== undefined) {
      updateData["dimensionType"] = requestedDimensionType;
    } else {
      delete updateData["dimensionId"];
    }
  }

  const [updated] = await db
    .update(financeAnalyticAccountsTable)
    .set({ ...updateData, updatedAt: new Date() })
    .where(
      and(
        eq(financeAnalyticAccountsTable.id, req.params.id as string),
        eq(financeAnalyticAccountsTable.tenantId, tenantId)
      )
    )
    .returning();

  if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }

  void emitAuditEvent(tenantId, getUserId(req), "UPDATE", "analytic_account", updated.id, "finance-service", "success", {
    code: updated.code,
    changedFields: Object.keys(parsed.data),
  });

  res.json(updated);
});

// DELETE /analytic-accounts/:id
analyticAccountsRouter.delete("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [deleted] = await db
    .delete(financeAnalyticAccountsTable)
    .where(
      and(
        eq(financeAnalyticAccountsTable.id, req.params.id as string),
        eq(financeAnalyticAccountsTable.tenantId, tenantId)
      )
    )
    .returning();

  if (!deleted) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }
  res.status(204).send();
});

// GET /analytic-accounts/:id/report
// Returns all journal lines tagged to this analytic account with totals
analyticAccountsRouter.get("/:id/report", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const account = await db.query.financeAnalyticAccountsTable.findFirst({
    where: and(
      eq(financeAnalyticAccountsTable.id, req.params.id as string),
      eq(financeAnalyticAccountsTable.tenantId, tenantId)
    ),
  });
  if (!account) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }

  const lines = await db
    .select({
      lineId: financeJournalLinesTable.id,
      journalEntryId: financeJournalLinesTable.journalEntryId,
      accountId: financeJournalLinesTable.accountId,
      accountName: financeAccountsTable.name,
      accountCode: financeAccountsTable.code,
      accountType: financeAccountsTable.type,
      debit: financeJournalLinesTable.debit,
      credit: financeJournalLinesTable.credit,
      description: financeJournalLinesTable.description,
      periodYear: financeJournalEntriesTable.periodYear,
      periodMonth: financeJournalEntriesTable.periodMonth,
      entryNumber: financeJournalEntriesTable.entryNumber,
      postedAt: financeJournalEntriesTable.postedAt,
    })
    .from(financeJournalLinesTable)
    .innerJoin(
      financeJournalEntriesTable,
      eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id)
    )
    .innerJoin(
      financeAccountsTable,
      eq(financeJournalLinesTable.accountId, financeAccountsTable.id)
    )
    .where(
      and(
        eq(financeJournalLinesTable.analyticAccountId, req.params.id as string),
        eq(financeJournalLinesTable.tenantId, tenantId),
        eq(financeJournalEntriesTable.status, "posted")
      )
    );

  const totalDebit = lines.reduce((s, l) => s + parseFloat(l.debit), 0);
  const totalCredit = lines.reduce((s, l) => s + parseFloat(l.credit), 0);

  res.json({
    account,
    lines,
    summary: {
      totalDebit: totalDebit.toFixed(4),
      totalCredit: totalCredit.toFixed(4),
      netBalance: (totalDebit - totalCredit).toFixed(4),
    },
  });
});

// GET /analytic-accounts/profit-loss
// Returns revenue vs expense breakdown per analytic account
analyticAccountsRouter.get("/profit-loss", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const { from, to } = req.query as { from?: string; to?: string };

  const accounts = await db
    .select()
    .from(financeAnalyticAccountsTable)
    .where(
      and(
        eq(financeAnalyticAccountsTable.tenantId, tenantId),
        eq(financeAnalyticAccountsTable.isActive, true)
      )
    );

  const results = await Promise.all(
    accounts.map(async (acc) => {
      const conditions = [
        eq(financeJournalLinesTable.analyticAccountId, acc.id),
        eq(financeJournalLinesTable.tenantId, tenantId),
        eq(financeJournalEntriesTable.status, "posted"),
      ];
      if (from) {
        conditions.push(sql`${financeJournalEntriesTable.postedAt} >= ${new Date(from)}`);
      }
      if (to) {
        conditions.push(sql`${financeJournalEntriesTable.postedAt} <= ${new Date(to)}`);
      }

      const lines = await db
        .select({
          accountType: financeAccountsTable.type,
          debit: financeJournalLinesTable.debit,
          credit: financeJournalLinesTable.credit,
        })
        .from(financeJournalLinesTable)
        .innerJoin(
          financeJournalEntriesTable,
          eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id)
        )
        .innerJoin(
          financeAccountsTable,
          eq(financeJournalLinesTable.accountId, financeAccountsTable.id)
        )
        .where(and(...conditions));

      let revenue = 0, expenses = 0;
      for (const l of lines) {
        const net = parseFloat(l.credit) - parseFloat(l.debit);
        if (l.accountType === "revenue") revenue += net;
        if (l.accountType === "expense") expenses += parseFloat(l.debit) - parseFloat(l.credit);
      }

      return {
        analyticAccountId: acc.id,
        code: acc.code,
        name: acc.name,
        type: acc.type,
        revenue: revenue.toFixed(4),
        expenses: expenses.toFixed(4),
        profit: (revenue - expenses).toFixed(4),
      };
    })
  );

  res.json(results);
});
