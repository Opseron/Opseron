/**
 * Finance stats endpoints — used by dashboard widgets.
 * All endpoints are read-only aggregations over existing finance tables.
 * Aggregations run as single SQL aggregate queries (tenant + branch scoped);
 * response JSON shapes are preserved for the frontend finance widgets.
 */
import { Router } from "express";
import { sql, eq } from "drizzle-orm";
import { db } from "../db.js";
import { financeBudgetsTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const statsRouter = Router();

const tid = (req: import("express").Request): string => {
  const headerTenant = req.headers["x-tenant-id"];
  const queryTenant = req.query["tenantId"];
  if (typeof headerTenant === "string" && headerTenant.trim().length > 0) return headerTenant.trim();
  if (typeof queryTenant === "string" && queryTenant.trim().length > 0) return queryTenant.trim();
  return "";
};

/** Branch scope (manual filtering model): (branch_id = X OR branch_id IS NULL) when x-branch-id is present. */
const branchCond = (req: import("express").Request) => {
  const h = req.headers["x-branch-id"];
  const branchId = !h || Array.isArray(h) ? null : h;
  return branchId ? sql` AND (branch_id = ${branchId} OR branch_id IS NULL)` : sql``;
};

const num = (v: unknown): number => parseFloat(String(v ?? "0"));

/** Last 12 months starting `monthsBack` months ago; label matches the old toLocaleString format ("Aug 26"). */
const monthPoints = (now: Date, monthsBack: number) => {
  const points: { month: string; label: string; monthKey: string }[] = [];
  for (let i = 0; i < monthsBack; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - (monthsBack - 1 - i), 1);
    points.push({
      month: d.toLocaleString("default", { month: "short", year: "2-digit" }),
      label: d.toLocaleString("default", { month: "short", year: "2-digit" }),
      monthKey: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
    });
  }
  return points;
};

// ── Current ratio ──────────────────────────────────────────────────────────────

