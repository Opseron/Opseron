import { Router, Request, Response } from "express";
import { pool } from "../../db.js";
import PDFDocument from "pdfkit";

// ── In-memory cache ────────────────────────────────────────────────────────
// Key: `${endpoint}:${tenantId}:${queryString}`, Value: { data, expiresAt }
const cache = new Map<string, { data: unknown; expiresAt: number }>();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

function getCached(key: string): unknown | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) { cache.delete(key); return null; }
  return entry.data;
}

function setCached(key: string, data: unknown): void {
  cache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

// Helper: convert data to CSV (flat objects only)
function toCSV(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]!);
  const lines = [
    headers.join(","),
    ...rows.map((r) =>
      headers.map((h) => {
        const v = r[h];
        const s = v === null || v === undefined ? "" : String(v);
        return s.includes(",") || s.includes('"') || s.includes("\n")
          ? `"${s.replace(/"/g, '""')}"` : s;
      }).join(",")
    ),
  ];
  return lines.join("\n");
}

const router = Router();

// Helper: parse and validate date range query params
function parseDateRange(
  dateFrom?: string,
  dateTo?: string,
): { from?: Date; to?: Date; error?: string } {
  const from = dateFrom ? new Date(dateFrom) : undefined;
  const to = dateTo ? new Date(dateTo) : undefined;
  if (from && isNaN(from.getTime())) return { error: "Invalid dateFrom" };
  if (to && isNaN(to.getTime())) return { error: "Invalid dateTo" };
  if (from && to && from > to) return { error: "dateFrom must be before dateTo" };
  return { from, to };
}

// Helper: clamp a rate to [0, 1] and round to 4 decimal places
function clampRate(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 10000) / 10000;
}

