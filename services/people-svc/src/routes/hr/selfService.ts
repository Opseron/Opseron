/**
 * Employee Self-Service (3.3.11) — E5-owned router, mounted at `/me`.
 *
 * Every route is hard-scoped to the caller: the identity headers are resolved
 * via resolveSelfEmployeeId() (user_profiles.user_id → hr_employees.user_id)
 * and a 403 is returned when the caller has no resolvable HR employee row.
 * A caller can only ever read/mutate their OWN data here.
 *
 * Mutations are audited. Leave-request creation is a thin reimplementation of
 * the domain flow in timeManagement.ts (balance check + insert) because that
 * router's handler is not exported and we must not edit it.
 *
 * GET /me/payslips/:id/pdf reimplements payroll.ts's pdfkit generation (that
 * handler is inline/unexported; payroll.ts is intentionally untouched). Full
 * DSAR goes through compliance-service — GET /me/data is a lightweight JSON
 * self-export for GDPR convenience only.
 */
import { Router } from "express";
import { z } from "zod";
import { and, eq, isNull, desc } from "drizzle-orm";
import { db } from "../../db.js";
import {
  hrEmployeesTable,
  hrCompensationTable,
  hrLeaveRequestsTable,
  hrLeaveBalancesTable,
  hrAttendanceTable,
  hrPayslipsTable,
  hrPayrollRunsTable,
  hrPayslipDeductionsTable,
  hrTrainingEnrollmentsTable,
  hrCertificationsTable,
  hrEmployeeAssetsTable,
  hrEmployeeDocumentsTable,
  hrPerformanceReviewsTable,
} from "../../schema/hr/index.js";
import { emitAuditEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { resolveSelfEmployeeId, sanitizeEmployeeRow } from "./hrSecurity.js";

export const selfServiceRouter = Router();

const leaveCreateSchema = z.object({
  leaveType: z.enum(["annual", "sick", "maternity", "paternity", "unpaid", "custom"]),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  durationDays: z.string(),
  reason: z.string().optional().nullable(),
});

const clockInSchema = z.object({
  workType: z.enum(["onsite", "remote"]).optional(),
  notes: z.string().optional().nullable(),
  latitude: z.string().optional().nullable(),
  longitude: z.string().optional().nullable(),
});

function tid(req: import("express").Request): string {
  return (req.headers["x-tenant-id"] as string) ?? "";
}

selfServiceRouter.get("/profile", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = await resolveSelfEmployeeId(req);
  if (!employeeId) return errorResponse(res, 403, "FORBIDDEN", "Self-service requires a resolvable HR employee identity");
  const [employee] = await db.select().from(hrEmployeesTable).where(and(eq(hrEmployeesTable.id, employeeId), eq(hrEmployeesTable.tenantId, tenantId)));
  if (!employee) return errorResponse(res, 404, "NOT_FOUND", "Employee not found");
  const compensations = await db.select().from(hrCompensationTable).where(and(eq(hrCompensationTable.tenantId, tenantId), eq(hrCompensationTable.employeeId, employeeId)));
  const compensation = compensations.sort((a, b) => b.effectiveDate.getTime() - a.effectiveDate.getTime())[0] ?? null;
  const role = req.headers["x-user-role"] as string | undefined;
  const moduleRoles = req.headers["x-module-roles"] as string | undefined;
  const payload = sanitizeEmployeeRow({ ...employee, compensation: compensation ? { salary: compensation.salary, currency: compensation.currency, payFrequency: compensation.payFrequency } : null }, role, moduleRoles, role);
  return res.json(payload);
});

// ── Leave ────────────────────────────────────────────────────────────────────

selfServiceRouter.get("/leave-requests", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = await resolveSelfEmployeeId(req);
  if (!employeeId) return errorResponse(res, 403, "FORBIDDEN", "Self-service requires a resolvable HR employee identity");
  const rows = await db.select().from(hrLeaveRequestsTable).where(and(eq(hrLeaveRequestsTable.tenantId, tenantId), eq(hrLeaveRequestsTable.employeeId, employeeId))).orderBy(desc(hrLeaveRequestsTable.createdAt));
  return res.json(rows);
});

selfServiceRouter.post("/leave-requests", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = await resolveSelfEmployeeId(req);
  if (!employeeId) return errorResponse(res, 403, "FORBIDDEN", "Self-service requires a resolvable HR employee identity");
  const parsed = leaveCreateSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const { leaveType, startDate, endDate, durationDays, reason } = parsed.data;
  const currentYear = new Date(startDate).getFullYear();
  const [balance] = await db.select().from(hrLeaveBalancesTable).where(and(
    eq(hrLeaveBalancesTable.tenantId, tenantId),
    eq(hrLeaveBalancesTable.employeeId, employeeId),
    eq(hrLeaveBalancesTable.leaveType, leaveType),
    eq(hrLeaveBalancesTable.year, currentYear),
  ));
  const availableBalance = parseFloat(balance?.balanceDays ?? "0");
  const requestedDays = parseFloat(durationDays);
  if (requestedDays > availableBalance) {
    return errorResponse(res, 422, "INSUFFICIENT_BALANCE", `Requested ${requestedDays} days but only ${availableBalance} days available`);
  }
  const [leaveRequest] = await db.insert(hrLeaveRequestsTable).values({
    tenantId, employeeId, leaveType,
    startDate: new Date(startDate), endDate: new Date(endDate),
    durationDays, status: "pending", reason: reason ?? null,
  }).returning();
  void emitAuditEvent(tenantId, (req.headers["x-user-id"] as string) ?? null, "CREATE", "leave_request", leaveRequest!.id, "hr-service", "success", { employeeId, leaveType, durationDays, status: "pending", via: "self-service" });
  return res.status(201).json(leaveRequest);
});

