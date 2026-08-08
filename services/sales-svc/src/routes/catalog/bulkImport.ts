import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { catalogProductsTable, catalogBulkImportJobsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const bulkImportRouter = Router();

// Product record schema for import validation
const importRecordSchema = z.object({
  id: z.string().uuid().optional(), // if provided, used as upsert key
  name: z.string().min(1, "name is required"),
  description: z.string().optional(),
  category: z.string().optional(),
  unitOfMeasure: z.string().default("each"),
  lifecycleStatus: z
    .enum(["concept", "active", "end_of_life", "discontinued"])
    .default("active"),
  isActive: z
    .union([z.boolean(), z.string().transform((v) => v === "true" || v === "1")])
    .default(true),
});

type ImportRecord = z.infer<typeof importRecordSchema>;

/** Parse a CSV string into an array of objects keyed by header row. */
function parseCsv(raw: string): Record<string, string>[] {
  const lines = raw.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const headers = lines[0]!.split(",").map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const values = line.split(",").map((v) => v.trim());
    return Object.fromEntries(headers.map((h, i) => [h, values[i] ?? ""]));
  });
}

interface ImportError {
  row: number;
  field: string;
  message: string;
}

/**
 * POST /bulk-import
 * Body: JSON array of product records OR CSV text (Content-Type: text/csv)
 * - Validates all records first; on any failure returns 422 with error report (nothing persisted)
 * - On full success: upserts all records, creates a job row, returns { jobId, created, updated }
 */
bulkImportRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const contentType = req.headers["content-type"] ?? "";
  let rawRecords: unknown[];

  if (contentType.includes("text/csv")) {
    const body = req.body as string;
    rawRecords = parseCsv(body);
  } else {
    rawRecords = Array.isArray(req.body) ? req.body : [req.body];
  }

  if (rawRecords.length === 0) {
    return errorResponse(res, 422, "VALIDATION_ERROR", "No records found");
  }

  // Validate all records — collect all errors before persisting anything
  const errors: ImportError[] = [];
  const validRecords: (ImportRecord & { rowIndex: number })[] = [];

  for (let i = 0; i < rawRecords.length; i++) {
    const parsed = importRecordSchema.safeParse(rawRecords[i]);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push({
          row: i + 1,
          field: issue.path.join(".") || "unknown",
          message: issue.message,
        });
      }
    } else {
      validRecords.push({ ...parsed.data, rowIndex: i + 1 });
    }
  }

  if (errors.length > 0) {
    return errorResponse(res, 422, "VALIDATION_ERROR", "Validation failed", { errors } as Record<string, unknown>);
  }

  // All records valid — upsert idempotently keyed on `id` (if provided) or `name+tenantId`
  let createdCount = 0;
  let updatedCount = 0;

  for (const record of validRecords) {
    const { rowIndex: _row, ...fields } = record;

    if (fields.id) {
      // Upsert by explicit id
      const existing = await db
        .select({ id: catalogProductsTable.id })
        .from(catalogProductsTable)
        .where(
          and(
            eq(catalogProductsTable.id, fields.id),
            eq(catalogProductsTable.tenantId, tenantId),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        await db
          .update(catalogProductsTable)
          .set({ ...fields, updatedAt: new Date() })
          .where(
            and(
              eq(catalogProductsTable.id, fields.id),
              eq(catalogProductsTable.tenantId, tenantId),
            ),
          );
        updatedCount++;
      } else {
        await db.insert(catalogProductsTable).values({ ...fields, tenantId });
        createdCount++;
      }
    } else {
      // Upsert by name within tenant
      const existing = await db
        .select({ id: catalogProductsTable.id })
        .from(catalogProductsTable)
        .where(
          and(
            eq(catalogProductsTable.name, fields.name),
            eq(catalogProductsTable.tenantId, tenantId),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        await db
          .update(catalogProductsTable)
          .set({ ...fields, updatedAt: new Date() })
          .where(
            and(
              eq(catalogProductsTable.name, fields.name),
              eq(catalogProductsTable.tenantId, tenantId),
            ),
          );
        updatedCount++;
      } else {
        await db.insert(catalogProductsTable).values({ ...fields, tenantId });
        createdCount++;
      }
    }
  }

  // Create a job record for audit/tracking
  const [job] = await db
    .insert(catalogBulkImportJobsTable)
    .values({
      tenantId,
      status: "completed",
      totalRecords: validRecords.length,
      createdCount,
      updatedCount,
      completedAt: new Date(),
    })
    .returning({ id: catalogBulkImportJobsTable.id });

  return res.status(200).json({ jobId: job!.id, created: createdCount, updated: updatedCount });
});
