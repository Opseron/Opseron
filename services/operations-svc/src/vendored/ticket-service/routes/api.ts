import { Router } from "express";
import { db } from "../db.js";
import { ticketsTable, ticketCsatRatingsTable } from "../schema/index.js";
import { eq, and, desc, or, isNull, sql as sqlFn, inArray } from "drizzle-orm";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";
import { profilesTable } from "@workspace/db/schema";

const router = Router();

const tid = (req: { headers: Record<string, string | string[] | undefined> }) =>
  req.headers["x-tenant-id"] as string;

async function agentDisplayNames(tenantId: string, ids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const real = ids.filter(id => id && id !== "unassigned");
  if (real.length === 0) return map;
  const rows = await db
    .select({ userId: profilesTable.userId, firstName: profilesTable.firstName, lastName: profilesTable.lastName })
    .from(profilesTable)
    .where(and(eq(profilesTable.tenantId, tenantId), inArray(profilesTable.userId, real)));
  for (const r of rows) {
    map.set(r.userId, [r.firstName, r.lastName].filter(Boolean).join(" ").trim() || r.userId);
  }
  return map;
}

/* ── Settings ────────────────────────────────────────────────────────────── */
const TICKET_SETTINGS_DEFAULTS = {
  defaultAssignmentMode: "manual",
  autoCloseAfterDays: 7,
  requireCategoryOnCreate: false,
  enableCustomerPortal: false,
  customerPortalSlug: "",
  enableSatisfactionSurvey: true,
  surveyDelayHours: 24,
};

router.get("/settings", async (req, res) => {
  const tenantId = tid(req) ?? "default";
  try {
    const r = await fetch(
      `${process.env["CONFIG_SERVICE_URL"] ?? "http://platform-svc:3009"}/api/config/settings/tickets`,
      { headers: { "x-tenant-id": tenantId } },
    );
    if (r.ok) {
      const body = (await r.json()) as { value: Record<string, unknown> };
      return res.json({ ...TICKET_SETTINGS_DEFAULTS, ...body.value });
    }
  } catch {
    /* fall through */
  }
  return res.json(TICKET_SETTINGS_DEFAULTS);
});

router.patch("/settings", async (req, res) => {
  const tenantId = tid(req) ?? "default";
  try {
    const r = await fetch(
      `${process.env["CONFIG_SERVICE_URL"] ?? "http://platform-svc:3009"}/api/config/settings/tickets`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ value: req.body }),
      },
    );
    if (r.ok) {
      const body = (await r.json()) as { value: Record<string, unknown> };
      return res.json({ ...TICKET_SETTINGS_DEFAULTS, ...body.value });
    }
  } catch {
    /* fall through */
  }
  return res.json({ ...TICKET_SETTINGS_DEFAULTS, ...req.body });
});