// ── Attendance / clock in-out ────────────────────────────────────────────────

selfServiceRouter.get("/attendance", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = await resolveSelfEmployeeId(req);
  if (!employeeId) return errorResponse(res, 403, "FORBIDDEN", "Self-service requires a resolvable HR employee identity");
  const rows = await db.select().from(hrAttendanceTable).where(and(eq(hrAttendanceTable.tenantId, tenantId), eq(hrAttendanceTable.employeeId, employeeId))).orderBy(desc(hrAttendanceTable.date));
  return res.json(rows);
});

selfServiceRouter.post("/clock-in", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = await resolveSelfEmployeeId(req);
  if (!employeeId) return errorResponse(res, 403, "FORBIDDEN", "Self-service requires a resolvable HR employee identity");
  const parsed = clockInSchema.safeParse(req.body ?? {});
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const now = new Date();
  const [record] = await db.insert(hrAttendanceTable).values({
    tenantId, employeeId, date: now, clockIn: now, status: "present",
    workType: parsed.data.workType ?? "onsite", source: "mobile",
    latitude: parsed.data.latitude ?? null, longitude: parsed.data.longitude ?? null,
    notes: parsed.data.notes ?? null,
  }).returning();
  void emitAuditEvent(tenantId, (req.headers["x-user-id"] as string) ?? null, "CLOCK_IN", "attendance", record!.id, "hr-service", "success", { employeeId, workType: parsed.data.workType ?? "onsite" });
  return res.status(201).json(record);
});

selfServiceRouter.post("/clock-out", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = await resolveSelfEmployeeId(req);
  if (!employeeId) return errorResponse(res, 403, "FORBIDDEN", "Self-service requires a resolvable HR employee identity");
  const [open] = await db.select().from(hrAttendanceTable).where(and(eq(hrAttendanceTable.tenantId, tenantId), eq(hrAttendanceTable.employeeId, employeeId), isNull(hrAttendanceTable.clockOut))).orderBy(desc(hrAttendanceTable.date)).limit(1);
  if (!open) return errorResponse(res, 409, "NO_OPEN_SHIFT", "No open attendance record to clock out of");
  const now = new Date();
  const hoursWorked = Math.max(0, (now.getTime() - (open.clockIn?.getTime() ?? now.getTime())) / 3600000);
  const [updated] = await db.update(hrAttendanceTable).set({ clockOut: now, totalHours: hoursWorked.toFixed(2) }).where(and(eq(hrAttendanceTable.id, open.id), eq(hrAttendanceTable.tenantId, tenantId))).returning();
  void emitAuditEvent(tenantId, (req.headers["x-user-id"] as string) ?? null, "CLOCK_OUT", "attendance", open.id, "hr-service", "success", { employeeId, totalHours: hoursWorked.toFixed(2) });
  return res.json(updated);
});

// ── Payslips ─────────────────────────────────────────────────────────────────

selfServiceRouter.get("/payslips", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = await resolveSelfEmployeeId(req);
  if (!employeeId) return errorResponse(res, 403, "FORBIDDEN", "Self-service requires a resolvable HR employee identity");
  const rows = await db.select().from(hrPayslipsTable).where(and(eq(hrPayslipsTable.tenantId, tenantId), eq(hrPayslipsTable.employeeId, employeeId))).orderBy(desc(hrPayslipsTable.createdAt));
  return res.json(rows);
});

selfServiceRouter.get("/payslips/:id/pdf", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = await resolveSelfEmployeeId(req);
  if (!employeeId) return errorResponse(res, 403, "FORBIDDEN", "Self-service requires a resolvable HR employee identity");
  const [payslip] = await db.select().from(hrPayslipsTable).where(and(eq(hrPayslipsTable.id, req.params.id as string), eq(hrPayslipsTable.tenantId, tenantId)));
  if (!payslip) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (payslip.employeeId !== employeeId) return errorResponse(res, 403, "FORBIDDEN", "Payslip does not belong to the caller");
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
});

// ── Caller-scoped reads ──────────────────────────────────────────────────────