// GET /lead-conversion
router.get("/lead-conversion", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const { dateFrom, dateTo } = req.query as Record<string, string | undefined>;

    const { from, to, error } = parseDateRange(dateFrom, dateTo);
    if (error) return res.status(400).json({ error });

    const params: unknown[] = [tenantId];
    let dateClause = "";
    if (from) { params.push(from); dateClause += ` AND created_at >= $${params.length}`; }
    if (to) { params.push(to); dateClause += ` AND created_at <= $${params.length}`; }

    const leadsRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM leads WHERE tenant_id = $1${dateClause}`,
      params,
    );
    const oppsRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM opportunities WHERE tenant_id = $1${dateClause}`,
      params,
    );
    const wonRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM opportunities WHERE tenant_id = $1 AND stage = 'closed_won'${dateClause}`,
      params,
    );

    const leads_total: number = leadsRes.rows[0]?.total ?? 0;
    const opportunities_total: number = oppsRes.rows[0]?.total ?? 0;
    const won_total: number = wonRes.rows[0]?.total ?? 0;

    const leads_to_opportunities =
      leads_total === 0 ? 0 : clampRate(opportunities_total / leads_total);
    const opportunities_to_won =
      opportunities_total === 0 ? 0 : clampRate(won_total / opportunities_total);

    return res.json({
      leads_total,
      opportunities_total,
      won_total,
      leads_to_opportunities,
      opportunities_to_won,
    });
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /pipeline-value
router.get("/pipeline-value", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const { dateFrom, dateTo } = req.query as Record<string, string | undefined>;

    const { from, to, error } = parseDateRange(dateFrom, dateTo);
    if (error) return res.status(400).json({ error });

    const params: unknown[] = [tenantId];
    let dateClause = "";
    if (from) { params.push(from); dateClause += ` AND created_at >= $${params.length}`; }
    if (to) { params.push(to); dateClause += ` AND created_at <= $${params.length}`; }

    const result = await pool.query(
      `SELECT stage,
              COUNT(*)::int AS count,
              COALESCE(SUM(estimated_value), 0)::float AS total_value,
              COALESCE(MAX(currency), 'USD') AS currency
       FROM opportunities
       WHERE tenant_id = $1${dateClause}
       GROUP BY stage
       HAVING COUNT(*) > 0`,
      params,
    );

    return res.json(
      result.rows.map((r) => ({
        stage: r.stage,
        count: r.count,
        totalValue: parseFloat(r.total_value),
        currency: r.currency ?? "USD",
      })),
    );
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /ticket-sla
router.get("/ticket-sla", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const { dateFrom, dateTo, priority } = req.query as Record<string, string | undefined>;

    const { from, to, error } = parseDateRange(dateFrom, dateTo);
    if (error) return res.status(400).json({ error });

    const params: unknown[] = [tenantId];
    let baseClause = "";
    if (from) { params.push(from); baseClause += ` AND created_at >= $${params.length}`; }
    if (to) { params.push(to); baseClause += ` AND created_at <= $${params.length}`; }
    if (priority) { params.push(priority); baseClause += ` AND priority = $${params.length}`; }

    const totalRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM tickets WHERE tenant_id = $1${baseClause}`,
      params,
    );
    const openRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM tickets WHERE tenant_id = $1${baseClause}
       AND status IN ('open','in_progress','pending_customer','pending_vendor')`,
      params,
    );
    const resolvedRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM tickets WHERE tenant_id = $1${baseClause}
       AND status IN ('resolved','closed')`,
      params,
    );
    const breachedRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM tickets WHERE tenant_id = $1${baseClause}
       AND sla_breached = true`,
      params,
    );
    const compliantRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM tickets WHERE tenant_id = $1${baseClause}
       AND resolved_at IS NOT NULL AND sla_breached = false`,
      params,
    );

    const totalTickets: number = totalRes.rows[0]?.total ?? 0;
    const openTickets: number = openRes.rows[0]?.total ?? 0;
    const resolvedTickets: number = resolvedRes.rows[0]?.total ?? 0;
    const slaBreached: number = breachedRes.rows[0]?.total ?? 0;
    const slaCompliant: number = compliantRes.rows[0]?.total ?? 0;
    const slaComplianceRate =
      resolvedTickets === 0 ? 0 : clampRate(slaCompliant / resolvedTickets);

    return res.json({
      totalTickets,
      openTickets,
      resolvedTickets,
      slaBreached,
      slaCompliant,
      slaComplianceRate,
    });
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /quote-win-rate
router.get("/quote-win-rate", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const { dateFrom, dateTo } = req.query as Record<string, string | undefined>;

    const { from, to, error } = parseDateRange(dateFrom, dateTo);
    if (error) return res.status(400).json({ error });

    const params: unknown[] = [tenantId];
    let dateClause = "";
    if (from) { params.push(from); dateClause += ` AND created_at >= $${params.length}`; }
    if (to) { params.push(to); dateClause += ` AND created_at <= $${params.length}`; }

    const totalRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM quotations WHERE tenant_id = $1${dateClause}`,
      params,
    );
    const wonRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM quotations WHERE tenant_id = $1${dateClause}
       AND status = 'accepted'`,
      params,
    );
    const lostRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM quotations WHERE tenant_id = $1${dateClause}
       AND status IN ('rejected','expired')`,
      params,
    );
    const pendingRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM quotations WHERE tenant_id = $1${dateClause}
       AND status IN ('draft','pending_approval','approved','sent')`,
      params,
    );

    const totalQuotes: number = totalRes.rows[0]?.total ?? 0;
    const wonQuotes: number = wonRes.rows[0]?.total ?? 0;
    const lostQuotes: number = lostRes.rows[0]?.total ?? 0;
    const pendingQuotes: number = pendingRes.rows[0]?.total ?? 0;
    const denominator = wonQuotes + lostQuotes;
    const winRate = denominator === 0 ? 0 : clampRate(wonQuotes / denominator);

    return res.json({ totalQuotes, wonQuotes, lostQuotes, pendingQuotes, winRate });
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /project-delivery
router.get("/project-delivery", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const { dateFrom, dateTo } = req.query as Record<string, string | undefined>;

    const { from, to, error } = parseDateRange(dateFrom, dateTo);
    if (error) return res.status(400).json({ error });

    const params: unknown[] = [tenantId];
    let dateClause = "";
    if (from) { params.push(from); dateClause += ` AND created_at >= $${params.length}`; }
    if (to) { params.push(to); dateClause += ` AND created_at <= $${params.length}`; }

    const totalRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM projects WHERE tenant_id = $1${dateClause}`,
      params,
    );
    const onTimeRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM projects WHERE tenant_id = $1${dateClause}
       AND status = 'completed'
       AND actual_end_date IS NOT NULL AND target_end_date IS NOT NULL
       AND actual_end_date <= target_end_date`,
      params,
    );
    const lateRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM projects WHERE tenant_id = $1${dateClause}
       AND status = 'completed'
       AND actual_end_date IS NOT NULL AND target_end_date IS NOT NULL
       AND actual_end_date > target_end_date`,
      params,
    );
    const inProgressRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM projects WHERE tenant_id = $1${dateClause}
       AND status IN ('planning','active','on_hold')`,
      params,
    );

    const totalProjects: number = totalRes.rows[0]?.total ?? 0;
    const completedOnTime: number = onTimeRes.rows[0]?.total ?? 0;
    const completedLate: number = lateRes.rows[0]?.total ?? 0;
    const inProgress: number = inProgressRes.rows[0]?.total ?? 0;
    const denom = completedOnTime + completedLate;
    const onTimeRate = denom === 0 ? 0 : clampRate(completedOnTime / denom);

    return res.json({
      totalProjects,
      completedOnTime,
      completedLate,
      inProgress,
      onTimeRate,
    });
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /revenue-forecast
router.get("/revenue-forecast", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const { periodStart, periodEnd } = req.query as Record<string, string | undefined>;

    if (!periodStart || !periodEnd) {
      return res.status(400).json({ error: "periodStart and periodEnd are required" });
    }

    const start = new Date(periodStart);
    const end = new Date(periodEnd);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      return res.status(400).json({ error: "Invalid periodStart or periodEnd" });
    }
    if (start > end) {
      return res.status(400).json({ error: "periodStart must be before periodEnd" });
    }

    // Open pipeline: sum estimated_value for open/active stages
    const openRes = await pool.query(
      `SELECT COALESCE(SUM(estimated_value), 0)::float AS total
       FROM opportunities
       WHERE tenant_id = $1
         AND stage IN ('prospect','qualification','proposal','negotiation')`,
      [tenantId],
    );

    // Awarded: sum estimated_value for won opportunities within the period
    const awardedRes = await pool.query(
      `SELECT COALESCE(SUM(estimated_value), 0)::float AS total
       FROM opportunities
       WHERE tenant_id = $1
         AND stage = 'closed_won'
         AND created_at >= $2
         AND created_at <= $3`,
      [tenantId, start, end],
    );

    const openPipelineValue: number = parseFloat(openRes.rows[0]?.total ?? "0");
    const awardedValue: number = parseFloat(awardedRes.rows[0]?.total ?? "0");
    const totalForecast = openPipelineValue + awardedValue;

    return res.json({
      openPipelineValue,
      awardedValue,
      totalForecast,
      currency: "USD",
      periodStart,
      periodEnd,
    });
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /kpi-dashboard
// Aggregates pipeline value, revenue forecast, ticket SLA compliance rate,
// quote win rate, and inventory turnover into a single cached response.
// Supports ?format=csv for CSV export.
router.get("/kpi-dashboard", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) return res.status(400).json({ error: "x-tenant-id header required" });

    const format = (req.query["format"] as string | undefined)?.toLowerCase();
    const cacheKey = `kpi-dashboard:${tenantId}`;
    const cached = getCached(cacheKey);
    if (cached) {
      if (format === "csv") {
        res.setHeader("Content-Type", "text/csv");
        return res.send(toCSV([cached as Record<string, unknown>]));
      }
      return res.json(cached);
    }

    // 1. Pipeline value (open opportunities)
    const pipelineRes = await pool.query(
      `SELECT COALESCE(SUM(estimated_value), 0)::float AS value
       FROM opportunities
       WHERE tenant_id = $1 AND stage IN ('prospect','qualification','proposal','negotiation')`,
      [tenantId],
    );

    // 2. Revenue forecast (probability-weighted pipeline + historical close rate)
    const weightedRes = await pool.query(
      `SELECT COALESCE(SUM(
         estimated_value * COALESCE(probability, 0) / 100.0
       ), 0)::float AS weighted_value
       FROM opportunities
       WHERE tenant_id = $1 AND stage IN ('prospect','qualification','proposal','negotiation')`,
      [tenantId],
    );
    const historicalRes = await pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE stage = 'closed_won')::float AS won,
         COUNT(*) FILTER (WHERE stage IN ('closed_won','closed_lost'))::float AS decided
       FROM opportunities
       WHERE tenant_id = $1
         AND created_at >= NOW() - INTERVAL '12 months'`,
      [tenantId],
    );
    const won: number = parseFloat(historicalRes.rows[0]?.won ?? "0");
    const decided: number = parseFloat(historicalRes.rows[0]?.decided ?? "0");
    const historicalCloseRate = decided === 0 ? 0 : won / decided;
    const weightedPipeline: number = parseFloat(weightedRes.rows[0]?.weighted_value ?? "0");
    const revenueForecast = weightedPipeline * (decided === 0 ? 1 : historicalCloseRate / (historicalCloseRate || 1));

    // 3. Ticket SLA compliance rate
    const slaRes = await pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE resolved_at IS NOT NULL AND sla_breached = false)::float AS compliant,
         COUNT(*) FILTER (WHERE resolved_at IS NOT NULL)::float AS resolved
       FROM tickets WHERE tenant_id = $1`,
      [tenantId],
    );
    const slaCompliant: number = parseFloat(slaRes.rows[0]?.compliant ?? "0");
    const slaResolved: number = parseFloat(slaRes.rows[0]?.resolved ?? "0");
    const slaComplianceRate = slaResolved === 0 ? 0 : Math.round((slaCompliant / slaResolved) * 10000) / 10000;

    // 4. Quote win rate
    const quoteRes = await pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'accepted')::float AS won,
         COUNT(*) FILTER (WHERE status IN ('accepted','rejected','expired'))::float AS decided
       FROM quotations WHERE tenant_id = $1`,
      [tenantId],
    );
    const quoteWon: number = parseFloat(quoteRes.rows[0]?.won ?? "0");
    const quoteDecided: number = parseFloat(quoteRes.rows[0]?.decided ?? "0");
    const quoteWinRate = quoteDecided === 0 ? 0 : Math.round((quoteWon / quoteDecided) * 10000) / 10000;

    // 5. Inventory turnover (COGS proxy: sum of PO line totals received / avg on-hand value)
    const cogsRes = await pool.query(
      `SELECT COALESCE(SUM(pli.line_total), 0)::float AS cogs
       FROM procurement_po_line_items pli
       JOIN procurement_purchase_orders po ON po.id = pli.purchase_order_id
       WHERE pli.tenant_id = $1
         AND po.status IN ('partially_received','received')
         AND po.created_at >= NOW() - INTERVAL '12 months'`,
      [tenantId],
    );
    const avgInventoryRes = await pool.query(
      `SELECT COALESCE(AVG(on_hand_quantity), 0)::float AS avg_on_hand
       FROM procurement_inventory WHERE tenant_id = $1`,
      [tenantId],
    );
    const cogs: number = parseFloat(cogsRes.rows[0]?.cogs ?? "0");
    const avgOnHand: number = parseFloat(avgInventoryRes.rows[0]?.avg_on_hand ?? "0");
    const inventoryTurnover = avgOnHand === 0 ? 0 : Math.round((cogs / avgOnHand) * 100) / 100;

    const result = {
      pipelineValue: parseFloat(pipelineRes.rows[0]?.value ?? "0"),
      revenueForecast: Math.round(revenueForecast * 100) / 100,
      slaComplianceRate,
      quoteWinRate,
      inventoryTurnover,
      cachedAt: new Date().toISOString(),
    };

    setCached(cacheKey, result);

    if (format === "csv") {
      res.setHeader("Content-Type", "text/csv");
      return res.send(toCSV([result as unknown as Record<string, unknown>]));
    }
    return res.json(result);
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /revenue-forecast (enhanced — probability-weighted pipeline + historical close rates)
// Replaces the simpler version below; kept separate for backward compat.
// Supports ?format=csv
router.get("/revenue-forecast-v2", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) return res.status(400).json({ error: "x-tenant-id header required" });

    const format = (req.query["format"] as string | undefined)?.toLowerCase();
    const cacheKey = `revenue-forecast-v2:${tenantId}`;
    const cached = getCached(cacheKey);
    if (cached) {
      if (format === "csv") {
        res.setHeader("Content-Type", "text/csv");
        return res.send(toCSV(cached as Record<string, unknown>[]));
      }
      return res.json(cached);
    }

    // Open pipeline by stage with probability weighting
    const stagesRes = await pool.query(
      `SELECT stage,
              COUNT(*)::int AS count,
              COALESCE(SUM(estimated_value), 0)::float AS total_value,
              COALESCE(AVG(COALESCE(probability, 0)), 0)::float AS avg_probability
       FROM opportunities
       WHERE tenant_id = $1
         AND stage IN ('prospect','qualification','proposal','negotiation')
       GROUP BY stage`,
      [tenantId],
    );

    // Historical close rate over last 12 months
    const histRes = await pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE stage = 'closed_won')::float AS won,
         COUNT(*) FILTER (WHERE stage IN ('closed_won','closed_lost'))::float AS decided,
         COALESCE(SUM(estimated_value) FILTER (WHERE stage = 'closed_won'), 0)::float AS won_value
       FROM opportunities
       WHERE tenant_id = $1
         AND created_at >= NOW() - INTERVAL '12 months'`,
      [tenantId],
    );

    const wonCount: number = parseFloat(histRes.rows[0]?.won ?? "0");
    const decidedCount: number = parseFloat(histRes.rows[0]?.decided ?? "0");
    const wonValue: number = parseFloat(histRes.rows[0]?.won_value ?? "0");
    const historicalCloseRate = decidedCount === 0 ? 0 : Math.round((wonCount / decidedCount) * 10000) / 10000;

    const byStage = stagesRes.rows.map((r) => ({
      stage: r.stage,
      count: r.count,
      totalValue: parseFloat(r.total_value),
      avgProbability: Math.round(parseFloat(r.avg_probability) * 100) / 100,
      weightedValue: Math.round(parseFloat(r.total_value) * parseFloat(r.avg_probability) / 100 * 100) / 100,
    }));

    const totalWeightedForecast = byStage.reduce((sum, s) => sum + s.weightedValue, 0);

    const result = {
      byStage,
      totalWeightedForecast: Math.round(totalWeightedForecast * 100) / 100,
      historicalCloseRate,
      historicalWonValue: wonValue,
      currency: "USD",
      generatedAt: new Date().toISOString(),
    };

    setCached(cacheKey, result);

    if (format === "csv") {
      res.setHeader("Content-Type", "text/csv");
      return res.send(toCSV(byStage));
    }
    return res.json(result);
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /customer-health-scores
// Computes a health score per CRM Account from:
//   - Support ticket volume (lower = better)
//   - Contract renewal status (active/renewed = good, expired/terminated = bad)
//   - Engagement activity (opportunities, quotes)
// Supports ?format=csv
router.get("/customer-health-scores", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) return res.status(400).json({ error: "x-tenant-id header required" });

    const format = (req.query["format"] as string | undefined)?.toLowerCase();
    const cacheKey = `customer-health-scores:${tenantId}`;
    const cached = getCached(cacheKey);
    if (cached) {
      if (format === "csv") {
        res.setHeader("Content-Type", "text/csv");
        return res.send(toCSV(cached as Record<string, unknown>[]));
      }
      return res.json(cached);
    }

    // Ticket volume per customer (last 90 days)
    const ticketRes = await pool.query(
      `SELECT account_id::text AS customer_id,
              COUNT(*)::int AS ticket_count,
              COUNT(*) FILTER (WHERE sla_breached = true)::int AS breached_count
       FROM tickets
       WHERE tenant_id = $1
         AND account_id IS NOT NULL
         AND created_at >= NOW() - INTERVAL '90 days'
       GROUP BY account_id`,
      [tenantId],
    );

    // Contract status per customer
    const contractRes = await pool.query(
      `SELECT customer_id::text,
              COUNT(*) FILTER (WHERE status IN ('active','renewed'))::int AS healthy_contracts,
              COUNT(*) FILTER (WHERE status IN ('expired','terminated'))::int AS unhealthy_contracts,
              COUNT(*)::int AS total_contracts
       FROM commerce_contracts
       WHERE tenant_id = $1 AND customer_id IS NOT NULL
       GROUP BY customer_id`,
      [tenantId],
    );

    // Engagement: open opportunities per customer
    const engagementRes = await pool.query(
      `SELECT account_id::text AS customer_id,
              COUNT(*)::int AS open_opportunities
       FROM opportunities
       WHERE tenant_id = $1
         AND account_id IS NOT NULL
         AND stage NOT IN ('closed_won','closed_lost')
       GROUP BY account_id`,
      [tenantId],
    );

    // Merge all data by customer_id
    const customerMap = new Map<string, {
      customerId: string;
      ticketCount: number;
      breachedCount: number;
      healthyContracts: number;
      unhealthyContracts: number;
      totalContracts: number;
      openOpportunities: number;
    }>();

    for (const r of ticketRes.rows) {
      customerMap.set(r.customer_id, {
        customerId: r.customer_id,
        ticketCount: r.ticket_count,
        breachedCount: r.breached_count,
        healthyContracts: 0,
        unhealthyContracts: 0,
        totalContracts: 0,
        openOpportunities: 0,
      });
    }
    for (const r of contractRes.rows) {
      const existing = customerMap.get(r.customer_id) ?? {
        customerId: r.customer_id,
        ticketCount: 0,
        breachedCount: 0,
        healthyContracts: 0,
        unhealthyContracts: 0,
        totalContracts: 0,
        openOpportunities: 0,
      };
      existing.healthyContracts = r.healthy_contracts;
      existing.unhealthyContracts = r.unhealthy_contracts;
      existing.totalContracts = r.total_contracts;
      customerMap.set(r.customer_id, existing);
    }
    for (const r of engagementRes.rows) {
      const existing = customerMap.get(r.customer_id) ?? {
        customerId: r.customer_id,
        ticketCount: 0,
        breachedCount: 0,
        healthyContracts: 0,
        unhealthyContracts: 0,
        totalContracts: 0,
        openOpportunities: 0,
      };
      existing.openOpportunities = r.open_opportunities;
      customerMap.set(r.customer_id, existing);
    }

    // Score computation (0–100):
    //   Ticket penalty:     -5 per ticket (last 90d), -10 per SLA breach, floor 0
    //   Contract bonus:     +20 per healthy contract, -15 per unhealthy, cap contribution at ±40
    //   Engagement bonus:   +10 per open opportunity, cap at +20
    //   Base score:         60
    const scores = Array.from(customerMap.values()).map((c) => {
      const ticketPenalty = Math.min(40, c.ticketCount * 5 + c.breachedCount * 10);
      const contractScore = Math.max(-40, Math.min(40, c.healthyContracts * 20 - c.unhealthyContracts * 15));
      const engagementBonus = Math.min(20, c.openOpportunities * 10);
      const rawScore = 60 - ticketPenalty + contractScore + engagementBonus;
      const healthScore = Math.max(0, Math.min(100, Math.round(rawScore)));

      let healthLabel: string;
      if (healthScore >= 75) healthLabel = "healthy";
      else if (healthScore >= 50) healthLabel = "at_risk";
      else healthLabel = "critical";

      return {
        customerId: c.customerId,
        healthScore,
        healthLabel,
        ticketCount: c.ticketCount,
        slaBreachCount: c.breachedCount,
        healthyContracts: c.healthyContracts,
        unhealthyContracts: c.unhealthyContracts,
        openOpportunities: c.openOpportunities,
      };
    });

    // Sort by healthScore ascending (most at-risk first)
    scores.sort((a, b) => a.healthScore - b.healthScore);

    setCached(cacheKey, scores);

    if (format === "csv") {
      res.setHeader("Content-Type", "text/csv");
      return res.send(toCSV(scores as unknown as Record<string, unknown>[]));
    }
    return res.json(scores);
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// ── Schema Registry ────────────────────────────────────────────────────────

