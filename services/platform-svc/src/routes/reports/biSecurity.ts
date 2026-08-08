import { Router, Request, Response } from "express";
import { pool } from "../../db.js";
import { requirePermission, ADMIN_ROLES, isActionAllowed } from "@Opseron/shared/middleware/requirePermission.js";
import { writeBiAudit, requestContext, type BiEntityType, type BiAction } from "./biAudit.js";

// ════════════════════════════════════════════════════════════════════════════
// Phase 3.5.8 — BI Security & Governance (platform-svc)
//
// Central governance surface for the BI layer:
//   - /reports/security/audit        comprehensive, admin-only BI audit trail
//   - /reports/security/audit/:id    single audit entry
//   - /reports/security/mask         pure data-masking transform (no SQL)
//   - /reports/security/policies     mask + audit + governance manifest
//   - /reports/security/export       gated export wrapper (masks by default)
//   - /reports/security/access-check entitlement evaluation for BI entities
//   - /reports/security/retention/archive  admin-only audit log retention
//
// Security invariants:
//   - Parameterized SQL only. User input is NEVER interpolated into SQL.
//     The only identifiers that appear in SQL text come from the fixed
//     allowlists below (entity-type constants + entity-table map) — never
//     from request bodies/queries.
//   - Tenant-scoped on every DB statement (tenant_id = $1 …).
//   - Every route gates on requirePermission. Admin-gated:
//       GET  /reports/security/audit
//       GET  /reports/security/audit/:id
//       POST /reports/security/retention/archive
//   - The mask/export/access-check transforms are PURE functions over the
//     payload (no SQL) and are exported for reuse.
//   - No path collides with the existing GET /reports/audit in dashboards.ts
//     (this module lives under /reports/security/*).
// ════════════════════════════════════════════════════════════════════════════

// ── Governance constants (authoritative, mirror biAudit.ts + lib/db schema) ──

const MASKABLE_ENTITY_TYPES = ["dashboard", "report", "kpi", "dataset", "insight"] as const;
const AUDIT_ENTITY_TYPES = new Set<BiEntityType>([
  "dashboard", "report", "kpi", "widget", "dataset", "insight", "export",
]);
const AUDIT_ACTIONS = new Set<BiAction>([
  "create", "update", "delete", "view", "export", "share", "version", "duplicate", "favorite", "refresh",
]);

/** Masked representation for sensitive string values. */
const MASKED_STRING = "••••";

/**
 * Default sensitive-field mask list per entity type. Field NAMES are matched
 * case-sensitively at every depth of the payload. When `fields` is provided
 * to POST /reports/security/mask these defaults are bypassed entirely.
 * NOTE: `credit_limit`/`salary` are numeric and become `null` when masked;
 * all string fields become "••••".
 */
const DEFAULT_SENSITIVE_FIELDS: Record<string, string[]> = {
  dashboard: ["owner_email", "recipients"],
  report: ["owner_email", "recipients"],
  kpi: ["owner_email", "recipients"],
  dataset: [
    "email", "phone", "tax_id", "credit_limit", "salary", "bank_account", "ssn", "passport_number",
  ],
  insight: ["owner_email", "recipients"],
};

/** Retention policy + audit action manifest served by GET /reports/security/policies. */
const MASK_POLICIES = {
  defaultSensitiveFields: DEFAULT_SENSITIVE_FIELDS,
  note: "fields masked server-side on export and on sensitive widget render",
};

const AUDIT_POLICY = {
  retentionDays: 365,
  actions: [...AUDIT_ACTIONS],
};

const GOVERNANCE_POLICY = {
  reportResource: "reports",
  permissionActions: ["read", "write", "admin"],
};

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Mask one value: strings → "••••", numbers → null, recurse into objects/arrays. */
function maskSensitiveValue(value: unknown, fields: Set<string>, masked: string[]): unknown {
  if (Array.isArray(value)) {
    return value.map((v) => maskSensitiveValue(v, fields, masked));
  }
  if (value !== null && typeof value === "object") {
    return maskObject(value as Record<string, unknown>, fields, masked);
  }
  if (typeof value === "string") return MASKED_STRING;
  if (typeof value === "number") return null;
  return value; // booleans / null pass through — they carry no sensitive content
}

function maskObject(
  obj: Record<string, unknown>,
  fields: Set<string>,
  masked: string[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (fields.has(key)) {
      out[key] = maskSensitiveValue(value, fields, masked);
      if (!masked.includes(key)) masked.push(key);
    } else if (value !== null && typeof value === "object") {
      // recurse into non-matching keys so field NAMES match at any depth
      out[key] = maskSensitiveValue(value, fields, masked);
    } else {
      out[key] = value;
    }
  }
  return out;
}

