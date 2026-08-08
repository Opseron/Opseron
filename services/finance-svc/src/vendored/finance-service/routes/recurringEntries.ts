import { Router } from "express";
import { z } from "zod";
import { eq, and, sql, gt, asc } from "drizzle-orm";
import { db } from "../db.js";
import { financeRecurringEntriesTable, financeFiscalPeriodsTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const recurringEntriesRouter = Router();

function getTenantId(req: import("express").Request): string | null {
  const header = req.headers["x-tenant-id"];
  if (!header || Array.isArray(header)) return null;
  return header;
}

type LockClient = Pick<typeof db, "select">;

/**
 * Returns true if the fiscal period (fiscalYear/periodMonth) is closed/locked.
 * Mirrors the period-lock semantics used by payments.ts and journalEntries.ts
 * (keyed on fiscal_year + period_month + is_closed).
 * NOTE: internal.ts's recurring worker (POST /internal/process-recurring-entries)
 * must call the same checkPeriodLock helper before creating posted entries — the
 * owner of internal.ts is responsible for wiring it there.
 */
async function checkPeriodLock(tx: LockClient, tenantId: string, periodYear: number, periodMonth: number): Promise<boolean> {
  const [period] = await tx
    .select({ id: financeFiscalPeriodsTable.id })
    .from(financeFiscalPeriodsTable)
    .where(and(
      eq(financeFiscalPeriodsTable.tenantId, tenantId),
      eq(financeFiscalPeriodsTable.fiscalYear, periodYear),
      eq(financeFiscalPeriodsTable.periodMonth, periodMonth),
      eq(financeFiscalPeriodsTable.isClosed, true),
    ))
    .limit(1);
  return !!period;
}

// ─── Validation schemas ───────────────────────────────────────────────────────

const journalLineSchema = z.object({
  accountId: z.string().uuid(),
  description: z.string().default(""),
  debit: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  credit: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
});

const createRecurringEntrySchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  frequency: z.enum(["monthly", "quarterly", "annually", "weekly"]),
  dayOfMonth: z.number().int().min(1).max(28).default(1),
  nextRunDate: z.string().datetime(),
  endDate: z.string().datetime().optional(),
  currency: z.string().length(3).default("USD"),
  totalAmount: z.string().regex(/^\d+(\.\d+)?$/),
  journalLines: z.array(journalLineSchema).min(2),
});

const updateRecurringEntrySchema = createRecurringEntrySchema.partial().extend({
  isActive: z.boolean().optional(),
});

// ─── Helper: compute next N scheduled dates ───────────────────────────────────

function advanceDate(date: Date, frequency: string, dayOfMonth: number): Date {
  const next = new Date(date);
  switch (frequency) {
    case "weekly":
      next.setDate(next.getDate() + 7);
      break;
    case "monthly":
      next.setMonth(next.getMonth() + 1);
      next.setDate(Math.min(dayOfMonth, 28));
      break;
    case "quarterly":
      next.setMonth(next.getMonth() + 3);
      next.setDate(Math.min(dayOfMonth, 28));
      break;
    case "annually":
      next.setFullYear(next.getFullYear() + 1);
      next.setDate(Math.min(dayOfMonth, 28));
      break;
  }
  return next;
}

function getNextScheduledDates(
  startDate: Date,
  frequency: string,
  dayOfMonth: number,
  endDate: Date | null | undefined,
  count: number,
): string[] {
  const dates: string[] = [];
  let current = new Date(startDate);
  while (dates.length < count) {
    if (endDate && current > endDate) break;
    dates.push(current.toISOString());
    current = advanceDate(current, frequency, dayOfMonth);
  }
  return dates;
}

// ─── Routes ───────────────────────────────────────────────────────────────────

// GET /recurring-entries
recurringEntriesRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const page = Math.max(1, parseInt(String(req.query["page"] ?? "1")));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query["limit"] ?? "50"))));
  const cursor = req.query["cursor"] as string | undefined;

  const conditions = [eq(financeRecurringEntriesTable.tenantId, tenantId)];
  if (cursor) conditions.push(gt(financeRecurringEntriesTable.id, cursor));

  const rows = await db
    .select()
    .from(financeRecurringEntriesTable)
    .where(and(...conditions))
    .orderBy(asc(financeRecurringEntriesTable.id))
    .limit(limit);

  const nextCursor = rows.length === limit ? (rows.at(-1)?.["id"] ?? null) : null;
  res.json({ data: rows, page, limit, nextCursor });
});

// GET /recurring-entries/:id
recurringEntriesRouter.get("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const entry = await db.query.financeRecurringEntriesTable.findFirst({
    where: and(
      eq(financeRecurringEntriesTable.id, req.params.id as string),
      eq(financeRecurringEntriesTable.tenantId, tenantId)
    ),
  });
  if (!entry) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }

  res.json(entry);
});