const SCHEMA_REGISTRY = {
  metrics: [
    { key: "lead_conversion_rate", label: "Lead Conversion Rate", description: "Ratio of leads converted to opportunities and won deals" },
    { key: "pipeline_value", label: "Pipeline Value", description: "Total estimated value of open opportunities by stage" },
    { key: "ticket_sla_compliance", label: "Ticket SLA Compliance", description: "Percentage of resolved tickets meeting SLA targets" },
    { key: "quote_win_rate", label: "Quote Win Rate", description: "Ratio of accepted quotes to decided quotes" },
    { key: "project_on_time_rate", label: "Project On-Time Rate", description: "Percentage of projects completed on or before target date" },
    { key: "revenue_forecast", label: "Revenue Forecast", description: "Probability-weighted pipeline forecast" },
    { key: "inventory_turnover", label: "Inventory Turnover", description: "COGS divided by average on-hand inventory value" },
    { key: "customer_health_score", label: "Customer Health Score", description: "Composite health score per customer based on tickets, contracts, and engagement" },
  ],
  dimensions: [
    { key: "date", label: "Date" },
    { key: "stage", label: "Stage" },
    { key: "priority", label: "Priority" },
    { key: "status", label: "Status" },
    { key: "category", label: "Category" },
    { key: "customer_id", label: "Customer ID" },
    { key: "project_id", label: "Project ID" },
    { key: "ticket_id", label: "Ticket ID" },
  ],
};

