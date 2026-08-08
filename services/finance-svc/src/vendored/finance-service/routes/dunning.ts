import { Router } from "express";
import { z } from "zod";
import { eq, and, ne, desc } from "drizzle-orm";
import { db } from "../db.js";
import {
  financeDunningRunsTable,
  financeCustomerInvoicesTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

export const dunningRouter = Router();
const AUTH_SERVICE_URL = process.env["AUTH_SERVICE_URL"] ?? "http://localhost:3001";
const NOTIFICATION_SERVICE_URL = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";

function getTenantId(req: import("express").Request): string | null {
  const h = req.headers["x-tenant-id"];
  return !h || Array.isArray(h) ? null : h;
}

// Dunning level thresholds (days overdue)
const DUNNING_LEVELS = [
  { level: "reminder" as const, minDays: 1, maxDays: 14 },
  { level: "warning" as const, minDays: 15, maxDays: 30 },
  { level: "final_notice" as const, minDays: 31, maxDays: 60 },
  { level: "collections" as const, minDays: 61, maxDays: Infinity },
];

export function getDunningLevel(daysOverdue: number) {
  return DUNNING_LEVELS.find(l => daysOverdue >= l.minDays && daysOverdue <= l.maxDays)?.level ?? "reminder";
}

// GET /dunning — list all dunning runs
dunningRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const runs = await db.select().from(financeDunningRunsTable)
    .where(eq(financeDunningRunsTable.tenantId, tenantId))
    .orderBy(desc(financeDunningRunsTable.createdAt));
  res.json(runs);
});

// GET /dunning/overdue-summary — invoices eligible for dunning
dunningRouter.get("/overdue-summary", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const now = new Date();
  const invoices = await db.select().from(financeCustomerInvoicesTable)
    .where(and(eq(financeCustomerInvoicesTable.tenantId, tenantId), ne(financeCustomerInvoicesTable.status, "paid")));
  const overdue = invoices
    .filter(inv => inv.dueDate && new Date(inv.dueDate) < now)
    .map(inv => {
      const daysOverdue = Math.floor((now.getTime() - new Date(inv.dueDate).getTime()) / 86_400_000);
      return {
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        customerId: inv.customerId,
        amountDue: inv.outstanding,
        daysOverdue,
        dunningLevel: getDunningLevel(daysOverdue),
        dueDate: inv.dueDate,
        currency: inv.currency,
      };
    })
    .sort((a, b) => b.daysOverdue - a.daysOverdue);
  res.json({ overdue, totalCount: overdue.length, totalAmount: overdue.reduce((s, i) => s + parseFloat(i.amountDue), 0) });
});

// GET /dunning/due — overdue invoices due for dunning within the from/to window
// (defect 8). Only invoices whose due date falls inside [from, to] and is in
// the past (and not fully paid) are listed. This is what a scheduler queries
// before POST /dunning/run.
dunningRouter.get("/due", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const { from, to } = req.query as Record<string, string | undefined>;
  const now = new Date();
  const fromDate = from ? new Date(from) : new Date(now.getTime() - 30 * 86_400_000);
  const toDate = to ? new Date(to) : now;
  if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime()) || fromDate > toDate) {
    errorResponse(res, 422, "ERROR_422", "Invalid from/to window");
    return;
  }

  const invoices = await db.select().from(financeCustomerInvoicesTable)
    .where(and(eq(financeCustomerInvoicesTable.tenantId, tenantId), ne(financeCustomerInvoicesTable.status, "paid")));

  const due = invoices
    .filter(inv => {
      if (!inv.dueDate) return false;
      const due = new Date(inv.dueDate);
      return due >= fromDate && due <= toDate && due < now;
    })
    .map(inv => {
      const daysOverdue = Math.floor((now.getTime() - new Date(inv.dueDate).getTime()) / 86_400_000);
      return {
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        customerId: inv.customerId,
        amountDue: inv.outstanding,
        daysOverdue,
        dunningLevel: getDunningLevel(daysOverdue),
        dueDate: inv.dueDate,
        currency: inv.currency,
      };
    })
    .sort((a, b) => b.daysOverdue - a.daysOverdue);

  res.json({
    due,
    totalCount: due.length,
    totalAmount: due.reduce((s, i) => s + parseFloat(i.amountDue), 0),
    window: { from: fromDate, to: toDate },
  });
});