/**
 * Pure data-masking transform (no SQL). Recursively walks nested objects and
 * arrays, masking every field whose NAME is in the target set. Exportable so
 * sibling modules can reuse it before sensitive widget data leaves the service.
 */
export function maskBiPayload(
  payload: unknown,
  entityType: string,
  fields?: string[],
): { maskedPayload: unknown; maskedFields: string[]; policy: "default" | "custom" } {
  const fieldSet =
    fields && fields.length > 0
      ? new Set(fields)
      : new Set(DEFAULT_SENSITIVE_FIELDS[entityType] ?? []);
  const masked: string[] = [];
  const maskedPayload = maskSensitiveValue(payload, fieldSet, masked);
  return {
    maskedPayload,
    maskedFields: [...new Set(masked)],
    policy: fields && fields.length > 0 ? "custom" : "default",
  };
}

/** Escape a single cell per RFC-4180 (quotes doubled, values wrapped in quotes). */
function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text: string;
  if (value instanceof Date) text = value.toISOString();
  else if (typeof value === "object") text = JSON.stringify(value);
  else text = String(value);
  return `"${text.replace(/"/g, "\"\"")}"`;
}

/** Minimal CSV serializer: header row = union of keys, one row per object. */
export function toCsv(rows: unknown[]): string {
  if (!Array.isArray(rows) || rows.length === 0) return "";
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (row !== null && typeof row === "object" && !Array.isArray(row)) {
      for (const key of Object.keys(row)) {
        if (!seen.has(key)) {
          seen.add(key);
          keys.push(key);
        }
      }
    }
  }
  if (keys.length === 0) return "";
  const lines: string[] = [keys.map((k) => csvEscape(k)).join(",")];
  for (const row of rows) {
    if (row === null || typeof row !== "object" || Array.isArray(row)) continue;
    const record = row as Record<string, unknown>;
    lines.push(keys.map((k) => csvEscape(record[k])).join(","));
  }
  return lines.join("\r\n");
}

/** Build a tenant-scoped `where` clause from optional audit filters. */
function buildAuditFilter(
  params: unknown[],
  filters: { entityType?: string; action?: string; userId?: string; from?: string; to?: string },
): { where: string; error?: string } {
  let where = "tenant_id = $1";
  if (filters.entityType) {
    params.push(filters.entityType);
    where += ` AND entity_type = $${params.length}`;
  }
  if (filters.action) {
    params.push(filters.action);
    where += ` AND action = $${params.length}`;
  }
  if (filters.userId) {
    params.push(filters.userId);
    where += ` AND user_id = $${params.length}`;
  }
  if (filters.from) {
    const d = new Date(filters.from);
    if (isNaN(d.getTime())) return { where, error: "Invalid 'from' date" };
    params.push(d);
    where += ` AND occurred_at >= $${params.length}`;
  }
  if (filters.to) {
    const d = new Date(filters.to);
    if (isNaN(d.getTime())) return { where, error: "Invalid 'to' date" };
    params.push(d);
    where += ` AND occurred_at <= $${params.length}`;
  }
  return { where };
}

/**
 * Fixed map of BI entity table → existence column. Used by access-check.
 * Table names come ONLY from this allowlist (never user input).
 */
const ENTITY_TABLES: Record<string, string> = {
  report: "reports_definitions",
  kpi: "bi_kpi_definitions",
  dataset: "bi_datasets",
  insight: "bi_ai_insights",
};

const router = Router();

// ════════════════════════════════════════════════════════════════════════════
// 1. GET /reports/security/audit — comprehensive BI audit log (admin only)
// ════════════════════════════════════════════════════════════════════════════

