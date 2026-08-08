import { Router } from "express";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "../../db.js";
import { crmAccountsTable, crmContactsTable } from "../../schema/index.js";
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

const accountImportSchema = z.object({
  companyName: z.string().min(1),
  industry: z.string().optional(),
  sizeTier: z.enum(["small", "medium", "large", "enterprise"]).optional(),
  website: z.string().optional(),
  billingAddress: z.string().optional(),
});

const contactImportSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().optional(),
  jobTitle: z.string().optional(),
});

/** POST /csv-import/customers — import accounts from CSV */
csvImportRouter.post("/customers", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id");

  const contentType = req.headers["content-type"] ?? "";
  let rawRecords: unknown[];
  if (contentType.includes("text/csv")) {
    rawRecords = parseCsv(req.body as string);
  } else {
    rawRecords = Array.isArray(req.body) ? req.body : [req.body];
  }
  if (!rawRecords.length) return errorResponse(res, 422, "VALIDATION_ERROR", "No records found");

  const errors: { row: number; message: string }[] = [];
  const valid: (z.infer<typeof accountImportSchema> & { rowIndex: number })[] = [];
  for (let i = 0; i < rawRecords.length; i++) {
    const p = accountImportSchema.safeParse(rawRecords[i]);
    if (!p.success) errors.push({ row: i + 1, message: p.error.issues.map(e => e.message).join("; ") });
    else valid.push({ ...p.data, rowIndex: i + 1 });
  }
  if (errors.length) return errorResponse(res, 422, "VALIDATION_ERROR", "Validation failed", { errors } as Record<string, unknown>);

  let created = 0, updated = 0;
  for (const { rowIndex: _, ...fields } of valid) {
    const existing = await db.select({ id: crmAccountsTable.id }).from(crmAccountsTable)
      .where(and(eq(crmAccountsTable.tenantId, tenantId), eq(crmAccountsTable.companyName, fields.companyName))).limit(1);
    if (existing.length) {
      await db.update(crmAccountsTable).set({ ...fields, updatedAt: new Date() })
        .where(and(eq(crmAccountsTable.tenantId, tenantId), eq(crmAccountsTable.companyName, fields.companyName)));
      updated++;
    } else {
      await db.insert(crmAccountsTable).values({ tenantId, ...fields });
      created++;
    }
  }
  return res.json({ created, updated, total: valid.length });
});

/** POST /csv-import/contacts — import contacts from CSV */
csvImportRouter.post("/contacts", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id");

  const contentType = req.headers["content-type"] ?? "";
  let rawRecords: unknown[];
  if (contentType.includes("text/csv")) {
    rawRecords = parseCsv(req.body as string);
  } else {
    rawRecords = Array.isArray(req.body) ? req.body : [req.body];
  }
  if (!rawRecords.length) return errorResponse(res, 422, "VALIDATION_ERROR", "No records found");

  const errors: { row: number; message: string }[] = [];
  const valid: (z.infer<typeof contactImportSchema> & { rowIndex: number })[] = [];
  for (let i = 0; i < rawRecords.length; i++) {
    const p = contactImportSchema.safeParse(rawRecords[i]);
    if (!p.success) errors.push({ row: i + 1, message: p.error.issues.map(e => e.message).join("; ") });
    else valid.push({ ...p.data, rowIndex: i + 1 });
  }
  if (errors.length) return errorResponse(res, 422, "VALIDATION_ERROR", "Validation failed", { errors } as Record<string, unknown>);

  let created = 0, updated = 0;
  for (const { rowIndex: _, email, ...fields } of valid) {
    const emailVal = email || null;
    if (emailVal) {
      const existing = await db.select({ id: crmContactsTable.id }).from(crmContactsTable)
        .where(and(eq(crmContactsTable.tenantId, tenantId), eq(crmContactsTable.email, emailVal))).limit(1);
      if (existing.length) {
        await db.update(crmContactsTable).set({ ...fields, email: emailVal, updatedAt: new Date() })
          .where(and(eq(crmContactsTable.tenantId, tenantId), eq(crmContactsTable.email, emailVal)));
        updated++;
        continue;
      }
    }
    await db.insert(crmContactsTable).values({ tenantId, ...fields, email: emailVal });
    created++;
  }
  return res.json({ created, updated, total: valid.length });
});
