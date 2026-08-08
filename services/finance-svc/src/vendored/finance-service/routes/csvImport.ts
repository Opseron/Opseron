import { Router } from "express";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "../db.js";
import { financeAccountsTable } from "../schema/index.js";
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
  code: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(["asset", "liability", "equity", "revenue", "expense"]),
  isActive: z.union([z.boolean(), z.string().transform(v => v === "true" || v === "1")]).default(true),
});

/** POST /csv-import/chart-of-accounts — import GL accounts from CSV */
csvImportRouter.post("/chart-of-accounts", async (req, res) => {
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
    const existing = await db.select({ id: financeAccountsTable.id }).from(financeAccountsTable)
      .where(and(eq(financeAccountsTable.tenantId, tenantId), eq(financeAccountsTable.code, fields.code))).limit(1);
    if (existing.length) {
      await db.update(financeAccountsTable).set({ ...fields, updatedAt: new Date() })
        .where(and(eq(financeAccountsTable.tenantId, tenantId), eq(financeAccountsTable.code, fields.code)));
      updated++;
    } else {
      await db.insert(financeAccountsTable).values({ tenantId, ...fields });
      created++;
    }
  }
  return res.json({ created, updated, total: valid.length });
});
