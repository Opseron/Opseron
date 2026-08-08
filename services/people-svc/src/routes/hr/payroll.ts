import { Router } from "express";
import type { Request, Response } from "express";
import { z } from "zod";
import { eq, and, gte, lte, isNull, or, sql, desc } from "drizzle-orm";
import { db } from "../../db.js";
import { emitWorkflowEvent, publishPlatformEvent, emitAuditEvent } from "../../../../shared/createService.js";
import { publishPayrollFinalized } from "../../kafka/producer.js";
import pino from "pino";
import {
  hrPayrollRunsTable, hrPayslipsTable, hrEmployeesTable, hrCompensationTable, hrAttendanceTable,
  hrDeductionRulesTable, hrPayslipDeductionsTable, hrSalaryComponentsTable, hrPayrollApprovalsTable,
  hrPayrollAdjustmentsTable, hrBenefitsTable, hrEmployeeBenefitsTable, hrEmployeeBankAccountsTable,
} from "../../schema/hr/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

export const payrollRouter = Router();

const logger = pino({ base: { service: "people-svc" } });

const createPayrollRunSchema = z.object({
  runDate: z.string().datetime(), periodStart: z.string().datetime(), periodEnd: z.string().datetime(),
});

// ── Wave 1 (Agent 3.3.6 E3): full payroll lifecycle.
//    The DB enum `hr_payroll_status` (lib/db/src/schema/hr.ts + init.sql) now
//    carries draft|submitted|approved|processed|paid|voided — matching
//    PAYROLL_STATUSES below. Values are persisted via parameterized SQL.
const PAYROLL_STATUSES = ["draft", "submitted", "approved", "processed", "paid", "voided"] as const;
type PayrollRunStatus = (typeof PAYROLL_STATUSES)[number];

const runStatus = (run: { status: string }): PayrollRunStatus => run.status as PayrollRunStatus;

export function periodFactor(payFrequency: string, totalHoursWorked: number): number {
  if (payFrequency === "weekly") return 4;
  if (payFrequency === "biweekly") return 2;
  if (payFrequency === "hourly") return totalHoursWorked;
  return 1; // monthly and any other cadence
}

async function getRun(tenantId: string, id: string): Promise<typeof hrPayrollRunsTable.$inferSelect | undefined> {
  const [run] = await db.select().from(hrPayrollRunsTable).where(and(eq(hrPayrollRunsTable.id, id), eq(hrPayrollRunsTable.tenantId, tenantId)));
  return run;
}

async function transitionRunStatus(
  tenantId: string,
  runId: string,
  fromStatuses: PayrollRunStatus[],
  toStatus: PayrollRunStatus,
  extra: Record<string, string | number | Date | boolean | null> = {},
): Promise<boolean> {
  const allowed = fromStatuses.length === 1
    ? sql`status = ${fromStatuses[0]}`
    : sql`status IN (${sql.join(fromStatuses.map((s) => sql`${s}`), sql`, `)})`;
  const setClauses: ReturnType<typeof sql>[] = [sql`status = ${toStatus}`, sql`updated_at = NOW()`];
  for (const [column, value] of Object.entries(extra)) {
    setClauses.push(sql`${sql.identifier(column)} = ${value}`);
  }
  const result = await db.execute(sql`
    UPDATE hr_payroll_runs
    SET ${sql.join(setClauses, sql`, `)}
    WHERE id = ${runId} AND tenant_id = ${tenantId} AND ${allowed} AND locked = false
    RETURNING id
  `);
  return (result.rows?.length ?? 0) > 0;
}

async function emitPayrollPaidEvent(tenantId: string, payrollRunId: string, totalAmount: number, currency: string) {
  try {
    await fetch(`${process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010"}/api/notifications/emit`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, "x-user-id": "system" },
      body: JSON.stringify({ type: "payroll_paid", entityType: "payroll_run", entityId: payrollRunId, payload: { payrollRunId, totalAmount, currency } }),
    });
  } catch (err) { logger.warn({ err }, "[people-svc] Failed to emit payroll_paid event"); }
}

async function postPayrollJournalEntry(tenantId: string, payrollRunId: string, totalGross: number, totalDeductions: number, totalNet: number, currency: string): Promise<{ ok: boolean; journalEntryId?: string }> {
  const financeUrl = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";
  try {
    const existing = await db.execute(sql`
      SELECT id FROM finance_journal_entries
      WHERE tenant_id = ${tenantId} AND reference_id = ${payrollRunId} AND status = 'posted'
      LIMIT 1
    `);
    const existingRow = existing.rows[0] as { id?: string } | undefined;
    if (existingRow?.id) {
      logger.warn({ payrollRunId, journalEntryId: existingRow.id }, "[people-svc] Skipping duplicate GL journal entry on retry");
      return { ok: true, journalEntryId: existingRow.id };
    }
  } catch (err) {
    logger.warn({ err, payrollRunId }, "[people-svc] Failed to check for existing GL journal entry — proceeding with post");
  }
  try {
    const now = new Date();
    const res = await fetch(`${financeUrl}/api/finance/internal/journal-entries`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, "x-user-id": "system", ...internalAuthHeaders() },
      body: JSON.stringify({
        referenceType: "payroll_run", referenceId: payrollRunId, description: `Payroll expense for run ${payrollRunId}`,
        periodYear: now.getFullYear(),
        periodMonth: now.getMonth() + 1,
        lines: [
          { accountCode: "salary_expense", debit: String(totalGross), credit: "0", description: "Payroll Expense" },
          { accountCode: "payroll_liability", debit: "0", credit: String(totalDeductions), description: "Payroll Deductions Payable" },
          { accountCode: "bank", debit: "0", credit: String(totalNet), description: "Cash / Bank" },
        ],
      }),
    });
    if (!res.ok) { logger.warn(`[people-svc] finance-service journal entry returned HTTP ${res.status}`); return { ok: false }; }
    const body = (await res.json().catch(() => ({}))) as { id?: string };
    return { ok: true, journalEntryId: body.id };
  } catch (err) { logger.warn({ err }, "[people-svc] Failed to call finance-service POST /internal/journal-entries"); return { ok: false }; }
}