/* ── Stats ───────────────────────────────────────────────────────────────── */
router.get("/stats", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const [row] = await db
      .select({
        total: sqlFn<number>`count(*)::int`,
        open: sqlFn<number>`count(*) filter (where ${ticketsTable.status} in ('open','in_progress'))::int`,
        critical: sqlFn<number>`count(*) filter (where ${ticketsTable.priority} = 'critical')::int`,
      })
      .from(ticketsTable)
      .where(eq(ticketsTable.tenantId, tenantId));
    res.json({
      total: row?.total ?? 0,
      open: row?.open ?? 0,
      critical: row?.critical ?? 0,
      label: "Open Tickets",
      value: String(row?.open ?? 0),
    });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/stats/resolution", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const [row] = await db
      .select({
        avgHours: sqlFn<number>`coalesce(avg(extract(epoch from (${ticketsTable.resolvedAt} - ${ticketsTable.createdAt})) / 3600.0), 0)::float`,
      })
      .from(ticketsTable)
      .where(and(eq(ticketsTable.tenantId, tenantId), sqlFn`${ticketsTable.resolvedAt} is not null`));
    const avgHours = parseFloat((row?.avgHours ?? 0).toFixed(1));
    res.json({ avgHours, label: "Avg Resolution", value: `${avgHours}h` });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/stats/csat", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const [row] = await db
      .select({ avg: sqlFn<number>`coalesce(avg(${ticketCsatRatingsTable.rating}), 0)::float` })
      .from(ticketCsatRatingsTable)
      .where(eq(ticketCsatRatingsTable.tenantId, tenantId));
    const avg = parseFloat((row?.avg ?? 0).toFixed(2));
    res.json({ value: avg, max: 5, label: "Customer Satisfaction", thresholds: { warning: 3.5, danger: 3 } });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/stats/by-priority", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const all = await db.select().from(ticketsTable).where(eq(ticketsTable.tenantId, tenantId));
    const priorities = ["low", "medium", "high", "critical"];
    const colors: Record<string, string> = {
      low: "#4BC0C0",
      medium: "#36A2EB",
      high: "#DD7A01",
      critical: "#C23934",
    };
    res.json({
      bars: priorities.map((p) => ({
        label: p.charAt(0).toUpperCase() + p.slice(1),
        value: all.filter((t) => t.priority === p).length,
        color: colors[p],
      })),
    });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/stats/critical-alerts", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const all = await db.select().from(ticketsTable).where(eq(ticketsTable.tenantId, tenantId));
    const count = all.filter(
      (t) =>
        t.priority === "critical" &&
        (t.status === "open" || t.status === "in_progress"),
    ).length;
    res.json({ count, total: count, label: "Critical Alerts" });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/stats/pending", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const all = await db.select().from(ticketsTable).where(eq(ticketsTable.tenantId, tenantId));
    const count = all.filter(
      (t) =>
        t.status === "open" ||
        t.status === "in_progress" ||
        t.status === "pending_customer" ||
        t.status === "pending_vendor",
    ).length;
    res.json({ count, total: count, label: "Pending Tickets" });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/stats/network-uptime", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const all = await db.select().from(ticketsTable).where(eq(ticketsTable.tenantId, tenantId));
    const resolved = all.filter((t) => t.status === "resolved" || t.status === "closed");
    const withinSla = resolved.filter((t) => !t.slaBreached).length;
    const uptime = resolved.length > 0
      ? parseFloat(((withinSla / resolved.length) * 100).toFixed(1))
      : 99.9;
    res.json({ uptime, rate: uptime, label: "Network Uptime" });
  } catch {
    res.json({ uptime: 99.9, rate: 99.9, label: "Network Uptime" });
  }
});

