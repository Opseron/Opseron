import { Router } from "express";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "../../db.js";
import { hrEmployeesTable } from "../../schema/hr/index.js";
import { emitAuditEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const csvImportRouter = Router();

function parseCsv(raw: string): Record<string, string>[] {
  const lines = raw.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const headers = lines[0]!.split(",").map(h => h.trim().replace(/^"|"$/g, ""));
  return lines.slice(1).map(line => {
    const values = line.split(",").map(v => v.trim().replace(/^"|"$/g, ""));
    return Object.fromEntries(headers.map((h, i) => [h, values[i] ?? ""]));
  });
}

const employeeImportSchema = z.object({
  firstName: z.string().min(1), lastName: z.string().min(1), email: z.string().email(),
  employeeNumber: z.string().min(1), hireDate: z.string().min(1),
  jobTitle: z.string().optional(), department: z.string().optional(),
  employmentType: z.enum(["full_time", "part_time", "contractor", "intern", "freelance"]).default("full_time"),
});

csvImportRouter.post("/employees", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id");
  const contentType = req.headers["content-type"] ?? "";
  let rawRecords: unknown[];
  if (contentType.includes("text/csv")) { rawRecords = parseCsv(req.body as string); }
  else { rawRecords = Array.isArray(req.body) ? req.body : [req.body]; }
  if (!rawRecords.length) return errorResponse(res, 422, "VALIDATION_ERROR", "No records found");
  const errors: { row: number; message: string }[] = [];
  const valid: (z.infer<typeof employeeImportSchema> & { rowIndex: number })[] = [];
  for (let i = 0; i < rawRecords.length; i++) {
    const p = employeeImportSchema.safeParse(rawRecords[i]);
    if (!p.success) errors.push({ row: i + 1, message: p.error.issues.map(e => e.message).join("; ") });
    else valid.push({ ...p.data, rowIndex: i + 1 });
  }
  if (errors.length) return errorResponse(res, 422, "VALIDATION_ERROR", "Validation failed", { errors } as Record<string, unknown>);
  let created = 0, updated = 0;
  for (const { rowIndex: _, hireDate, ...fields } of valid) {
    const hireDateParsed = new Date(hireDate);
    const existing = await db.select({ id: hrEmployeesTable.id }).from(hrEmployeesTable).where(and(eq(hrEmployeesTable.tenantId, tenantId), eq(hrEmployeesTable.email, fields.email))).limit(1);
    if (existing.length) {
      await db.update(hrEmployeesTable).set({ ...fields, hireDate: hireDateParsed, updatedAt: new Date() }).where(and(eq(hrEmployeesTable.tenantId, tenantId), eq(hrEmployeesTable.email, fields.email)));
      updated++;
    } else {
      await db.insert(hrEmployeesTable).values({ tenantId, ...fields, hireDate: hireDateParsed });
      created++;
    }
  }
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "employee_csv_import", null, "hr-service", "success", { created, updated, total: valid.length });
  return res.json({ created, updated, total: valid.length });
});