const AGGREGATED_METRICS = new Set([
  "lead_conversion_rate",
  "pipeline_value",
  "ticket_sla_compliance",
  "quote_win_rate",
  "project_on_time_rate",
  "revenue_forecast",
  "inventory_turnover",
  "customer_health_score",
]);

// GET /schema-registry
router.get("/schema-registry", (_req: Request, res: Response) => {
  return res.json(SCHEMA_REGISTRY);
});

// ── Internal metric helpers ────────────────────────────────────────────────

async function fetchMetric(metric: string, tenantId: string): Promise<unknown> {
  switch (metric) {
    case "lead_conversion_rate": {
      const [leadsRes, oppsRes, wonRes] = await Promise.all([
        pool.query(`SELECT COUNT(*)::int AS total FROM leads WHERE tenant_id = $1`, [tenantId]),
        pool.query(`SELECT COUNT(*)::int AS total FROM opportunities WHERE tenant_id = $1`, [tenantId]),
        pool.query(`SELECT COUNT(*)::int AS total FROM opportunities WHERE tenant_id = $1 AND stage = 'closed_won'`, [tenantId]),
      ]);
      const leads = leadsRes.rows[0]?.total ?? 0;
      const opps = oppsRes.rows[0]?.total ?? 0;
      const won = wonRes.rows[0]?.total ?? 0;
      return { leads_total: leads, opportunities_total: opps, won_total: won };
    }
    case "pipeline_value": {
      const r = await pool.query(
        `SELECT COALESCE(SUM(estimated_value), 0)::float AS total FROM opportunities WHERE tenant_id = $1 AND stage NOT IN ('closed_won','closed_lost')`,
        [tenantId],
      );
      return { total: parseFloat(r.rows[0]?.total ?? "0") };
    }
    case "ticket_sla_compliance": {
      const r = await pool.query(
        `SELECT COUNT(*) FILTER (WHERE resolved_at IS NOT NULL AND sla_breached = false)::float AS compliant,
                COUNT(*) FILTER (WHERE resolved_at IS NOT NULL)::float AS resolved
         FROM tickets WHERE tenant_id = $1`,
        [tenantId],
      );
      const compliant = parseFloat(r.rows[0]?.compliant ?? "0");
      const resolved = parseFloat(r.rows[0]?.resolved ?? "0");
      return { rate: resolved === 0 ? 0 : Math.round((compliant / resolved) * 10000) / 10000 };
    }
    case "quote_win_rate": {
      const r = await pool.query(
        `SELECT COUNT(*) FILTER (WHERE status = 'accepted')::float AS won,
                COUNT(*) FILTER (WHERE status IN ('accepted','rejected','expired'))::float AS decided
         FROM quotations WHERE tenant_id = $1`,
        [tenantId],
      );
      const won = parseFloat(r.rows[0]?.won ?? "0");
      const decided = parseFloat(r.rows[0]?.decided ?? "0");
      return { rate: decided === 0 ? 0 : Math.round((won / decided) * 10000) / 10000 };
    }
    case "project_on_time_rate": {
      const r = await pool.query(
        `SELECT COUNT(*) FILTER (WHERE status = 'completed' AND actual_end_date <= target_end_date)::float AS on_time,
                COUNT(*) FILTER (WHERE status = 'completed')::float AS completed
         FROM projects WHERE tenant_id = $1`,
        [tenantId],
      );
      const onTime = parseFloat(r.rows[0]?.on_time ?? "0");
      const completed = parseFloat(r.rows[0]?.completed ?? "0");
      return { rate: completed === 0 ? 0 : Math.round((onTime / completed) * 10000) / 10000 };
    }
    case "revenue_forecast": {
      const r = await pool.query(
        `SELECT COALESCE(SUM(estimated_value * COALESCE(probability, 0) / 100.0), 0)::float AS weighted
         FROM opportunities WHERE tenant_id = $1 AND stage NOT IN ('closed_won','closed_lost')`,
        [tenantId],
      );
      return { weighted_forecast: parseFloat(r.rows[0]?.weighted ?? "0") };
    }
    case "inventory_turnover": {
      const [cogsRes, avgRes] = await Promise.all([
        pool.query(
          `SELECT COALESCE(SUM(pli.line_total), 0)::float AS cogs
           FROM procurement_po_line_items pli
           JOIN procurement_purchase_orders po ON po.id = pli.purchase_order_id
           WHERE pli.tenant_id = $1 AND po.status IN ('partially_received','received')
             AND po.created_at >= NOW() - INTERVAL '12 months'`,
          [tenantId],
        ),
        pool.query(
          `SELECT COALESCE(AVG(on_hand_quantity), 0)::float AS avg_on_hand FROM procurement_inventory WHERE tenant_id = $1`,
          [tenantId],
        ),
      ]);
      const cogs = parseFloat(cogsRes.rows[0]?.cogs ?? "0");
      const avg = parseFloat(avgRes.rows[0]?.avg_on_hand ?? "0");
      return { turnover: avg === 0 ? 0 : Math.round((cogs / avg) * 100) / 100 };
    }
    case "customer_health_score": {
      const r = await pool.query(
        `SELECT reported_by_id::text AS customer_id, COUNT(*)::int AS ticket_count
         FROM tickets WHERE tenant_id = $1
           AND created_at >= NOW() - INTERVAL '90 days'
         GROUP BY reported_by_id LIMIT 100`,
        [tenantId],
      );
      return { sample: r.rows };
    }
    default:
      return null;
  }
}

