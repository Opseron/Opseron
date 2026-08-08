import { Router, Request, Response } from "express";
import { eq, and, desc, gt, asc, gte, lte } from "drizzle-orm";
import { db, pool } from "../../db.js";
import { vendorsTable, vendorContactsTable, vendorProductsTable, dealRegistrationsTable, vendorContractsTable, insertVendorSchema, insertVendorContactSchema, insertVendorProductSchema, insertDealRegistrationSchema, updateVendorSchema, insertVendorContractSchema, updateVendorContractSchema } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent, computeAuditChanges } from "@Opseron/shared/createService.js";
import { RecycleBinService } from "@Opseron/shared/lifecycle/RecycleBinService.js";
import { txClient } from "../../utils/txClient.js";
import { z } from "zod";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

const recycleBin = new RecycleBinService(pool);

const patchVendorContactSchema = z.object({
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  role: z.string().optional(),
  isPrimary: z.boolean().optional(),
});

const patchVendorProductSchema = z.object({
  name: z.string().min(1).optional(),
  sku: z.string().optional(),
  description: z.string().optional(),
  category: z.string().optional(),
  unitCost: z.string().optional(),
  currency: z.string().optional(),
  isActive: z.boolean().optional(),
  notes: z.string().optional(),
});

/* ── Fixed routes BEFORE parameterized /:id to avoid collisions ── */

