/**
 * HR Analytics reports & CSV export (3.3.11) — E5-owned router.
 *
 * Permission-gated to the hr module (admin / hr_manager roles always pass,
 * otherwise hasModuleAccess("hr") must be true). Every export is audited via
 * emitAuditEvent("REPORT_EXPORTED"). Branch-scoped via x-branch-id.
 *
 * `toCsv` is exported as a pure helper for Wave 2 QA.
 */
import { Router } from "express";
import { and, eq, or, isNull, inArray } from "drizzle-orm";
import { db } from "../../db.js";
import {
  hrEmployeesTable,
  hrLeaveRequestsTable,
  hrLifecycleEventsTable,
} from "../../schema/hr/index.js";
import { emitAuditEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";

export const hrReportsRouter = Router();

/**
 * Renders an array of objects as RFC-4180-style CSV. Values containing
 * commas, quotes, or newlines are quoted; quotes are escaped by doubling.
 * Objects' own key order defines the header (or a `columns` override).
 */
export function toCsv(rows: Array<Record<string, unknown>>, columns?: string[]): string {
  const keys = columns ?? (rows.length > 0 ? Object.keys(rows[0] ?? {}) : []);
  const escape = (value: string): string => (/[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  const header = keys.map(k => escape(k)).join(",");
  const lines = rows.map((row) =>
    keys.map((k) => {
      const v = row[k];
      if (v === null || v === undefined) return "";
      const s = typeof v === "object" ? JSON.stringify(v) : String(v);
      return escape(s);
    }).join(","),
  );
  return [header, ...lines].join("\n");
}

function isReportAuthorized(req: import("express").Request): boolean {
  const role = req.headers["x-user-role"] as string | undefined;
  if (role === "admin" || role === "super_admin" || role === "hr_manager") return true;
  return hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "hr", role);
}

function auditExport(req: import("express").Request, tenantId: string, report: string, rowCount: number): void {
  void emitAuditEvent(
    tenantId,
    (req.headers["x-user-id"] as string) ?? null,
    "REPORT_EXPORTED",
    "hr_report",
    report,
    "hr-service",
    "success",
    { report, rowCount, branchId: (req.headers["x-branch-id"] as string) ?? null },
  );
}

function sendCsv(res: import("express").Response, filename: string, csv: string): void {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(csv);
}

hrReportsRouter.get("/reports/headcount.csv", async (req, res) => {
  const tenantId = (req.headers["x-tenant-id"] as string) ?? "";
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  if (!isReportAuthorized(req)) return errorResponse(res, 403, "FORBIDDEN", "Reports require hr module access");
  const branchId = req.headers["x-branch-id"] as string | undefined;
  const conditions = [eq(hrEmployeesTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (branchId) conditions.push(or(eq(hrEmployeesTable.branchId, branchId), isNull(hrEmployeesTable.branchId)));
  const employees = await db.select().from(hrEmployeesTable).where(and(...conditions)).orderBy(hrEmployeesTable.employeeNumber);
  const rows = employees.map(e => ({
    id: e.id,
    employeeNumber: e.employeeNumber,
    firstName: e.firstName,
    lastName: e.lastName,
    email: e.email,
    department: e.department ?? "",
    jobTitle: e.jobTitle ?? "",
    status: e.status,
    employmentType: e.employmentType,
    hireDate: e.hireDate ? e.hireDate.toISOString() : "",
    branchId: e.branchId ?? "",
  }));
  auditExport(req, tenantId, "headcount.csv", rows.length);
  sendCsv(res, "headcount.csv", toCsv(rows));
});

hrReportsRouter.get("/reports/leave.csv", async (req, res) => {
  const tenantId = (req.headers["x-tenant-id"] as string) ?? "";
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  if (!isReportAuthorized(req)) return errorResponse(res, 403, "FORBIDDEN", "Reports require hr module access");
  const branchId = req.headers["x-branch-id"] as string | undefined;
  const conditions = [eq(hrLeaveRequestsTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (branchId) {
    // Branch-scope leave via the employee's branch.
    const scoped = await db.select({ id: hrEmployeesTable.id }).from(hrEmployeesTable).where(and(eq(hrEmployeesTable.tenantId, tenantId), or(eq(hrEmployeesTable.branchId, branchId), isNull(hrEmployeesTable.branchId))));
    conditions.push(inArray(hrLeaveRequestsTable.employeeId, scoped.map(e => e.id)));
  }
  const leaves = await db.select().from(hrLeaveRequestsTable).where(and(...conditions)).orderBy(hrLeaveRequestsTable.createdAt);
  const rows = leaves.map(l => ({
    id: l.id,
    employeeId: l.employeeId,
    leaveType: l.leaveType,
    startDate: l.startDate.toISOString(),
    endDate: l.endDate.toISOString(),
    durationDays: l.durationDays,
    status: l.status,
    reason: l.reason ?? "",
  }));
  auditExport(req, tenantId, "leave.csv", rows.length);
  sendCsv(res, "leave.csv", toCsv(rows));
});

hrReportsRouter.get("/reports/turnover.csv", async (req, res) => {
  const tenantId = (req.headers["x-tenant-id"] as string) ?? "";
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  if (!isReportAuthorized(req)) return errorResponse(res, 403, "FORBIDDEN", "Reports require hr module access");
  const branchId = req.headers["x-branch-id"] as string | undefined;
  const conditions = [eq(hrEmployeesTable.tenantId, tenantId), eq(hrEmployeesTable.status, "terminated")] as Parameters<typeof and>;
  if (branchId) conditions.push(or(eq(hrEmployeesTable.branchId, branchId), isNull(hrEmployeesTable.branchId)));
  const terminated = await db.select().from(hrEmployeesTable).where(and(...conditions)).orderBy(hrEmployeesTable.terminatedAt);
  const terminationEvents = await db.select().from(hrLifecycleEventsTable).where(and(
    eq(hrLifecycleEventsTable.tenantId, tenantId),
    eq(hrLifecycleEventsTable.eventType, "termination"),
  ));
  const eventByEmployee = new Map<string, typeof hrLifecycleEventsTable.$inferSelect>();
  for (const evt of terminationEvents) {
    if (!eventByEmployee.has(evt.employeeId)) eventByEmployee.set(evt.employeeId, evt);
  }
  const rows = terminated.map(e => {
    const evt = eventByEmployee.get(e.id);
    return {
      id: e.id,
      employeeNumber: e.employeeNumber,
      firstName: e.firstName,
      lastName: e.lastName,
      department: e.department ?? "",
      jobTitle: e.jobTitle ?? "",
      hireDate: e.hireDate ? e.hireDate.toISOString() : "",
      terminatedAt: e.terminatedAt ? e.terminatedAt.toISOString() : "",
      terminationReason: e.terminationReason ?? "",
      lifecycleEventDetails: evt?.details ? JSON.stringify(evt.details) : "",
      branchId: e.branchId ?? "",
    };
  });
  auditExport(req, tenantId, "turnover.csv", rows.length);
  sendCsv(res, "turnover.csv", toCsv(rows));
});

export default hrReportsRouter;