// POST /reports/query
router.post("/reports/query", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const body = req.body as {
      metrics?: string[];
      dimensions?: string[];
      filters?: { field: string; operator: string; value: unknown }[];
      refresh?: boolean;
    };

    if (!body.metrics || body.metrics.length === 0) {
      return res.json({ results: {}, cachedAt: new Date().toISOString() });
    }

    const cacheKey = `query:${tenantId}:${JSON.stringify(body)}`;
    if (!body.refresh) {
      const cached = getCached(cacheKey);
      if (cached) {
        return res.json(cached);
      }
    }

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(
        () => reject({ timeout: true }),
        15000,
      ),
    );

    const queryPromise = (async () => {
      const results: Record<string, unknown> = {};
      for (const metric of body.metrics!) {
        try {
          results[metric] = await fetchMetric(metric, tenantId);
        } catch (metricErr) {
          console.error(`[reports/query] metric '${metric}' failed:`, metricErr);
          results[metric] = { error: metricErr instanceof Error ? metricErr.message : String(metricErr) };
        }
      }
      return results;
    })();

    let results: Record<string, unknown>;
    try {
      results = await Promise.race([queryPromise, timeoutPromise]);
    } catch (e: unknown) {
      if (e && typeof e === "object" && "timeout" in e) {
        return res.status(504).json({
          error: "QUERY_TIMEOUT",
          suggestion: "Try narrowing your date range or reducing the number of metrics.",
        });
      }
      throw e;
    }

    const response = { results, cachedAt: new Date().toISOString() };
    setCached(cacheKey, response);
    return res.json(response);
  } catch (_err) {
    console.error("[reports/query] error:", _err);
    return res.status(500).json({ error: "Internal server error", detail: _err instanceof Error ? _err.message : String(_err) });
  }
});

