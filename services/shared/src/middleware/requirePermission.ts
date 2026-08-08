/**
 * requirePermission middleware — Requirements 8.2, 8.3, 8.4, 8.6, 8.8
 *
 * Enforces RBAC at the service layer by:
 *  1. Checking the requested resource's module is in X-Selected-Modules (403 if not)
 *  2. Checking the caller's role has the required action on the resource (403 if not)
 *  3. Logging every denial to auth_audit_logs via the auth-service internal endpoint
 *
 * Usage:
 *   import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
 *   router.post("/invoices", requirePermission("finance_invoices", "write"), handler);
 *
 * Action-level permissions (P1 security remediation): an action name such as
 * "hr:process_payroll" maps via ACTION_PERMISSION_MAP to the module + access
 * level it requires. Unknown action names fail CLOSED for everyone except
 * admin/super_admin wildcards, which bypass.
 */

import type { Request, Response, NextFunction } from "express";
import { AUDIT_INGEST_PATH, authServiceBaseUrl } from "../audit/constants.js";
import { internalAuthHeaders } from "./requireInternalToken.js";

export type PermissionAction = "read" | "write" | "delete" | "admin";

/** Roles treated as tenant-wide admins — bypass every permission check. */
export const ADMIN_ROLES = ["admin", "super_admin"];

// ---------------------------------------------------------------------------
// Action → module/level map (P1: action permissions always denied)
// ---------------------------------------------------------------------------
// `requirePermission("hr:process_payroll")` used to split on ":" and fall
// through the classic action switch with no matching case → default:false →
// 403 for EVERYONE, admin included. Actions are now mapped explicitly so
// payroll processing and journal posting work for roles with module write
// access, while unknown actions still fail closed (except admin wildcards).
export const ACTION_PERMISSION_MAP: Record<string, { module: string; level: PermissionAction }> = {
  "hr:process_payroll":      { module: "hr", level: "write" },
  "finance:post_journal":    { module: "finance", level: "write" },
};

// ---------------------------------------------------------------------------
// Resource → Module mapping
// Req 8.4: reject requests for resources whose module is not in X-Selected-Modules
// ---------------------------------------------------------------------------
export const RESOURCE_MODULE_MAP: Record<string, string> = {
  // Finance
  finance_invoices:        "finance",
  finance_accounts:        "finance",
  finance_journal_entries: "finance",
  finance_budgets:         "finance",
  finance_reports:         "finance",
  // HR
  hr_employees:            "hr",
  hr_payroll:              "hr",
  hr_recruitment:          "hr",
  hr_leave:                "hr",
  // Procurement
  procurement_orders:      "procurement",
  procurement_inventory:   "procurement",
  procurement_receipts:    "procurement",
  // MRP
  mrp_work_orders:         "mrp",
  mrp_boms:                "mrp",
  mrp_capacity:            "mrp",
  // CRM
  crm_accounts:            "crm",
  crm_contacts:            "crm",
  crm_activities:          "crm",
  // Marketing
  marketing_campaigns:     "marketing",
  marketing_leads:         "marketing",
  marketing_scoring:       "marketing",
  // Commerce
  commerce_subscriptions:  "commerce",
  commerce_orders:         "commerce",
  commerce_invoices:       "commerce",
  // Catalog
  catalog_skus:            "catalog",
  catalog_products:        "catalog",
  catalog_pricing:         "catalog",
  // Compliance
  compliance_dsar:         "compliance",
  compliance_risk:         "compliance",
  compliance_audit:        "compliance",
  // Developer
  developer_api_keys:      "developer",
  developer_webhooks:      "developer",
  developer_plugins:       "developer",
  // Tickets
  tickets:                 "tickets",
  // Projects
  projects:                "projects",
  // Leads
  leads:                   "leads",
  // Service
  service_orders:          "service",
  // Reports & BI (P3.5)
  reports:                 "reports",
  reports_dashboards:      "reports",
  reports_kpis:            "reports",
  reports_datasets:        "reports",
  reports_insights:        "reports",
};

// ---------------------------------------------------------------------------
// Role → allowed actions per resource (local lookup, Req 8.3)
// Roles with "all" get full access; specific entries override.
// ---------------------------------------------------------------------------
type RolePermissions = {
  modules: string[] | "all";
  canWrite: boolean;
  canDelete: boolean;
  canAdmin: boolean;
};