async function compensatePayrollJournalEntry(tenantId: string, journalEntryId: string | undefined): Promise<void> {
  if (!journalEntryId) return;
  const financeUrl = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";
  try {
    const res = await fetch(`${financeUrl}/api/finance/internal/journal-entries/${journalEntryId}/reverse`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, "x-user-id": "system", ...internalAuthHeaders() },
    });
    if (!res.ok) { logger.warn({ journalEntryId, status: res.status }, "[people-svc] GL journal entry compensation void returned non-2xx — operator must reconcile"); }
  } catch (err) { logger.warn({ err, journalEntryId }, "[people-svc] GL journal entry compensation void call failed — operator must reconcile"); }
}

async function emitLaborCostToProjects(tenantId: string, payrollRunId: string, payslips: (typeof hrPayslipsTable.$inferSelect)[], periodStart: Date, periodEnd: Date) {
  const projectUrl = process.env["PROJECT_SERVICE_URL"] ?? "http://localhost:3007";
  for (const payslip of payslips) {
    try {
      await fetch(`${projectUrl}/internal/cost-entries/labor`, {
        method: "POST", headers: { "Content-Type": "application/json", ...internalAuthHeaders() },
        body: JSON.stringify({ tenantId, employeeId: payslip.employeeId, payslipId: payslip.id, payrollRunId, grossPay: payslip.grossPay, currency: payslip.currency, periodStart: periodStart.toISOString(), periodEnd: periodEnd.toISOString() }),
      });
    } catch (err) { logger.warn({ err, payslipId: payslip.id }, "[people-svc] Failed to emit labor cost to project-service"); }
  }
}

export function computeDeduction(rule: typeof hrDeductionRulesTable.$inferSelect, grossPay: number): number {
  if (rule.calculationMethod === "percentage") { return grossPay * (parseFloat(rule.value) / 100); }
  if (rule.calculationMethod === "fixed_amount") { return parseFloat(rule.value); }
  if (rule.calculationMethod === "tiered_bracket") {
    const brackets = rule.bracketDefinition as { upTo: number; rate: number }[] | null;
    if (!brackets || !Array.isArray(brackets)) return 0;
    let remaining = grossPay, total = 0, prev = 0;
    for (const bracket of brackets) { const taxable = Math.min(remaining, bracket.upTo - prev); total += taxable * (bracket.rate / 100); remaining -= taxable; prev = bracket.upTo; if (remaining <= 0) break; }
    return total;
  }
  return 0;
}

payrollRouter.get("/summary", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  try {
    const runs = await db.select().from(hrPayrollRunsTable).where(eq(hrPayrollRunsTable.tenantId, tenantId));
    const latest = runs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
    const payslips = latest ? await db.select().from(hrPayslipsTable).where(eq(hrPayslipsTable.payrollRunId, latest.id)) : [];
    const byCurrency: Record<string, number> = {};
    for (const p of payslips) {
      const currency = p.currency ?? "USD";
      const amount = parseFloat(String(p.netPay ?? p.grossPay ?? 0));
      byCurrency[currency] = (byCurrency[currency] ?? 0) + amount;
    }
    const totalAmount = Object.values(byCurrency).reduce((s, v) => s + v, 0);
    const currency = Object.entries(byCurrency).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "USD";
    return res.json({
      totalAmount, byCurrency: Object.entries(byCurrency).map(([c, total]) => ({ currency: c, total })),
      currency, label: "Total Net Pay", value: totalAmount.toFixed(2),
      runDate: latest?.runDate ?? null, status: latest ? String(latest.status) : null, employeeCount: payslips.length,
    });
  } catch (_e) { return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

payrollRouter.get("/payroll-runs", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { cursor, limit = "50" } = req.query as Record<string, string | undefined>;
  const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));
  const conditions = [eq(hrPayrollRunsTable.tenantId, tenantId)];
  if (cursor) conditions.push(sql`${hrPayrollRunsTable.id} > ${cursor}` as ReturnType<typeof eq>);
  const rows = await db.select().from(hrPayrollRunsTable).where(and(...conditions)).orderBy(hrPayrollRunsTable.id).limit(limitNum);
  const nextCursor = rows.length === limitNum ? (rows.at(-1)?.id ?? null) : null;
  return res.json({ items: rows, nextCursor });
});

payrollRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { cursor, limit = "50" } = req.query as Record<string, string | undefined>;
  const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));
  const conditions = [eq(hrPayrollRunsTable.tenantId, tenantId)];
  if (cursor) conditions.push(sql`${hrPayrollRunsTable.id} > ${cursor}` as ReturnType<typeof eq>);
  const rows = await db.select().from(hrPayrollRunsTable).where(and(...conditions)).orderBy(hrPayrollRunsTable.id).limit(limitNum);
  const nextCursor = rows.length === limitNum ? (rows.at(-1)?.id ?? null) : null;
  return res.json({ items: rows, nextCursor });
});

payrollRouter.post("/payroll-runs", requirePermission("hr:process_payroll"), async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createPayrollRunSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [run] = await db.insert(hrPayrollRunsTable).values({ tenantId, runDate: new Date(parsed.data.runDate), periodStart: new Date(parsed.data.periodStart), periodEnd: new Date(parsed.data.periodEnd), status: "draft" }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "payroll_run", run!.id, "hr-service", "success", { runDate: parsed.data.runDate, periodStart: parsed.data.periodStart, periodEnd: parsed.data.periodEnd });
  return res.status(201).json(run);
});