router.get("/stats/mttr", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const resolved = await db
      .select()
      .from(ticketsTable)
      .where(and(eq(ticketsTable.tenantId, tenantId), sqlFn`${ticketsTable.resolvedAt} is not null`));
    const avgHours = resolved.length > 0
      ? resolved.reduce(
          (s, t) =>
            s +
            (new Date(t.resolvedAt!).getTime() - new Date(t.createdAt).getTime()) / 3_600_000,
          0,
        ) / resolved.length
      : 0;
    res.json({
      hours: parseFloat(avgHours.toFixed(1)),
      mttr: parseFloat(avgHours.toFixed(1)),
      label: "MTTR",
    });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/stats/sla-compliance", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const all = await db.select().from(ticketsTable).where(eq(ticketsTable.tenantId, tenantId));
    const total = all.length;
    const breached = all.filter((t) => t.slaBreached).length;
    const rate = total > 0 ? ((total - breached) / total) * 100 : 100;
    res.json({
      rate: parseFloat(rate.toFixed(1)),
      compliance: parseFloat(rate.toFixed(1)),
      label: "SLA Compliance",
    });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/stats/incidents-by-severity", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const all = await db.select().from(ticketsTable).where(eq(ticketsTable.tenantId, tenantId));
    const colors: Record<string, string> = {
      critical: "#C23934",
      high: "#DD7A01",
      medium: "#0176D3",
      low: "#2E844A",
    };
    const bars = ["critical", "high", "medium", "low"].map((p) => ({
      label: p.charAt(0).toUpperCase() + p.slice(1),
      value: all.filter((t) => t.priority === p).length,
      color: colors[p],
    }));
    res.json({ bars });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/stats/system-status", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const all = await db.select().from(ticketsTable).where(eq(ticketsTable.tenantId, tenantId));
    const critical = all.filter(
      (t) =>
        t.priority === "critical" &&
        (t.status === "open" || t.status === "in_progress"),
    ).length;
    const status = critical === 0 ? "operational" : critical < 3 ? "degraded" : "outage";
    const services = [
      { name: "API Gateway", status: "operational" },
      { name: "Database", status: "operational" },
      { name: "Auth Service", status: "operational" },
    ];
    res.json({ status, criticalTickets: critical, services, label: "System Status" });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/stats/agent-performance", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const all = await db.select().from(ticketsTable).where(eq(ticketsTable.tenantId, tenantId));
    const byAgent: Record<string, { open: number; resolved: number }> = {};
    for (const t of all) {
      const id = t.assignedToId ?? "unassigned";
      if (!byAgent[id]) byAgent[id] = { open: 0, resolved: 0 };
      if (t.status === "resolved" || t.status === "closed") byAgent[id].resolved++;
      else byAgent[id].open++;
    }
    const agents = Object.entries(byAgent)
      .map(([agentId, counts]) => ({
        agentId,
        agentName: agentId === "unassigned" ? "Unassigned" : `Agent ${agentId.slice(0, 6)}`,
        ...counts,
      }))
      .sort((a, b) => b.resolved - a.resolved)
      .slice(0, limit);
    res.json(agents);
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

/* ── Agent Workload (used by AgentWorkload.tsx & dashboard) ──────────────── */
router.get("/agent-workload", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const all = await db.select().from(ticketsTable).where(eq(ticketsTable.tenantId, tenantId));
    const byAgent: Record<string, { open: number; resolved: number; critical: number }> = {};
    for (const t of all) {
      const id = t.assignedToId ?? "unassigned";
      if (!byAgent[id]) byAgent[id] = { open: 0, resolved: 0, critical: 0 };
      if (t.status === "resolved" || t.status === "closed") byAgent[id].resolved++;
      else byAgent[id].open++;
      if (t.priority === "critical") byAgent[id].critical++;
    }
    const agents = Object.entries(byAgent)
      .map(([agentId, counts]) => ({ agentId, ...counts }))
      .sort((a, b) => b.open - a.open)
      .slice(0, limit);
    const names = await agentDisplayNames(tenantId, agents.map(a => a.agentId));
    res.json(
      agents.map(a => ({
        agentId: a.agentId,
        agentName: a.agentId === "unassigned" ? "Unassigned" : (names.get(a.agentId) ?? a.agentId),
        openCount: a.open,
        resolvedCount: a.resolved,
        criticalCount: a.critical,
      })),
    );
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

/* ── Alias used by the dashboard widget (documented in OpenAPI) ──────────── */
router.get("/stats/agent-workload", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const all = await db.select().from(ticketsTable).where(eq(ticketsTable.tenantId, tenantId));
    const byAgent: Record<string, { open: number; resolved: number; critical: number }> = {};
    for (const t of all) {
      const id = t.assignedToId ?? "unassigned";
      if (!byAgent[id]) byAgent[id] = { open: 0, resolved: 0, critical: 0 };
      if (t.status === "resolved" || t.status === "closed") byAgent[id].resolved++;
      else byAgent[id].open++;
      if (t.priority === "critical") byAgent[id].critical++;
    }
    const agents = Object.entries(byAgent)
      .map(([agentId, counts]) => ({ agentId, ...counts }))
      .sort((a, b) => b.open - a.open)
      .slice(0, limit);
    const names = await agentDisplayNames(tenantId, agents.map(a => a.agentId));
    res.json(
      agents.map(a => ({
        agentId: a.agentId,
        agentName: a.agentId === "unassigned" ? "Unassigned" : (names.get(a.agentId) ?? a.agentId),
        openCount: a.open,
        resolvedCount: a.resolved,
        criticalCount: a.critical,
      })),
    );
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

/* ── Recent ──────────────────────────────────────────────────────────────── */
router.get("/recent", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "10"), 10), 50);
    const tickets = await db
      .select()
      .from(ticketsTable)
      .where(eq(ticketsTable.tenantId, tenantId))
      .orderBy(desc(ticketsTable.createdAt))
      .limit(limit);
    res.json(
      tickets.map((t) => ({
        id: t.id,
        title: t.title,
        subtitle: t.customerEmail ?? "",
        badge: t.priority,
        badgeColor:
          t.priority === "critical"
            ? "#C23934"
            : t.priority === "high"
              ? "#DD7A01"
              : "#4BC0C0",
        timestamp: t.createdAt,
      })),
    );
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

/* ── Metrics ─────────────────────────────────────────────────────────────── */
router.get("/metrics/uptime", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const all = await db.select().from(ticketsTable).where(eq(ticketsTable.tenantId, tenantId));
    const resolved = all.filter((t) => t.status === "resolved" || t.status === "closed");
    const withinSla = resolved.filter((t) => !t.slaBreached).length;
    const uptime = resolved.length > 0
      ? parseFloat(((withinSla / resolved.length) * 100).toFixed(1))
      : 100;
    res.json({ uptime, label: "System Uptime", value: `${uptime}%` });
  } catch {
    res.json({ uptime: 99.9, label: "System Uptime", value: "99.9%" });
  }
});

