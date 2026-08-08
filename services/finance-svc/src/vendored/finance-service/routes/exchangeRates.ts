import { Router } from "express";
import { z } from "zod";
import { eq, and, lte, desc, gt, asc } from "drizzle-orm";
import { db } from "../db.js";
import { financeExchangeRatesTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const exchangeRatesRouter = Router();

function getTenantId(req: import("express").Request): string | null {
  const header = req.headers["x-tenant-id"];
  if (!header || Array.isArray(header)) return null;
  return header;
}

/**
 * Look up the most recent exchange rate for a currency pair on or before `date`.
 * Returns 1 if from === to (same currency).
 * Throws if no rate is found.
 */
export async function getRate(
  tenantId: string,
  from: string,
  to: string,
  date: Date
): Promise<number> {
  if (from === to) return 1;
  const rate = await db.query.financeExchangeRatesTable.findFirst({
    where: and(
      eq(financeExchangeRatesTable.tenantId, tenantId),
      eq(financeExchangeRatesTable.fromCurrency, from),
      eq(financeExchangeRatesTable.toCurrency, to),
      lte(financeExchangeRatesTable.effectiveDate, date)
    ),
    orderBy: [desc(financeExchangeRatesTable.effectiveDate)],
  });
  if (!rate) {
    throw new Error(`No exchange rate found for ${from}→${to} on ${date.toISOString()}`);
  }
  return parseFloat(rate.rate);
}

const createRateSchema = z.object({
  fromCurrency: z.string().min(1).max(8).toUpperCase(),
  toCurrency: z.string().min(1).max(8).toUpperCase(),
  rate: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  effectiveDate: z.string().datetime(),
  source: z.string().optional().default("manual"),
});

const updateRateSchema = z.object({
  fromCurrency: z.string().min(1).max(8).toUpperCase().optional(),
  toCurrency: z.string().min(1).max(8).toUpperCase().optional(),
  rate: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string").optional(),
  effectiveDate: z.string().datetime().optional(),
  source: z.string().optional(),
});

const fetchRatesSchema = z.object({
  baseCurrency: z.string().min(1).max(8).toUpperCase(),
  targetCurrencies: z.array(z.string().min(1).max(8).toUpperCase()).min(1),
});

// GET /exchange-rates — list with optional filters
exchangeRatesRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { fromCurrency, toCurrency, page = "1", limit = "50", cursor } = req.query as Record<string, string>;
  const pageNum = Math.max(1, parseInt(page, 10));
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10)));

  const conditions = [eq(financeExchangeRatesTable.tenantId, tenantId)];
  if (fromCurrency) conditions.push(eq(financeExchangeRatesTable.fromCurrency, fromCurrency.toUpperCase()));
  if (toCurrency) conditions.push(eq(financeExchangeRatesTable.toCurrency, toCurrency.toUpperCase()));
  if (cursor) conditions.push(gt(financeExchangeRatesTable.id, cursor));

  const rates = await db
    .select()
    .from(financeExchangeRatesTable)
    .where(and(...conditions))
    .orderBy(asc(financeExchangeRatesTable.id))
    .limit(limitNum);

  const nextCursor = rates.length === limitNum ? (rates.at(-1)?.["id"] ?? null) : null;
  res.json({ data: rates, page: pageNum, limit: limitNum, nextCursor });
});

// POST /exchange-rates — create a manual rate
exchangeRatesRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = createRateSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { fromCurrency, toCurrency, rate, effectiveDate, source } = parsed.data;

  const [created] = await db
    .insert(financeExchangeRatesTable)
    .values({
      tenantId,
      fromCurrency,
      toCurrency,
      rate,
      effectiveDate: new Date(effectiveDate),
      source,
    })
    .returning();

  res.status(201).json(created);
});

// POST /exchange-rates/fetch — fetch live rates from external provider
// MUST be before /:id to avoid being caught by the param route
exchangeRatesRouter.post("/fetch", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = fetchRatesSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { baseCurrency, targetCurrencies } = parsed.data;
  const apiKey = process.env["EXCHANGE_RATE_API_KEY"];

  if (!apiKey) {
    res.status(503).json({
      error: "EXCHANGE_RATE_API_NOT_CONFIGURED",
      message:
        "No exchange rate API key configured. Set EXCHANGE_RATE_API_KEY environment variable " +
        "with a key from exchangerate-api.com to enable live rate fetching.",
    });
    return;
  }

  try {
    const url = `https://v6.exchangerate-api.com/v6/${apiKey}/latest/${baseCurrency}`;
    const response = await fetch(url);
    if (!response.ok) {
      res.status(502).json({ error: "EXCHANGE_RATE_API_ERROR", message: "Failed to fetch rates from provider" });
      return;
    }

    const data = (await response.json()) as {
      result: string;
      conversion_rates: Record<string, number>;
    };

    if (data.result !== "success") {
      res.status(502).json({ error: "EXCHANGE_RATE_API_ERROR", message: "Provider returned error" });
      return;
    }

    const effectiveDate = new Date();
    const inserted: unknown[] = [];

    for (const target of targetCurrencies) {
      const rate = data.conversion_rates[target];
      if (rate === undefined) continue;

      const [row] = await db
        .insert(financeExchangeRatesTable)
        .values({
          tenantId,
          fromCurrency: baseCurrency,
          toCurrency: target,
          rate: rate.toFixed(8),
          effectiveDate,
          source: "auto",
        })
        .returning();

      inserted.push(row);
    }

    res.status(201).json({ inserted, count: inserted.length });
  } catch (err) {
    res.status(502).json({
      error: "EXCHANGE_RATE_FETCH_FAILED",
      message: err instanceof Error ? err.message : "Unknown error",
    });
  }
});

// PATCH /exchange-rates/:id — update a rate
exchangeRatesRouter.patch("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id } = req.params;

  const parsed = updateRateSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.fromCurrency !== undefined) updates.fromCurrency = parsed.data.fromCurrency;
  if (parsed.data.toCurrency !== undefined) updates.toCurrency = parsed.data.toCurrency;
  if (parsed.data.rate !== undefined) updates.rate = parsed.data.rate;
  if (parsed.data.effectiveDate !== undefined) updates.effectiveDate = new Date(parsed.data.effectiveDate);
  if (parsed.data.source !== undefined) updates.source = parsed.data.source;

  if (Object.keys(updates).length === 0) {
    errorResponse(res, 400, "BAD_REQUEST", "No fields to update");
    return;
  }

  const [updated] = await db
    .update(financeExchangeRatesTable)
    .set(updates)
    .where(
      and(
        eq(financeExchangeRatesTable.id, id),
        eq(financeExchangeRatesTable.tenantId, tenantId)
      )
    )
    .returning();

  if (!updated) {
    errorResponse(res, 404, "NOT_FOUND", "Exchange rate not found");
    return;
  }

  res.json(updated);
});

// DELETE /exchange-rates/:id
exchangeRatesRouter.delete("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id } = req.params;

  const [deleted] = await db
    .delete(financeExchangeRatesTable)
    .where(
      and(
        eq(financeExchangeRatesTable.id, id),
        eq(financeExchangeRatesTable.tenantId, tenantId)
      )
    )
    .returning();

  if (!deleted) {
    errorResponse(res, 404, "NOT_FOUND", "Exchange rate not found");
    return;
  }

  res.json({ success: true });
});
