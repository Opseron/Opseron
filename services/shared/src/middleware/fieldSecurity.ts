/**
 * Field-level security middleware — server-side enforcement (ADR-007 / P1 R10).
 *
 * Auth-service stores field security policies in `auth_field_security_policies`
 * (auth-service-go handlers/field_security.go). This middleware:
 *
 *  1. Fetches the tenant's policies (GET /field-security/policies, x-tenant-id
 *     header) with a 60s in-memory cache (per tenant+module+entity).
 *  2. Response filtering: strips 'deny'/'read-only' fields from res.json
 *     payloads, masks 'mask' fields (full/partial). Sets X-Field-Security.
 *  3. Write filtering: removes 'deny' fields from req.body, blocks writes to
 *     'read-only' fields (403 FIELD_READ_ONLY when the update contained ONLY
 *     read-only fields).
 *  4. Conditions are evaluated against the real record (evaluateFieldCondition)
 *     — a conditioned policy without a record does NOT apply.
 *
 * Availability tradeoff (documented): when the auth-service is unreachable the
 * middleware FAILS OPEN (request proceeds, warning logged, no negative caching)
 * — primary enforcement is the per-service manual filtering; field security is
 * a defense-in-depth layer. Admin/super_admin roles bypass filtering entirely.
 *
 * Opt out via env FIELD_SECURITY_ENABLED=false.
 */

import type { Request, RequestHandler, Response, NextFunction } from "express";
import { RESOURCE_MODULE_MAP } from "./requirePermission.js";
import { authServiceBaseUrl } from "../audit/constants.js";

export type FieldPermission = "deny" | "read-only" | "mask";
export type MaskMode = "full" | "partial";

/** Wire format stored by auth-service-go handlers/field_security.go. */
export interface FieldSecurityPolicy {
  id?: string;
  tenantId?: string;
  objectType: string;
  fieldName: string; // "*" applies to every field
  roles: string[];
  permission: FieldPermission;
  condition?: Record<string, unknown> | null;
  priority?: number;
  /** P1 R10: mask mode for `permission: "mask"` — "full" | "partial". */
  mask?: MaskMode;
}

export interface FieldSecurityUserContext {
  roles: string[];
  record?: Record<string, unknown> | null;
}

export interface FieldSecurityContext {
  module: string;
  entity: string;
}

// ── Masking (P1 R10) ───────────────────────────────────────────────────────────

/**
 * Mask a value. `full` replaces everything with "****". `partial` keeps the
 * last 4 non-separator characters and masks the rest, preserving token
 * structure (e.g. "1234 5678 9012 3456" → "**** **** **** 3456").
 * Non-string values are fully masked. Values of 4 or fewer characters are
 * fully masked (showing them would defeat the purpose).
 */
export function maskValue(value: unknown, mode: MaskMode = "full"): unknown {
  if (typeof value !== "string" || value.trim() === "") return "****";
  if (mode === "full") return "****";

  const tokens = value.match(/\S+/g);
  if (!tokens || tokens.length === 0) return "****";
  if (tokens.length === 1) {
    const token = tokens[0]!;
    if (token.length <= 4) return "****";
    return "*".repeat(token.length - 4) + token.slice(-4);
  }

  const separators = value.match(/\s+/g) ?? [];
  const masked = tokens.map((token, i) => {
    if (i === tokens.length - 1) {
      // The final token IS the kept "last 4" — mask only its leading part.
      if (token.length <= 4) return token;
      return "*".repeat(token.length - 4) + token.slice(-4);
    }
    return "*".repeat(Math.max(token.length, 4));
  });

  let out = masked[0]!;
  for (let i = 1; i < masked.length; i++) {
    out += (separators[i - 1] ?? " ") + masked[i]!;
  }
  return out;
}

// ── Condition evaluation ───────────────────────────────────────────────────────