// Run detail — approval history + adjustments + payslip count (frontend hook
// useHrPayrollRun targets GET /payroll-runs/{id}).
payrollRouter.get("/payroll-runs/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const run = await getRun(tenantId, req.params.id as string);
  if (!run) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const approvals = await db.select().from(hrPayrollApprovalsTable).where(and(eq(hrPayrollApprovalsTable.payrollRunId, run.id), eq(hrPayrollApprovalsTable.tenantId, tenantId))).orderBy(desc(hrPayrollApprovalsTable.createdAt));
  const adjustments = await db.select().from(hrPayrollAdjustmentsTable).where(and(eq(hrPayrollAdjustmentsTable.payrollRunId, run.id), eq(hrPayrollAdjustmentsTable.tenantId, tenantId))).orderBy(desc(hrPayrollAdjustmentsTable.createdAt));
  const payslips = await db.select({ id: hrPayslipsTable.id }).from(hrPayslipsTable).where(and(eq(hrPayslipsTable.payrollRunId, run.id), eq(hrPayslipsTable.tenantId, tenantId)));
  return res.json({ ...run, status: String(run.status), approvals, adjustments, payslipCount: payslips.length });
});

payrollRouter.get("/payroll-runs/:id/versions", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const run = await getRun(tenantId, req.params.id as string);
  if (!run) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const versions: (typeof hrPayrollRunsTable.$inferSelect)[] = [run];
  let current = run;
  while (current.previousRunId) {
    const [prev] = await db.select().from(hrPayrollRunsTable).where(and(eq(hrPayrollRunsTable.id, current.previousRunId), eq(hrPayrollRunsTable.tenantId, tenantId)));
    if (!prev) break;
    versions.push(prev);
    current = prev;
  }
  return res.json({ versions: versions.map((v) => ({ ...v, status: String(v.status) })) });
});

payrollRouter.post("/payroll-runs/:id/submit", requirePermission("hr:process_payroll"), async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const run = await getRun(tenantId, req.params.id as string);
  if (!run) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (run.locked) return errorResponse(res, 423, "LOCKED", "Payroll run is locked");
  if (runStatus(run) !== "draft") return errorResponse(res, 422, "INVALID_STATUS", "Only draft payroll runs can be submitted");
  const ok = await transitionRunStatus(tenantId, run.id, ["draft"], "submitted");
  if (!ok) return errorResponse(res, 409, "STATE_CHANGED", "Payroll run was concurrently changed");
  const userId = req.headers["x-user-id"] as string ?? null;
  void emitWorkflowEvent(tenantId, "payroll_submitted", { payrollRunId: run.id });
  void emitAuditEvent(tenantId, userId, "STATUS_CHANGE", "payroll_run", run.id, "hr-service", "success", { status: "submitted" });
  return res.json({ ...run, status: "submitted" });
});

payrollRouter.post("/payroll-runs/:id/approve", requirePermission("hr:process_payroll"), async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const run = await getRun(tenantId, req.params.id as string);
  if (!run) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (run.locked) return errorResponse(res, 423, "LOCKED", "Payroll run is locked");
  if (runStatus(run) !== "submitted") return errorResponse(res, 422, "INVALID_STATUS", "Only submitted payroll runs can be approved");
  const userId = req.headers["x-user-id"] as string ?? null;
  const ok = await transitionRunStatus(tenantId, run.id, ["submitted"], "approved", { approved_by_id: userId, approved_at: new Date() });
  if (!ok) return errorResponse(res, 409, "STATE_CHANGED", "Payroll run was concurrently changed");
  await db.insert(hrPayrollApprovalsTable).values({ tenantId, payrollRunId: run.id, approverId: userId ?? undefined, level: 1, decision: "approved", decidedAt: new Date() });
  void emitWorkflowEvent(tenantId, "payroll_approved", { payrollRunId: run.id, approvedBy: userId });
  void emitAuditEvent(tenantId, userId, "STATUS_CHANGE", "payroll_run", run.id, "hr-service", "success", { status: "approved" });
  return res.json({ ...run, status: "approved", approvedById: userId, approvedAt: new Date() });
});

payrollRouter.post("/payroll-runs/:id/reject", requirePermission("hr:process_payroll"), async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const run = await getRun(tenantId, req.params.id as string);
  if (!run) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (run.locked) return errorResponse(res, 423, "LOCKED", "Payroll run is locked");
  if (runStatus(run) !== "submitted") return errorResponse(res, 422, "INVALID_STATUS", "Only submitted payroll runs can be rejected");
  const userId = req.headers["x-user-id"] as string ?? null;
  const ok = await transitionRunStatus(tenantId, run.id, ["submitted"], "draft", { approved_by_id: null, approved_at: null });
  if (!ok) return errorResponse(res, 409, "STATE_CHANGED", "Payroll run was concurrently changed");
  await db.insert(hrPayrollApprovalsTable).values({ tenantId, payrollRunId: run.id, approverId: userId ?? undefined, level: 1, decision: "rejected", decidedAt: new Date() });
  void emitWorkflowEvent(tenantId, "payroll_rejected", { payrollRunId: run.id });
  void emitAuditEvent(tenantId, userId, "STATUS_CHANGE", "payroll_run", run.id, "hr-service", "success", { status: "draft" });
  return res.json({ ...run, status: "draft", approvedById: null, approvedAt: null });
});