statsRouter.get("/current-ratio", async (req, res) => {
  try {
    const tenantId = tid(req);
    const [arRow] = (await db.execute(sql`
      SELECT COALESCE(SUM(total) FILTER (WHERE status <> 'paid' AND status <> 'void'), 0) AS value
      FROM finance_customer_invoices WHERE tenant_id = ${tenantId}${branchCond(req)}
    `)).rows;
    const [apRow] = (await db.execute(sql`
      SELECT COALESCE(SUM(total) FILTER (WHERE status <> 'paid' AND status <> 'void'), 0) AS value
      FROM finance_vendor_invoices WHERE tenant_id = ${tenantId}${branchCond(req)}
    `)).rows;
    const currentAssets = num(arRow?.["value"]);
    const currentLiabilities = num(apRow?.["value"]);
    const ratio = currentLiabilities > 0 ? parseFloat((currentAssets / currentLiabilities).toFixed(2)) : currentAssets > 0 ? 999 : 0;
    res.json({ ratio, currentAssets: parseFloat(currentAssets.toFixed(2)), currentLiabilities: parseFloat(currentLiabilities.toFixed(2)), label: "Current Ratio", value: String(ratio) });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// ── Cash flow summary ─────────────────────────────────────────────────────────

statsRouter.get("/cashflow", async (req, res) => {
  try {
    const tenantId = tid(req);
    const [row] = (await db.execute(sql`
      SELECT
        COALESCE(SUM(amount) FILTER (WHERE direction = 'inbound'), 0) AS inflow,
        COALESCE(SUM(amount) FILTER (WHERE direction = 'outbound'), 0) AS outflow
      FROM finance_payments WHERE tenant_id = ${tenantId}
    `)).rows;
    const inflow = num(row?.["inflow"]);
    const outflow = num(row?.["outflow"]);
    res.json({ inflow: parseFloat(inflow.toFixed(2)), outflow: parseFloat(outflow.toFixed(2)), net: parseFloat((inflow - outflow).toFixed(2)), label: "Cash Flow", value: parseFloat((inflow - outflow).toFixed(2)) });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// ── Expense categories ─────────────────────────────────────────────────────────

statsRouter.get("/expense-categories", async (req, res) => {
  try {
    const tenantId = tid(req);
    const rows = (await db.execute(sql`
      SELECT COALESCE(category, 'Other') AS category, COALESCE(SUM(total_amount), 0) AS amount
      FROM finance_expense_reports WHERE tenant_id = ${tenantId}
      GROUP BY 1 ORDER BY amount DESC
    `)).rows;
    res.json(rows.map(r => ({ category: String(r["category"]), amount: parseFloat(num(r["amount"]).toFixed(2)) })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// ── Revenue by region ──────────────────────────────────────────────────────────

statsRouter.get("/revenue-by-region", async (req, res) => {
  try {
    const tenantId = tid(req);
    const [row] = (await db.execute(sql`
      SELECT COALESCE(SUM(total), 0) AS amount
      FROM finance_customer_invoices WHERE tenant_id = ${tenantId}${branchCond(req)}
    `)).rows;
    res.json([{ region: "Other", amount: parseFloat(num(row?.["amount"]).toFixed(2)) }]);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// ── Revenue ───────────────────────────────────────────────────────────────────

statsRouter.get("/revenue", async (req, res) => {
  try {
    const tenantId = tid(req);
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const [row] = (await db.execute(sql`
      SELECT
        COALESCE(SUM(total), 0) AS total,
        COALESCE(SUM(total) FILTER (WHERE invoice_date >= ${monthStart}), 0) AS this_month,
        COALESCE(SUM(total) FILTER (WHERE invoice_date >= ${lastMonthStart} AND invoice_date < ${monthStart}), 0) AS last_month
      FROM finance_customer_invoices WHERE tenant_id = ${tenantId}${branchCond(req)}
    `)).rows;
    const total = num(row?.["total"]);
    const thisTotal = num(row?.["this_month"]);
    const lastTotal = num(row?.["last_month"]);
    const growthRate = lastTotal > 0 ? parseFloat(((thisTotal - lastTotal) / lastTotal * 100).toFixed(1)) : 0;
    res.json({ total: parseFloat(total.toFixed(2)), thisMonth: parseFloat(thisTotal.toFixed(2)), lastMonth: parseFloat(lastTotal.toFixed(2)), growthRate });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

statsRouter.get("/revenue-trend", async (req, res) => {
  try {
    const tenantId = tid(req);
    const rows = (await db.execute(sql`
      SELECT to_char(date_trunc('month', invoice_date), 'YYYY-MM') AS month_key, COALESCE(SUM(total), 0) AS value
      FROM finance_customer_invoices WHERE tenant_id = ${tenantId}${branchCond(req)}
      GROUP BY 1
    `)).rows;
    const byMonth = new Map(rows.map(r => [String(r["month_key"]), num(r["value"])]));
    const points = monthPoints(new Date(), 12).map(p => ({
      month: p.month, label: p.label, value: parseFloat((byMonth.get(p.monthKey) ?? 0).toFixed(2)),
    }));
    res.json(points);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// ── Expenses ──────────────────────────────────────────────────────────────────

statsRouter.get("/expenses", async (req, res) => {
  try {
    const tenantId = tid(req);
    const [row] = (await db.execute(sql`
      SELECT COALESCE(SUM(total_amount), 0) AS total
      FROM finance_expense_reports WHERE tenant_id = ${tenantId}
    `)).rows;
    res.json({ total: parseFloat(num(row?.["total"]).toFixed(2)) });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

statsRouter.get("/expense-trend", async (req, res) => {
  try {
    const tenantId = tid(req);
    const rows = (await db.execute(sql`
      SELECT to_char(date_trunc('month', created_at), 'YYYY-MM') AS month_key, COALESCE(SUM(total_amount), 0) AS value
      FROM finance_expense_reports WHERE tenant_id = ${tenantId}
      GROUP BY 1
    `)).rows;
    const byMonth = new Map(rows.map(r => [String(r["month_key"]), num(r["value"])]));
    const points = monthPoints(new Date(), 12).map(p => ({
      month: p.month, label: p.label, value: parseFloat((byMonth.get(p.monthKey) ?? 0).toFixed(2)),
    }));
    res.json(points);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

statsRouter.get("/expense-by-category", async (req, res) => {
  try {
    const tenantId = tid(req);
    // finance_expense_reports has no category column in any schema — all
    // expenses aggregate under a single "Other" bucket.
    const rows = (await db.execute(sql`
      SELECT 'Other' AS category, COALESCE(SUM(total_amount), 0) AS amount
      FROM finance_expense_reports WHERE tenant_id = ${tenantId}
    `)).rows;
    res.json(rows.map(r => ({ category: String(r["category"]), amount: parseFloat(num(r["amount"]).toFixed(2)) })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// ── Gross margin ──────────────────────────────────────────────────────────────

statsRouter.get("/gross-margin", async (req, res) => {
  try {
    const tenantId = tid(req);
    const [revRow] = (await db.execute(sql`
      SELECT COALESCE(SUM(total), 0) AS revenue
      FROM finance_customer_invoices WHERE tenant_id = ${tenantId}${branchCond(req)}
    `)).rows;
    const [expRow] = (await db.execute(sql`
      SELECT COALESCE(SUM(total_amount), 0) AS cogs
      FROM finance_expense_reports WHERE tenant_id = ${tenantId} AND status = 'approved'
    `)).rows;
    const revenue = num(revRow?.["revenue"]);
    const cogs = num(expRow?.["cogs"]);
    const margin = revenue > 0 ? parseFloat(((revenue - cogs) / revenue * 100).toFixed(1)) : 0;
    res.json({ margin, grossMargin: margin, revenue: parseFloat(revenue.toFixed(2)), cogs: parseFloat(cogs.toFixed(2)) });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// ── Net income ────────────────────────────────────────────────────────────────

statsRouter.get("/net-income", async (req, res) => {
  try {
    const tenantId = tid(req);
    const [revRow] = (await db.execute(sql`
      SELECT COALESCE(SUM(total), 0) AS revenue
      FROM finance_customer_invoices WHERE tenant_id = ${tenantId}${branchCond(req)}
    `)).rows;
    const [expRow] = (await db.execute(sql`
      SELECT COALESCE(SUM(total_amount), 0) AS expenses
      FROM finance_expense_reports WHERE tenant_id = ${tenantId}
    `)).rows;
    const revenue = num(revRow?.["revenue"]);
    const expTotal = num(expRow?.["expenses"]);
    const netIncome = revenue - expTotal;
    res.json({ netIncome: parseFloat(netIncome.toFixed(2)), revenue: parseFloat(revenue.toFixed(2)), expenses: parseFloat(expTotal.toFixed(2)) });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

statsRouter.get("/net-income-trend", async (req, res) => {
  try {
    const tenantId = tid(req);
    const [revRows, expRows] = await Promise.all([
      db.execute(sql`
        SELECT to_char(date_trunc('month', invoice_date), 'YYYY-MM') AS month_key, COALESCE(SUM(total), 0) AS value
        FROM finance_customer_invoices WHERE tenant_id = ${tenantId}${branchCond(req)}
        GROUP BY 1
      `),
      db.execute(sql`
        SELECT to_char(date_trunc('month', created_at), 'YYYY-MM') AS month_key, COALESCE(SUM(total_amount), 0) AS value
        FROM finance_expense_reports WHERE tenant_id = ${tenantId}
        GROUP BY 1
      `),
    ]);
    const revByMonth = new Map(revRows.rows.map(r => [String(r["month_key"]), num(r["value"])]));
    const expByMonth = new Map(expRows.rows.map(r => [String(r["month_key"]), num(r["value"])]));
    const points = monthPoints(new Date(), 12).map(p => {
      const value = parseFloat(((revByMonth.get(p.monthKey) ?? 0) - (expByMonth.get(p.monthKey) ?? 0)).toFixed(2));
      return { month: p.month, label: p.label, value, netIncome: value };
    });
    res.json(points);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// ── Cash flow ─────────────────────────────────────────────────────────────────

statsRouter.get("/cash-flow-trend", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.json([]);
      return;
    }
    const rows = (await db.execute(sql`
      SELECT to_char(date_trunc('month', COALESCE(payment_date, created_at)), 'YYYY-MM') AS month_key,
             COALESCE(SUM(amount) FILTER (WHERE direction = 'inbound'), 0) AS inflow,
             COALESCE(SUM(amount) FILTER (WHERE direction = 'outbound'), 0) AS outflow
      FROM finance_payments WHERE tenant_id = ${tenantId}
      GROUP BY 1
    `)).rows;
    const byMonth = new Map(rows.map(r => [String(r["month_key"]), { inflow: num(r["inflow"]), outflow: num(r["outflow"]) }]));
    const points = monthPoints(new Date(), 12).map(p => {
      const m = byMonth.get(p.monthKey) ?? { inflow: 0, outflow: 0 };
      const inflow = parseFloat(m.inflow.toFixed(2));
      const outflow = parseFloat(m.outflow.toFixed(2));
      return { month: p.month, label: p.label, inflow, outflow, net: parseFloat((inflow - outflow).toFixed(2)) };
    });
    res.json(points);
  } catch (_e) {
    res.json([]);
  }
});

// ── AR aging ──────────────────────────────────────────────────────────────────

const AGING_BUCKETS = ["Current", "1–30d", "31–60d", "61–90d", "90d+"] as const;

statsRouter.get("/ar-aging", async (req, res) => {
  try {
    const tenantId = tid(req);
    const now = new Date();
    const DAY = 86_400_000;
    const d30 = new Date(now.getTime() - 30 * DAY);
    const d60 = new Date(now.getTime() - 60 * DAY);
    const d90 = new Date(now.getTime() - 90 * DAY);
    const [row] = (await db.execute(sql`
      SELECT
        COALESCE(SUM(total) FILTER (WHERE status <> 'paid' AND due_date >= ${now}), 0) AS current_bucket,
        COALESCE(SUM(total) FILTER (WHERE status <> 'paid' AND due_date < ${now} AND due_date >= ${d30}), 0) AS d30,
        COALESCE(SUM(total) FILTER (WHERE status <> 'paid' AND due_date < ${d30} AND due_date >= ${d60}), 0) AS d60,
        COALESCE(SUM(total) FILTER (WHERE status <> 'paid' AND due_date < ${d60} AND due_date >= ${d90}), 0) AS d90,
        COALESCE(SUM(total) FILTER (WHERE status <> 'paid' AND due_date < ${d90}), 0) AS d90plus
      FROM finance_customer_invoices WHERE tenant_id = ${tenantId}${branchCond(req)}
    `)).rows;
    const values = [num(row?.["current_bucket"]), num(row?.["d30"]), num(row?.["d60"]), num(row?.["d90"]), num(row?.["d90plus"])];
    res.json(values.map((amount, i) => ({ bucket: AGING_BUCKETS[i], amount: parseFloat(amount.toFixed(2)) })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// ── Outstanding AR ────────────────────────────────────────────────────────────

statsRouter.get("/outstanding-ar", async (req, res) => {
  try {
    const tenantId = tid(req);
    const now = new Date();
    const [row] = (await db.execute(sql`
      SELECT
        COALESCE(SUM(total) FILTER (WHERE status <> 'paid'), 0) AS total,
        COALESCE(SUM(total) FILTER (WHERE status <> 'paid' AND due_date < ${now}), 0) AS overdue
      FROM finance_customer_invoices WHERE tenant_id = ${tenantId}${branchCond(req)}
    `)).rows;
    const total = parseFloat(num(row?.["total"]).toFixed(2));
    const overdue = parseFloat(num(row?.["overdue"]).toFixed(2));
    res.json({ total, outstanding: total, overdue });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// ── Budget by department ──────────────────────────────────────────────────────
// Bounded per-tenant table (small): kept in JS over a capped fetch.

statsRouter.get("/budget-by-department", async (req, res) => {
  try {
    const tenantId = tid(req);
    const budgets = await db.query.financeBudgetsTable.findMany({
      where: eq(financeBudgetsTable.tenantId, tenantId),
      limit: 10000,
    });
    res.json(budgets.map(b => ({
      department: (b as Record<string, unknown>).name as string ?? "General",
      budget: Number((b as Record<string, unknown>).totalAmount ?? (b as Record<string, unknown>).amount ?? 0),
      spent:  Number((b as Record<string, unknown>).spentAmount ?? 0),
    })));
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});
