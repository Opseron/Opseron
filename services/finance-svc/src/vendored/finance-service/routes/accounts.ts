import { Router } from "express";
import { z } from "zod";
import { eq, and, sql } from "drizzle-orm";
import { db } from "../db.js";
import {
  financeAccountsTable,
  financeJournalLinesTable,
  financeJournalEntriesTable,
  financeCompaniesTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent, computeAuditChanges } from "@Opseron/shared/createService.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";

export const accountsRouter = Router();

const createAccountSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(["asset", "liability", "equity", "revenue", "expense"]),
  isActive: z.boolean().optional().default(true),
  parentId: z.string().uuid().optional(),
  companyId: z.string().uuid().optional(),
});

const updateAccountSchema = createAccountSchema.partial().extend({
  force: z.boolean().optional(),
});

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

async function countPostedLines(tenantId: string, accountId: string): Promise<number> {
  const [lineCount] = await db
    .select({ count: sql<string>`COUNT(*)` })
    .from(financeJournalLinesTable)
    .innerJoin(
      financeJournalEntriesTable,
      eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id)
    )
    .where(
      and(
        eq(financeJournalLinesTable.accountId, accountId),
        eq(financeJournalLinesTable.tenantId, tenantId),
        eq(financeJournalEntriesTable.status, "posted")
      )
    );
  return parseInt(lineCount?.count ?? "0");
}

// GET /accounts
accountsRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const accounts = await db
    .select()
    .from(financeAccountsTable)
    .where(eq(financeAccountsTable.tenantId, tenantId));

  res.json(accounts);
});

// GET /accounts/:id
accountsRouter.get("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const account = await db.query.financeAccountsTable.findFirst({
    where: and(
      eq(financeAccountsTable.id, req.params.id as string),
      eq(financeAccountsTable.tenantId, tenantId)
    ),
  });
  if (!account) { errorResponse(res, 404, "NOT_FOUND", "Account not found"); return; }

  // Fetch recent journal lines for this account
  const lines = await db
    .select({
      lineId: financeJournalLinesTable.id,
      entryNumber: financeJournalEntriesTable.entryNumber,
      status: financeJournalEntriesTable.status,
      periodYear: financeJournalEntriesTable.periodYear,
      periodMonth: financeJournalEntriesTable.periodMonth,
      debit: financeJournalLinesTable.debit,
      credit: financeJournalLinesTable.credit,
      description: financeJournalLinesTable.description,
      postedAt: financeJournalEntriesTable.postedAt,
    })
    .from(financeJournalLinesTable)
    .innerJoin(
      financeJournalEntriesTable,
      eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id)
    )
    .where(
      and(
        eq(financeJournalLinesTable.accountId, req.params.id as string),
        eq(financeJournalLinesTable.tenantId, tenantId)
      )
    )
    .limit(50);

  res.json({ ...account, recentLines: lines });
});

// POST /accounts
accountsRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = createAccountSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { code, name, type, isActive, parentId, companyId } = parsed.data;

  if (companyId) {
    const [company] = await db
      .select({ id: financeCompaniesTable.id })
      .from(financeCompaniesTable)
      .where(
        and(
          eq(financeCompaniesTable.id, companyId),
          eq(financeCompaniesTable.tenantId, tenantId)
        )
      )
      .limit(1);
    if (!company) {
      errorResponse(res, 409, "UNKNOWN_COMPANY", "Company not found for this tenant");
      return;
    }
  }

  const [created] = await db
    .insert(financeAccountsTable)
    .values({ tenantId, code, name, type, isActive, parentId, companyId })
    .returning();

  res.status(201).json(created);
});

// PATCH /accounts/:id
accountsRouter.patch("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const parsed = updateAccountSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const [existing] = await db
    .select()
    .from(financeAccountsTable)
    .where(
      and(
        eq(financeAccountsTable.id, req.params.id as string),
        eq(financeAccountsTable.tenantId, tenantId)
      )
    )
    .limit(1);
  if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Account not found"); return; }

  // Prevent deactivating an account with posted activity unless force: true
  if (parsed.data.isActive === false) {
    const postedLines = await countPostedLines(tenantId, existing.id);
    if (postedLines > 0 && !parsed.data.force) {
      errorResponse(res, 409, "ACCOUNT_HAS_ACTIVITY", "Account has posted activity; set force: true to deactivate");
      return;
    }
  }

  const { force: _force, ...updateFields } = parsed.data;

  const [updated] = await db
    .update(financeAccountsTable)
    .set({ ...updateFields, updatedAt: new Date() })
    .where(
      and(
        eq(financeAccountsTable.id, req.params.id as string),
        eq(financeAccountsTable.tenantId, tenantId)
      )
    )
    .returning();

  if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Account not found"); return; }

  void emitAuditEvent(
    tenantId,
    getUserId(req),
    "UPDATE",
    "account",
    updated.id,
    "finance-service",
    "success",
    { code: updated.code, name: updated.name, type: updated.type },
    computeAuditChanges(
      existing as unknown as Record<string, unknown>,
      updated as unknown as Record<string, unknown>
    )
  );

  res.json(updated);
});

// DELETE /accounts/:id — soft delete (deactivate)
accountsRouter.delete("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  // Check for posted journal lines before deactivating
  const [lineCount] = await db
    .select({ count: sql<string>`COUNT(*)` })
    .from(financeJournalLinesTable)
    .innerJoin(
      financeJournalEntriesTable,
      eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id)
    )
    .where(
      and(
        eq(financeJournalLinesTable.accountId, req.params.id as string),
        eq(financeJournalLinesTable.tenantId, tenantId),
        eq(financeJournalEntriesTable.status, "posted")
      )
    );

  if (parseInt(lineCount?.count ?? "0") > 0) {
    errorResponse(res, 409, "CONFLICT", "Cannot deactivate an account with posted journal entries. Deactivate it instead.");
    return;
  }

  const [updated] = await db
    .update(financeAccountsTable)
    .set({ isActive: false, updatedAt: new Date() })
    .where(
      and(
        eq(financeAccountsTable.id, req.params.id as string),
        eq(financeAccountsTable.tenantId, tenantId)
      )
    )
    .returning();

  if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Account not found"); return; }
  res.status(204).send();
});

// POST /accounts/:id/archive — archive (deactivate) an account.
// Requires finance_manager permission. Accounts with posted activity may still
// be archived, but the response includes a hasActivity warning.
accountsRouter.post("/:id/archive", requirePermission("finance_manager", "write"), async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [account] = await db
    .select()
    .from(financeAccountsTable)
    .where(
      and(
        eq(financeAccountsTable.id, req.params.id as string),
        eq(financeAccountsTable.tenantId, tenantId)
      )
    )
    .limit(1);
  if (!account) { errorResponse(res, 404, "NOT_FOUND", "Account not found"); return; }

  const postedLines = await countPostedLines(tenantId, account.id);
  const hasActivity = postedLines > 0;

  const [updated] = await db
    .update(financeAccountsTable)
    .set({ isActive: false, updatedAt: new Date() })
    .where(
      and(
        eq(financeAccountsTable.id, req.params.id as string),
        eq(financeAccountsTable.tenantId, tenantId)
      )
    )
    .returning();

  void emitAuditEvent(tenantId, getUserId(req), "ARCHIVE", "account", updated!.id, "finance-service", "success", {
    code: updated!.code,
    name: updated!.name,
    type: updated!.type,
    hasActivity,
  });

  res.json({ ...updated, archived: true, hasActivity });
});