// GET /reports/:id — fetch saved report definition
router.get("/reports/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const { id } = req.params;

    const result = await pool.query(
      `SELECT * FROM reports_definitions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [id, tenantId],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "NOT_FOUND" });
    }
    return res.json(result.rows[0]);
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /reports — list saved report definitions for tenant
router.get("/reports", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const result = await pool.query(
      `SELECT * FROM reports_definitions WHERE tenant_id = $1 ORDER BY created_at DESC`,
      [tenantId],
    );
    return res.json(result.rows);
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// POST /reports — save a new custom report definition
router.post("/reports", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const body = req.body as {
      name?: string;
      metrics?: string[];
      dimensions?: string[];
      filters?: unknown[];
    };

    const missingFields: string[] = [];
    if (!body.name) missingFields.push("name");
    if (!body.metrics || body.metrics.length === 0) missingFields.push("metrics");
    if (missingFields.length > 0) {
      return res.status(422).json({ error: "VALIDATION_ERROR", fields: missingFields });
    }

    const createdById = (req.headers["x-user-id"] as string) || "system";

    const result = await pool.query(
      `INSERT INTO reports_definitions (tenant_id, name, metrics, dimensions, filters, created_by_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        tenantId,
        body.name,
        body.metrics,
        body.dimensions ?? [],
        JSON.stringify(body.filters ?? []),
        createdById,
      ],
    );

    return res.status(201).json(result.rows[0]);
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// POST /reports/:id/export — export report results as CSV or PDF
router.post("/reports/:id/export", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const { id } = req.params;
    const format = ((req.query["format"] as string | undefined) ?? "csv").toLowerCase();

    const defResult = await pool.query(
      `SELECT * FROM reports_definitions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [id, tenantId],
    );

    if (defResult.rows.length === 0) {
      return res.status(404).json({ error: "NOT_FOUND" });
    }

    const definition = defResult.rows[0] as { metrics: string[]; dimensions: string[] };

    // Fetch metric data
    const results: Record<string, unknown> = {};
    for (const metric of definition.metrics) {
      results[metric] = await fetchMetric(metric, tenantId);
    }

    if (format === "pdf") {
      const doc = new PDFDocument({ margin: 50, size: "A4" });
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="report-${id}.pdf"`);
      doc.pipe(res);

      // Title
      doc.fontSize(18).font("Helvetica-Bold").text("Report Export", { align: "center" });
      doc.moveDown(0.5);
      doc.fontSize(9).font("Helvetica").fillColor("#666")
        .text(`Generated: ${new Date().toISOString()} · Report ID: ${id}`, { align: "center" });
      doc.moveDown(1);

      // Metrics table
      const tableTop = doc.y;
      const col1X = 50;
      const col2X = 300;

      doc.fontSize(10).font("Helvetica-Bold").fillColor("#333");
      doc.text("Metric", col1X, tableTop);
      doc.text("Value", col2X, tableTop);
      doc.moveDown(0.3);
      doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor("#ccc").stroke();
      doc.moveDown(0.3);

      doc.font("Helvetica").fillColor("#555");
      for (const [metric, value] of Object.entries(results)) {
        const y = doc.y;
        doc.fontSize(9).text(metric, col1X, y);
        doc.text(JSON.stringify(value, null, 2).slice(0, 120), col2X, y, { width: 240 });
        doc.moveDown(1.2);
      }

      doc.end();
      return;
    }

    const csvRows = Object.entries(results).map(([metric, value]) => ({
      metric,
      value: JSON.stringify(value),
    }));

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename="report-${id}.csv"`);
    return res.send(toCSV(csvRows));
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /reports/:id/drilldown — return underlying records for a specific metric value
router.get("/reports/:id/drilldown", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const { id } = req.params;
    const { metricField, metricValue, dateFrom, dateTo } = req.query as Record<string, string | undefined>;

    if (!metricField || !metricValue) {
      return res.status(400).json({ error: "metricField and metricValue are required" });
    }

    if (!AGGREGATED_METRICS.has(metricField)) {
      return res.status(400).json({ error: "NOT_AGGREGATED", metricField });
    }

    const defResult = await pool.query(
      `SELECT id FROM reports_definitions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [id, tenantId],
    );

    if (defResult.rows.length === 0) {
      return res.status(404).json({ error: "NOT_FOUND" });
    }

    const params: unknown[] = [tenantId];
    let dateClause = "";
    if (dateFrom) { params.push(new Date(dateFrom)); dateClause += ` AND created_at >= $${params.length}`; }
    if (dateTo) { params.push(new Date(dateTo)); dateClause += ` AND created_at <= $${params.length}`; }

    let drillRows: unknown[] = [];

    switch (metricField) {
      case "pipeline_value": {
        const r = await pool.query(
          `SELECT id, tenant_id, stage, estimated_value, currency, created_at FROM opportunities WHERE tenant_id = $1 AND stage = $2${dateClause}`,
          [...params, metricValue],
        );
        drillRows = r.rows;
        break;
      }
      case "ticket_sla_compliance": {
        const r = await pool.query(
          `SELECT id, tenant_id, status, priority, sla_breached, resolved_at, created_at FROM tickets WHERE tenant_id = $1 AND status = $2${dateClause}`,
          [...params, metricValue],
        );
        drillRows = r.rows;
        break;
      }
      case "lead_conversion_rate": {
        const r = await pool.query(
          `SELECT id, tenant_id, status, created_at FROM leads WHERE tenant_id = $1${dateClause}`,
          params,
        );
        drillRows = r.rows;
        break;
      }
      case "quote_win_rate": {
        const r = await pool.query(
          `SELECT id, tenant_id, status, total_amount, currency, created_at FROM quotations WHERE tenant_id = $1 AND status = $2${dateClause}`,
          [...params, metricValue],
        );
        drillRows = r.rows;
        break;
      }
      case "project_on_time_rate": {
        const r = await pool.query(
          `SELECT id, tenant_id, status, target_end_date, actual_end_date, created_at FROM projects WHERE tenant_id = $1 AND status = $2${dateClause}`,
          [...params, metricValue],
        );
        drillRows = r.rows;
        break;
      }
      case "revenue_forecast": {
        const r = await pool.query(
          `SELECT id, tenant_id, stage, estimated_value, probability, currency, created_at FROM opportunities WHERE tenant_id = $1${dateClause}`,
          params,
        );
        drillRows = r.rows;
        break;
      }
      case "inventory_turnover": {
        const r = await pool.query(
          `SELECT id, tenant_id, sku_id, on_hand_quantity, created_at FROM procurement_inventory WHERE tenant_id = $1${dateClause}`,
          params,
        );
        drillRows = r.rows;
        break;
      }
      case "customer_health_score": {
        const r = await pool.query(
          `SELECT id, tenant_id, account_id, status, sla_breached, created_at FROM tickets WHERE tenant_id = $1${dateClause}`,
          params,
        );
        drillRows = r.rows;
        break;
      }
      default:
        drillRows = [];
    }

    return res.json({ rows: drillRows, total: drillRows.length });
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