const ROLE_PERMISSIONS: Record<string, RolePermissions> = {
  admin:                { modules: "all",                                                                canWrite: true,  canDelete: true,  canAdmin: true  },
  manager:              { modules: "all",                                                                canWrite: true,  canDelete: false, canAdmin: false },
  viewer:               { modules: "all",                                                                canWrite: false, canDelete: false, canAdmin: false },
  read_only:            { modules: "all",                                                                canWrite: false, canDelete: false, canAdmin: false },
  sales:                { modules: ["leads", "quotations", "crm"],                                       canWrite: true,  canDelete: false, canAdmin: false },
  presales_engineer:    { modules: ["leads", "presales", "quotations"],                                  canWrite: true,  canDelete: false, canAdmin: false },
  project_manager:      { modules: ["projects"],                                                         canWrite: true,  canDelete: true,  canAdmin: false },
  support_engineer:     { modules: ["tickets", "knowledge"],                                             canWrite: true,  canDelete: false, canAdmin: false },
  finance_manager:      { modules: ["finance", "commerce"],                                              canWrite: true,  canDelete: false, canAdmin: false },
  hr_manager:           { modules: ["hr"],                                                               canWrite: true,  canDelete: true,  canAdmin: false },
  procurement_manager:  { modules: ["procurement", "catalog"],                                           canWrite: true,  canDelete: false, canAdmin: false },
  mrp_operator:         { modules: ["mrp", "catalog", "procurement"],                                    canWrite: true,  canDelete: false, canAdmin: false },
  compliance_officer:   { modules: ["compliance"],                                                       canWrite: true,  canDelete: false, canAdmin: false },
  marketing_manager:    { modules: ["marketing", "crm"],                                                 canWrite: true,  canDelete: false, canAdmin: false },
  developer:            { modules: ["developer"],                                                        canWrite: true,  canDelete: true,  canAdmin: true  },
  billing_admin:        { modules: [],                                                                   canWrite: true,  canDelete: false, canAdmin: false },
};

/** Does the role's capability set satisfy a requested access level? */
function satisfiesLevel(perms: RolePermissions, level: PermissionAction): boolean {
  switch (level) {
    case "read":   return true; // module access implies read
    case "write":  return perms.canWrite || perms.canDelete || perms.canAdmin;
    case "delete": return perms.canDelete || perms.canAdmin;
    case "admin":  return perms.canAdmin;
    default:       return false;
  }
}

// ---------------------------------------------------------------------------
// Module access gate for global search
// ---------------------------------------------------------------------------
// The gateway forwards the JWT `moduleRoles` claim as `x-module-roles`:
// a JSON-encoded { moduleId: role } map of per-user role overrides (see
// api-gateway auth.ts and auth-service-go UserModuleRoleRepo.GetForUser).
// P1 remediation — FAIL CLOSED: an absent/malformed header, an empty map, or
// a module that is not a key of the map is DENIED (false). Only admin/super_admin
// wildcards (JWT role or `userRole` param) and explicit "admin"/"*"/"all"
// per-module roles grant access. The gateway agent is updating callers that
// relied on the old null (fail-open) semantics.
export function hasModuleAccess(
  rolesHeader: string | undefined,
  module: string,
  userRole?: string,
): boolean {
  if (userRole && ADMIN_ROLES.includes(userRole)) return true;
  if (!rolesHeader) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(rolesHeader);
  } catch {
    console.warn("[hasModuleAccess] malformed x-module-roles header — failing closed", rolesHeader);
    return false;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    console.warn("[hasModuleAccess] unexpected x-module-roles shape — failing closed", rolesHeader);
    return false;
  }
  const map = parsed as Record<string, string>;
  const moduleRole = map[module];
  if (moduleRole === "admin" || moduleRole === "*" || moduleRole === "all") return true;
  return Object.prototype.hasOwnProperty.call(map, module);
}

/**
 * Resolve whether a role may perform an action on a module-scoped resource.
 *
 * @param action      A classic PermissionAction ("read"/"write"/"delete"/"admin")
 *                    or an action-permission key (e.g. "hr:process_payroll").
 * @param role        The effective role (per-module override takes precedence).
 * @param moduleRoles Parsed x-module-roles map (per-module role overrides).
 * @param userRole    Global JWT role — used for admin wildcard bypass.
 *
 * Unknown actions fail CLOSED (false) — except for admin/super_admin roles,
 * which bypass all checks.
 */
export function isActionAllowed(
  action: string,
  role: string | undefined,
  moduleRoles: Record<string, string> = {},
  userRole?: string,
): boolean {
  if (!role) return false;
  if (ADMIN_ROLES.includes(role) || (userRole && ADMIN_ROLES.includes(userRole))) return true;
  const perms = ROLE_PERMISSIONS[role];
  if (!perms) return false;

  // Action-level permission (e.g. "hr:process_payroll" → { module: "hr", level: "write" })
  const mapped = ACTION_PERMISSION_MAP[action];
  if (mapped) {
    const moduleRole = moduleRoles[mapped.module];
    if (moduleRole && ADMIN_ROLES.includes(moduleRole)) return true;
    if (perms.modules !== "all" && !perms.modules.includes(mapped.module)) return false;
    return satisfiesLevel(perms, mapped.level);
  }

  // Classic resource permission
  switch (action) {
    case "read":   return true; // all roles with module access can read
    case "write":  return perms.canWrite;
    case "delete": return perms.canDelete;
    case "admin":  return perms.canAdmin;
    default:       return false; // unknown action — fail closed
  }
}

