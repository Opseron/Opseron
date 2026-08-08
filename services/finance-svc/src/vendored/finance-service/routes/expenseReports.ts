import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import {
  financeExpenseReportsTable,
  financeExpenseLineItemsTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

export const expenseReportsRouter = Router();

const WORKFLOW_SERVICE_URL =
  process.env["WORKFLOW_SERVICE_URL"] ?? "http://localhost:3007";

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

const createExpenseReportSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  currency: z.string().default("USD"),
  lineItems: z
    .array(
      z.object({
        description: z.string().min(1),
        amount: z.string().regex(/^\d+(\.\d+)?$/),
        category: z.string().optional(),
        receiptFileId: z.string().uuid().optional(),
      })
    )
    .min(1),
});

const rejectSchema = z.object({
  reason: z.string().min(1),
});

// GET /expense-reports (must be before /:id)
expenseReportsRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const reports = await db
    .select()
    .from(financeExpenseReportsTable)
    .where(eq(financeExpenseReportsTable.tenantId, tenantId));

  res.json(reports);
});

// GET /expense-reports/:id — with line items
expenseReportsRouter.get("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const [report] = await db
    .select()
    .from(financeExpenseReportsTable)
    .where(and(eq(financeExpenseReportsTable.id, req.params.id as string), eq(financeExpenseReportsTable.tenantId, tenantId)))
    .limit(1);

  if (!report) { errorResponse(res, 404, "NOT_FOUND", "Expense report not found"); return; }

  const lineItems = await db
    .select()
    .from(financeExpenseLineItemsTable)
    .where(eq(financeExpenseLineItemsTable.expenseReportId, req.params.id as string));

  res.json({ ...report, lineItems });
});

// POST /expense-reports
expenseReportsRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = createExpenseReportSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { title, description, currency, lineItems } = parsed.data;
  const submittedById = getUserId(req);

  const totalAmount = lineItems
    .reduce((sum, item) => sum + parseFloat(item.amount), 0)
    .toFixed(4);

  const report = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(financeExpenseReportsTable)
      .values({
        tenantId,
        submittedById,
        title,
        description,
        totalAmount,
        currency,
        status: "draft",
      })
      .returning();

    await tx.insert(financeExpenseLineItemsTable).values(
      lineItems.map((item) => ({
        tenantId,
        expenseReportId: created.id,
        description: item.description,
        amount: item.amount,
        category: item.category,
        receiptFileId: item.receiptFileId,
      }))
    );

    return created;
  });

  res.status(201).json(report);
});

// POST /expense-reports/:id/submit
expenseReportsRouter.post("/:id/submit", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id } = req.params;

  const [report] = await db
    .select()
    .from(financeExpenseReportsTable)
    .where(
      and(
        eq(financeExpenseReportsTable.id, id),
        eq(financeExpenseReportsTable.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!report) {
    errorResponse(res, 404, "NOT_FOUND", "Expense report not found");
    return;
  }

  if (report.status !== "draft") {
    errorResponse(res, 409, "CONFLICT", "Expense report is not in draft status");
    return;
  }

  // Update to pending_approval
  const [updated] = await db
    .update(financeExpenseReportsTable)
    .set({ status: "pending_approval", updatedAt: new Date() })
    .where(eq(financeExpenseReportsTable.id, id))
    .returning();

  // Emit workflow trigger (fire-and-forget, errors are non-fatal)
  let workflowRunId: string | undefined;
  try {
    const response = await fetch(`${WORKFLOW_SERVICE_URL}/triggers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventType: "expense_report_submitted",
        tenantId,
        payload: {
          expenseReportId: id,
          submittedById: report.submittedById,
          totalAmount: report.totalAmount,
          currency: report.currency,
        },
      }),
    });

    if (response.ok) {
      const data = (await response.json()) as { runId?: string };
      if (data.runId) {
        workflowRunId = data.runId;
      }
    } else {
      req.log?.warn({ status: response.status }, "Workflow trigger returned non-2xx");
    }
  } catch (err) {
    req.log?.error({ err }, "Failed to emit workflow trigger for expense report");
  }

  // Store workflowRunId if we got one
  if (workflowRunId) {
    const [withRunId] = await db
      .update(financeExpenseReportsTable)
      .set({ workflowRunId })
      .where(eq(financeExpenseReportsTable.id, id))
      .returning();
    res.json(withRunId);
    return;
  }

  res.json(updated);
});

// POST /expense-reports/:id/approve
expenseReportsRouter.post("/:id/approve", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id } = req.params;

  const [report] = await db
    .select()
    .from(financeExpenseReportsTable)
    .where(
      and(
        eq(financeExpenseReportsTable.id, id),
        eq(financeExpenseReportsTable.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!report) {
    errorResponse(res, 404, "NOT_FOUND", "Expense report not found");
    return;
  }

  if (report.status !== "pending_approval" && report.status !== "submitted") {
    errorResponse(res, 409, "CONFLICT", "Expense report cannot be approved in its current status");
    return;
  }

  const approvedById = getUserId(req);

  const [updated] = await db
    .update(financeExpenseReportsTable)
    .set({
      status: "approved",
      approvedById,
      approvedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(financeExpenseReportsTable.id, id))
    .returning();

  void emitAuditEvent(tenantId, approvedById, "expense_report.approved", "expense_report", updated.id, "finance-service", "success", { title: report.title, totalAmount: report.totalAmount });

  res.json(updated);
});

// POST /expense-reports/:id/reject
expenseReportsRouter.post("/:id/reject", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id } = req.params;

  const parsed = rejectSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { reason } = parsed.data;

  const [report] = await db
    .select()
    .from(financeExpenseReportsTable)
    .where(
      and(
        eq(financeExpenseReportsTable.id, id),
        eq(financeExpenseReportsTable.tenantId, tenantId)
      )
    )
    .limit(1);

  if (!report) {
    errorResponse(res, 404, "NOT_FOUND", "Expense report not found");
    return;
  }

  if (report.status !== "pending_approval" && report.status !== "submitted") {
    errorResponse(res, 409, "CONFLICT", "Expense report cannot be rejected in its current status");
    return;
  }

  const rejectedById = getUserId(req);

  const [updated] = await db
    .update(financeExpenseReportsTable)
    .set({
      status: "rejected",
      rejectedById,
      rejectedAt: new Date(),
      rejectionReason: reason,
      updatedAt: new Date(),
    })
    .where(eq(financeExpenseReportsTable.id, id))
    .returning();

  void emitAuditEvent(tenantId, rejectedById, "expense_report.status_changed", "expense_report", updated.id, "finance-service", "success", { status: "rejected", rejectionReason: reason });

  res.json(updated);
});
