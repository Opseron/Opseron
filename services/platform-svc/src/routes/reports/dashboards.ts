/**
 * Dashboard Engine backend — Phase 3.5 (P3.5.1).
 *
 * Full CRUD + sharing + templates + widget catalog + layout export/import +
 * governance audit for `bi_dashboards` / `bi_dashboard_versions` /
 * `bi_dashboard_shares` / `bi_widget_catalog`.
 *
 * Mounted by the CTO under `/api/reports`. Route prefixes follow the sibling
 * sub-router convention (`reports.ts`, `customReports.ts`):
 * `/reports/dashboards...`, `/reports/widgets...`, `/reports/audit`.
 *
 * Security model:
 *   - `requirePermission("reports", "read")` on reads, `"write"` on mutations.
 *   - Row-level visibility: private (owner), team/tenant/public, branch-scoped
 *     (branch header or NULL branch = tenant-global), or explicit shares.
 *   - `can_edit` = owner OR share in ('edit','admin') OR admin role.
 *   - DELETE + default require owner-or-admin; every other mutation requires edit.
 *   - Every mutating action is appended to `bi_audit_log` (non-blocking).
 *   - All queries are parameterized; user input is never interpolated into SQL.
 */
import { Router, Request, Response } from "express";
import { randomUUID } from "crypto";
import type { PoolClient } from "pg";
import { pool } from "../../db.js";
import { writeBiAudit, requestContext, listBiAudit } from "./biAudit.js";
import { requirePermission, ADMIN_ROLES } from "@Opseron/shared/middleware/requirePermission.js";

const router = Router();

// ════════════════════════════════════════════════════════════════════════════
// Constants
// ════════════════════════════════════════════════════════════════════════════

const VISIBILITIES = ["private", "team", "branch", "tenant", "public"] as const;
const SHARE_TYPES = ["user", "team", "branch", "role"] as const;
const SHARE_PERMISSIONS = ["view", "edit", "admin"] as const;

/** Fixed platform widget type catalog (matches the frontend WidgetType union). */
const FIXED_WIDGET_TYPES = [
  { key: "kpi", label: "KPI" },
  { key: "area-chart", label: "Area Chart" },
  { key: "bar-chart", label: "Bar Chart" },
  { key: "line-chart", label: "Line Chart" },
  { key: "donut", label: "Donut" },
  { key: "pie", label: "Pie" },
  { key: "gauge", label: "Gauge" },
  { key: "list", label: "List" },
  { key: "table", label: "Table" },
  { key: "pivot", label: "Pivot Table" },
  { key: "heatmap", label: "Heatmap" },
  { key: "funnel", label: "Funnel" },
  { key: "sankey", label: "Sankey" },
  { key: "treemap", label: "Treemap" },
  { key: "scatter", label: "Scatter" },
  { key: "timeline", label: "Timeline" },
  { key: "calendar", label: "Calendar" },
  { key: "progress", label: "Progress" },
  { key: "stat-card", label: "Stat Card" },
  { key: "progress-list", label: "Progress List" },
  { key: "map", label: "Map" },
  { key: "org-chart", label: "Org Chart" },
  { key: "composite", label: "Composite" },
  { key: "insight", label: "Insight" },
  { key: "custom", label: "Custom" },
] as const;

const WIDGET_TYPE_KEYS = new Set<string>(FIXED_WIDGET_TYPES.map((w) => w.key));

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ════════════════════════════════════════════════════════════════════════════
// Helpers
// ════════════════════════════════════════════════════════════════════════════

function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

/** Loose shape of a dashboard row coming back from `pool.query` (jsonb parsed). */
interface DashboardRow {
  id: string;
  tenant_id: string;
  name: string;
  description: string | null;
  visibility: string;
  owner_id: string;
  branch_id: string | null;
  layout: unknown[];
  pages: unknown[] | null;
  theme: string;
  is_favorite: boolean;
  is_default: boolean;
  template_id: string | null;
  source_dashboard_id: string | null;
  version: number;
  tags: string[] | null;
  created_at: Date;
  updated_at: Date;
  is_owner?: boolean;
  can_edit?: boolean;
}

interface DashCtx {
  tenantId: string;
  userId: string | null;
  branchId: string | null;
  userRole: string | null;
  userTeamId: string | null;
  isAdmin: boolean;
}

function getCtx(req: Request): DashCtx {
  const role = (req.headers["x-user-role"] as string) ?? null;
  return {
    tenantId: (req.headers["x-tenant-id"] as string) ?? "",
    userId: (req.headers["x-user-id"] as string) ?? null,
    branchId: (req.headers["x-branch-id"] as string) ?? null,
    userRole: role,
    userTeamId: (req.headers["x-user-team-id"] as string) ?? null,
    isAdmin: role !== null && ADMIN_ROLES.includes(role),
  };
}