// POST /dunning/run — idempotent dunning run scoped to a from/to window
// (defect 8). Only invoices whose due date falls inside [from, to] are
// considered; the default window is (today - intervalDays, now]. Runs that
// already exist for an invoice+level (pending/sent, or created within this
// same window) are never duplicated.
dunningRouter.post("/run", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const now = new Date();
  let intervalDays = 30;
  try {
    const tenantResp = await fetch(`${AUTH_SERVICE_URL}/tenants/current`, {
      headers: { "x-tenant-id": tenantId },
    });
    if (tenantResp.ok) {
      const payload = await tenantResp.json() as { dunningIntervalDays?: number; dunning_interval_days?: number };
      intervalDays = Number(payload.dunningIntervalDays ?? payload.dunning_interval_days ?? 30);
    }
  } catch {
    // use default
  }
  const { from, to } = req.query as Record<string, string | undefined>;
  const fromDate = from ? new Date(from) : new Date(now.getTime() - intervalDays * 86_400_000);
  const toDate = to ? new Date(to) : now;
  if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime()) || fromDate > toDate) {
    errorResponse(res, 422, "ERROR_422", "Invalid from/to window");
    return;
  }
  const invoices = await db.select().from(financeCustomerInvoicesTable)
    .where(and(eq(financeCustomerInvoicesTable.tenantId, tenantId), ne(financeCustomerInvoicesTable.status, "paid")));
  const overdue = invoices.filter((inv) => {
    if (!inv.dueDate) return false;
    const due = new Date(inv.dueDate);
    return due >= fromDate && due <= toDate && due < now;
  });

  const created: typeof financeDunningRunsTable.$inferSelect[] = [];
  const skipped: { invoiceId: string; level: string }[] = [];

  await db.transaction(async (tx) => {
    for (const inv of overdue) {
      const daysOverdue = Math.floor((now.getTime() - new Date(inv.dueDate).getTime()) / 86_400_000);
      const level = getDunningLevel(daysOverdue);
      // Idempotency: never duplicate an active (pending/sent) run for the same
      // invoice+level, and never re-create a run for this same window.
      const existing = await tx.select().from(financeDunningRunsTable)
        .where(and(
          eq(financeDunningRunsTable.tenantId, tenantId),
          eq(financeDunningRunsTable.customerInvoiceId, inv.id),
          eq(financeDunningRunsTable.level, level),
        ))
        .orderBy(desc(financeDunningRunsTable.createdAt))
        .limit(1);
      if (existing.length > 0) {
        const latest = existing[0];
        const inWindow = latest.createdAt >= fromDate && latest.createdAt <= toDate;
        if (latest.status === "pending" || latest.status === "sent" || inWindow) {
          skipped.push({ invoiceId: inv.id, level });
          continue;
        }
      }
      const [run] = await tx.insert(financeDunningRunsTable).values({
        tenantId,
        customerInvoiceId: inv.id,
        level,
        status: "pending",
        daysOverdue,
        amountDue: inv.outstanding,
      }).returning();
      created.push(run);
    }
  });

  for (const run of created) {
    void emitAuditEvent(tenantId, (req.headers["x-user-id"] as string) ?? "system", "dunning_run.created", "dunning_run", run.id, "finance-service", "success", { customerInvoiceId: run.customerInvoiceId, level: run.level, daysOverdue: run.daysOverdue, amountDue: run.amountDue });
    fetch(`${NOTIFICATION_SERVICE_URL}/api/notifications`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
      },
      body: JSON.stringify({
        type: "alert",
        title: "finance.dunning.overdueAlert",
        message: "finance.dunning.overdueAlert",
        routingUrl: `/finance/invoices/${run.customerInvoiceId}/overview`,
      }),
    }).catch(() => {});
  }
  res.status(201).json({ window: { from: fromDate, to: toDate }, processed: overdue.length, created: created.length, skipped: skipped.length, runs: created });
});

// POST /dunning/:id/send — mark as sent
dunningRouter.post("/:id/send", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const [run] = await db.select().from(financeDunningRunsTable)
    .where(and(eq(financeDunningRunsTable.id, req.params.id as string), eq(financeDunningRunsTable.tenantId, tenantId))).limit(1);
  if (!run) { errorResponse(res, 404, "NOT_FOUND", "Dunning run not found"); return; }
  const [updated] = await db.update(financeDunningRunsTable)
    .set({ status: "sent", sentAt: new Date(), updatedAt: new Date() })
    .where(eq(financeDunningRunsTable.id, run.id)).returning();
  void emitAuditEvent(tenantId, (req.headers["x-user-id"] as string) ?? "system", "dunning_run.started", "dunning_run", run.id, "finance-service", "success", { customerInvoiceId: run.customerInvoiceId, level: run.level });
  res.json(updated);
});

// POST /dunning/:id/resolve — mark as resolved
dunningRouter.post("/:id/resolve", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const noteSchema = z.object({ notes: z.string().optional() });
  const p = noteSchema.safeParse(req.body);
  const [run] = await db.select().from(financeDunningRunsTable)
    .where(and(eq(financeDunningRunsTable.id, req.params.id as string), eq(financeDunningRunsTable.tenantId, tenantId))).limit(1);
  if (!run) { errorResponse(res, 404, "NOT_FOUND", "Dunning run not found"); return; }
  const [updated] = await db.update(financeDunningRunsTable)
    .set({ status: "resolved", resolvedAt: new Date(), notes: p.success ? p.data.notes : undefined, updatedAt: new Date() })
    .where(eq(financeDunningRunsTable.id, run.id)).returning();
  void emitAuditEvent(tenantId, (req.headers["x-user-id"] as string) ?? "system", "dunning_run.status_changed", "dunning_run", run.id, "finance-service", "success", { status: "resolved", notes: p.success ? p.data.notes : undefined });
  res.json(updated);
});