router.get(
  "/reports/security/audit",
  requirePermission("reports", "admin"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const entityType = req.query["entityType"] as string | undefined;
      const action = req.query["action"] as string | undefined;
      const userId = req.query["userId"] as string | undefined;
      const from = req.query["from"] as string | undefined;
      const to = req.query["to"] as string | undefined;
      const limit = Math.min(parseInt(String(req.query["limit"] ?? "50"), 10) || 50, 200);
      const exportCsv = req.query["export"] === "csv";

      if (entityType && !AUDIT_ENTITY_TYPES.has(entityType as BiEntityType)) {
        return res.status(400).json({ error: "INVALID_ENTITY_TYPE", entityType });
      }
      if (action && !AUDIT_ACTIONS.has(action as BiAction)) {
        return res.status(400).json({ error: "INVALID_ACTION", action });
      }

      const params: unknown[] = [tenantId];
      const filter = buildAuditFilter(params, { entityType, action, userId, from, to });
      if (filter.error) return res.status(400).json({ error: filter.error });

      const countRes = await pool.query(
        `SELECT COUNT(*)::int AS total FROM bi_audit_log WHERE ${filter.where}`,
        params,
      );
      const total = countRes.rows[0]?.["total"] ?? 0;

      params.push(limit);
      const result = await pool.query(
        `SELECT * FROM bi_audit_log
           WHERE ${filter.where}
           ORDER BY occurred_at DESC
           LIMIT $${params.length}`,
        params,
      );

      if (exportCsv) {
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", 'attachment; filename="bi-audit-log.csv"');
        return res.status(200).send(toCsv(result.rows));
      }

      return res.json({ rows: result.rows, total });
    } catch (err) {
      console.error("[bi-security] GET /reports/security/audit error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ════════════════════════════════════════════════════════════════════════════
// 2. GET /reports/security/audit/:id — single audit entry (admin only)
// ════════════════════════════════════════════════════════════════════════════

router.get(
  "/reports/security/audit/:id",
  requirePermission("reports", "admin"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
      const id = String(req.params.id);

      const result = await pool.query(
        `SELECT * FROM bi_audit_log WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [id, tenantId],
      );
      if (result.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });
      return res.json(result.rows[0]);
    } catch (err) {
      console.error("[bi-security] GET /reports/security/audit/:id error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ════════════════════════════════════════════════════════════════════════════
// 3. POST /reports/security/mask — data masking (pure transform, no SQL)
// ════════════════════════════════════════════════════════════════════════════

router.post(
  "/reports/security/mask",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const entityType = body["entityType"] as string | undefined;
      const payload = body["payload"];
      const fieldsRaw = body["fields"];

      if (!entityType || !MASKABLE_ENTITY_TYPES.includes(entityType as (typeof MASKABLE_ENTITY_TYPES)[number])) {
        return res.status(422).json({
          error: "VALIDATION_ERROR",
          message: `entityType must be one of ${MASKABLE_ENTITY_TYPES.join("|")}`,
        });
      }
      if (payload === undefined || payload === null) {
        return res.status(422).json({ error: "VALIDATION_ERROR", message: "payload is required" });
      }

      const fields = Array.isArray(fieldsRaw)
        ? fieldsRaw.filter((f): f is string => typeof f === "string" && f.length > 0)
        : undefined;

      const { maskedPayload, maskedFields, policy } = maskBiPayload(payload, entityType, fields);
      return res.json({ maskedPayload, maskedFields, policy });
    } catch (err) {
      console.error("[bi-security] POST /reports/security/mask error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ════════════════════════════════════════════════════════════════════════════
// 4. GET /reports/security/policies — mask + audit + governance manifest
// ════════════════════════════════════════════════════════════════════════════

router.get(
  "/reports/security/policies",
  requirePermission("reports", "read"),
  (_req: Request, res: Response) => {
    res.json({
      maskPolicies: MASK_POLICIES,
      audit: AUDIT_POLICY,
      governance: GOVERNANCE_POLICY,
    });
  },
);

// ════════════════════════════════════════════════════════════════════════════
// 5. POST /reports/security/export — gated export wrapper
// ════════════════════════════════════════════════════════════════════════════

router.post(
  "/reports/security/export",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const ctx = requestContext(req);
      const tenantId = ctx.tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const body = req.body as Record<string, unknown>;
      const entityType = body["entityType"] as string | undefined;
      const entityId = body["entityId"] as string | undefined;
      const entityName = typeof body["entityName"] === "string" ? body["entityName"] : null;
      const format = body["format"] === "csv" ? "csv" : "json";
      const data = body["data"];
      const maskSensitive = body["maskSensitive"] !== false; // default true

      if (!entityType || !MASKABLE_ENTITY_TYPES.includes(entityType as (typeof MASKABLE_ENTITY_TYPES)[number])) {
        return res.status(422).json({
          error: "VALIDATION_ERROR",
          message: `entityType must be one of ${MASKABLE_ENTITY_TYPES.join("|")}`,
        });
      }
      if (typeof entityId !== "string" || !entityId.trim()) {
        return res.status(422).json({ error: "VALIDATION_ERROR", message: "entityId is required" });
      }
      if (data === undefined || data === null) {
        return res.status(422).json({ error: "VALIDATION_ERROR", message: "data is required" });
      }

      // ── Masking is the control ──────────────────────────────────────────────
      // The export gate is `reports:read`; a caller WITHOUT write access may
      // only export a MASKED payload (maskSensitive defaults to true). Only a
      // caller who holds reports write access may opt out of masking. This
      // lets read-only roles distribute/save data while guaranteeing that
      // sensitive fields never leave the service unmasked.
      const role = req.headers["x-user-role"] as string | undefined;
      const moduleRolesHdr = req.headers["x-module-roles"] as string | undefined;
      let moduleRoles: Record<string, string> = {};
      if (moduleRolesHdr) {
        try { moduleRoles = JSON.parse(moduleRolesHdr) as Record<string, string>; } catch { /* ignore malformed */ }
      }
      const canWrite = isActionAllowed("write", role, moduleRoles, role);
      if (!maskSensitive && !canWrite) {
        return res.status(403).json({
          error: "INSUFFICIENT_PERMISSIONS",
          message: "Unmasked export requires reports write access (masking is the control)",
        });
      }

      let outData: unknown = data;
      let masked = false;
      if (maskSensitive) {
        const result = maskBiPayload(data, entityType);
        outData = result.maskedPayload;
        masked = result.maskedFields.length > 0;
      }

      void writeBiAudit({
        ...ctx,
        action: "export",
        entityType: entityType as BiEntityType,
        entityId,
        entityName: entityName ?? null,
        metadata: { format, masked, maskSensitive },
      });

      if (format === "csv") {
        const csvText = Array.isArray(outData) ? toCsv(outData) : String(outData ?? "");
        const safeName = String(entityName ?? entityId ?? "export").replace(/[^a-zA-Z0-9-_]/g, "_");
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="${safeName}.csv"`);
        return res.status(200).send(csvText);
      }

      return res.json({
        entityType,
        entityId,
        format,
        masked,
        exportedAt: new Date().toISOString(),
        data: outData,
      });
    } catch (err) {
      console.error("[bi-security] POST /reports/security/export error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ════════════════════════════════════════════════════════════════════════════
// 6. POST /reports/security/access-check — entitlement evaluation
// ════════════════════════════════════════════════════════════════════════════

router.post(
  "/reports/security/access-check",
  requirePermission("reports", "read"),
  async (req: Request, res: Response) => {
    try {
      const ctx = requestContext(req);
      const tenantId = ctx.tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const body = req.body as Record<string, unknown>;
      const entityType = body["entityType"] as string | undefined;
      const entityId = body["entityId"] as string | undefined;

      if (!entityType || !MASKABLE_ENTITY_TYPES.includes(entityType as (typeof MASKABLE_ENTITY_TYPES)[number])) {
        return res.status(422).json({
          error: "VALIDATION_ERROR",
          message: `entityType must be one of ${MASKABLE_ENTITY_TYPES.join("|")}`,
        });
      }
      if (typeof entityId !== "string" || !entityId.trim()) {
        return res.status(422).json({ error: "VALIDATION_ERROR", message: "entityId is required" });
      }

      const role = (req.headers["x-user-role"] as string) ?? null;
      const userTeamId = (req.headers["x-user-team-id"] as string) ?? null;
      const branchId = (req.headers["x-branch-id"] as string) ?? null;
      const isAdmin = role !== null && ADMIN_ROLES.includes(role);
      const isManager = role === "manager";

      // Global admin/manager roles bypass entity-level entitlement. Still
      // verify the entity exists + tenant-scoped first (404 semantics).
      if (entityType === "dashboard") {
        const dashRes = await pool.query(
          `SELECT id, owner_id, visibility FROM bi_dashboards WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
          [entityId, tenantId],
        );
        if (dashRes.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });
        const dash = dashRes.rows[0] as { id: string; owner_id: string; visibility: string };

        if (isAdmin || isManager) {
          return res.json({
            entityType, entityId, accessible: true, level: "admin",
            reason: "Global admin/manager role grants full access", via: "role",
          });
        }
        if (ctx.userId && dash.owner_id === ctx.userId) {
          return res.json({
            entityType, entityId, accessible: true, level: "admin",
            reason: "User owns the dashboard", via: "owner",
          });
        }
        if (dash.visibility === "public") {
          return res.json({
            entityType, entityId, accessible: true, level: "view",
            reason: "Dashboard is public", via: "public",
          });
        }

        const sharesRes = await pool.query(
          `SELECT share_with_type, share_with_id, share_with_role, permission
             FROM bi_dashboard_shares
            WHERE tenant_id = $1 AND dashboard_id = $2`,
          [tenantId, entityId],
        );
        const shares = sharesRes.rows as {
          share_with_type: string;
          share_with_id: string | null;
          share_with_role: string | null;
          permission: string;
        }[];

        let bestLevel: "view" | "edit" | "admin" | null = null;
        let reason = "";
        for (const share of shares) {
          let match = false;
          let viaReason = "";
          if (share.share_with_type === "user" && ctx.userId && share.share_with_id === ctx.userId) {
            match = true; viaReason = "Explicit user share grant";
          } else if (share.share_with_type === "team" && userTeamId && share.share_with_id === userTeamId) {
            match = true; viaReason = "Team share grant";
          } else if (share.share_with_type === "branch" && branchId) {
            if (share.share_with_id === branchId || share.share_with_id === null) {
              match = true; viaReason = "Branch share grant";
            }
          } else if (share.share_with_type === "role" && role) {
            if (share.share_with_role === role || share.share_with_role === "*") {
              match = true; viaReason = "Role share grant";
            }
          }
          if (!match) continue;
          const level: "view" | "edit" | "admin" =
            share.permission === "admin" ? "admin" : share.permission === "edit" ? "edit" : "view";
          // best level wins (admin > edit > view)
          const rank = { view: 1, edit: 2, admin: 3 };
          if (bestLevel === null || rank[level] > rank[bestLevel]) {
            bestLevel = level;
            reason = viaReason;
          }
        }

        if (bestLevel !== null) {
          return res.json({
            entityType, entityId, accessible: true, level: bestLevel,
            reason, via: "share",
          });
        }
        return res.json({
          entityType, entityId, accessible: false, level: "none",
          reason: "No owner, share grant, role grant, or public visibility", via: "none",
        });
      }

      // Non-dashboard entities: tenant-scoped existence is the entitlement
      // basis on top of the reports:read gate (admin/manager → admin level).
      const table = ENTITY_TABLES[entityType];
      const existsRes = await pool.query(
        `SELECT id FROM "${table}" WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [entityId, tenantId],
      );
      if (existsRes.rows.length === 0) return res.status(404).json({ error: "NOT_FOUND" });

      if (isAdmin || isManager) {
        return res.json({
          entityType, entityId, accessible: true, level: "admin",
          reason: "Global admin/manager role grants full access", via: "role",
        });
      }
      return res.json({
        entityType, entityId, accessible: true, level: "view",
        reason: "Entity exists in tenant scope; caller holds reports read access", via: "none",
      });
    } catch (err) {
      console.error("[bi-security] POST /reports/security/access-check error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ════════════════════════════════════════════════════════════════════════════
// 7. POST /reports/security/retention/archive — mark old audit rows (admin only)
// ════════════════════════════════════════════════════════════════════════════

router.post(
  "/reports/security/retention/archive",
  requirePermission("reports", "admin"),
  async (req: Request, res: Response) => {
    try {
      const tenantId = requestContext(req).tenantId;
      if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

      const body = req.body as Record<string, unknown>;
      const rawDays = body["olderThanDays"];
      let days = 365;
      if (rawDays !== undefined && rawDays !== null) {
        const n = parseInt(String(rawDays), 10);
        if (Number.isNaN(n) || n < 7 || n > 3650) {
          return res.status(422).json({
            error: "VALIDATION_ERROR",
            message: "olderThanDays must be an integer between 7 and 3650",
          });
        }
        days = n;
      }

      const result = await pool.query(
        `UPDATE bi_audit_log
            SET metadata = metadata || $2::jsonb
          WHERE tenant_id = $1
            AND occurred_at < NOW() - make_interval(days => $3)`,
        [tenantId, JSON.stringify({ archived: true }), days],
      );

      // ── No writeBiAudit here — intentionally ────────────────────────────────
      // This operation mutates the audit log ITSELF. Auditing the archive run
      // would create a self-referential record inside the very table being
      // archived (a recursive audit of the audit). The operation is already
      // admin-gated and its effect is observable in the metadata of the rows
      // it touches. The retention run is instead evidenced by the count below.
      return res.json({ archivedRows: result.rowCount ?? 0, thresholdDays: days });
    } catch (err) {
      console.error("[bi-security] POST /reports/security/retention/archive error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

export default router;