router.get("/:id/scorecards", async (req: Request, res: Response) => {
  try {
    const result = await pool.query(`SELECT * FROM vendor_scorecards WHERE tenant_id=$1 AND vendor_id=$2 ORDER BY period_end DESC`, [tid(req), req.params["id"]]);
    res.json(result.rows);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/scorecards", async (req: Request, res: Response) => {
  try {
    const { periodStart, periodEnd, onTimeDeliveryPct, qualityPct, priceCompetitiveness, responsiveness, overallScore, grade, notes } = req.body as Record<string, unknown>;
    if (!periodStart || !periodEnd) { errorResponse(res, 400, "VALIDATION_ERROR", "periodStart and periodEnd are required"); return; }
    const result = await pool.query(
      `INSERT INTO vendor_scorecards (tenant_id, vendor_id, period_start, period_end, on_time_delivery_pct, quality_pct, price_competitiveness, responsiveness, overall_score, grade, notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [tid(req), req.params["id"], periodStart, periodEnd, onTimeDeliveryPct ?? null, qualityPct ?? null, priceCompetitiveness ?? null, responsiveness ?? null, overallScore ?? null, grade ?? null, notes ?? null],
    );
    res.status(201).json(result.rows[0]);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Cross-vendor product search ── */
router.get("/products/search", async (req: Request, res: Response) => {
  try {
    const { q } = req.query as { q?: string };
    if (!q || q.length < 2) { res.json([]); return; }
    const products = await db.query.vendorProductsTable.findMany({ where: eq(vendorProductsTable.tenantId, tid(req)) });
    const ql = q.toLowerCase();
    res.json(products.filter(p =>
      p.name.toLowerCase().includes(ql) ||
      (p.sku ?? "").toLowerCase().includes(ql) ||
      (p.description ?? "").toLowerCase().includes(ql) ||
      (p.category ?? "").toLowerCase().includes(ql)
    ));
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Deal Registrations (global listing — must come before /:id) ── */
router.get("/deal-registrations", async (req: Request, res: Response) => {
  try {
    const regs = await db.query.dealRegistrationsTable.findMany({ where: eq(dealRegistrationsTable.tenantId, tid(req)), orderBy: [desc(dealRegistrationsTable.createdAt)] });
    res.json(regs);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/deal-registrations", async (req: Request, res: Response) => {
  try {
    const parsed = insertDealRegistrationSchema.safeParse({ ...req.body, tenantId: tid(req) });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [reg] = await db.insert(dealRegistrationsTable).values(parsed.data).returning();
    res.status(201).json(reg);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.put("/deal-registrations/:id", async (req: Request, res: Response) => {
  try {
    const { status, approvedById } = req.body as { status: string; approvedById?: string };
    const updates: Record<string, unknown> = { status, updatedAt: new Date() };
    if (status === "approved" && approvedById) updates["approvedById"] = approvedById;
    const [updated] = await db.update(dealRegistrationsTable).set(updates).where(and(eq(dealRegistrationsTable.id, String(req.params["id"])), eq(dealRegistrationsTable.tenantId, tid(req)))).returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Deal registration not found"); return; }
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Vendor Contracts (real CRUD) ── */
router.get("/contracts", async (req: Request, res: Response) => {
  try {
    const contracts = await db.query.vendorContractsTable.findMany({
      where: eq(vendorContractsTable.tenantId, tid(req)),
      orderBy: [desc(vendorContractsTable.createdAt)],
    });
    res.json(contracts);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/contracts", async (req: Request, res: Response) => {
  try {
    const parsed = insertVendorContractSchema.safeParse({ ...req.body, tenantId: tid(req) });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [contract] = await db.insert(vendorContractsTable).values(parsed.data).returning();
    res.status(201).json(contract);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.put("/contracts/:contractId", async (req: Request, res: Response) => {
  try {
    const parsed = updateVendorContractSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [updated] = await db.update(vendorContractsTable)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(vendorContractsTable.id, String(req.params["contractId"])), eq(vendorContractsTable.tenantId, tid(req))))
      .returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Contract not found"); return; }
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/contracts/:contractId", async (req: Request, res: Response) => {
  try {
    await db.delete(vendorContractsTable)
      .where(and(eq(vendorContractsTable.id, String(req.params["contractId"])), eq(vendorContractsTable.tenantId, tid(req))));
    res.status(204).send();
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/contracts/expiring-soon", async (req: Request, res: Response) => {
  try {
    const days = Math.min(parseInt(String(req.query["days"] ?? "30"), 10), 60);
    const now = new Date();
    const window = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
    const contracts = await db.query.vendorContractsTable.findMany({
      where: and(
        eq(vendorContractsTable.tenantId, tid(req)),
        gte(vendorContractsTable.endDate, now),
        lte(vendorContractsTable.endDate, window),
      ),
      orderBy: [asc(vendorContractsTable.endDate)],
    });
    res.json(contracts);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/contracts/products", async (req: Request, res: Response) => {
  try {
    // Return vendor products associated with active contracts for this tenant
    const contracts = await db.query.vendorContractsTable.findMany({
      where: and(eq(vendorContractsTable.tenantId, tid(req)), eq(vendorContractsTable.status, "active")),
      columns: { id: true, vendorId: true, title: true },
    });
    const vendorIds = [...new Set(contracts.map(c => c.vendorId))];
    if (vendorIds.length === 0) { res.json([]); return; }
    const products = await db.query.vendorProductsTable.findMany({
      where: eq(vendorProductsTable.tenantId, tid(req)),
    });
    res.json(products.filter(p => vendorIds.includes(p.vendorId)));
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/contracts/contacts", async (req: Request, res: Response) => {
  try {
    // Return vendor contacts associated with active contracts for this tenant
    const contracts = await db.query.vendorContractsTable.findMany({
      where: and(eq(vendorContractsTable.tenantId, tid(req)), eq(vendorContractsTable.status, "active")),
      columns: { id: true, vendorId: true },
    });
    const vendorIds = [...new Set(contracts.map(c => c.vendorId))];
    if (vendorIds.length === 0) { res.json([]); return; }
    const contacts = await db.query.vendorContactsTable.findMany({
      where: eq(vendorContactsTable.tenantId, tid(req)),
    });
    res.json(contacts.filter(c => vendorIds.includes(c.vendorId)));
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Vendor Evaluations (proxied to procurement-service) ── */
const procUrl = () => process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015";
const evalProxyHeaders = (req: Request) => ({
  "x-tenant-id": req.headers["x-tenant-id"] as string ?? "",
  "x-user-id":   req.headers["x-user-id"] as string ?? "",
});

async function proxyEval(req: Request, res: Response, path: string) {
  try {
    const r = await fetch(`${procUrl()}${path}`, {
      method: req.method,
      headers: {
        ...evalProxyHeaders(req),
        ...(req.method !== "GET" ? { "content-type": "application/json" } : {}),
      },
      body: req.method !== "GET" ? JSON.stringify(req.body) : undefined,
    });
    const data = await r.json();
    res.status(r.status).json(data);
  } catch (_e) {
    if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service] eval proxy error", _e);
    res.status(502).json({ error: "Procurement service unavailable" });
  }
}

router.get("/evaluations",          (req, res) => proxyEval(req, res, "/api/procurement/vendor-evaluations"));
router.post("/evaluations",         (req, res) => proxyEval(req, res, "/api/procurement/vendor-evaluations"));
router.get("/evaluations/contacts", (req, res) => proxyEval(req, res, "/api/procurement/vendor-evaluations/contacts"));
router.get("/evaluations/products", (req, res) => proxyEval(req, res, "/api/procurement/vendor-evaluations/products"));
router.get("/evaluations/:id/scorecard", (req, res) => proxyEval(req, res, `/api/procurement/vendor-evaluations/${req.params["id"]}/scorecard`));

/* ── Vendors CRUD ── */
router.get("/", async (req: Request, res: Response) => {
  try {
    const { cursor, limit = "50" } = req.query as Record<string, string | undefined>;
    const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));
    const conditions = [eq(vendorsTable.tenantId, tid(req))];
    if (cursor) conditions.push(gt(vendorsTable.id, cursor));
    const vendors = await db
      .select()
      .from(vendorsTable)
      .where(and(...conditions))
      .orderBy(asc(vendorsTable.id))
      .limit(limitNum);
    const nextCursor = vendors.length === limitNum ? (vendors.at(-1)?.id ?? null) : null;
    res.json({ items: vendors, nextCursor });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/", async (req: Request, res: Response) => {
  try {
    const parsed = insertVendorSchema.safeParse({ ...req.body, tenantId: tid(req) });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [vendor] = await db.insert(vendorsTable).values(parsed.data).returning();
    void emitAuditEvent(tid(req), req.headers["x-user-id"] as string ?? null, "CREATE", "vendor", vendor.id, "vendor-service", "success", { name: vendor.name, tier: vendor.tier });
    res.status(201).json(vendor);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/search", async (req: Request, res: Response) => {
  try {
    const q = String(req.query["q"] ?? "").trim();
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
    if (!q) { res.json([]); return; }
    const all = await db.query.vendorsTable.findMany({ where: eq(vendorsTable.tenantId, tid(req)), limit: 200 });
    const lower = q.toLowerCase();
    const results = all
      .filter(v => v.name.toLowerCase().includes(lower) || (v.website ?? "").toLowerCase().includes(lower))
      .slice(0, limit)
      .map(v => ({ id: v.id, type: "vendor", title: v.name, subtitle: (v as Record<string, unknown>)["category"] ?? v.tier, status: v.tier, url: `/vendors/${v.id}` }));
    res.json(results);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});


/* ── Vendor Performance (aggregate scores from evaluations) ── */
router.get("/performance", async (req: Request, res: Response) => {
  try {
    const vendors = await db.query.vendorsTable.findMany({ where: eq(vendorsTable.tenantId, tid(req)), limit: 50 });
    const headers = evalProxyHeaders(req);

    const results = await Promise.all(vendors.map(async (v) => {
      try {
        const r = await fetch(`${procUrl()}/api/procurement/vendor-evaluations?vendorId=${v.id}&limit=1`, { headers });
        if (!r.ok) return { id: v.id, name: v.name, tier: v.tier, overallScore: null };
        const evals = await r.json() as Array<{ qualityScore?: number; deliveryScore?: number; pricingScore?: number; communicationScore?: number }>;
        const latest = Array.isArray(evals) ? evals[0] : null;
        const overallScore = latest
          ? ((Number(latest.qualityScore ?? 0) + Number(latest.deliveryScore ?? 0) + Number(latest.pricingScore ?? 0) + Number(latest.communicationScore ?? 0)) / 4)
          : null;
        return { id: v.id, name: v.name, tier: v.tier, overallScore };
      } catch {
        return { id: v.id, name: v.name, tier: v.tier, overallScore: null };
      }
    }));

    res.json(results);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Stats endpoints for dashboard ── */

router.get("/stats/active", async (req: Request, res: Response) => {
  try {
    const vendors = await db.query.vendorsTable.findMany({ where: eq(vendorsTable.tenantId, tid(req)) });
    const active = vendors.filter(v => v.isActive !== false);
    res.json({ count: active.length });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/avg-lead-time", async (req: Request, res: Response) => {
  try {
    // Derive avg lead time from procurement POs if available, else return 0
    const procServiceUrl = process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015";
    try {
      const r = await fetch(`${procServiceUrl}/api/procurement/purchase-orders/stats/avg-lead-time`, {
        headers: { "x-tenant-id": tid(req) },
      });
      if (r.ok) { const d = await r.json() as { days?: number; avgDays?: number }; res.json({ days: d.days ?? d.avgDays ?? 0 }); return; }
    } catch { /* fall through */ }
    res.json({ days: 0 });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/on-time-delivery", async (req: Request, res: Response) => {
  try {
    const procServiceUrl = process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015";
    try {
      const r = await fetch(`${procServiceUrl}/api/procurement/purchase-orders/stats/on-time-delivery`, {
        headers: { "x-tenant-id": tid(req) },
      });
      if (r.ok) { const d = await r.json() as { rate?: number; onTimeRate?: number; trend?: number }; res.json({ rate: d.rate ?? d.onTimeRate ?? 0, trend: d.trend ?? 0 }); return; }
    } catch { /* fall through */ }
    res.json({ rate: 0, trend: 0 });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/quality-score", async (req: Request, res: Response) => {
  try {
    const headers = evalProxyHeaders(req);
    const r = await fetch(`${procUrl()}/api/procurement/vendor-evaluations?limit=100`, { headers });
    if (r.ok) {
      const evals = await r.json() as Array<{ qualityScore?: number }>;
      const scores = evals.map(e => Number(e.qualityScore ?? 0)).filter(s => s > 0);
      const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
      res.json({ score: avg, avg });
    } else {
      res.json({ score: 0, avg: 0 });
    }
  } catch (_e) { res.json({ score: 0, avg: 0 }); }
});

router.get("/stats/contracts-expiring", async (req: Request, res: Response) => {
  try {
    const now = new Date();
    const in30 = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const contracts = await db.query.vendorContractsTable.findMany({
      where: and(
        eq(vendorContractsTable.tenantId, tid(req)),
        eq(vendorContractsTable.status, "active"),
      ),
    });
    const expiring = contracts.filter(c => {
      if (!c.endDate) return false;
      const end = new Date(c.endDate);
      return end >= now && end <= in30;
    });
    res.json({ count: expiring.length });
  } catch (_e) { res.json({ count: 0 }); }
});

router.get("/stats/performance", async (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 20);
    const vendors = await db.query.vendorsTable.findMany({
      where: eq(vendorsTable.tenantId, tid(req)),
      limit: 50,
    });
    const headers = evalProxyHeaders(req);
    const results = await Promise.all(vendors.slice(0, limit).map(async (v) => {
      try {
        const r = await fetch(`${procUrl()}/api/procurement/vendor-evaluations?vendorId=${v.id}&limit=1`, { headers });
        if (!r.ok) return { name: v.name, score: 0 };
        const evals = await r.json() as Array<{ qualityScore?: number; deliveryScore?: number; pricingScore?: number; communicationScore?: number }>;
        const e = Array.isArray(evals) ? evals[0] : null;
        const score = e ? ((Number(e.qualityScore ?? 0) + Number(e.deliveryScore ?? 0) + Number(e.pricingScore ?? 0) + Number(e.communicationScore ?? 0)) / 4) : 0;
        return { name: v.name, score: Math.round(score * 10) / 10 };
      } catch { return { name: v.name, score: 0 }; }
    }));
    res.json({ vendors: results.sort((a, b) => b.score - a.score) });
  } catch (_e) { res.json({ vendors: [] }); }
});

router.get("/stats/spend-by-vendor", async (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "6"), 10), 20);
    const procServiceUrl = process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015";
    try {
      const r = await fetch(`${procServiceUrl}/api/procurement/purchase-orders/stats/spend-by-vendor?limit=${limit}`, {
        headers: { "x-tenant-id": tid(req) },
      });
      if (r.ok) { const d = await r.json() as { vendors?: Array<{ name: string; spend: number }> }; res.json({ vendors: d.vendors ?? [] }); return; }
    } catch { /* fall through */ }
    // Fallback: return top vendors by name with 0 spend
    const vendors = await db.query.vendorsTable.findMany({ where: eq(vendorsTable.tenantId, tid(req)), limit });
    res.json({ vendors: vendors.map(v => ({ name: v.name, spend: 0 })) });
  } catch (_e) { res.json({ vendors: [] }); }
});

router.get("/stats/delivery-trend", async (req: Request, res: Response) => {
  try {
    const procServiceUrl = process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015";
    try {
      const r = await fetch(`${procServiceUrl}/api/procurement/purchase-orders/stats/delivery-trend`, {
        headers: { "x-tenant-id": tid(req) },
      });
      if (r.ok) { const d = await r.json() as { months?: Array<{ month: string; rate: number }> }; res.json({ months: d.months ?? [] }); return; }
    } catch { /* fall through */ }
    // Fallback: last 6 months with 0 rate
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(); d.setMonth(d.getMonth() - i);
      months.push({ month: d.toLocaleString("default", { month: "short" }), rate: 0 });
    }
    res.json({ months });
  } catch (_e) { res.json({ months: [] }); }
});

/* ── /list alias — sortable vendor list for dashboard tables ── */
router.get("/list", async (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "50"), 10), 100);
    const vendors = await db.query.vendorsTable.findMany({
      where: eq(vendorsTable.tenantId, tid(req)),
      orderBy: [desc(vendorsTable.createdAt)],
      limit,
    });
    res.json(vendors);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── /invoices — vendor invoices from procurement service ── */
router.get("/invoices", async (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "20"), 10), 100);
    const procServiceUrl = process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015";
    try {
      const r = await fetch(`${procServiceUrl}/api/procurement/invoices?limit=${limit}&sort=createdAt`, {
        headers: { "x-tenant-id": tid(req) },
      });
      if (r.ok) { const d = await r.json() as unknown; res.json(d); return; }
    } catch { /* fall through */ }
    res.json([]);
  } catch (_e) { res.json([]); }
});

/* ── Project/Ticket by ID (must be LAST to avoid catching named routes) ── */
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const vendor = await db.query.vendorsTable.findFirst({ where: and(eq(vendorsTable.id, String(req.params["id"])), eq(vendorsTable.tenantId, tid(req))) });
    if (!vendor) { errorResponse(res, 404, "NOT_FOUND", "Vendor not found"); return; }
    const contacts = await db.query.vendorContactsTable.findMany({ where: eq(vendorContactsTable.vendorId, vendor.id) });
    res.json({ ...vendor, contacts });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

async function updateVendor(req: Request, res: Response) {
  try {
    const parsed = updateVendorSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const before = await db.query.vendorsTable.findFirst({ where: and(eq(vendorsTable.id, String(req.params["id"])), eq(vendorsTable.tenantId, tid(req))) });
    const [updated] = await db.update(vendorsTable).set({ ...parsed.data, updatedAt: new Date() }).where(and(eq(vendorsTable.id, String(req.params["id"])), eq(vendorsTable.tenantId, tid(req)))).returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Vendor not found"); return; }
    void emitAuditEvent(tid(req), req.headers["x-user-id"] as string ?? null, "UPDATE", "vendor", updated.id, "vendor-service", "success", { name: updated.name, tier: updated.tier }, before ? computeAuditChanges(before as unknown as Record<string, unknown>, updated as unknown as Record<string, unknown>) : undefined);
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
}
router.put("/:id", updateVendor);
router.patch("/:id", updateVendor);

router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const vendor = await db.query.vendorsTable.findFirst({ where: and(eq(vendorsTable.id, String(req.params["id"])), eq(vendorsTable.tenantId, tid(req))) });
    await db.transaction(async (tx) => {
      if (vendor) {
        try {
          await recycleBin.softDelete({
            entityType: "vendor",
            entityId: vendor.id,
            originalTable: "vendors",
            originalData: vendor as unknown as Record<string, unknown>,
            tenantId: tid(req),
            userId: req.headers["x-user-id"] as string ?? "system",
          }, txClient(tx));
        } catch (_snapErr) { if (process.env["NODE_ENV"] !== "production") console.warn("[vendor-service] Failed to snapshot vendor for recycle bin:", _snapErr); }
      }
      await tx.delete(vendorContactsTable).where(and(eq(vendorContactsTable.vendorId, String(req.params["id"])), eq(vendorContactsTable.tenantId, tid(req))));
      await tx.delete(vendorProductsTable).where(and(eq(vendorProductsTable.vendorId, String(req.params["id"])), eq(vendorProductsTable.tenantId, tid(req))));
      await tx.delete(dealRegistrationsTable).where(and(eq(dealRegistrationsTable.vendorId, String(req.params["id"])), eq(dealRegistrationsTable.tenantId, tid(req))));
      await tx.delete(vendorContractsTable).where(and(eq(vendorContractsTable.vendorId, String(req.params["id"])), eq(vendorContractsTable.tenantId, tid(req))));
      await tx.delete(vendorsTable).where(and(eq(vendorsTable.id, String(req.params["id"])), eq(vendorsTable.tenantId, tid(req))));
    });
    res.status(204).send();
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Contacts ── */
router.get("/:id/contacts", async (req: Request, res: Response) => {
  try {
    const contacts = await db.query.vendorContactsTable.findMany({ where: eq(vendorContactsTable.vendorId, String(req.params["id"])) });
    res.json(contacts);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/contacts", async (req: Request, res: Response) => {
  try {
    const parsed = insertVendorContactSchema.safeParse({ ...req.body, vendorId: String(req.params["id"]), tenantId: tid(req) });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [contact] = await db.insert(vendorContactsTable).values(parsed.data).returning();
    res.status(201).json(contact);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.patch("/:id/contacts/:contactId", async (req: Request, res: Response) => {
  try {
    const parsed = patchVendorContactSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [updated] = await db.update(vendorContactsTable).set(parsed.data).where(and(eq(vendorContactsTable.id, String(req.params["contactId"])), eq(vendorContactsTable.vendorId, String(req.params["id"])), eq(vendorContactsTable.tenantId, tid(req)))).returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Contact not found"); return; }
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/:id/contacts/:contactId", async (req: Request, res: Response) => {
  try {
    await db.delete(vendorContactsTable).where(and(eq(vendorContactsTable.id, String(req.params["contactId"])), eq(vendorContactsTable.vendorId, String(req.params["id"])), eq(vendorContactsTable.tenantId, tid(req))));
    res.status(204).send();
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Products ── */
router.get("/:id/products", async (req: Request, res: Response) => {
  try {
    const products = await db.query.vendorProductsTable.findMany({ where: and(eq(vendorProductsTable.vendorId, String(req.params["id"])), eq(vendorProductsTable.tenantId, tid(req))) });
    res.json(products);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/products", async (req: Request, res: Response) => {
  try {
    const parsed = insertVendorProductSchema.safeParse({ ...req.body, vendorId: String(req.params["id"]), tenantId: tid(req) });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [product] = await db.insert(vendorProductsTable).values(parsed.data).returning();
    res.status(201).json(product);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.patch("/:id/products/:productId", async (req: Request, res: Response) => {
  try {
    const parsed = patchVendorProductSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [updated] = await db.update(vendorProductsTable).set({ ...parsed.data, updatedAt: new Date() }).where(and(eq(vendorProductsTable.id, String(req.params["productId"])), eq(vendorProductsTable.vendorId, String(req.params["id"])), eq(vendorProductsTable.tenantId, tid(req)))).returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Product not found"); return; }
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/:id/products/:productId", async (req: Request, res: Response) => {
  try {
    await db.delete(vendorProductsTable).where(and(eq(vendorProductsTable.id, String(req.params["productId"])), eq(vendorProductsTable.vendorId, String(req.params["id"])), eq(vendorProductsTable.tenantId, tid(req))));
    res.status(204).send();
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Per-vendor Evaluations (proxied from procurement-service) ── */
router.get("/:id/evaluations", (req, res) => proxyEval(req, res, `/vendors/${String(req.params["id"])}/evaluations`));

router.post("/:id/evaluations", (req, res) => proxyEval(req, res, `/vendors/${String(req.params["id"])}/evaluations`));

/* ── Per-vendor Deal Registrations ── */
router.get("/:id/deal-registrations", async (req: Request, res: Response) => {
  try {
    const regs = await db.query.dealRegistrationsTable.findMany({ where: and(eq(dealRegistrationsTable.vendorId, String(req.params["id"])), eq(dealRegistrationsTable.tenantId, tid(req))), orderBy: [desc(dealRegistrationsTable.createdAt)] });
    res.json(regs);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/deal-registrations", async (req: Request, res: Response) => {
  try {
    const parsed = insertDealRegistrationSchema.safeParse({ ...req.body, vendorId: String(req.params["id"]), tenantId: tid(req) });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [reg] = await db.insert(dealRegistrationsTable).values(parsed.data).returning();
    res.status(201).json(reg);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.patch("/:id/deal-registrations/:regId", async (req: Request, res: Response) => {
  try {
    const { status, notes } = req.body as { status?: string; notes?: string };
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (status) { updates["status"] = status; if (status === "approved") updates["approvedAt"] = new Date(); }
    if (notes !== undefined) updates["notes"] = notes;
    const [updated] = await db.update(dealRegistrationsTable).set(updates).where(and(eq(dealRegistrationsTable.id, String(req.params["regId"])), eq(dealRegistrationsTable.vendorId, String(req.params["id"])), eq(dealRegistrationsTable.tenantId, tid(req)))).returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Deal registration not found"); return; }
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[vendor-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Search ── */

export default router;