// ---------------------------------------------------------------------------
// Audit denial logging — fire-and-forget POST to auth-service (Req 8.8)
// ---------------------------------------------------------------------------
async function logPermissionDenial(opts: {
  role: string;
  resource: string;
  action: string;
  tenantId: string;
  serviceName: string;
  userId?: string;
}): Promise<void> {
  try {
    await fetch(`${authServiceBaseUrl()}${AUDIT_INGEST_PATH}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...internalAuthHeaders() },
      body: JSON.stringify({
        tenantId:    opts.tenantId,
        userId:      opts.userId,
        action:      `${opts.action.toUpperCase()} ${opts.resource}`,
        resource:    opts.resource,
        outcome:     "failure",
        serviceName: opts.serviceName,
        metadata:    { role: opts.role, deniedAction: opts.action },
      }),
    });
  } catch {
    // Non-blocking — denial logging must not break the request path
  }
}

// ---------------------------------------------------------------------------
// Middleware factory
// ---------------------------------------------------------------------------
export function requirePermission(resource: string, action?: PermissionAction) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    let resourceId = resource;
    let effectiveAction: string | undefined = action;

    // Support colon-separated resource:action syntax. When the full string is
    // an ACTION_PERMISSION_MAP key it is an action-level permission and must
    // NOT be split (e.g. "hr:process_payroll" — P1 fix).
    if (!effectiveAction && resource.includes(":")) {
      if (ACTION_PERMISSION_MAP[resource]) {
        resourceId = resource;
        effectiveAction = resource;
      } else {
        const parts = resource.split(":");
        resourceId = parts[0]!;
        effectiveAction = parts[1];
      }
    }
    if (!effectiveAction) { res.status(400).json({ error: "Missing permission action" }); return; }

    const role        = req.headers["x-user-role"] as string | undefined;
    const tenantId    = req.headers["x-tenant-id"] as string | undefined;
    const userId      = req.headers["x-user-id"] as string | undefined;
    const modulesHdr  = req.headers["x-selected-modules"] as string | undefined;
    const selectedModules = modulesHdr ? modulesHdr.split(",").map(m => m.trim()) : [];

    // Parse per-user module role overrides from JWT-forwarded header
    const moduleRolesHdr = req.headers["x-module-roles"] as string | undefined;
    let moduleRoles: Record<string, string> = {};
    if (moduleRolesHdr) {
      try { moduleRoles = JSON.parse(moduleRolesHdr); } catch { /* ignore malformed */ }
    }

    // Req 8.2: tenant context is mandatory
    if (!tenantId) {
      res.status(401).json({ error: "Missing tenant context" });
      return;
    }

    const actionPerm = ACTION_PERMISSION_MAP[resourceId];
    const resourceModule = RESOURCE_MODULE_MAP[resourceId] ?? actionPerm?.module;

    // Req 8.4: reject if the resource's module is not in the tenant's selected
    // modules. An ABSENT x-selected-modules header means "all modules selected"
    // (P1) — but the per-module role gate below still applies: a non-admin whose
    // module role is missing/invalid for this resource is denied.
    if (resourceModule) {
      if (modulesHdr && !selectedModules.includes(resourceModule)) {
        res.status(403).json({ error: "Module not enabled for this tenant", module: resourceModule });
        return;
      }
      if (!hasModuleAccess(moduleRolesHdr, resourceModule, role)) {
        const serviceName = (process.env["SERVICE_NAME"] ?? "unknown-service");
        void logPermissionDenial({ role: role ?? "unknown", resource, action: effectiveAction, tenantId, serviceName, userId });
        res.status(403).json({ error: "Module role required for this resource", module: resourceModule });
        return;
      }
    }

    // Resolve effective role: per-module override takes precedence over global role
    const effectiveRole = (resourceModule && moduleRoles[resourceModule]) ? moduleRoles[resourceModule] : role;

    // Req 8.3: check role permission using effective role
    if (!effectiveRole || !isActionAllowed(effectiveAction, effectiveRole, moduleRoles, role)) {
      const serviceName = (process.env["SERVICE_NAME"] ?? "unknown-service");
      void logPermissionDenial({ role: effectiveRole ?? role ?? "unknown", resource, action: effectiveAction, tenantId, serviceName, userId });
      res.status(403).json({ error: "Insufficient permissions", resource, action: effectiveAction });
      return;
    }

    next();
  };
}
