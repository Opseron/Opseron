import { Router, Request, Response } from "express";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { taxRatesTable, quotationsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const pid = (req: Request, key = "id") => String(req.params[key]);

/* GET / — list all tax rates for tenant */
router.get("/", async (req: Request, res: Response) => {
  try {
    const rates = await db.query.taxRatesTable.findMany({
      where: eq(taxRatesTable.tenantId, tid(req)),
    });
    res.json(rates);
  } catch (_e) {
    if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* POST / — create a tax rate */
router.post("/", async (req: Request, res: Response) => {
  try {
    const { name, rate, region, isDefault } = req.body as Record<string, unknown>;
    if (!name) { errorResponse(res, 400, "VALIDATION_ERROR", "name is required"); return; }
    if (rate === undefined || rate === null) { errorResponse(res, 400, "VALIDATION_ERROR", "rate is required"); return; }
    const rateNum = parseFloat(String(rate));
    if (isNaN(rateNum) || rateNum < 0) { errorResponse(res, 400, "VALIDATION_ERROR", "rate must be a non-negative number"); return; }

    const [taxRate] = await db.insert(taxRatesTable).values({
      tenantId: tid(req),
      name: String(name),
      rate: rateNum.toString(),
      region: region ? String(region) : undefined,
      isDefault: Boolean(isDefault ?? false),
    }).returning();
    res.status(201).json(taxRate);
  } catch (_e) {
    if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* GET /:id — get a single tax rate */
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const taxRate = await db.query.taxRatesTable.findFirst({
      where: and(eq(taxRatesTable.id, pid(req)), eq(taxRatesTable.tenantId, tid(req))),
    });
    if (!taxRate) { errorResponse(res, 404, "NOT_FOUND", "Tax rate not found"); return; }
    res.json(taxRate);
  } catch (_e) {
    if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* PATCH /:id — update a tax rate */
router.patch("/:id", async (req: Request, res: Response) => {
  try {
    const allowed = ["name", "rate", "region", "isDefault"] as const;
    const updates: Record<string, unknown> = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        if (key === "rate") {
          const rateNum = parseFloat(String(req.body[key]));
          if (isNaN(rateNum) || rateNum < 0) { errorResponse(res, 400, "VALIDATION_ERROR", "rate must be a non-negative number"); return; }
          updates[key] = rateNum.toString();
        } else {
          updates[key] = req.body[key];
        }
      }
    }
    if (Object.keys(updates).length === 0) { errorResponse(res, 400, "BAD_REQUEST", "No updatable fields provided"); return; }

    const [updated] = await db.update(taxRatesTable)
      .set(updates)
      .where(and(eq(taxRatesTable.id, pid(req)), eq(taxRatesTable.tenantId, tid(req))))
      .returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Tax rate not found"); return; }
    res.json(updated);
  } catch (_e) {
    if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* DELETE /:id — delete a tax rate */
router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const [deleted] = await db.delete(taxRatesTable)
      .where(and(eq(taxRatesTable.id, pid(req)), eq(taxRatesTable.tenantId, tid(req))))
      .returning();
    if (!deleted) { errorResponse(res, 404, "NOT_FOUND", "Tax rate not found"); return; }
    res.status(204).send();
  } catch (_e) {
    if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* POST /quotes/:id/calculate-tax — calculate tax for a quote */
export function createCalculateTaxHandler() {
  return async (req: Request, res: Response) => {
    try {
      const quoteId = pid(req);
      const { taxRateId } = req.body as { taxRateId?: string };
      if (!taxRateId) { errorResponse(res, 400, "VALIDATION_ERROR", "taxRateId is required"); return; }

      const quote = await db.query.quotationsTable.findFirst({
        where: and(eq(quotationsTable.id, quoteId), eq(quotationsTable.tenantId, tid(req))),
      });
      if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }

      const taxRate = await db.query.taxRatesTable.findFirst({
        where: and(eq(taxRatesTable.id, taxRateId), eq(taxRatesTable.tenantId, tid(req))),
      });
      if (!taxRate) { errorResponse(res, 404, "NOT_FOUND", "Tax rate not found"); return; }

      const subtotal = parseFloat(quote.subtotal ?? "0");
      const rate = parseFloat(taxRate.rate);
      const taxAmount = parseFloat((subtotal * rate).toFixed(2));

      // Update the quotation with the calculated tax
      await db.update(quotationsTable).set({
        taxRateId: taxRate.id,
        taxAmount: taxAmount.toFixed(2),
        total: (subtotal - parseFloat(quote.discountAmount ?? "0") + taxAmount + parseFloat(quote.shippingAmount ?? "0")).toFixed(2),
        updatedAt: new Date(),
      }).where(eq(quotationsTable.id, quoteId));

      res.json({
        taxAmount,
        taxRate: rate,
        taxBreakdown: [
          {
            name: taxRate.name,
            rate,
            region: taxRate.region ?? null,
            appliedTo: subtotal,
            taxAmount,
          },
        ],
      });
    } catch (_e) {
      if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e);
      errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
    }
  };
}

export default router;