router.get("/metrics/system-status", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const all = await db.select().from(ticketsTable).where(eq(ticketsTable.tenantId, tenantId));
    const critical = all.filter(
      (t) =>
        t.priority === "critical" &&
        (t.status === "open" || t.status === "in_progress"),
    ).length;
    const status = critical === 0 ? "operational" : critical < 3 ? "degraded" : "outage";
    res.json({ status, criticalTickets: critical, label: "System Status" });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/metrics/resolution-time", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const resolved = await db
      .select()
      .from(ticketsTable)
      .where(and(eq(ticketsTable.tenantId, tenantId), sqlFn`${ticketsTable.resolvedAt} is not null`));
    const avgMinutes = resolved.length > 0
      ? resolved.reduce(
          (s, t) =>
            s +
            (new Date(t.resolvedAt!).getTime() - new Date(t.createdAt).getTime()) / 60_000,
          0,
        ) / resolved.length
      : 0;
    res.json({
      avgMinutes: parseFloat(avgMinutes.toFixed(1)),
      averageMinutes: parseFloat(avgMinutes.toFixed(1)),
      label: "Avg Resolution Time",
    });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/metrics/agent-workload", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const all = await db.select().from(ticketsTable).where(eq(ticketsTable.tenantId, tenantId));
    const byAgent: Record<string, { open: number; resolved: number }> = {};
    for (const t of all) {
      const id = t.assignedToId ?? "unassigned";
      if (!byAgent[id]) byAgent[id] = { open: 0, resolved: 0 };
      if (t.status === "resolved" || t.status === "closed") byAgent[id].resolved++;
      else byAgent[id].open++;
    }
    const agents = Object.entries(byAgent)
      .map(([agentId, counts]) => ({
        agentId,
        agentName: agentId === "unassigned" ? "Unassigned" : `Agent ${agentId.slice(0, 6)}`,
        openCount: counts.open,
        resolvedCount: counts.resolved,
      }))
      .sort((a, b) => b.openCount - a.openCount)
      .slice(0, limit);
    res.json(agents);
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/metrics/security-vulnerabilities", async (_req, res) => {
  res.json({ vulnerabilities: [], label: "Security Vulnerabilities" });
});