// GET /recurring-entries/:id/schedule — next 12 scheduled dates
recurringEntriesRouter.get("/:id/schedule", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const entry = await db.query.financeRecurringEntriesTable.findFirst({
    where: and(
      eq(financeRecurringEntriesTable.id, req.params.id as string),
      eq(financeRecurringEntriesTable.tenantId, tenantId)
    ),
  });
  if (!entry) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }

  const dates = getNextScheduledDates(
    entry.nextRunDate,
    entry.frequency,
    entry.dayOfMonth,
    entry.endDate,
    12,
  );

  res.json({ entryId: entry.id, scheduledDates: dates });
});

// POST /recurring-entries
recurringEntriesRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const parsed = createRecurringEntrySchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { nextRunDate, endDate, ...rest } = parsed.data;

  const [created] = await db
    .insert(financeRecurringEntriesTable)
    .values({
      tenantId,
      ...rest,
      nextRunDate: new Date(nextRunDate),
      endDate: endDate ? new Date(endDate) : null,
    })
    .returning();

  res.status(201).json(created);
});

// PATCH /recurring-entries/:id
recurringEntriesRouter.patch("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const parsed = updateRecurringEntrySchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { nextRunDate, endDate, ...rest } = parsed.data;
  const updateData: Record<string, unknown> = { ...rest, updatedAt: new Date() };
  if (nextRunDate !== undefined) updateData["nextRunDate"] = new Date(nextRunDate);
  if (endDate !== undefined) updateData["endDate"] = new Date(endDate);

  const [updated] = await db
    .update(financeRecurringEntriesTable)
    .set(updateData)
    .where(
      and(
        eq(financeRecurringEntriesTable.id, req.params.id as string),
        eq(financeRecurringEntriesTable.tenantId, tenantId)
      )
    )
    .returning();

  if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }
  res.json(updated);
});

// DELETE /recurring-entries/:id — soft delete (set isActive=false)
recurringEntriesRouter.delete("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [updated] = await db
    .update(financeRecurringEntriesTable)
    .set({ isActive: false, updatedAt: new Date() })
    .where(
      and(
        eq(financeRecurringEntriesTable.id, req.params.id as string),
        eq(financeRecurringEntriesTable.tenantId, tenantId)
      )
    )
    .returning();

  if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }
  res.status(204).send();
});

// POST /recurring-entries/:id/execute — manually trigger a recurring entry now
recurringEntriesRouter.post("/:id/execute", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const entry = await db.query.financeRecurringEntriesTable.findFirst({
    where: and(
      eq(financeRecurringEntriesTable.id, req.params.id as string),
      eq(financeRecurringEntriesTable.tenantId, tenantId)
    ),
  });
  if (!entry) { errorResponse(res, 404, "NOT_FOUND", "Not found"); return; }
  if (!entry.isActive) { errorResponse(res, 409, "CONFLICT", "Cannot execute an inactive recurring entry"); return; }

  const now = new Date();
  const periodYear = now.getFullYear();
  const periodMonth = now.getMonth() + 1;
  const postedById = req.headers["x-user-id"] as string || "system";
  const entryNumber = `REC-${entry.id.slice(0, 8)}-${Date.now()}`;

  // Refuse to post into a closed fiscal period
  if (await checkPeriodLock(db, tenantId, periodYear, periodMonth)) {
    errorResponse(res, 422, "ERROR_422", "PERIOD_LOCKED");
    return;
  }

  const lines = entry.journalLines as { accountId: string; description: string; debit: string; credit: string }[];

  const { financeJournalEntriesTable, financeJournalLinesTable, financeAccountsTable } = await import("../schema/index.js");

  const result = await db.transaction(async (tx) => {
    const [je] = await tx
      .insert(financeJournalEntriesTable)
      .values({
        tenantId,
        entryNumber,
        status: "posted",
        description: entry.description ?? entry.name,
        referenceType: "recurring_entry",
        referenceId: entry.id,
        periodYear,
        periodMonth,
        postedById,
        postedAt: now,
      })
      .returning();

    await tx.insert(financeJournalLinesTable).values(
      lines.map(l => ({
        journalEntryId: je.id,
        tenantId,
        accountId: l.accountId,
        debit: l.debit,
        credit: l.credit,
        description: l.description || undefined,
      }))
    );

    // Update running balances
    for (const l of lines) {
      const net = parseFloat(l.debit) - parseFloat(l.credit);
      if (net !== 0) {
        await tx
          .update(financeAccountsTable)
          .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${net}` })
          .where(and(eq(financeAccountsTable.id, l.accountId), eq(financeAccountsTable.tenantId, tenantId)));
      }
    }

    // Advance nextRunDate
    const nextDate = advanceDate(entry.nextRunDate, entry.frequency, entry.dayOfMonth);
    const [updatedEntry] = await tx
      .update(financeRecurringEntriesTable)
      .set({ lastRunDate: now, nextRunDate: nextDate, updatedAt: now })
      .where(eq(financeRecurringEntriesTable.id, entry.id))
      .returning();

    return { journalEntry: je, updatedEntry };
  });

  res.status(201).json(result);
});

// ─── Internal: process recurring entries (called by job-service) ──────────────

export { advanceDate, getNextScheduledDates };