/** Run a callback inside a single transaction (BEGIN/COMMIT/ROLLBACK). */
async function withClient<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** Insert a bi_dashboard_versions snapshot row (caller owns the transaction). */
async function insertVersionSnapshot(
  client: PoolClient,
  dash: { tenant_id: string; id: string; version: number; name: string; layout: unknown },
  snapshotBy: string | null,
  snapshotNote: string,
): Promise<void> {
  await client.query(
    `INSERT INTO bi_dashboard_versions (tenant_id, dashboard_id, version, name, layout, snapshot_by, snapshot_note)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [dash.tenant_id, dash.id, dash.version, dash.name, JSON.stringify(dash.layout), snapshotBy, snapshotNote],
  );
}

/**
 * Fetch a dashboard row scoped to the caller's visibility + permission context.
 * Returns null when the dashboard does not exist for the tenant OR is not
 * visible to the caller. Enriches with `is_owner` and `can_edit`.
 *
 * Params: $1 id, $2 userId, $3 isAdmin, $4 branchId, $5 role, $6 team, $7 tenant.
 */
async function fetchDashboardRow(id: string, ctx: DashCtx): Promise<DashboardRow | null> {
  const result = await pool.query(
    `SELECT d.*,
            COALESCE(d.owner_id = $2, false)::boolean AS is_owner,
            ($3 OR COALESCE(d.owner_id = $2, false) OR EXISTS (
               SELECT 1 FROM bi_dashboard_shares s
               WHERE s.dashboard_id = d.id
                 AND s.permission IN ('edit','admin')
                 AND (
                   (s.share_with_type = 'user'   AND s.share_with_id = $2)
                   OR (s.share_with_type = 'branch' AND s.share_with_id = $4)
                   OR (s.share_with_type = 'role'   AND s.share_with_role = $5)
                   OR (s.share_with_type = 'team'   AND s.share_with_id = $6)
                 )
             ))::boolean AS can_edit
     FROM bi_dashboards d
     WHERE d.id = $1 AND d.tenant_id = $7
       AND ($3 OR d.visibility IN ('team','tenant','public')
            OR (d.visibility = 'private' AND d.owner_id = $2)
            OR (d.visibility = 'branch' AND (d.branch_id = $4 OR d.branch_id IS NULL))
            OR EXISTS (
               SELECT 1 FROM bi_dashboard_shares s
               WHERE s.dashboard_id = d.id
                 AND (
                   (s.share_with_type = 'user'   AND s.share_with_id = $2)
                   OR (s.share_with_type = 'branch' AND s.share_with_id = $4)
                   OR (s.share_with_type = 'role'   AND s.share_with_role = $5)
                   OR (s.share_with_type = 'team'   AND s.share_with_id = $6)
                 )
             ))`,
    [id, ctx.userId, ctx.isAdmin, ctx.branchId, ctx.userRole, ctx.userTeamId, ctx.tenantId],
  );
  return result.rows[0] ?? null;
}

function asStringArray(v: unknown): string[] | null {
  if (v === undefined || v === null) return null;
  if (!Array.isArray(v)) return null;
  return v.map((x) => String(x));
}

// ════════════════════════════════════════════════════════════════════════════
// Dashboard CRUD
// ════════════════════════════════════════════════════════════════════════════

// GET /reports/dashboards/templates — MUST be registered before GET /:id
router.get("/reports/dashboards/templates", requirePermission("reports", "read"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    const result = await pool.query(
      `SELECT * FROM bi_dashboards WHERE tenant_id = $1 AND template_id = id ORDER BY updated_at DESC`,
      [ctx.tenantId],
    );
    return res.json(result.rows);
  } catch (err) {
    console.error("[dashboards] list templates error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// GET /reports/dashboards — list dashboards visible to the caller
router.get("/reports/dashboards", requirePermission("reports", "read"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });

    const params: unknown[] = [ctx.tenantId, ctx.userId, ctx.isAdmin, ctx.branchId, ctx.userRole, ctx.userTeamId];
    let sql = `SELECT d.*,
            COALESCE(d.owner_id = $2, false)::boolean AS is_owner,
            ($3 OR COALESCE(d.owner_id = $2, false) OR EXISTS (
               SELECT 1 FROM bi_dashboard_shares s
               WHERE s.dashboard_id = d.id
                 AND s.permission IN ('edit','admin')
                 AND (
                   (s.share_with_type = 'user'   AND s.share_with_id = $2)
                   OR (s.share_with_type = 'branch' AND s.share_with_id = $4)
                   OR (s.share_with_type = 'role'   AND s.share_with_role = $5)
                   OR (s.share_with_type = 'team'   AND s.share_with_id = $6)
                 )
             ))::boolean AS can_edit
       FROM bi_dashboards d
       WHERE d.tenant_id = $1
         AND ($3 OR d.visibility IN ('team','tenant','public')
              OR (d.visibility = 'private' AND d.owner_id = $2)
              OR (d.visibility = 'branch' AND (d.branch_id = $4 OR d.branch_id IS NULL))
              OR EXISTS (
                 SELECT 1 FROM bi_dashboard_shares s
                 WHERE s.dashboard_id = d.id
                   AND (
                     (s.share_with_type = 'user'   AND s.share_with_id = $2)
                     OR (s.share_with_type = 'branch' AND s.share_with_id = $4)
                     OR (s.share_with_type = 'role'   AND s.share_with_role = $5)
                     OR (s.share_with_type = 'team'   AND s.share_with_id = $6)
                   )
               ))`;

    const scope = req.query["scope"] as string | undefined;
    if (scope !== undefined) {
      if (!VISIBILITIES.includes(scope as (typeof VISIBILITIES)[number])) {
        return res.status(400).json({ error: "INVALID_SCOPE", value: scope });
      }
      params.push(scope);
      sql += ` AND d.visibility = $${params.length}`;
    }

    if (req.query["mineOnly"] === "true" || req.query["mineOnly"] === "1") {
      if (!ctx.userId) return res.json([]);
      params.push(ctx.userId);
      sql += ` AND d.owner_id = $${params.length}`;
    }

    if (req.query["favorite"] === "true" || req.query["favorite"] === "1") {
      if (!ctx.userId) return res.json([]);
      params.push(`fav:${ctx.userId}`);
      sql += ` AND d.tags ? $${params.length}`;
    }

    const limit = Math.min(parseInt(String(req.query["limit"] ?? "100"), 10) || 100, 500);
    const offset = Math.max(parseInt(String(req.query["offset"] ?? "0"), 10) || 0, 0);
    params.push(limit);
    params.push(offset);
    sql += ` ORDER BY d.updated_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`;

    const result = await pool.query(sql, params);
    return res.json(result.rows);
  } catch (err) {
    console.error("[dashboards] list error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// GET /reports/dashboards/:id — fetch one dashboard (+ optional version snapshot)
router.get("/reports/dashboards/:id", requirePermission("reports", "read"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });

    const row = await fetchDashboardRow(id, ctx);
    if (!row) return res.status(404).json({ error: "NOT_FOUND" });

    const versionParam = req.query["version"] as string | undefined;
    if (versionParam !== undefined) {
      const version = Number(versionParam);
      if (!Number.isInteger(version) || version < 1) {
        return res.status(400).json({ error: "INVALID_VERSION", value: versionParam });
      }
      const snap = await pool.query(
        `SELECT * FROM bi_dashboard_versions WHERE dashboard_id = $1 AND tenant_id = $2 AND version = $3`,
        [id, ctx.tenantId, version],
      );
      if (snap.rows.length > 0) {
        const s = snap.rows[0];
        return res.json({ ...row, layout: s.layout, name: s.name, version: s.version, snapshot: true });
      }
    }
    return res.json(row);
  } catch (err) {
    console.error("[dashboards] get error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// POST /reports/dashboards — create a dashboard (version 1 + initial snapshot)
router.post("/reports/dashboards", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    if (!ctx.userId) return res.status(401).json({ error: "x-user-id header required" });

    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["name"] });

    const visibility = (body.visibility as string) ?? "private";
    if (!VISIBILITIES.includes(visibility as (typeof VISIBILITIES)[number])) {
      return res.status(422).json({ error: "INVALID_VISIBILITY", value: visibility });
    }

    let branchId: string | null = (body.branch_id as string) ?? null;
    if (visibility === "branch" && !branchId) {
      return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["branch_id"] });
    }
    if (visibility !== "branch") branchId = null;

    const layout = Array.isArray(body.layout) ? body.layout : [];
    const pages = Array.isArray(body.pages) ? body.pages : null;
    const theme = typeof body.theme === "string" && body.theme ? body.theme : "light";
    const tags = asStringArray(body.tags);

    const dash = await withClient(async (client) => {
      const ins = await client.query(
        `INSERT INTO bi_dashboards (tenant_id, name, description, visibility, owner_id, branch_id, layout, pages, theme, tags, version)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 1)
         RETURNING *`,
        [ctx.tenantId, name, (body.description as string) ?? null, visibility, ctx.userId, branchId,
         JSON.stringify(layout), pages ? JSON.stringify(pages) : null, theme, tags ? JSON.stringify(tags) : null],
      );
      const d = ins.rows[0] as DashboardRow;
      await insertVersionSnapshot(client, d, ctx.userId, "Initial version");
      return d;
    });

    await writeBiAudit({
      ...requestContext(req),
      action: "create",
      entityType: "dashboard",
      entityId: dash.id,
      entityName: dash.name,
      branchId,
      metadata: { visibility, source: "api" },
    });
    return res.status(201).json(dash);
  } catch (err) {
    console.error("[dashboards] create error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// PATCH /reports/dashboards/:id — update dashboard fields, bump version + snapshot
router.patch("/reports/dashboards/:id", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });

    const row = await fetchDashboardRow(id, ctx);
    if (!row) return res.status(404).json({ error: "NOT_FOUND" });
    if (!row.can_edit) return res.status(403).json({ error: "FORBIDDEN", message: "Edit permission required" });

    const body = (req.body ?? {}) as Record<string, unknown>;
    const sets: string[] = [];
    const params: unknown[] = [id, ctx.tenantId];

    if (body.name !== undefined) {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name) return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["name"] });
      params.push(name);
      sets.push(`name = $${params.length}`);
    }
    if (body.description !== undefined) {
      params.push(body.description === null ? null : String(body.description));
      sets.push(`description = $${params.length}`);
    }
    if (body.layout !== undefined) {
      if (!Array.isArray(body.layout)) return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["layout"] });
      params.push(JSON.stringify(body.layout));
      sets.push(`layout = $${params.length}`);
    }
    if (body.pages !== undefined) {
      if (body.pages !== null && !Array.isArray(body.pages)) return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["pages"] });
      params.push(body.pages === null ? null : JSON.stringify(body.pages));
      sets.push(`pages = $${params.length}`);
    }
    if (body.theme !== undefined) {
      if (typeof body.theme !== "string" || !body.theme) return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["theme"] });
      params.push(body.theme);
      sets.push(`theme = $${params.length}`);
    }
    if (body.tags !== undefined) {
      const tags = asStringArray(body.tags);
      if (body.tags !== null && tags === null) return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["tags"] });
      params.push(tags === null ? null : JSON.stringify(tags));
      sets.push(`tags = $${params.length}`);
    }
    if (body.visibility !== undefined || body.branch_id !== undefined) {
      const currentVis = row.visibility;
      const newVis = body.visibility !== undefined ? String(body.visibility) : currentVis;
      if (!VISIBILITIES.includes(newVis as (typeof VISIBILITIES)[number])) {
        return res.status(422).json({ error: "INVALID_VISIBILITY", value: newVis });
      }
      let newBranch: string | null = body.branch_id !== undefined ? ((body.branch_id as string) ?? null) : (row.branch_id ?? null);
      if (newVis === "branch" && !newBranch) {
        return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["branch_id"] });
      }
      if (newVis !== "branch") newBranch = null;
      params.push(newVis);
      sets.push(`visibility = $${params.length}`);
      params.push(newBranch);
      sets.push(`branch_id = $${params.length}`);
    }

    if (sets.length === 0) return res.json(row);

    params.push(Number(row.version) + 1);
    sets.push(`version = $${params.length}`);

    const updated = await withClient(async (client) => {
      const upd = await client.query(
        `UPDATE bi_dashboards SET ${sets.join(", ")}, updated_at = NOW() WHERE id = $1 AND tenant_id = $2 RETURNING *`,
        params,
      );
      const d = upd.rows[0] as DashboardRow;
      if (d) await insertVersionSnapshot(client, d, ctx.userId, `Updated dashboard to version ${d.version}`);
      return d;
    });

    if (!updated) return res.status(404).json({ error: "NOT_FOUND" });

    await writeBiAudit({
      ...requestContext(req),
      action: "update",
      entityType: "dashboard",
      entityId: updated.id,
      entityName: updated.name,
      branchId: updated.branch_id,
      metadata: { version: updated.version, changedFields: Object.keys(body) },
    });
    return res.json(updated);
  } catch (err) {
    console.error("[dashboards] update error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// DELETE /reports/dashboards/:id — owner/admin only, cascades shares + versions
router.delete("/reports/dashboards/:id", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });

    const row = await fetchDashboardRow(id, ctx);
    if (!row) return res.status(404).json({ error: "NOT_FOUND" });
    if (!(row.is_owner || ctx.isAdmin)) return res.status(403).json({ error: "FORBIDDEN", message: "Owner or admin required" });

    const deleted = await withClient(async (client) => {
      await client.query(`DELETE FROM bi_dashboard_shares WHERE dashboard_id = $1 AND tenant_id = $2`, [id, ctx.tenantId]);
      await client.query(`DELETE FROM bi_dashboard_versions WHERE dashboard_id = $1 AND tenant_id = $2`, [id, ctx.tenantId]);
      const del = await client.query(`DELETE FROM bi_dashboards WHERE id = $1 AND tenant_id = $2 RETURNING id`, [id, ctx.tenantId]);
      return del.rows.length > 0;
    });

    if (!deleted) return res.status(404).json({ error: "NOT_FOUND" });

    await writeBiAudit({
      ...requestContext(req),
      action: "delete",
      entityType: "dashboard",
      entityId: id,
      entityName: row.name,
      branchId: row.branch_id,
      metadata: { cascaded: ["shares", "versions"] },
    });
    return res.json({ ok: true, id });
  } catch (err) {
    console.error("[dashboards] delete error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// POST /reports/dashboards/:id/duplicate — deep copy with fresh owner + version 1
router.post("/reports/dashboards/:id/duplicate", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    if (!ctx.userId) return res.status(401).json({ error: "x-user-id header required" });
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });

    const row = await fetchDashboardRow(id, ctx);
    if (!row) return res.status(404).json({ error: "NOT_FOUND" });

    const layout = Array.isArray(row.layout) ? JSON.parse(JSON.stringify(row.layout)) : [];
    const pages = Array.isArray(row.pages) ? JSON.parse(JSON.stringify(row.pages)) : null;
    const tags = Array.isArray(row.tags) ? [...row.tags] : null;
    const newName = `Copy of ${row.name}`;

    const dash = await withClient(async (client) => {
      const ins = await client.query(
        `INSERT INTO bi_dashboards (tenant_id, name, description, visibility, owner_id, branch_id, layout, pages, theme, tags, source_dashboard_id, version)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 1)
         RETURNING *`,
        [ctx.tenantId, newName, row.description, row.visibility, ctx.userId, row.branch_id,
         JSON.stringify(layout), pages ? JSON.stringify(pages) : null, row.theme, tags ? JSON.stringify(tags) : null, id],
      );
      const d = ins.rows[0] as DashboardRow;
      await insertVersionSnapshot(client, d, ctx.userId, "Duplicated dashboard");
      return d;
    });

    await writeBiAudit({
      ...requestContext(req),
      action: "duplicate",
      entityType: "dashboard",
      entityId: dash.id,
      entityName: dash.name,
      branchId: dash.branch_id,
      metadata: { sourceDashboardId: id },
    });
    return res.status(201).json(dash);
  } catch (err) {
    console.error("[dashboards] duplicate error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// POST /reports/dashboards/:id/favorite — per-user favorite toggle stored in tags as `fav:<userId>`
router.post("/reports/dashboards/:id/favorite", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    if (!ctx.userId) return res.status(401).json({ error: "x-user-id header required" });
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });

    const row = await fetchDashboardRow(id, ctx);
    if (!row) return res.status(404).json({ error: "NOT_FOUND" });

    const marker = `fav:${ctx.userId}`;
    const tags = Array.isArray(row.tags) ? [...row.tags] : [];
    const wasFavorited = tags.includes(marker);
    const nextTags = wasFavorited ? tags.filter((t) => t !== marker) : [...tags, marker];

    const result = await pool.query(
      `UPDATE bi_dashboards SET tags = $3::jsonb, updated_at = NOW() WHERE id = $1 AND tenant_id = $2 RETURNING tags`,
      [id, ctx.tenantId, JSON.stringify(nextTags)],
    );
    const favorited = !wasFavorited;

    await writeBiAudit({
      ...requestContext(req),
      action: "favorite",
      entityType: "dashboard",
      entityId: id,
      entityName: row.name,
      branchId: row.branch_id,
      metadata: { favorited },
    });
    return res.json({ ok: true, favorited, tags: result.rows[0]?.tags ?? nextTags });
  } catch (err) {
    console.error("[dashboards] favorite error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// POST /reports/dashboards/:id/default — set tenant-level default (owner/admin only)
router.post("/reports/dashboards/:id/default", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });

    const row = await fetchDashboardRow(id, ctx);
    if (!row) return res.status(404).json({ error: "NOT_FOUND" });
    if (!(row.is_owner || ctx.isAdmin)) return res.status(403).json({ error: "FORBIDDEN", message: "Owner or admin required" });

    const result = await withClient(async (client) => {
      await client.query(`UPDATE bi_dashboards SET is_default = false, updated_at = NOW() WHERE tenant_id = $1`, [ctx.tenantId]);
      const upd = await client.query(
        `UPDATE bi_dashboards SET is_default = true, updated_at = NOW() WHERE id = $1 AND tenant_id = $2 RETURNING *`,
        [id, ctx.tenantId],
      );
      return upd.rows[0] as DashboardRow | undefined;
    });

    if (!result) return res.status(404).json({ error: "NOT_FOUND" });

    await writeBiAudit({
      ...requestContext(req),
      action: "update",
      entityType: "dashboard",
      entityId: id,
      entityName: result.name,
      branchId: result.branch_id,
      metadata: { isDefault: true },
    });
    return res.json(result);
  } catch (err) {
    console.error("[dashboards] set default error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// Version snapshots
// ════════════════════════════════════════════════════════════════════════════

// GET /reports/dashboards/:id/versions — list snapshots
router.get("/reports/dashboards/:id/versions", requirePermission("reports", "read"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });

    const row = await fetchDashboardRow(id, ctx);
    if (!row) return res.status(404).json({ error: "NOT_FOUND" });

    const result = await pool.query(
      `SELECT id, version, name, layout, snapshot_by, snapshot_note, created_at
       FROM bi_dashboard_versions WHERE dashboard_id = $1 AND tenant_id = $2 ORDER BY version DESC`,
      [id, ctx.tenantId],
    );
    return res.json(result.rows);
  } catch (err) {
    console.error("[dashboards] list versions error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// POST /reports/dashboards/:id/versions — explicit snapshot with note
router.post("/reports/dashboards/:id/versions", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    if (!ctx.userId) return res.status(401).json({ error: "x-user-id header required" });
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });

    const row = await fetchDashboardRow(id, ctx);
    if (!row) return res.status(404).json({ error: "NOT_FOUND" });
    if (!row.can_edit) return res.status(403).json({ error: "FORBIDDEN", message: "Edit permission required" });

    const body = (req.body ?? {}) as Record<string, unknown>;
    const note = typeof body["note"] === "string" ? body["note"] : null;

    const versionRow = await withClient(async (client) => {
      const max = await client.query(
        `SELECT COALESCE(MAX(version), 0)::int AS max_version FROM bi_dashboard_versions WHERE dashboard_id = $1 AND tenant_id = $2`,
        [id, ctx.tenantId],
      );
      const next = (max.rows[0]?.max_version as number ?? 0) + 1;
      const ins = await client.query(
        `INSERT INTO bi_dashboard_versions (tenant_id, dashboard_id, version, name, layout, snapshot_by, snapshot_note)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [ctx.tenantId, id, next, row.name, JSON.stringify(row.layout), ctx.userId, note ?? `Explicit snapshot v${next}`],
      );
      await client.query(`UPDATE bi_dashboards SET version = $1, updated_at = NOW() WHERE id = $2 AND tenant_id = $3`, [next, id, ctx.tenantId]);
      return ins.rows[0];
    });

    await writeBiAudit({
      ...requestContext(req),
      action: "version",
      entityType: "dashboard",
      entityId: id,
      entityName: row.name,
      branchId: row.branch_id,
      metadata: { version: versionRow.version, note },
    });
    return res.status(201).json(versionRow);
  } catch (err) {
    console.error("[dashboards] create version error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// POST /reports/dashboards/:id/versions/:version/restore — restore layout+name, bump to next version
router.post("/reports/dashboards/:id/versions/:version/restore", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    if (!ctx.userId) return res.status(401).json({ error: "x-user-id header required" });
    const { id } = req.params;
    const version = Number(req.params.version);
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });
    if (!Number.isInteger(version) || version < 1) return res.status(400).json({ error: "INVALID_VERSION", value: req.params.version });

    const row = await fetchDashboardRow(id, ctx);
    if (!row) return res.status(404).json({ error: "NOT_FOUND" });
    if (!row.can_edit) return res.status(403).json({ error: "FORBIDDEN", message: "Edit permission required" });

    const restored = await withClient(async (client) => {
      const snap = await client.query(
        `SELECT * FROM bi_dashboard_versions WHERE dashboard_id = $1 AND tenant_id = $2 AND version = $3`,
        [id, ctx.tenantId, version],
      );
      if (snap.rows.length === 0) return null;
      const s = snap.rows[0];
      const max = await client.query(
        `SELECT COALESCE(MAX(version), 0)::int AS max_version FROM bi_dashboard_versions WHERE dashboard_id = $1 AND tenant_id = $2`,
        [id, ctx.tenantId],
      );
      const next = (max.rows[0]?.max_version as number ?? 0) + 1;
      const upd = await client.query(
        `UPDATE bi_dashboards SET name = $1, layout = $2::jsonb, version = $3, updated_at = NOW() WHERE id = $4 AND tenant_id = $5 RETURNING *`,
        [s.name, JSON.stringify(s.layout), next, id, ctx.tenantId],
      );
      const d = upd.rows[0] as DashboardRow;
      await insertVersionSnapshot(client, d, ctx.userId, `Restored from version ${version}`);
      return { dashboard: d, restoredFrom: version };
    });

    if (!restored) return res.status(404).json({ error: "VERSION_NOT_FOUND", version });

    await writeBiAudit({
      ...requestContext(req),
      action: "version",
      entityType: "dashboard",
      entityId: id,
      entityName: restored.dashboard.name,
      branchId: restored.dashboard.branch_id,
      metadata: { restoredFrom: restored.restoredFrom, newVersion: restored.dashboard.version },
    });
    return res.json(restored.dashboard);
  } catch (err) {
    console.error("[dashboards] restore version error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// Sharing
// ════════════════════════════════════════════════════════════════════════════

// GET /reports/dashboards/:id/shares
router.get("/reports/dashboards/:id/shares", requirePermission("reports", "read"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });

    const row = await fetchDashboardRow(id, ctx);
    if (!row) return res.status(404).json({ error: "NOT_FOUND" });

    const result = await pool.query(
      `SELECT * FROM bi_dashboard_shares WHERE dashboard_id = $1 AND tenant_id = $2 ORDER BY created_at DESC`,
      [id, ctx.tenantId],
    );
    return res.json(result.rows);
  } catch (err) {
    console.error("[dashboards] list shares error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// POST /reports/dashboards/:id/shares — grant a share (user|team|branch|role)
router.post("/reports/dashboards/:id/shares", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });

    const row = await fetchDashboardRow(id, ctx);
    if (!row) return res.status(404).json({ error: "NOT_FOUND" });
    if (!row.can_edit) return res.status(403).json({ error: "FORBIDDEN", message: "Edit permission required" });

    const body = (req.body ?? {}) as Record<string, unknown>;
    const shareWithType = (body.share_with_type as string) ?? "";
    const permission = (body.permission as string) ?? "view";

    if (!SHARE_TYPES.includes(shareWithType as (typeof SHARE_TYPES)[number])) {
      return res.status(422).json({ error: "INVALID_SHARE_TYPE", value: shareWithType });
    }
    if (!SHARE_PERMISSIONS.includes(permission as (typeof SHARE_PERMISSIONS)[number])) {
      return res.status(422).json({ error: "INVALID_PERMISSION", value: permission });
    }
    const shareWithId = body.share_with_id as string | undefined;
    const shareWithRole = typeof body.share_with_role === "string" ? body.share_with_role : undefined;
    if (shareWithType !== "role") {
      if (!shareWithId || !isUuid(shareWithId)) {
        return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["share_with_id"] });
      }
    } else {
      if (!shareWithRole) return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["share_with_role"] });
    }

    const existing = await pool.query(
      `SELECT id FROM bi_dashboard_shares
       WHERE dashboard_id = $1 AND tenant_id = $2
         AND share_with_type = $3
         AND (($4::uuid IS NULL AND share_with_id IS NULL) OR share_with_id = $4)
         AND (($5::text IS NULL AND share_with_role IS NULL) OR share_with_role = $5)`,
      [id, ctx.tenantId, shareWithType, shareWithId ?? null, shareWithRole ?? null],
    );
    if (existing.rows.length > 0) return res.status(409).json({ error: "SHARE_EXISTS" });

    const result = await pool.query(
      `INSERT INTO bi_dashboard_shares (tenant_id, dashboard_id, share_with_type, share_with_id, share_with_role, permission)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [ctx.tenantId, id, shareWithType, shareWithId ?? null, shareWithRole ?? null, permission],
    );

    await writeBiAudit({
      ...requestContext(req),
      action: "share",
      entityType: "dashboard",
      entityId: id,
      entityName: row.name,
      branchId: row.branch_id,
      metadata: { shareWithType, shareWithId: shareWithId ?? null, shareWithRole: shareWithRole ?? null, permission },
    });
    return res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error("[dashboards] create share error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// DELETE /reports/dashboards/:id/shares/:shareId — revoke a share
router.delete("/reports/dashboards/:id/shares/:shareId", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    const { id, shareId } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });
    if (!isUuid(shareId)) return res.status(400).json({ error: "INVALID_SHARE_ID" });

    const row = await fetchDashboardRow(id, ctx);
    if (!row) return res.status(404).json({ error: "NOT_FOUND" });
    if (!row.can_edit) return res.status(403).json({ error: "FORBIDDEN", message: "Edit permission required" });

    const result = await pool.query(
      `DELETE FROM bi_dashboard_shares WHERE id = $1 AND dashboard_id = $2 AND tenant_id = $3 RETURNING *`,
      [shareId, id, ctx.tenantId],
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "SHARE_NOT_FOUND" });

    await writeBiAudit({
      ...requestContext(req),
      action: "share",
      entityType: "dashboard",
      entityId: id,
      entityName: row.name,
      branchId: row.branch_id,
      metadata: { removedShareId: shareId },
    });
    return res.json({ ok: true, removed: shareId });
  } catch (err) {
    console.error("[dashboards] delete share error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// Templates
// ════════════════════════════════════════════════════════════════════════════

// POST /reports/dashboards/:id/template — mark dashboard as a tenant template
router.post("/reports/dashboards/:id/template", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });

    const row = await fetchDashboardRow(id, ctx);
    if (!row) return res.status(404).json({ error: "NOT_FOUND" });
    if (!row.can_edit) return res.status(403).json({ error: "FORBIDDEN", message: "Edit permission required" });

    const result = await pool.query(
      `UPDATE bi_dashboards SET template_id = id, visibility = 'tenant', updated_at = NOW() WHERE id = $1 AND tenant_id = $2 RETURNING *`,
      [id, ctx.tenantId],
    );

    await writeBiAudit({
      ...requestContext(req),
      action: "update",
      entityType: "dashboard",
      entityId: id,
      entityName: row.name,
      branchId: row.branch_id,
      metadata: { isTemplate: true },
    });
    return res.json(result.rows[0]);
  } catch (err) {
    console.error("[dashboards] mark template error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// POST /reports/dashboards/templates/:templateId/instantiate — new dashboard from template
router.post("/reports/dashboards/templates/:templateId/instantiate", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    if (!ctx.userId) return res.status(401).json({ error: "x-user-id header required" });
    const { templateId } = req.params;
    if (!isUuid(templateId)) return res.status(400).json({ error: "INVALID_TEMPLATE_ID" });

    const tpl = await pool.query(
      `SELECT * FROM bi_dashboards WHERE id = $1 AND tenant_id = $2 AND template_id IS NOT NULL`,
      [templateId, ctx.tenantId],
    );
    if (tpl.rows.length === 0) return res.status(404).json({ error: "TEMPLATE_NOT_FOUND" });
    const template = tpl.rows[0];

    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim() : `Copy of ${template.name}`;
    const layout = Array.isArray(template.layout) ? JSON.parse(JSON.stringify(template.layout)) : [];
    const pages = Array.isArray(template.pages) ? JSON.parse(JSON.stringify(template.pages)) : null;

    const dash = await withClient(async (client) => {
      const ins = await client.query(
        `INSERT INTO bi_dashboards (tenant_id, name, description, visibility, owner_id, branch_id, layout, pages, theme, tags, template_id, source_dashboard_id, version)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 1)
         RETURNING *`,
        [ctx.tenantId, name, template.description, "private", ctx.userId, null,
         JSON.stringify(layout), pages ? JSON.stringify(pages) : null, template.theme, null, templateId, templateId],
      );
      const d = ins.rows[0] as DashboardRow;
      await insertVersionSnapshot(client, d, ctx.userId, "Instantiated from template");
      return d;
    });

    await writeBiAudit({
      ...requestContext(req),
      action: "create",
      entityType: "dashboard",
      entityId: dash.id,
      entityName: dash.name,
      branchId: null,
      metadata: { fromTemplate: templateId },
    });
    return res.status(201).json(dash);
  } catch (err) {
    console.error("[dashboards] instantiate template error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// Widget catalog (reusable widgets across dashboards)
// ════════════════════════════════════════════════════════════════════════════

// GET /reports/widgets — catalog rows + fixed platform widget types
router.get("/reports/widgets", requirePermission("reports", "read"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    const result = await pool.query(
      `SELECT * FROM bi_widget_catalog WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 500`,
      [ctx.tenantId],
    );
    return res.json({ catalog: result.rows, types: FIXED_WIDGET_TYPES });
  } catch (err) {
    console.error("[dashboards] list widgets error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// POST /reports/widgets — save a reusable widget to the catalog
router.post("/reports/widgets", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    if (!ctx.userId) return res.status(401).json({ error: "x-user-id header required" });

    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const widgetType = (body.widget_type as string) ?? "";
    if (!name) return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["name"] });
    if (!WIDGET_TYPE_KEYS.has(widgetType)) {
      return res.status(422).json({ error: "INVALID_WIDGET_TYPE", value: widgetType });
    }
    const config = body.config !== undefined && body.config !== null ? body.config : {};
    const source = body.source !== undefined && body.source !== null ? body.source : {};

    const result = await pool.query(
      `INSERT INTO bi_widget_catalog (tenant_id, name, widget_type, config, source, created_by_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [ctx.tenantId, name, widgetType, JSON.stringify(config), JSON.stringify(source), ctx.userId],
    );

    await writeBiAudit({
      ...requestContext(req),
      action: "create",
      entityType: "widget",
      entityId: result.rows[0].id,
      entityName: name,
      branchId: ctx.branchId,
      metadata: { widgetType },
    });
    return res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error("[dashboards] create widget error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// DELETE /reports/widgets/:id — remove a catalog widget
router.delete("/reports/widgets/:id", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });

    const result = await pool.query(
      `DELETE FROM bi_widget_catalog WHERE id = $1 AND tenant_id = $2 RETURNING id, name, widget_type`,
      [id, ctx.tenantId],
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });

    await writeBiAudit({
      ...requestContext(req),
      action: "delete",
      entityType: "widget",
      entityId: id,
      entityName: result.rows[0].name,
      branchId: ctx.branchId,
      metadata: { widgetType: result.rows[0].widget_type },
    });
    return res.json({ ok: true, id });
  } catch (err) {
    console.error("[dashboards] delete widget error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// Dashboard widgets (layout placement management)
// ════════════════════════════════════════════════════════════════════════════
//
// Each layout placement carries a unique `instanceId` used to address the
// placement in PATCH/DELETE, plus an optional `widgetId` reference to a
// bi_widget_catalog entry (or null for inline widgets).

// POST /reports/dashboards/:id/widgets — attach a widget to the dashboard layout
router.post("/reports/dashboards/:id/widgets", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    if (!ctx.userId) return res.status(401).json({ error: "x-user-id header required" });
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });

    const row = await fetchDashboardRow(id, ctx);
    if (!row) return res.status(404).json({ error: "NOT_FOUND" });
    if (!row.can_edit) return res.status(403).json({ error: "FORBIDDEN", message: "Edit permission required" });

    const body = (req.body ?? {}) as Record<string, unknown>;
    const pos = body.position as Record<string, unknown> | undefined;
    if (!pos || typeof pos !== "object") return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["position"] });
    const col = Number(pos["col"]);
    const r = Number(pos["row"]);
    const w = Number(pos["w"]);
    const h = Number(pos["h"]);
    if (![col, r, w, h].every((n) => Number.isFinite(n) && n >= 0)) {
      return res.status(422).json({ error: "INVALID_POSITION", message: "position requires numeric col, row, w, h >= 0" });
    }

    const widgetId = body.widget_id !== undefined && body.widget_id !== null ? String(body.widget_id) : null;
    if (widgetId && isUuid(widgetId)) {
      const exists = await pool.query(
        `SELECT id FROM bi_widget_catalog WHERE id = $1 AND tenant_id = $2`,
        [widgetId, ctx.tenantId],
      );
      if (exists.rows.length === 0) return res.status(422).json({ error: "WIDGET_NOT_IN_CATALOG", widgetId });
    }

    const instanceId = randomUUID();
    const placement = {
      instanceId,
      widgetId,
      widgetType: body.widget_type ?? null,
      name: typeof body.name === "string" ? body.name : null,
      config: body.config ?? null,
      source: body.source ?? null,
      col,
      row: r,
      w,
      h,
      hidden: body.hidden ?? false,
      settings: body.settings ?? {},
      pages: Array.isArray(body.pages) ? body.pages : null,
    };
    const nextLayout = Array.isArray(row.layout) ? [...row.layout, placement] : [placement];

    const updated = await withClient(async (client) => {
      const nextVersion = Number(row.version) + 1;
      const upd = await client.query(
        `UPDATE bi_dashboards SET layout = $1::jsonb, version = $2, updated_at = NOW() WHERE id = $3 AND tenant_id = $4 RETURNING *`,
        [JSON.stringify(nextLayout), nextVersion, id, ctx.tenantId],
      );
      const d = upd.rows[0] as DashboardRow;
      await insertVersionSnapshot(client, d, ctx.userId, `Widget attached (${instanceId})`);
      return d;
    });

    await writeBiAudit({
      ...requestContext(req),
      action: "update",
      entityType: "widget",
      entityId: instanceId,
      entityName: typeof placement.name === "string" ? placement.name : row.name,
      branchId: row.branch_id,
      metadata: { dashboardId: id, action: "attach", position: { col, row: r, w, h } },
    });
    return res.status(201).json({ dashboard: updated, widget: placement });
  } catch (err) {
    console.error("[dashboards] attach widget error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// PATCH /reports/dashboards/:id/widgets/:widgetInstanceId — update position/settings
router.patch("/reports/dashboards/:id/widgets/:widgetInstanceId", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    const { id, widgetInstanceId } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });

    const row = await fetchDashboardRow(id, ctx);
    if (!row) return res.status(404).json({ error: "NOT_FOUND" });
    if (!row.can_edit) return res.status(403).json({ error: "FORBIDDEN", message: "Edit permission required" });

    const body = (req.body ?? {}) as Record<string, unknown>;
    const layout = Array.isArray(row.layout) ? [...row.layout] : [];
    const idx = layout.findIndex((entry) => {
      const e = entry as Record<string, unknown>;
      return e.instanceId === widgetInstanceId || e.widgetId === widgetInstanceId;
    });
    if (idx === -1) return res.status(404).json({ error: "WIDGET_NOT_FOUND", widgetInstanceId });

    const entry = layout[idx] as Record<string, unknown>;
    if (body.position !== undefined) {
      const pos = body.position as Record<string, unknown>;
      if (!pos || typeof pos !== "object") return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["position"] });
      const col = Number(pos["col"]);
      const rr = Number(pos["row"]);
      const w = Number(pos["w"]);
      const h = Number(pos["h"]);
      if (![col, rr, w, h].every((n) => Number.isFinite(n) && n >= 0)) {
        return res.status(422).json({ error: "INVALID_POSITION" });
      }
      entry.col = col;
      entry.row = rr;
      entry.w = w;
      entry.h = h;
    }
    if (body.settings !== undefined && body.settings !== null) entry.settings = body.settings;
    if (body.hidden !== undefined) entry.hidden = Boolean(body.hidden);
    if (body.name !== undefined) entry.name = typeof body.name === "string" ? body.name : null;
    if (body.config !== undefined) entry.config = body.config;
    layout[idx] = entry;

    const updated = await withClient(async (client) => {
      const nextVersion = Number(row.version) + 1;
      const upd = await client.query(
        `UPDATE bi_dashboards SET layout = $1::jsonb, version = $2, updated_at = NOW() WHERE id = $3 AND tenant_id = $4 RETURNING *`,
        [JSON.stringify(layout), nextVersion, id, ctx.tenantId],
      );
      const d = upd.rows[0] as DashboardRow;
      await insertVersionSnapshot(client, d, ctx.userId, `Widget updated (${widgetInstanceId})`);
      return d;
    });

    await writeBiAudit({
      ...requestContext(req),
      action: "update",
      entityType: "widget",
      entityId: String(widgetInstanceId),
      entityName: row.name,
      branchId: row.branch_id,
      metadata: { dashboardId: id, action: "update", changedFields: Object.keys(body) },
    });
    return res.json({ dashboard: updated, widget: entry });
  } catch (err) {
    console.error("[dashboards] update widget error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// DELETE /reports/dashboards/:id/widgets/:widgetInstanceId — remove a widget from the layout
router.delete("/reports/dashboards/:id/widgets/:widgetInstanceId", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    const { id, widgetInstanceId } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });

    const row = await fetchDashboardRow(id, ctx);
    if (!row) return res.status(404).json({ error: "NOT_FOUND" });
    if (!row.can_edit) return res.status(403).json({ error: "FORBIDDEN", message: "Edit permission required" });

    const layout = Array.isArray(row.layout) ? [...row.layout] : [];
    const idx = layout.findIndex((entry) => {
      const e = entry as Record<string, unknown>;
      return e.instanceId === widgetInstanceId || e.widgetId === widgetInstanceId;
    });
    if (idx === -1) return res.status(404).json({ error: "WIDGET_NOT_FOUND", widgetInstanceId });
    const removed = layout.splice(idx, 1)[0];

    const updated = await withClient(async (client) => {
      const nextVersion = Number(row.version) + 1;
      const upd = await client.query(
        `UPDATE bi_dashboards SET layout = $1::jsonb, version = $2, updated_at = NOW() WHERE id = $3 AND tenant_id = $4 RETURNING *`,
        [JSON.stringify(layout), nextVersion, id, ctx.tenantId],
      );
      const d = upd.rows[0] as DashboardRow;
      await insertVersionSnapshot(client, d, ctx.userId, `Widget removed (${widgetInstanceId})`);
      return d;
    });

    await writeBiAudit({
      ...requestContext(req),
      action: "update",
      entityType: "widget",
      entityId: String(widgetInstanceId),
      entityName: row.name,
      branchId: row.branch_id,
      metadata: { dashboardId: id, action: "remove" },
    });
    return res.json({ ok: true, dashboard: updated, removed });
  } catch (err) {
    console.error("[dashboards] remove widget error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// Layout export/import
// ════════════════════════════════════════════════════════════════════════════

// GET /reports/dashboards/:id/layout/export
router.get("/reports/dashboards/:id/layout/export", requirePermission("reports", "read"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });

    const row = await fetchDashboardRow(id, ctx);
    if (!row) return res.status(404).json({ error: "NOT_FOUND" });

    await writeBiAudit({
      ...requestContext(req),
      action: "export",
      entityType: "dashboard",
      entityId: id,
      entityName: row.name,
      branchId: row.branch_id,
      metadata: { exported: "layout" },
    });
    return res.json({
      id: row.id,
      name: row.name,
      layout: row.layout,
      pages: row.pages,
      theme: row.theme,
      version: row.version,
    });
  } catch (err) {
    console.error("[dashboards] export layout error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// POST /reports/dashboards/:id/layout/import — replace layout/pages/theme, bump version + snapshot
router.post("/reports/dashboards/:id/layout/import", requirePermission("reports", "write"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "INVALID_ID" });

    const row = await fetchDashboardRow(id, ctx);
    if (!row) return res.status(404).json({ error: "NOT_FOUND" });
    if (!row.can_edit) return res.status(403).json({ error: "FORBIDDEN", message: "Edit permission required" });

    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!Array.isArray(body.layout)) return res.status(422).json({ error: "VALIDATION_ERROR", fields: ["layout"] });
    const pages = body.pages === undefined ? row.pages : (Array.isArray(body.pages) ? body.pages : null);
    const theme = typeof body.theme === "string" && body.theme ? body.theme : row.theme;

    const updated = await withClient(async (client) => {
      const nextVersion = Number(row.version) + 1;
      const upd = await client.query(
        `UPDATE bi_dashboards SET layout = $1::jsonb, pages = $2::jsonb, theme = $3, version = $4, updated_at = NOW()
         WHERE id = $5 AND tenant_id = $6 RETURNING *`,
        [JSON.stringify(body.layout), pages === null ? null : JSON.stringify(pages), theme, nextVersion, id, ctx.tenantId],
      );
      const d = upd.rows[0] as DashboardRow;
      await insertVersionSnapshot(client, d, ctx.userId, `Layout imported (v${nextVersion})`);
      return d;
    });

    await writeBiAudit({
      ...requestContext(req),
      action: "update",
      entityType: "dashboard",
      entityId: id,
      entityName: updated.name,
      branchId: updated.branch_id,
      metadata: { imported: "layout", version: updated.version },
    });
    return res.json(updated);
  } catch (err) {
    console.error("[dashboards] import layout error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// Governance / audit
// ════════════════════════════════════════════════════════════════════════════

// GET /reports/audit — BI audit trail with optional entityType filter
router.get("/reports/audit", requirePermission("reports", "read"), async (req: Request, res: Response) => {
  try {
    const ctx = getCtx(req);
    if (!ctx.tenantId) return res.status(400).json({ error: "x-tenant-id header required" });

    const entityType = req.query["entityType"] as string | undefined;
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "100"), 10) || 100, 500);

    const rows = await listBiAudit({ tenantId: ctx.tenantId, entityType, limit });
    return res.json(rows);
  } catch (err) {
    console.error("[dashboards] audit list error:", err);
    return res.status(500).json({ error: "Internal server error", detail: err instanceof Error ? err.message : String(err) });
  }
});

export default router;