selfServiceRouter.get("/trainings", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = await resolveSelfEmployeeId(req);
  if (!employeeId) return errorResponse(res, 403, "FORBIDDEN", "Self-service requires a resolvable HR employee identity");
  const rows = await db.select().from(hrTrainingEnrollmentsTable).where(and(eq(hrTrainingEnrollmentsTable.tenantId, tenantId), eq(hrTrainingEnrollmentsTable.employeeId, employeeId)));
  return res.json(rows);
});

selfServiceRouter.get("/certifications", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = await resolveSelfEmployeeId(req);
  if (!employeeId) return errorResponse(res, 403, "FORBIDDEN", "Self-service requires a resolvable HR employee identity");
  const rows = await db.select().from(hrCertificationsTable).where(and(eq(hrCertificationsTable.tenantId, tenantId), eq(hrCertificationsTable.employeeId, employeeId)));
  return res.json(rows);
});

selfServiceRouter.get("/assets", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = await resolveSelfEmployeeId(req);
  if (!employeeId) return errorResponse(res, 403, "FORBIDDEN", "Self-service requires a resolvable HR employee identity");
  const rows = await db.select().from(hrEmployeeAssetsTable).where(and(eq(hrEmployeeAssetsTable.tenantId, tenantId), eq(hrEmployeeAssetsTable.employeeId, employeeId)));
  return res.json(rows);
});

selfServiceRouter.get("/documents", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = await resolveSelfEmployeeId(req);
  if (!employeeId) return errorResponse(res, 403, "FORBIDDEN", "Self-service requires a resolvable HR employee identity");
  try {
    const rows = await db.select().from(hrEmployeeDocumentsTable).where(and(eq(hrEmployeeDocumentsTable.tenantId, tenantId), eq(hrEmployeeDocumentsTable.employeeId, employeeId)));
    return res.json(rows);
  } catch {
    // hr_employee_documents may not be migrated yet in some environments.
    return res.json([]);
  }
});

selfServiceRouter.get("/performance-reviews", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = await resolveSelfEmployeeId(req);
  if (!employeeId) return errorResponse(res, 403, "FORBIDDEN", "Self-service requires a resolvable HR employee identity");
  const rows = await db.select().from(hrPerformanceReviewsTable).where(and(eq(hrPerformanceReviewsTable.tenantId, tenantId), eq(hrPerformanceReviewsTable.employeeId, employeeId)));
  return res.json(rows);
});

// ── GDPR: DSAR-style self-export ─────────────────────────────────────────────

selfServiceRouter.get("/data", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const employeeId = await resolveSelfEmployeeId(req);
  if (!employeeId) return errorResponse(res, 403, "FORBIDDEN", "Self-service requires a resolvable HR employee identity");
  const [employee] = await db.select().from(hrEmployeesTable).where(and(eq(hrEmployeesTable.id, employeeId), eq(hrEmployeesTable.tenantId, tenantId)));
  const [leave, attendance, payslips, trainings, certifications, assets, reviews] = await Promise.all([
    db.select().from(hrLeaveRequestsTable).where(and(eq(hrLeaveRequestsTable.tenantId, tenantId), eq(hrLeaveRequestsTable.employeeId, employeeId))),
    db.select().from(hrAttendanceTable).where(and(eq(hrAttendanceTable.tenantId, tenantId), eq(hrAttendanceTable.employeeId, employeeId))),
    db.select().from(hrPayslipsTable).where(and(eq(hrPayslipsTable.tenantId, tenantId), eq(hrPayslipsTable.employeeId, employeeId))),
    db.select().from(hrTrainingEnrollmentsTable).where(and(eq(hrTrainingEnrollmentsTable.tenantId, tenantId), eq(hrTrainingEnrollmentsTable.employeeId, employeeId))),
    db.select().from(hrCertificationsTable).where(and(eq(hrCertificationsTable.tenantId, tenantId), eq(hrCertificationsTable.employeeId, employeeId))),
    db.select().from(hrEmployeeAssetsTable).where(and(eq(hrEmployeeAssetsTable.tenantId, tenantId), eq(hrEmployeeAssetsTable.employeeId, employeeId))),
    db.select().from(hrPerformanceReviewsTable).where(and(eq(hrPerformanceReviewsTable.tenantId, tenantId), eq(hrPerformanceReviewsTable.employeeId, employeeId))),
  ]);
  void emitAuditEvent(tenantId, (req.headers["x-user-id"] as string) ?? null, "DATA_EXPORT", "employee", employeeId, "hr-service", "success", { via: "self-service-dsar" });
  return res.json({
    exportedAt: new Date().toISOString(),
    // Full DSAR (tenant-wide, compliance-certified) is served by compliance-service.
    // This is a lightweight self-service snapshot of the caller's own HR data.
    profile: employee ?? null,
    leave,
    attendance,
    payslips: payslips.map(p => ({ id: p.id, payrollRunId: p.payrollRunId, grossPay: p.grossPay, deductions: p.deductions, netPay: p.netPay, currency: p.currency, createdAt: p.createdAt })),
    trainings,
    certifications,
    assets,
    performanceReviews: reviews,
  });
});

export default selfServiceRouter;