/* ── SLA compliance rate ─────────────────────────────────────────────────── */
router.get("/sla/compliance-rate", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const tickets = await db.select().from(ticketsTable).where(eq(ticketsTable.tenantId, tenantId));
    const resolved = tickets.filter(
      (t) => t.status === "resolved" || t.status === "closed",
    );
    const now = new Date();
    const withinSla = resolved.filter(
      (t) =>
        !t.slaDeadline ||
        new Date(t.resolvedAt ?? now) <= new Date(t.slaDeadline),
    ).length;
    const rate = resolved.length > 0
      ? parseFloat(((withinSla / resolved.length) * 100).toFixed(1))
      : 0;
    res.json({
      rate,
      withinSla,
      total: resolved.length,
      label: "SLA Compliance Rate",
      value: `${rate}%`,
    });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

/* ── CSAT ─────────────────────────────────────────────────────────────────── */
router.post("/:id/csat", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const { id } = req.params;
    const { rating, comment } = req.body as { rating?: unknown; comment?: unknown };
    const score = Number(rating);
    if (!Number.isInteger(score) || score < 1 || score > 5) {
      res.status(422).json({ error: "rating must be an integer between 1 and 5" });
      return;
    }
    const userId = (req.headers["x-user-id"] as string | undefined) ?? null;
    const [ticket] = await db
      .select({ id: ticketsTable.id, customerEmail: ticketsTable.customerEmail })
      .from(ticketsTable)
      .where(and(eq(ticketsTable.id, id), eq(ticketsTable.tenantId, tenantId)));
    if (!ticket) {
      res.status(404).json({ error: "Ticket not found" });
      return;
    }
    // wave-2 (re-audit bug 5): anonymous submissions (no x-user-id) bypassed the
    // created_by-only partial unique index → unlimited ratings. Dedupe on a
    // coalesced respondent_key (user UUID, else `mail:<customerEmail>`).
    const respondentKey = userId ?? (ticket.customerEmail ? `mail:${ticket.customerEmail}` : null);
    const inserted = await db
      .insert(ticketCsatRatingsTable)
      .values({
        tenantId,
        ticketId: id,
        rating: score,
        comment: typeof comment === "string" ? comment.slice(0, 1000) : null,
        createdBy: userId,
        respondentKey,
      })
      .onConflictDoNothing({
        target: respondentKey ? [ticketCsatRatingsTable.ticketId, ticketCsatRatingsTable.respondentKey] : undefined,
      })
      .returning({ id: ticketCsatRatingsTable.id });
    if (inserted.length === 0) {
      res.status(409).json({ error: "CSAT rating already submitted for this ticket" });
      return;
    }
    res.status(201).json({ id: inserted[0].id, rating: score });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/:id/csat", async (req, res) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) {
      res.status(400).json({ error: "Missing x-tenant-id" });
      return;
    }
    const { id } = req.params;
    const userId = req.headers["x-user-id"] as string | undefined;
    const condition = userId
      ? and(
          eq(ticketCsatRatingsTable.ticketId, id),
          eq(ticketCsatRatingsTable.tenantId, tenantId),
          eq(ticketCsatRatingsTable.createdBy, userId),
        )
      : and(
          eq(ticketCsatRatingsTable.ticketId, id),
          eq(ticketCsatRatingsTable.tenantId, tenantId),
        );
    const ratings = await db
      .select()
      .from(ticketCsatRatingsTable)
      .where(condition)
      .orderBy(desc(ticketCsatRatingsTable.createdAt))
      .limit(20);
    res.json({ ratings });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

/* ── Search (accessed via gateway /api/tickets/search) ───────────────────── */
router.get("/search", async (req, res) => {
  try {
    if (!hasModuleAccess(String(req.headers["x-module-roles"] ?? ""), "tickets", String(req.headers["x-user-role"] ?? ""))) {
      res.status(403).json({ error: "Module access denied" });
      return;
    }
    const q = String(req.query["q"] ?? "").trim();
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
    if (!q) {
      res.json([]);
      return;
    }
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const all = await db
      .select()
      .from(ticketsTable)
      .where(and(eq(ticketsTable.tenantId, tid(req)), ...(branchId ? [or(eq(ticketsTable.branchId, branchId), isNull(ticketsTable.branchId))] : [])))
      .limit(200);
    const lower = q.toLowerCase();
    const results = all
      .filter(
        (t) =>
          t.title.toLowerCase().includes(lower) ||
          (t.description ?? "").toLowerCase().includes(lower),
      )
      .slice(0, limit)
      .map((t) => ({
        id: t.id,
        type: "ticket",
        title: t.title,
        subtitle: `#${t.ticketNumber ?? t.id.slice(0, 8)}`,
        status: t.status,
        priority: t.priority,
        url: `/tickets/${t.id}`,
      }));
    res.json(results);
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