function toComparable(v: unknown): number | null {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function evaluateOperator(op: string, field: string, expected: unknown, record: Record<string, unknown>): boolean {
  const actual = record[field];
  if (actual === undefined) return false;
  switch (op) {
    case "eq":
      return String(actual) === String(expected);
    case "neq":
      return String(actual) !== String(expected);
    case "in":
      return Array.isArray(expected) && expected.some(v => String(v) === String(actual));
    case "contains":
      return typeof actual === "string" && typeof expected === "string" && actual.includes(expected);
    case "lt": {
      const a = toComparable(actual);
      const e = toComparable(expected);
      return a !== null && e !== null && a < e;
    }
    case "gt": {
      const a = toComparable(actual);
      const e = toComparable(expected);
      return a !== null && e !== null && a > e;
    }
    default:
      return false;
  }
}

/**
 * Logical group evaluation (P1 R01). `op` must be one of
 * not/all/any/and/or; nested conditions live under `condition` (not) or
 * `conditions` (all/any/and/or). An invalid/missing nested operand evaluates
 * to false (fail closed — a malformed condition never broadens a policy).
 */
function evaluateLogical(op: string, condition: Record<string, unknown>, record: Record<string, unknown>): boolean {
  switch (op) {
    case "not": {
      const nested = condition["condition"];
      const list = condition["conditions"];
      const operand = (nested && typeof nested === "object")
        ? nested as Record<string, unknown>
        : (Array.isArray(list) && typeof list[0] === "object")
          ? list[0] as Record<string, unknown>
          : null;
      if (!operand) return false;
      return !evaluateFieldCondition(operand, record);
    }
    case "all":
    case "and": {
      const list = condition["conditions"];
      if (!Array.isArray(list)) return false;
      return list.every(c => !!c && typeof c === "object" && evaluateFieldCondition(c as Record<string, unknown>, record));
    }
    case "any":
    case "or": {
      const list = condition["conditions"];
      if (!Array.isArray(list)) return false;
      return list.some(c => !!c && typeof c === "object" && evaluateFieldCondition(c as Record<string, unknown>, record));
    }
    default:
      return false;
  }
}

function isLogicalOp(op: unknown): op is "not" | "all" | "any" | "and" | "or" {
  return op === "not" || op === "all" || op === "any" || op === "and" || op === "or";
}

/**
 * Evaluate a policy condition against a real record.
 *
 * Supports four wire formats:
 *   - legacy equality form:  { "status": "draft" }  — every key must match
 *   - operator form:         { "op": "in", "field": "status", "value": [...] }
 *   - logical shorthand:     { "not": {...} }, { "all": [...] }, { "any": [...] }
 *   - logical operator form: { "op": "not", "condition": {...} },
 *                            { "op": "all"|"and"|"any"|"or", "conditions": [...] }
 *
 * Logical groups nest to arbitrary depth and short-circuit. Semantics:
 *   - not:  negates the nested condition
 *   - all:  every nested condition must be true — all([]) → true (vacuous AND)
 *   - any:  at least one nested condition must be true — any([]) → false
 *   - and/or: synonyms for all/any respectively
 * Shorthand `not` applies only when its value is a plain object and `all`/`any`
 * only when their value is an array — scalar values fall through to the legacy
 * equality form, preserving backward compatibility.
 *
 * An empty condition → true (unconditional). A NON-empty condition with no
 * record → false (the policy does not apply) — this is the fix for the old
 * behavior where conditions were always evaluated against a nil record and
 * therefore always "true".
 */
export function evaluateFieldCondition(
  condition: Record<string, unknown> | null | undefined,
  record: Record<string, unknown> | null | undefined,
): boolean {
  if (!condition || Object.keys(condition).length === 0) return true;
  if (!record || typeof record !== "object") return false;

  const op = condition["op"];
  if (typeof op === "string" && isLogicalOp(op)) {
    return evaluateLogical(op, condition, record);
  }

  const not = condition["not"];
  if (not && typeof not === "object" && !Array.isArray(not)) {
    return !evaluateFieldCondition(not as Record<string, unknown>, record);
  }
  if (Array.isArray(condition["all"])) {
    return (condition["all"] as unknown[]).every(c => !!c && typeof c === "object" && evaluateFieldCondition(c as Record<string, unknown>, record));
  }
  if (Array.isArray(condition["any"])) {
    return (condition["any"] as unknown[]).some(c => !!c && typeof c === "object" && evaluateFieldCondition(c as Record<string, unknown>, record));
  }

  if (typeof op === "string" && typeof condition["field"] === "string") {
    return evaluateOperator(op, condition["field"], condition["value"], record);
  }

  return Object.entries(condition).every(([key, expected]) => {
    const actual = record[key];
    if (actual === undefined) return false;
    return String(actual) === String(expected);
  });
}

// ── Policy resolution ──────────────────────────────────────────────────────────

function userRoleMatches(roles: string[], userContextRoles: string[]): boolean {
  return roles.some(r => r === "*" || userContextRoles.includes(r));
}

function policyTargetsEntity(policy: FieldSecurityPolicy, module: string, entity: string): boolean {
  return (
    policy.objectType === entity ||
    policy.objectType === module ||
    policy.objectType === `${module}:${entity}`
  );
}

function conditionApplies(policy: FieldSecurityPolicy, record: Record<string, unknown> | null | undefined): boolean {
  return evaluateFieldCondition(policy.condition ?? null, record);
}

// ── Response filtering ─────────────────────────────────────────────────────────

export interface ApplyFieldSecurityResult {
  result: unknown;
  filtered: boolean;
}

/**
 * Pure response-filtering helper: strips 'deny'/'read-only' fields and masks
 * 'mask' fields from a payload (object or array of objects), applying only
 * policies whose roles match the user and whose condition matches the record
 * (userContext.record ?? the payload object itself).
 */
export function applyFieldSecurity(
  payload: unknown,
  policies: FieldSecurityPolicy[],
  userContext: FieldSecurityUserContext,
): ApplyFieldSecurityResult {
  const applicable = policies.filter(p => userRoleMatches(p.roles, userContext.roles));
  if (applicable.length === 0) return { result: payload, filtered: false };

  if (Array.isArray(payload)) {
    let filtered = false;
    const result = payload.map(item => {
      if (!item || typeof item !== "object") return item;
      const r = applyFieldSecurity(item, applicable, userContext);
      filtered = filtered || r.filtered;
      return r.result;
    });
    return { result, filtered };
  }

  if (!payload || typeof payload !== "object") return { result: payload, filtered: false };

  const obj = payload as Record<string, unknown>;
  const record = userContext.record ?? obj;
  const out: Record<string, unknown> = { ...obj };
  let filtered = false;

  for (const policy of applicable) {
    if (!conditionApplies(policy, record)) continue;
    const targets = policy.fieldName === "*" ? Object.keys(out) : [policy.fieldName];
    for (const field of targets) {
      if (!(field in out)) continue;
      switch (policy.permission) {
        case "deny":
        case "read-only":
          delete out[field];
          filtered = true;
          break;
        case "mask":
          out[field] = maskValue(out[field], policy.mask ?? "full");
          filtered = true;
          break;
      }
    }
  }

  return { result: out, filtered };
}

// ── Write filtering ────────────────────────────────────────────────────────────

export interface FilterWriteResult {
  body: Record<string, unknown>;
  removed: string[];
  /** A read-only field was the ONLY content of an update → caller must 403. */
  blocked: boolean;
}

/**
 * Pure write-filtering helper: strips 'deny' fields (unless admin — callers
 * bypass earlier) and 'read-only' fields from an incoming body. `blocked` is
 * true when an update (PATCH/PUT) contained ONLY read-only fields.
 */
export function filterWriteBody(
  body: unknown,
  policies: FieldSecurityPolicy[],
  userContext: FieldSecurityUserContext,
  isUpdate: boolean,
): FilterWriteResult {
  const out: Record<string, unknown> = {};
  if (body && typeof body === "object" && !Array.isArray(body)) {
    Object.assign(out, body as Record<string, unknown>);
  }
  const applicable = policies.filter(p => userRoleMatches(p.roles, userContext.roles));
  const removed: string[] = [];

  for (const policy of applicable) {
    if (!conditionApplies(policy, userContext.record)) continue;
    if (policy.permission !== "deny" && policy.permission !== "read-only") continue;
    const targets = policy.fieldName === "*" ? Object.keys(out) : [policy.fieldName];
    for (const field of targets) {
      if (!(field in out) || removed.includes(field)) continue;
      delete out[field];
      removed.push(field);
    }
  }

  return {
    body: out,
    removed,
    blocked: isUpdate && removed.length > 0 && Object.keys(out).length === 0,
  };
}

// ── Fetching + cache ───────────────────────────────────────────────────────────

export interface PolicyFetcher {
  (tenantId: string, module: string, entity: string): Promise<FieldSecurityPolicy[]>;
}

const DEFAULT_CACHE_TTL_MS = 60_000;
const policyCache = new Map<string, { policies: FieldSecurityPolicy[]; expiresAt: number }>();

/** Clear the in-memory policy cache (test isolation / admin purge). */
export function clearFieldSecurityPolicyCache(): void {
  policyCache.clear();
}

function normalizePolicy(raw: Record<string, unknown>): FieldSecurityPolicy | null {
  const permission = raw["permission"] as string;
  if (permission !== "deny" && permission !== "read-only" && permission !== "mask") return null;
  const roles = raw["roles"];
  if (!Array.isArray(roles)) return null;
  const condition = raw["condition"];
  return {
    id: typeof raw["id"] === "string" ? raw["id"] : undefined,
    tenantId: typeof raw["tenantId"] === "string" ? raw["tenantId"] : undefined,
    objectType: typeof raw["objectType"] === "string" ? raw["objectType"] : "",
    fieldName: typeof raw["fieldName"] === "string" ? raw["fieldName"] : "",
    roles: roles.filter(r => typeof r === "string") as string[],
    permission: permission as FieldPermission,
    condition: condition && typeof condition === "object" ? (condition as Record<string, unknown>) : null,
    priority: typeof raw["priority"] === "number" ? raw["priority"] : 0,
    mask: raw["mask"] === "full" || raw["mask"] === "partial" ? raw["mask"] : undefined,
  };
}

/**
 * Default policy fetcher — GET {AUTH_SERVICE_URL}/field-security/policies with
 * the x-tenant-id header (the route auth-service-go exposes). Extra query
 * params are forwarded for future server-side narrowing; client-side filtering
 * by objectType happens in the middleware. Network/HTTP errors THROW (caller
 * fails open without negative caching).
 */
export function createDefaultPolicyFetcher(authServiceUrl?: string): PolicyFetcher {
  const base = authServiceUrl ?? authServiceBaseUrl();
  return async (tenantId: string, module: string, entity: string): Promise<FieldSecurityPolicy[]> => {
    const url = `${base}/field-security/policies?module=${encodeURIComponent(module)}&entity=${encodeURIComponent(entity)}`;
    const res = await fetch(url, {
      method: "GET",
      headers: { "x-tenant-id": tenantId },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) {
      throw new Error(`field-security policy fetch failed with status ${res.status}`);
    }
    const raw = (await res.json()) as unknown;
    if (!Array.isArray(raw)) return [];
    const policies: FieldSecurityPolicy[] = [];
    for (const item of raw) {
      if (item && typeof item === "object") {
        const normalized = normalizePolicy(item as Record<string, unknown>);
        if (normalized) policies.push(normalized);
      }
    }
    return policies;
  };
}

/**
 * Cache-aware policy fetch. Errors are NOT cached (fail-open availability) and
 * never propagate to the caller — a warning is logged instead.
 */
export async function fetchPolicies(
  fetcher: PolicyFetcher,
  tenantId: string,
  module: string,
  entity: string,
): Promise<FieldSecurityPolicy[]> {
  const key = `${tenantId}|${module}|${entity}`;
  const hit = policyCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.policies;
  try {
    const policies = await fetcher(tenantId, module, entity);
    policyCache.set(key, { policies, expiresAt: Date.now() + DEFAULT_CACHE_TTL_MS });
    return policies;
  } catch (err) {
    console.warn(`[fieldSecurity] policy fetch error — failing open: ${(err as Error).message}`);
    return [];
  }
}

// ── Context derivation ─────────────────────────────────────────────────────────

/**
 * Derive {module, entity} from the request path: "/api/leads/123" → entity
 * "leads"; "/employees/9" → entity "employees". Module falls back to the
 * entity name when RESOURCE_MODULE_MAP has no entry.
 */
export function deriveFieldSecurityContext(req: Request): FieldSecurityContext | null {
  const segments = req.path.split("/").filter(Boolean);
  if (segments.length === 0) return null;
  const entity = segments[0] === "api" ? segments[1] ?? "" : segments[0]!;
  if (!entity) return null;
  const module = RESOURCE_MODULE_MAP[entity] ?? entity;
  return { module, entity };
}

// ── Middleware ─────────────────────────────────────────────────────────────────

export interface FieldSecurityMiddlewareOptions {
  fetcher?: PolicyFetcher;
  /** Defaults to FIELD_SECURITY_ENABLED !== "false" (enabled unless opted out). */
  enabled?: boolean;
  /** Override context derivation per request. */
  context?: (req: Request) => FieldSecurityContext | null;
}

/**
 * Express middleware enforcing field-level security for a module+entity.
 * Mount AFTER body parsers (needs req.body) and AFTER tenant context
 * middleware. Admin/super_admin roles bypass everything.
 */
export function fieldSecurityMiddleware(opts: FieldSecurityMiddlewareOptions = {}): RequestHandler {
  const enabled = opts.enabled ?? process.env["FIELD_SECURITY_ENABLED"] !== "false";
  const fetcher = opts.fetcher ?? createDefaultPolicyFetcher();
  const derive = opts.context ?? deriveFieldSecurityContext;

  return (req: Request, res: Response, next: NextFunction): void => {
    if (!enabled) return next();
    const userRole = req.headers["x-user-role"] as string | undefined;
    if (userRole === "admin" || userRole === "super_admin") return next();
    const tenantId = req.headers["x-tenant-id"] as string | undefined;
    if (!tenantId) return next();
    const ctx = derive(req);
    if (!ctx) return next();

    const roles = userRole ? [userRole] : [];
    const method = (req.method ?? "GET").toUpperCase();
    const isWrite = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";

    void (async () => {
      try {
        const policies = (await fetchPolicies(fetcher, tenantId, ctx.module, ctx.entity))
          .filter(p => policyTargetsEntity(p, ctx.module, ctx.entity));

        if (isWrite) {
          if (req.body && typeof req.body === "object") {
            const applicable = policies.filter(p => userRoleMatches(p.roles, roles));
            if (applicable.length > 0) {
              const { body: filteredBody, removed, blocked } = filterWriteBody(
                req.body, applicable, { roles }, method === "PATCH" || method === "PUT",
              );
              req.body = filteredBody;
              if (removed.length > 0) res.setHeader("X-Field-Security", "filtered");
              if (blocked) {
                res.status(403).json({ error: "Field is read-only", code: "FIELD_READ_ONLY" });
                return;
              }
            }
          }
          next();
          return;
        }

        if (policies.length === 0) { next(); return; }

        const origJson = res.json.bind(res);
        res.json = function (this: Response, data: unknown): Response {
          const { result, filtered } = applyFieldSecurity(data, policies, { roles });
          if (filtered) res.setHeader("X-Field-Security", "filtered");
          return origJson(result);
        };
        next();
      } catch (err) {
        console.warn(`[fieldSecurity] middleware error — failing open: ${(err as Error).message}`);
        next();
      }
    })();
  };
}