payrollRouter.post("/payroll-runs/:id/void", requirePermission("hr:process_payroll"), async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const run = await getRun(tenantId, req.params.id as string);
  if (!run) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (run.locked) return errorResponse(res, 423, "LOCKED", "Payroll run is locked");
  const st = runStatus(run);
  if (st === "paid") return errorResponse(res, 422, "INVALID_STATUS", "Paid payroll runs cannot be voided");
  if (st === "voided") return errorResponse(res, 409, "STATE_CHANGED", "Payroll run is already voided");
  const ok = await transitionRunStatus(tenantId, run.id, ["draft", "submitted", "approved", "processed"], "voided", { locked: true });
  if (!ok) return errorResponse(res, 409, "STATE_CHANGED", "Payroll run was concurrently changed");
  void emitWorkflowEvent(tenantId, "payroll_voided", { payrollRunId: run.id });
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "STATUS_CHANGE", "payroll_run", run.id, "hr-service", "success", { status: "voided" });
  return res.json({ ...run, status: "voided", locked: true });
});

payrollRouter.post("/payroll-runs/:id/lock", requirePermission("hr:process_payroll"), async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const run = await getRun(tenantId, req.params.id as string);
  if (!run) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const st = runStatus(run);
  if (st === "paid" || st === "voided") return errorResponse(res, 422, "INVALID_STATUS", "Paid or voided payroll runs cannot be locked");
  if (run.locked) return errorResponse(res, 409, "STATE_CHANGED", "Payroll run is already locked");
  const [updated] = await db.update(hrPayrollRunsTable).set({ locked: true, updatedAt: new Date() }).where(and(eq(hrPayrollRunsTable.id, run.id), eq(hrPayrollRunsTable.tenantId, tenantId))).returning();
  return res.json(updated);
});

payrollRouter.post("/payroll-runs/:id/unlock", requirePermission("hr:process_payroll"), async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const run = await getRun(tenantId, req.params.id as string);
  if (!run) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const st = runStatus(run);
  if (st === "paid" || st === "voided") return errorResponse(res, 422, "INVALID_STATUS", "Paid or voided payroll runs cannot be unlocked");
  if (!run.locked) return errorResponse(res, 409, "STATE_CHANGED", "Payroll run is not locked");
  const [updated] = await db.update(hrPayrollRunsTable).set({ locked: false, updatedAt: new Date() }).where(and(eq(hrPayrollRunsTable.id, run.id), eq(hrPayrollRunsTable.tenantId, tenantId))).returning();
  return res.json(updated);
});

// Rerun / versioning: creates a NEW run (status submitted, version+1) pointed at
// the current run via previous_run_id, then locks the source run. The source
// run's payslips are intentionally left untouched (immutability).
payrollRouter.post("/payroll-runs/:id/reprocess", requirePermission("hr:process_payroll"), async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const run = await getRun(tenantId, req.params.id as string);
  if (!run) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (run.locked) return errorResponse(res, 423, "LOCKED", "Payroll run is locked — cannot reprocess");
  const st = runStatus(run);
  if (st !== "approved" && st !== "processed") return errorResponse(res, 422, "INVALID_STATUS", "Only approved or processed payroll runs can be reprocessed");
  const lockResult = await db.execute(sql`
    UPDATE hr_payroll_runs SET locked = true, updated_at = NOW()
    WHERE id = ${run.id} AND tenant_id = ${tenantId} AND locked = false
    RETURNING id
  `);
  if ((lockResult.rows?.length ?? 0) === 0) return errorResponse(res, 409, "STATE_CHANGED", "Payroll run was concurrently locked");
  const insertResult = await db.execute(sql`
    INSERT INTO hr_payroll_runs (tenant_id, run_date, period_start, period_end, status, currency, version, previous_run_id, adjustment_run, notes)
    VALUES (${tenantId}, ${run.runDate}, ${run.periodStart}, ${run.periodEnd}, 'submitted', ${run.currency}, ${run.version + 1}, ${run.id}, false, 'reprocess')
    RETURNING *
  `);
  const newRun = insertResult.rows?.[0] as typeof hrPayrollRunsTable.$inferSelect | undefined;
  void emitWorkflowEvent(tenantId, "payroll_reprocess", { payrollRunId: run.id, newRunId: newRun?.id, version: run.version + 1 });
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "REPROCESS", "payroll_run", run.id, "hr-service", "success", { newRunId: newRun?.id, version: run.version + 1 });
  return res.status(201).json(newRun);
});

