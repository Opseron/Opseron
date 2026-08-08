import { Router, Request, Response } from "express";
import { and, eq, ilike, isNull, or } from "drizzle-orm";
import { db } from "../../db.js";
import { hrEmployeesTable } from "../../schema/hr/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";

export const searchRouter = Router();

const tid = (req: Request) => req.headers["x-tenant-id"] as string;

searchRouter.get("/", async (req: Request, res: Response) => {
  try {
    if (req.headers["x-user-role"] !== "admin" && hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "hr") === false) { res.json([]); return; }
    const q = String(req.query["q"] ?? "").trim();
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
    if (!q) { res.json([]); return; }
    const pattern = `%${q}%`;
    const tenantId = tid(req);
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const conditions = [eq(hrEmployeesTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(hrEmployeesTable.branchId, branchId), isNull(hrEmployeesTable.branchId)));
    conditions.push(or(
      ilike(hrEmployeesTable.firstName, pattern), ilike(hrEmployeesTable.lastName, pattern),
      ilike(hrEmployeesTable.email, pattern), ilike(hrEmployeesTable.jobTitle, pattern),
      ilike(hrEmployeesTable.department, pattern), ilike(hrEmployeesTable.employeeNumber, pattern),
    ));
    const employees = await db.select().from(hrEmployeesTable).where(and(...conditions)).limit(limit);
    const results = employees.map(e => ({ id: e.id, type: "employee", title: `${e.firstName} ${e.lastName}`.trim(), subtitle: [e.jobTitle, e.department].filter(Boolean).join(" · ") || e.email, status: e.status, url: `/hr/employees/${e.id}/overview` }));
    res.json(results);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});