// POST /reports/:id/drilldown/export — export drill-down record set as CSV
router.post("/reports/:id/drilldown/export", async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    const { id } = req.params;
    const { metricField, metricValue, dateFrom, dateTo } = req.query as Record<string, string | undefined>;

    if (!metricField || !metricValue) {
      return res.status(400).json({ error: "metricField and metricValue are required" });
    }

    if (!AGGREGATED_METRICS.has(metricField)) {
      return res.status(400).json({ error: "NOT_AGGREGATED", metricField });
    }

    const defResult = await pool.query(
      `SELECT id FROM reports_definitions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [id, tenantId],
    );

    if (defResult.rows.length === 0) {
      return res.status(404).json({ error: "NOT_FOUND" });
    }

    const params: unknown[] = [tenantId];
    let dateClause = "";
    if (dateFrom) { params.push(new Date(dateFrom)); dateClause += ` AND created_at >= $${params.length}`; }
    if (dateTo) { params.push(new Date(dateTo)); dateClause += ` AND created_at <= $${params.length}`; }

    let drillRows: Record<string, unknown>[] = [];

    switch (metricField) {
      case "pipeline_value": {
        const r = await pool.query(
          `SELECT id, tenant_id, stage, estimated_value, currency, created_at FROM opportunities WHERE tenant_id = $1 AND stage = $2${dateClause}`,
          [...params, metricValue],
        );
        drillRows = r.rows;
        break;
      }
      case "ticket_sla_compliance": {
        const r = await pool.query(
          `SELECT id, tenant_id, status, priority, sla_breached, resolved_at, created_at FROM tickets WHERE tenant_id = $1 AND status = $2${dateClause}`,
          [...params, metricValue],
        );
        drillRows = r.rows;
        break;
      }
      default: {
        const r = await pool.query(
          `SELECT id, tenant_id, created_at FROM leads WHERE tenant_id = $1${dateClause}`,
          params,
        );
        drillRows = r.rows;
      }
    }

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename="drilldown-${id}.csv"`);
    return res.send(toCSV(drillRows));
  } catch (_err) {
    return res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