// Bank file — CSV by default, ?format=json for structured output. Includes bank
// account columns from hr_employee_bank_accounts (best-effort) so the file can
// be handed to a bank/payment processor.
payrollRouter.get("/payroll-runs/:id/bank-file", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const run = await getRun(tenantId, req.params.id as string);
  if (!run) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const payslips = await db.select().from(hrPayslipsTable).where(and(eq(hrPayslipsTable.payrollRunId, run.id), eq(hrPayslipsTable.tenantId, tenantId)));
  const employees = await db.select().from(hrEmployeesTable).where(eq(hrEmployeesTable.tenantId, tenantId));
  const empById = new Map(employees.map((e) => [e.id, e]));
  const bankAccounts = await db.select().from(hrEmployeeBankAccountsTable).where(and(eq(hrEmployeeBankAccountsTable.tenantId, tenantId), eq(hrEmployeeBankAccountsTable.isActive, true)));
  const bankByEmp = new Map<string, typeof hrEmployeeBankAccountsTable.$inferSelect>();
  for (const ba of bankAccounts) if (!bankByEmp.has(ba.employeeId)) bankByEmp.set(ba.employeeId, ba);
  const rows = payslips.map((p) => {
    const emp = empById.get(p.employeeId);
    const ba = bankByEmp.get(p.employeeId);
    return {
      employeeNumber: emp?.employeeNumber ?? "",
      employeeName: emp ? `${emp.firstName} ${emp.lastName}` : "",
      currency: p.currency ?? "USD",
      netPay: parseFloat(String(p.netPay ?? "0")).toFixed(2),
      paymentStatus: p.paymentStatus ?? "pending",
      bankName: ba?.bankName ?? "",
      accountNumber: ba?.accountNumber ?? "",
      iban: ba?.iban ?? "",
    };
  });
  const format = (req.query["format"] as string) ?? "csv";
  if (format === "json") return res.json({ runId: run.id, status: String(run.status), currency: run.currency, rows });
  const header = "employee_number,employee_name,currency,net_pay,payment_status,bank_name,account_number,iban";
  const escape = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = [header, ...rows.map((r) => [r.employeeNumber, escape(r.employeeName), r.currency, r.netPay, r.paymentStatus, escape(r.bankName), r.accountNumber, r.iban].join(","))].join("\n");
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="payroll-bank-file-${run.id}.csv"`);
  return res.send(csv);
});

payrollRouter.post("/payroll-runs/:id/process", requirePermission("hr:process_payroll"), async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const run = await getRun(tenantId, req.params.id as string);
  if (!run) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const st = runStatus(run);
  if (st !== "submitted" && st !== "approved") { return errorResponse(res, 422, "INVALID_STATUS", "Payroll run must be submitted (or approved) before processing"); }
  if (run.locked) { return errorResponse(res, 423, "LOCKED", "Payroll run is locked"); }
  const runDate = run.runDate;
  const deductionRules = await db.select().from(hrDeductionRulesTable).where(and(eq(hrDeductionRulesTable.tenantId, tenantId), eq(hrDeductionRulesTable.isActive, true), lte(hrDeductionRulesTable.effectiveFrom, runDate), or(isNull(hrDeductionRulesTable.effectiveTo), gte(hrDeductionRulesTable.effectiveTo, runDate))));
  if (deductionRules.length === 0) { logger.warn({ tenantId, runId: run.id }, "[people-svc] No deduction rules configured for tenant — processing with zero deductions"); }
  const employees = await db.select().from(hrEmployeesTable).where(and(eq(hrEmployeesTable.tenantId, tenantId), eq(hrEmployeesTable.status, "active")));
  const periodStartISO = run.periodStart.toISOString().slice(0, 10);
  const periodEndISO = run.periodEnd.toISOString().slice(0, 10);
  const adjustments = await db.select().from(hrPayrollAdjustmentsTable).where(and(eq(hrPayrollAdjustmentsTable.tenantId, tenantId), eq(hrPayrollAdjustmentsTable.payrollRunId, run.id)));
  const payslips: Array<Record<string, unknown>> = [];
  const deductionRows: (typeof hrPayslipDeductionsTable.$inferInsert)[] = [];
  for (const employee of employees) {
    if (employee.status === "terminated") { return errorResponse(res, 422, "EMPLOYEE_TERMINATED", `Employee ${employee.employeeNumber} is terminated and cannot be included in payroll`, { employeeId: employee.id }); }
    const compensations = await db.select().from(hrCompensationTable).where(and(eq(hrCompensationTable.tenantId, tenantId), eq(hrCompensationTable.employeeId, employee.id)));
    const compensation = compensations.sort((a, b) => b.effectiveDate.getTime() - a.effectiveDate.getTime())[0];
    if (!compensation) continue;
    const attendanceRecords = await db.select().from(hrAttendanceTable).where(and(eq(hrAttendanceTable.tenantId, tenantId), eq(hrAttendanceTable.employeeId, employee.id), gte(hrAttendanceTable.date, run.periodStart), lte(hrAttendanceTable.date, run.periodEnd)));
    const totalHoursWorked = attendanceRecords.reduce((sum, r) => sum + parseFloat(r.totalHours ?? "0"), 0);
    const salary = parseFloat(compensation.salary);
    let grossBase: number;
    if (compensation.payFrequency === "monthly") { grossBase = salary; }
    else if (compensation.payFrequency === "weekly") { grossBase = salary * 4; }
    else if (compensation.payFrequency === "biweekly") { grossBase = salary * 2; }
    else if (compensation.payFrequency === "hourly") { grossBase = salary * totalHoursWorked; }
    else { grossBase = salary; }

    // 3.3.6 salary components — recurring components are prorated by the same
    // period factor as base pay; one-off components count in full only when
    // their effective_from falls within the run period. Deduction-type
    // components subtract; benefit-type components are informational.
    const components = await db.select().from(hrSalaryComponentsTable).where(and(eq(hrSalaryComponentsTable.tenantId, tenantId), eq(hrSalaryComponentsTable.employeeId, employee.id)));
    const factor = periodFactor(compensation.payFrequency, totalHoursWorked);
    const earnings = { basic: grossBase, bonuses: 0, commissions: 0, overtime: 0, allowances: 0, benefits: 0 };
    let componentDeductions = 0;
    for (const component of components) {
      const inPeriod = component.effectiveFrom ? component.effectiveFrom >= periodStartISO && component.effectiveFrom <= periodEndISO : false;
      if (!component.isRecurring && !inPeriod) continue;
      const value = component.isRecurring ? parseFloat(component.amount) * factor : parseFloat(component.amount);
      switch (component.componentType) {
        case "bonus": earnings.bonuses += value; break;
        case "commission": earnings.commissions += value; break;
        case "overtime": earnings.overtime += value; break;
        case "allowance": earnings.allowances += value; break;
        case "benefit": earnings.benefits += value; break;
        case "deduction": componentDeductions += value; break;
        case "basic": earnings.basic += value; break;
      }
    }
    const grossPay = parseFloat((grossBase + earnings.bonuses + earnings.commissions + earnings.overtime + earnings.allowances).toFixed(2));

    // 3.3.6 benefits — active hr_employee_benefits joined to hr_benefits.monthly_cost.
    // Informational only: exposed as earnings.benefits + benefits_amount, excluded
    // from gross/net pay.
    const enrollments = await db.select().from(hrEmployeeBenefitsTable).where(and(eq(hrEmployeeBenefitsTable.tenantId, tenantId), eq(hrEmployeeBenefitsTable.employeeId, employee.id), eq(hrEmployeeBenefitsTable.status, "active")));
    let benefitsAmount = earnings.benefits;
    for (const enrollment of enrollments) {
      const [benefit] = await db.select().from(hrBenefitsTable).where(and(eq(hrBenefitsTable.tenantId, tenantId), eq(hrBenefitsTable.id, enrollment.benefitId)));
      if (benefit?.monthlyCost && benefit.currency === compensation.currency) {
        benefitsAmount += parseFloat(String(benefit.monthlyCost));
      }
    }

    const applicableRules = deductionRules.filter((rule) => rule.appliesTo === "all" || rule.appliesTo === employee.employmentType);
    let totalDeductionAmount = componentDeductions;
    let taxAmount = 0;
    let socialSecurityAmount = 0;
    const employeeDeductions: { rule: typeof hrDeductionRulesTable.$inferSelect; amount: number }[] = [];
    for (const rule of applicableRules) {
      const amount = parseFloat(computeDeduction(rule, grossPay).toFixed(2));
      totalDeductionAmount += amount;
      employeeDeductions.push({ rule, amount });
      if (rule.type === "tax") { taxAmount += amount; }
      else if (rule.type === "social_security" || rule.type === "pension" || rule.type === "health_insurance") { socialSecurityAmount += amount; }
    }

    // 3.3.6 signed adjustments (employee-scoped or run-level) fold into net pay.
    const employeeAdjustments = adjustments.filter((a) => a.employeeId == null || a.employeeId === employee.id);
    const adjustmentSum = employeeAdjustments.reduce((s, a) => s + parseFloat(String(a.amount ?? "0")), 0);

    const netPay = parseFloat((grossPay - totalDeductionAmount + adjustmentSum).toFixed(2));
    const earningsTotal = parseFloat((earnings.basic + earnings.bonuses + earnings.commissions + earnings.overtime + earnings.allowances).toFixed(2));
    payslips.push({
      tenantId, payrollRunId: run.id, employeeId: employee.id,
      grossPay: grossPay.toFixed(2), earnings: { ...earnings, total: earningsTotal },
      deductions: totalDeductionAmount.toFixed(2), taxAmount: taxAmount.toFixed(2),
      socialSecurityAmount: socialSecurityAmount.toFixed(2), benefitsAmount: benefitsAmount.toFixed(2),
      netPay: netPay.toFixed(2), currency: compensation.currency, paymentStatus: "pending",
      _deductions: employeeDeductions,
    });
  }
  const payslipValues = payslips.map(({ _deductions: _d, ...rest }) => rest) as typeof hrPayslipsTable.$inferInsert[];
  const { insertedPayslips, updatedRun } = await db.transaction(async (tx) => {
    const insertedPayslips: (typeof hrPayslipsTable.$inferSelect)[] = [];
    for (let i = 0; i < payslipValues.length; i++) {
      const payslip = payslipValues[i]!;
      const [existing] = await tx
        .select({ id: hrPayslipsTable.id })
        .from(hrPayslipsTable)
        .where(
          and(
            eq(hrPayslipsTable.payrollRunId, run.id),
            eq(hrPayslipsTable.employeeId, payslip.employeeId),
          ),
        )
        .limit(1);
      if (existing) {
        logger.warn({ payrollRunId: run.id, employeeId: payslip.employeeId }, "[people-svc] Skipping duplicate payslip on retry");
        continue;
      }
      const [inserted] = await tx.insert(hrPayslipsTable).values(payslip).returning();
      insertedPayslips.push(inserted);
      const empDeductions = payslips[i]!._deductions as Array<{ rule: typeof hrDeductionRulesTable.$inferSelect; amount: number }>;
      for (const { rule, amount } of empDeductions) {
        deductionRows.push({ tenantId, payslipId: inserted.id, ruleId: rule.id, ruleName: rule.name, amount: amount.toFixed(2), currency: inserted.currency });
      }
    }
    if (deductionRows.length > 0) { await tx.insert(hrPayslipDeductionsTable).values(deductionRows); }
    const [updatedRun] = await tx.update(hrPayrollRunsTable).set({ status: "processed", updatedAt: new Date() }).where(and(eq(hrPayrollRunsTable.id, run.id), eq(hrPayrollRunsTable.status, run.status))).returning();
    return { insertedPayslips, updatedRun };
  });
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "STATUS_CHANGE", "payroll_run", run.id, "hr-service", "success", { status: "processed", employeeCount: payslips.length });
  return res.json({ run: updatedRun, payslips: insertedPayslips });
});

payrollRouter.post("/payroll-runs/:id/mark-paid", requirePermission("hr:process_payroll"), async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const run = await getRun(tenantId, req.params.id as string);
  if (!run) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const st = runStatus(run);
  if (st !== "approved" && st !== "processed") { return errorResponse(res, 422, "INVALID_STATUS", "Payroll run must be approved (and processed) before marking as paid"); }
  if (run.locked) { return errorResponse(res, 423, "LOCKED", "Payroll run is locked"); }
  const payslips = await db.select().from(hrPayslipsTable).where(and(eq(hrPayslipsTable.payrollRunId, run.id), eq(hrPayslipsTable.tenantId, tenantId)));
  if (payslips.length === 0) { return errorResponse(res, 422, "INVALID_STATUS", "No payslips found — process the run before marking as paid"); }
  const totalGross = payslips.reduce((s, p) => s + parseFloat(p.grossPay), 0);
  const totalDeductions = payslips.reduce((s, p) => s + parseFloat(p.deductions), 0);
  const totalNet = payslips.reduce((s, p) => s + parseFloat(p.netPay), 0);
  const currency = payslips[0]?.currency ?? "USD";
  const { ok: journalPosted, journalEntryId } = await postPayrollJournalEntry(tenantId, run.id, totalGross, totalDeductions, totalNet, currency);
  if (!journalPosted) {
    return errorResponse(res, 502, "GL_POST_FAILED", "Payroll run was not marked paid: failed to post the GL journal entry to finance-service. Run status remains un-paid.");
  }
  let updatedRun: typeof run | undefined;
  try {
    updatedRun = await db.transaction(async (tx) => {
      const [u] = await tx.update(hrPayrollRunsTable).set({ status: "paid", locked: true, updatedAt: new Date() }).where(and(eq(hrPayrollRunsTable.id, run.id), eq(hrPayrollRunsTable.tenantId, tenantId), eq(hrPayrollRunsTable.status, run.status))).returning();
      if (u) {
        await tx.update(hrPayslipsTable).set({ paymentStatus: "paid" }).where(and(eq(hrPayslipsTable.payrollRunId, run.id), eq(hrPayslipsTable.tenantId, tenantId)));
      }
      return u;
    });
  } catch (err) {
    logger.error({ err, payrollRunId: run.id }, "[people-svc] Payroll mark-paid status update failed — compensating GL journal entry");
    await compensatePayrollJournalEntry(tenantId, journalEntryId);
    return errorResponse(res, 502, "MARK_PAID_FAILED", "Payroll run was not marked paid: local status update failed. The GL journal entry was voided (best-effort); run status unchanged.");
  }
  if (!updatedRun) {
    return errorResponse(res, 409, "CONFLICT", "Payroll run was already transitioned out of its current status by a concurrent request.");
  }
  void emitWorkflowEvent(tenantId, "payroll_paid", { payrollRunId: run.id, totalNet });
  publishPlatformEvent(tenantId, "payroll_paid", "payroll_run", run.id, { totalNet }, "hr-service").catch(() => {});
  void emitPayrollPaidEvent(tenantId, run.id, totalNet, currency);
  void emitLaborCostToProjects(tenantId, run.id, payslips, run.periodStart, run.periodEnd);
  void emitAuditEvent(tenantId, null, "MARK_PAID", "payroll_run", run.id, "hr-service", "success", { totalNet, totalGross, currency });
  if (process.env["KAFKA_BROKERS"]) {
    void publishPayrollFinalized({ eventId: `payroll-finalized-${run.id}-${Date.now()}`, tenantId, payrollRunId: run.id, periodStart: run.periodStart.toISOString(), periodEnd: run.periodEnd.toISOString(), currency, totalGrossPay: totalGross, totalEmployerTax: totalDeductions, totalNetPay: totalNet, costCenters: [{ costCenterId: "default", costCenterCode: "default", grossPay: totalGross, employerTax: totalDeductions, netPay: totalNet }], finalizedAt: new Date().toISOString() });
  }
  return res.json(updatedRun);
});

export async function listPayslips(req: Request, res: Response): Promise<void> {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = req.query["employeeId"] as string | undefined;
  const payrollRunId = req.query["payrollRunId"] as string | undefined;
  const { cursor, limit = "50" } = req.query as Record<string, string | undefined>;
  const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));
  const conditions = [eq(hrPayslipsTable.tenantId, tenantId)];
  if (employeeId) conditions.push(eq(hrPayslipsTable.employeeId, employeeId));
  if (payrollRunId) conditions.push(eq(hrPayslipsTable.payrollRunId, payrollRunId));
  if (cursor) conditions.push(sql`${hrPayslipsTable.id} > ${cursor}` as ReturnType<typeof eq>);
  const rows = await db.select().from(hrPayslipsTable).where(and(...conditions)).orderBy(hrPayslipsTable.id).limit(limitNum);
  const nextCursor = rows.length === limitNum ? (rows.at(-1)?.id ?? null) : null;
  res.json({ items: rows, nextCursor });
}

// Payslip detail — earnings breakdown + payment status + employee/run/deductions.
export async function getPayslip(req: Request, res: Response): Promise<void> {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [payslip] = await db.select().from(hrPayslipsTable).where(and(eq(hrPayslipsTable.id, req.params.id as string), eq(hrPayslipsTable.tenantId, tenantId)));
  if (!payslip) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const [employee] = await db.select().from(hrEmployeesTable).where(and(eq(hrEmployeesTable.id, payslip.employeeId), eq(hrEmployeesTable.tenantId, tenantId)));
  const [payrollRun] = await db.select().from(hrPayrollRunsTable).where(and(eq(hrPayrollRunsTable.id, payslip.payrollRunId), eq(hrPayrollRunsTable.tenantId, tenantId)));
  const deductions = await db.select().from(hrPayslipDeductionsTable).where(and(eq(hrPayslipDeductionsTable.payslipId, payslip.id), eq(hrPayslipDeductionsTable.tenantId, tenantId)));
  res.json({ payslip, employee, payrollRun, deductions, earnings: typeof payslip.earnings === "object" && payslip.earnings ? payslip.earnings : {} });
}

export async function getPayslipPdf(req: Request, res: Response): Promise<void> {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [payslip] = await db.select().from(hrPayslipsTable).where(and(eq(hrPayslipsTable.id, req.params.id as string), eq(hrPayslipsTable.tenantId, tenantId)));
  if (!payslip) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const [employee] = await db.select().from(hrEmployeesTable).where(and(eq(hrEmployeesTable.id, payslip.employeeId), eq(hrEmployeesTable.tenantId, tenantId)));
  const [payrollRun] = await db.select().from(hrPayrollRunsTable).where(and(eq(hrPayrollRunsTable.id, payslip.payrollRunId), eq(hrPayrollRunsTable.tenantId, tenantId)));
  const deductions = await db.select().from(hrPayslipDeductionsTable).where(and(eq(hrPayslipDeductionsTable.payslipId, payslip.id), eq(hrPayslipDeductionsTable.tenantId, tenantId)));
  const PDFDocument = (await import("pdfkit")).default;
  const doc = new PDFDocument({ margin: 50, size: "A4" });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="payslip-${payslip.id}.pdf"`);
  doc.pipe(res);
  const currency = payslip.currency ?? "USD";
  const fmt = (n: string | number) => `${currency} ${parseFloat(String(n)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  doc.fontSize(20).font("Helvetica-Bold").text("PAYSLIP", { align: "center" });
  doc.moveDown(0.5);
  doc.fontSize(10).font("Helvetica").text("Company Payroll Document", { align: "center" });
  doc.moveDown(1);
  doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor("#cccccc").stroke();
  doc.moveDown(1);
  const empName = employee ? `${employee.firstName} ${employee.lastName}` : "Unknown Employee";
  const empNumber = employee?.employeeNumber ?? "—";
  const department = employee?.department ?? "—";
  doc.fontSize(12).font("Helvetica-Bold").text("Employee Details");
  doc.moveDown(0.4);
  doc.fontSize(10).font("Helvetica");
  doc.text(`Name:              ${empName}`);
  doc.text(`Employee ID:       ${empNumber}`);
  doc.text(`Department:        ${department}`);
  doc.moveDown(1);
  doc.fontSize(12).font("Helvetica-Bold").text("Pay Period");
  doc.moveDown(0.4);
  doc.fontSize(10).font("Helvetica");
  if (payrollRun) {
    const periodStart = new Date(payrollRun.periodStart).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
    const periodEnd = new Date(payrollRun.periodEnd).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
    doc.text(`Period:            ${periodStart} — ${periodEnd}`);
    doc.text(`Run Date:          ${new Date(payrollRun.runDate).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}`);
  } else { doc.text("Period:            —"); }
  doc.moveDown(1);
  doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor("#cccccc").stroke();
  doc.moveDown(1);
  doc.fontSize(12).font("Helvetica-Bold").text("Earnings");
  doc.moveDown(0.4);
  doc.fontSize(10).font("Helvetica");
  const col1 = 50, col2 = 400;
  doc.font("Helvetica-Bold").text("Description", col1, doc.y, { continued: false });
  const earningsY = doc.y - doc.currentLineHeight();
  doc.font("Helvetica-Bold").text("Amount", col2, earningsY, { width: 145, align: "right" });
  doc.moveDown(0.3);
  doc.font("Helvetica").text("Gross Pay", col1, doc.y, { continued: false });
  const grossY = doc.y - doc.currentLineHeight();
  doc.font("Helvetica").text(fmt(payslip.grossPay), col2, grossY, { width: 145, align: "right" });
  doc.moveDown(1);
  doc.fontSize(12).font("Helvetica-Bold").text("Deductions");
  doc.moveDown(0.4);
  doc.fontSize(10);
  if (deductions.length === 0) { doc.font("Helvetica").text("No deductions applied."); }
  else {
    doc.font("Helvetica-Bold").text("Description", col1, doc.y, { continued: false });
    const dedHeaderY = doc.y - doc.currentLineHeight();
    doc.font("Helvetica-Bold").text("Amount", col2, dedHeaderY, { width: 145, align: "right" });
    doc.moveDown(0.3);
    for (const ded of deductions) {
      doc.font("Helvetica").text(ded.ruleName, col1, doc.y, { continued: false });
      const dedY = doc.y - doc.currentLineHeight();
      doc.font("Helvetica").text(fmt(ded.amount), col2, dedY, { width: 145, align: "right" });
      doc.moveDown(0.3);
    }
  }
  doc.moveDown(0.5);
  doc.font("Helvetica").text("Total Deductions", col1, doc.y, { continued: false });
  const totalDedY = doc.y - doc.currentLineHeight();
  doc.font("Helvetica").text(fmt(payslip.deductions), col2, totalDedY, { width: 145, align: "right" });
  doc.moveDown(1);
  doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor("#333333").lineWidth(1.5).stroke();
  doc.moveDown(0.8);
  doc.fontSize(13).font("Helvetica-Bold").text("NET PAY", col1, doc.y, { continued: false });
  const netY = doc.y - doc.currentLineHeight();
  doc.fontSize(13).font("Helvetica-Bold").text(fmt(payslip.netPay), col2, netY, { width: 145, align: "right" });
  doc.moveDown(2);
  doc.fontSize(8).font("Helvetica").fillColor("#999999").text(`Generated on ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}`, { align: "center" });
  doc.end();
}

// Payslip routes are served from three mounts so every consumer contract works:
//   /payroll/payslips            (frontend EmployeePayslips tab)
//   /payroll-runs/payslips       (legacy /payroll-runs mount)
//   /payslips                    (frontend PayslipDetail: /api/hr/payslips?payrollRunId=)
payrollRouter.get("/payslips", listPayslips);
payrollRouter.get("/payslips/:id", getPayslip);
payrollRouter.get("/payslips/:id/pdf", getPayslipPdf);

export const payslipsRouter = Router();
payslipsRouter.get("/", listPayslips);
payslipsRouter.get("/:id", getPayslip);
payslipsRouter.get("/:id/pdf", getPayslipPdf);
