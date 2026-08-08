import { Router, Request, Response } from "express";
import { z } from "zod";
import { and, count, desc, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "../db.js";
import {
  mrpNcrsTable,
  mrpCapaTable,
  mrpInspectionPlansTable,
  mrpQualityInspectionsTable,
} from "../schema/index.js";
import type { MrpNcr, MrpCapa } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

export const ncrRouter = Router();
export const capaRouter = Router();
export const inspectionPlansRouter = Router();

// ─── Shared helpers ───────────────────────────────────────────────────────────

const NCR_SEVERITIES = ["low", "medium", "high", "critical"] as const;
const NCR_STATUSES = ["open", "investigating", "approved", "rejected", "closed"] as const;
const CAPA_STATUSES = ["open", "in_progress", "implemented", "verified", "closed"] as const;
const QUALITY_STAGES = ["incoming", "in_process", "final", "random"] as const;

type NcrStatus = (typeof NCR_STATUSES)[number];
type CapaStatus = (typeof CAPA_STATUSES)[number];

const ncrSeverityEnum = z.enum(NCR_SEVERITIES);
const ncrStatusEnum = z.enum(NCR_STATUSES);
const capaStatusEnum = z.enum(CAPA_STATUSES);
const qualityStageEnum = z.enum(QUALITY_STAGES);

const statusTransitionSchema = z.object({
  status: z.string().min(1),
});

function tenantOf(req: Request): string | null {
  const v = req.headers["x-tenant-id"];
  return typeof v === "string" && v.length > 0 ? v : null;
}

function userOf(req: Request): string | null {
  const v = req.headers["x-user-id"];
  return typeof v === "string" && v.length > 0 ? v : null;
}

/** Parse + clamp ?page&limit query params (page ≥ 1, 1 ≤ limit ≤ 200). */
function pagination(req: Request): { page: number; limit: number; offset: number } {
  const page = Math.max(1, Number.parseInt(String(req.query["page"] ?? "1"), 10) || 1);
  const limit = Math.min(200, Math.max(1, Number.parseInt(String(req.query["limit"] ?? "50"), 10) || 50));
  return { page, limit, offset: (page - 1) * limit };
}

function isUniqueViolation(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  if (!("code" in err)) return false;
  return err.code === "23505";
}

/** Local-date stamp for the number sequence, e.g. 20260212. */
function dayStamp(): { stamp: string; dayStart: Date; dayEnd: Date } {
  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayEnd = new Date(dayStart.getTime() + 86_400_000);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return { stamp: `${y}${m}${d}`, dayStart, dayEnd };
}

type NcrCreateInput = Omit<typeof mrpNcrsTable.$inferInsert, "ncrNumber">;
type CapaCreateInput = Omit<typeof mrpCapaTable.$inferInsert, "capaNumber">;

/**
 * Insert an NCR with a sequential per-tenant/day number (`NCR-YYYYMMDD-XXXX`).
 * A transaction-scoped advisory lock keyed on (tenant, day) serializes the
 * count, and the (tenant_id, ncr_number) unique index backs uniqueness — on the
 * remote chance of a 23505 collision the insert is retried once.
 */
async function insertNcr(values: NcrCreateInput): Promise<MrpNcr> {
  const { stamp, dayStart, dayEnd } = dayStamp();
  const attempt = async (): Promise<MrpNcr> => {
    const rows = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`NCR:${values.tenantId}:${stamp}`}))`);
      return tx
        .select({ total: count() })
        .from(mrpNcrsTable)
        .where(
          and(
            eq(mrpNcrsTable.tenantId, values.tenantId),
            gte(mrpNcrsTable.createdAt, dayStart),
            lt(mrpNcrsTable.createdAt, dayEnd),
          ),
        );
    });
    const ncrNumber = `NCR-${stamp}-${String(Number(rows[0]?.total ?? 0) + 1).padStart(4, "0")}`;
    const [inserted] = await db
      .insert(mrpNcrsTable)
      .values({ ...values, ncrNumber })
      .returning();
    return inserted;
  };
  try {
    return await attempt();
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    return await attempt();
  }
}

/** Same scheme for CAPA numbers (`CAPA-YYYYMMDD-XXXX`). */
async function insertCapa(values: CapaCreateInput): Promise<MrpCapa> {
  const { stamp, dayStart, dayEnd } = dayStamp();
  const attempt = async (): Promise<MrpCapa> => {
    const rows = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`CAPA:${values.tenantId}:${stamp}`}))`);
      return tx
        .select({ total: count() })
        .from(mrpCapaTable)
        .where(
          and(
            eq(mrpCapaTable.tenantId, values.tenantId),
            gte(mrpCapaTable.createdAt, dayStart),
            lt(mrpCapaTable.createdAt, dayEnd),
          ),
        );
    });
    const capaNumber = `CAPA-${stamp}-${String(Number(rows[0]?.total ?? 0) + 1).padStart(4, "0")}`;
    const [inserted] = await db
      .insert(mrpCapaTable)
      .values({ ...values, capaNumber })
      .returning();
    return inserted;
  };
  try {
    return await attempt();
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    return await attempt();
  }
}

// ─── NCR status machine ───────────────────────────────────────────────────────
// open → investigating → approved|rejected → closed (closed only from a
// decision; rejected may close). Same-status transitions are treated as no-ops.
const NCR_TRANSITIONS: Record<NcrStatus, readonly NcrStatus[]> = {
  open: ["investigating"],
  investigating: ["approved", "rejected"],
  approved: ["closed"],
  rejected: ["closed"],
  closed: [],
};

function assertNcrTransition(from: NcrStatus, to: NcrStatus): { ok: boolean; allowed: readonly NcrStatus[] } {
  if (from === to) return { ok: true, allowed: NCR_TRANSITIONS[from] };
  const allowed = NCR_TRANSITIONS[from];
  return { ok: allowed.includes(to), allowed };
}

// ─── NCR endpoints ────────────────────────────────────────────────────────────

const createNcrSchema = z.object({
  productSkuId: z.string().uuid(),
  source: z.string().min(1).max(100).optional(),
  sourceId: z.string().uuid().nullable().optional(),
  description: z.string().min(1).max(2000),
  severity: ncrSeverityEnum.optional(),
  rootCause: z.string().max(4000).nullable().optional(),
  disposition: z.string().max(4000).nullable().optional(),
  actionRequired: z.string().max(4000).nullable().optional(),
});

const patchNcrSchema = z.object({
  rootCause: z.string().max(4000).nullable().optional(),
  disposition: z.string().max(4000).nullable().optional(),
  actionRequired: z.string().max(4000).nullable().optional(),
  severity: ncrSeverityEnum.optional(),
  status: ncrStatusEnum.optional(),
});

// GET /ncrs
ncrRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = tenantOf(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const status = req.query["status"] as string | undefined;
  const severity = req.query["severity"] as string | undefined;
  const source = req.query["source"] as string | undefined;
  const productSkuId = req.query["productSkuId"] as string | undefined;

  if (status !== undefined && !ncrStatusEnum.safeParse(status).success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "Invalid status filter", { status });
  }
  if (severity !== undefined && !ncrSeverityEnum.safeParse(severity).success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "Invalid severity filter", { severity });
  }

  const conditions = [eq(mrpNcrsTable.tenantId, tenantId)];
  if (status !== undefined) conditions.push(eq(mrpNcrsTable.status, status as NcrStatus));
  if (severity !== undefined) conditions.push(eq(mrpNcrsTable.severity, severity as (typeof NCR_SEVERITIES)[number]));
  if (source !== undefined) conditions.push(eq(mrpNcrsTable.source, source));
  if (productSkuId !== undefined) conditions.push(eq(mrpNcrsTable.productSkuId, productSkuId));

  const { page, limit, offset } = pagination(req);
  const [totalRow] = await db
    .select({ total: count() })
    .from(mrpNcrsTable)
    .where(and(...conditions));
  const total = Number(totalRow?.total ?? 0);
  const rows = await db
    .select()
    .from(mrpNcrsTable)
    .where(and(...conditions))
    .orderBy(desc(mrpNcrsTable.createdAt))
    .limit(limit)
    .offset(offset);

  return res.json({ data: rows, total, page, limit, totalPages: Math.ceil(total / limit) });
});

// POST /ncrs
ncrRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = tenantOf(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const userId = userOf(req);
  if (!userId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-user-id header");

  const parsed = createNcrSchema.safeParse(req.body);
  if (!parsed.success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  }

  const values: NcrCreateInput = {
    tenantId,
    productSkuId: parsed.data.productSkuId,
    source: parsed.data.source ?? "inspection",
    sourceId: parsed.data.sourceId ?? null,
    description: parsed.data.description,
    severity: parsed.data.severity ?? "medium",
    rootCause: parsed.data.rootCause ?? null,
    disposition: parsed.data.disposition ?? null,
    actionRequired: parsed.data.actionRequired ?? null,
    createdById: userId,
  };

  const ncr = await insertNcr(values);
  void emitAuditEvent(tenantId, userId, "CREATE", "ncr", ncr.id, "mrp-service", "success", {
    ncrNumber: ncr.ncrNumber,
    productSkuId: ncr.productSkuId,
    severity: ncr.severity,
  });
  return res.status(201).json(ncr);
});

// GET /ncrs/:id — detail with linked CAPA records
ncrRouter.get("/:id", async (req: Request, res: Response) => {
  const tenantId = tenantOf(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [ncr] = await db
    .select()
    .from(mrpNcrsTable)
    .where(and(eq(mrpNcrsTable.id, req.params["id"] as string), eq(mrpNcrsTable.tenantId, tenantId)));

  if (!ncr) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const capas = await db
    .select()
    .from(mrpCapaTable)
    .where(eq(mrpCapaTable.ncrId, ncr.id))
    .orderBy(desc(mrpCapaTable.createdAt));

  return res.json({ ...ncr, capas });
});

// PATCH /ncrs/:id
ncrRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = tenantOf(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = patchNcrSchema.safeParse(req.body);
  if (!parsed.success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  }

  const [existing] = await db
    .select()
    .from(mrpNcrsTable)
    .where(and(eq(mrpNcrsTable.id, req.params["id"] as string), eq(mrpNcrsTable.tenantId, tenantId)));

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  if (parsed.data.status !== undefined) {
    const check = assertNcrTransition(existing.status, parsed.data.status);
    if (!check.ok) {
      return errorResponse(res, 409, "INVALID_TRANSITION", `Cannot transition NCR from ${existing.status} to ${parsed.data.status}`, {
        from: existing.status,
        to: parsed.data.status,
        allowed: [...check.allowed],
      });
    }
  }

  const updateData: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.rootCause !== undefined) updateData["rootCause"] = parsed.data.rootCause;
  if (parsed.data.disposition !== undefined) updateData["disposition"] = parsed.data.disposition;
  if (parsed.data.actionRequired !== undefined) updateData["actionRequired"] = parsed.data.actionRequired;
  if (parsed.data.severity !== undefined) updateData["severity"] = parsed.data.severity;
  if (parsed.data.status !== undefined) updateData["status"] = parsed.data.status;

  const [updated] = await db
    .update(mrpNcrsTable)
    .set(updateData)
    .where(and(eq(mrpNcrsTable.id, req.params["id"] as string), eq(mrpNcrsTable.tenantId, tenantId)))
    .returning();

  void emitAuditEvent(tenantId, userOf(req), "UPDATE", "ncr", updated.id, "mrp-service", "success", {
    fromStatus: existing.status,
    toStatus: updated.status,
  });
  return res.json(updated);
});

// POST /ncrs/:id/status — explicit status transitions
ncrRouter.post("/:id/status", async (req: Request, res: Response) => {
  const tenantId = tenantOf(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = statusTransitionSchema.safeParse(req.body);
  if (!parsed.success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  }
  const to = ncrStatusEnum.safeParse(parsed.data.status);
  if (!to.success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", `Invalid NCR status: ${parsed.data.status}`);
  }

  const [existing] = await db
    .select()
    .from(mrpNcrsTable)
    .where(and(eq(mrpNcrsTable.id, req.params["id"] as string), eq(mrpNcrsTable.tenantId, tenantId)));

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const check = assertNcrTransition(existing.status, to.data);
  if (!check.ok) {
    return errorResponse(res, 409, "INVALID_TRANSITION", `Cannot transition NCR from ${existing.status} to ${to.data}`, {
      from: existing.status,
      to: to.data,
      allowed: [...check.allowed],
    });
  }

  const [updated] = await db
    .update(mrpNcrsTable)
    .set({ status: to.data, updatedAt: new Date() })
    .where(and(eq(mrpNcrsTable.id, req.params["id"] as string), eq(mrpNcrsTable.tenantId, tenantId)))
    .returning();

  void emitAuditEvent(tenantId, userOf(req), "STATUS_CHANGE", "ncr", updated.id, "mrp-service", "success", {
    from: existing.status,
    to: updated.status,
  });
  return res.json(updated);
});

// DELETE /ncrs/:id — hard delete (no soft-delete column); only while status=open
ncrRouter.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = tenantOf(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [existing] = await db
    .select()
    .from(mrpNcrsTable)
    .where(and(eq(mrpNcrsTable.id, req.params["id"] as string), eq(mrpNcrsTable.tenantId, tenantId)));

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (existing.status !== "open") {
    return errorResponse(res, 409, "CONFLICT", "NCR can only be deleted while in open status", { status: existing.status });
  }

  await db
    .delete(mrpNcrsTable)
    .where(and(eq(mrpNcrsTable.id, req.params["id"] as string), eq(mrpNcrsTable.tenantId, tenantId)));

  void emitAuditEvent(tenantId, userOf(req), "DELETE", "ncr", existing.id, "mrp-service", "success", {
    ncrNumber: existing.ncrNumber,
  });
  return res.status(204).send();
});

// ─── CAPA status machine ──────────────────────────────────────────────────────
// open → in_progress → implemented → verified → closed. Verified records the
// verifier (x-user-id) and verified_at timestamp.
const CAPA_TRANSITIONS: Record<CapaStatus, readonly CapaStatus[]> = {
  open: ["in_progress"],
  in_progress: ["implemented"],
  implemented: ["verified"],
  verified: ["closed"],
  closed: [],
};

function assertCapaTransition(from: CapaStatus, to: CapaStatus): { ok: boolean; allowed: readonly CapaStatus[] } {
  if (from === to) return { ok: true, allowed: CAPA_TRANSITIONS[from] };
  const allowed = CAPA_TRANSITIONS[from];
  return { ok: allowed.includes(to), allowed };
}

// ─── CAPA endpoints ───────────────────────────────────────────────────────────

const createCapaSchema = z.object({
  ncrId: z.string().uuid().nullable().optional(),
  title: z.string().min(1).max(500),
  category: z.string().min(1).max(100).optional(),
  rootCause: z.string().max(4000).nullable().optional(),
  correctiveAction: z.string().max(4000).nullable().optional(),
  preventiveAction: z.string().max(4000).nullable().optional(),
  responsibleById: z.string().uuid().nullable().optional(),
  dueDate: z.string().datetime().nullable().optional(),
});

const patchCapaSchema = z.object({
  rootCause: z.string().max(4000).nullable().optional(),
  correctiveAction: z.string().max(4000).nullable().optional(),
  preventiveAction: z.string().max(4000).nullable().optional(),
  responsibleById: z.string().uuid().nullable().optional(),
  dueDate: z.string().datetime().nullable().optional(),
});

// GET /capa
capaRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = tenantOf(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const status = req.query["status"] as string | undefined;
  const category = req.query["category"] as string | undefined;
  const ncrId = req.query["ncrId"] as string | undefined;

  if (status !== undefined && !capaStatusEnum.safeParse(status).success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "Invalid status filter", { status });
  }

  const conditions = [eq(mrpCapaTable.tenantId, tenantId)];
  if (status !== undefined) conditions.push(eq(mrpCapaTable.status, status as CapaStatus));
  if (category !== undefined) conditions.push(eq(mrpCapaTable.category, category));
  if (ncrId !== undefined) conditions.push(eq(mrpCapaTable.ncrId, ncrId));

  const { page, limit, offset } = pagination(req);
  const [totalRow] = await db
    .select({ total: count() })
    .from(mrpCapaTable)
    .where(and(...conditions));
  const total = Number(totalRow?.total ?? 0);
  const rows = await db
    .select()
    .from(mrpCapaTable)
    .where(and(...conditions))
    .orderBy(desc(mrpCapaTable.createdAt))
    .limit(limit)
    .offset(offset);

  return res.json({ data: rows, total, page, limit, totalPages: Math.ceil(total / limit) });
});

// POST /capa
capaRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = tenantOf(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const userId = userOf(req);
  if (!userId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-user-id header");

  const parsed = createCapaSchema.safeParse(req.body);
  if (!parsed.success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  }

  if (parsed.data.ncrId) {
    const [ncr] = await db
      .select()
      .from(mrpNcrsTable)
      .where(and(eq(mrpNcrsTable.id, parsed.data.ncrId), eq(mrpNcrsTable.tenantId, tenantId)));
    if (!ncr) return errorResponse(res, 422, "VALIDATION_ERROR", "ncrId does not reference an existing NCR in this tenant");
  }

  const values: CapaCreateInput = {
    tenantId,
    ncrId: parsed.data.ncrId ?? null,
    title: parsed.data.title,
    category: parsed.data.category ?? "corrective",
    rootCause: parsed.data.rootCause ?? null,
    correctiveAction: parsed.data.correctiveAction ?? null,
    preventiveAction: parsed.data.preventiveAction ?? null,
    responsibleById: parsed.data.responsibleById ?? null,
    dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null,
    createdById: userId,
  };

  const capa = await insertCapa(values);
  void emitAuditEvent(tenantId, userId, "CREATE", "capa", capa.id, "mrp-service", "success", {
    capaNumber: capa.capaNumber,
    ncrId: capa.ncrId,
  });
  return res.status(201).json(capa);
});

// GET /capa/:id
capaRouter.get("/:id", async (req: Request, res: Response) => {
  const tenantId = tenantOf(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [capa] = await db
    .select()
    .from(mrpCapaTable)
    .where(and(eq(mrpCapaTable.id, req.params["id"] as string), eq(mrpCapaTable.tenantId, tenantId)));

  if (!capa) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(capa);
});

// PATCH /capa/:id
capaRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = tenantOf(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = patchCapaSchema.safeParse(req.body);
  if (!parsed.success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  }

  const [existing] = await db
    .select()
    .from(mrpCapaTable)
    .where(and(eq(mrpCapaTable.id, req.params["id"] as string), eq(mrpCapaTable.tenantId, tenantId)));

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const updateData: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.rootCause !== undefined) updateData["rootCause"] = parsed.data.rootCause;
  if (parsed.data.correctiveAction !== undefined) updateData["correctiveAction"] = parsed.data.correctiveAction;
  if (parsed.data.preventiveAction !== undefined) updateData["preventiveAction"] = parsed.data.preventiveAction;
  if (parsed.data.responsibleById !== undefined) updateData["responsibleById"] = parsed.data.responsibleById;
  if (parsed.data.dueDate !== undefined) updateData["dueDate"] = parsed.data.dueDate ? new Date(parsed.data.dueDate) : null;

  const [updated] = await db
    .update(mrpCapaTable)
    .set(updateData)
    .where(and(eq(mrpCapaTable.id, req.params["id"] as string), eq(mrpCapaTable.tenantId, tenantId)))
    .returning();

  void emitAuditEvent(tenantId, userOf(req), "UPDATE", "capa", updated.id, "mrp-service", "success");
  return res.json(updated);
});

// POST /capa/:id/status — explicit status transitions
capaRouter.post("/:id/status", async (req: Request, res: Response) => {
  const tenantId = tenantOf(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = statusTransitionSchema.safeParse(req.body);
  if (!parsed.success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  }
  const to = capaStatusEnum.safeParse(parsed.data.status);
  if (!to.success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", `Invalid CAPA status: ${parsed.data.status}`);
  }

  const [existing] = await db
    .select()
    .from(mrpCapaTable)
    .where(and(eq(mrpCapaTable.id, req.params["id"] as string), eq(mrpCapaTable.tenantId, tenantId)));

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const check = assertCapaTransition(existing.status, to.data);
  if (!check.ok) {
    return errorResponse(res, 409, "INVALID_TRANSITION", `Cannot transition CAPA from ${existing.status} to ${to.data}`, {
      from: existing.status,
      to: to.data,
      allowed: [...check.allowed],
    });
  }

  const updateData: Record<string, unknown> = { status: to.data, updatedAt: new Date() };
  if (to.data === "verified") {
    updateData["verifiedById"] = userOf(req);
    updateData["verifiedAt"] = new Date();
  }

  const [updated] = await db
    .update(mrpCapaTable)
    .set(updateData)
    .where(and(eq(mrpCapaTable.id, req.params["id"] as string), eq(mrpCapaTable.tenantId, tenantId)))
    .returning();

  void emitAuditEvent(tenantId, userOf(req), "STATUS_CHANGE", "capa", updated.id, "mrp-service", "success", {
    from: existing.status,
    to: updated.status,
  });
  return res.json(updated);
});

// ─── Inspection plans endpoints ───────────────────────────────────────────────

const createPlanSchema = z.object({
  productSkuId: z.string().uuid(),
  name: z.string().min(1).max(300),
  stage: qualityStageEnum.optional(),
  sampleSize: z.number().int().positive().max(10000).optional(),
  acceptanceCriteria: z.string().max(4000).nullable().optional(),
  isActive: z.boolean().optional(),
});

const patchPlanSchema = z.object({
  productSkuId: z.string().uuid().optional(),
  name: z.string().min(1).max(300).optional(),
  stage: qualityStageEnum.optional(),
  sampleSize: z.number().int().positive().max(10000).optional(),
  acceptanceCriteria: z.string().max(4000).nullable().optional(),
  isActive: z.boolean().optional(),
});

// GET /inspection-plans
inspectionPlansRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = tenantOf(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const productSkuId = req.query["productSkuId"] as string | undefined;
  const stage = req.query["stage"] as string | undefined;
  const isActive = req.query["isActive"] as string | undefined;

  if (stage !== undefined && !qualityStageEnum.safeParse(stage).success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "Invalid stage filter", { stage });
  }

  const conditions = [eq(mrpInspectionPlansTable.tenantId, tenantId)];
  if (productSkuId !== undefined) conditions.push(eq(mrpInspectionPlansTable.productSkuId, productSkuId));
  if (stage !== undefined) conditions.push(eq(mrpInspectionPlansTable.stage, stage as (typeof QUALITY_STAGES)[number]));
  if (isActive !== undefined) {
    const parsedActive = z.enum(["true", "false"]).safeParse(isActive);
    if (!parsedActive.success) {
      return errorResponse(res, 400, "VALIDATION_ERROR", "isActive filter must be 'true' or 'false'", { isActive });
    }
    conditions.push(eq(mrpInspectionPlansTable.isActive, parsedActive.data === "true"));
  }

  const rows = await db
    .select()
    .from(mrpInspectionPlansTable)
    .where(and(...conditions))
    .orderBy(desc(mrpInspectionPlansTable.createdAt));

  return res.json({ data: rows });
});

// POST /inspection-plans
inspectionPlansRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = tenantOf(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createPlanSchema.safeParse(req.body);
  if (!parsed.success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  }

  const [plan] = await db
    .insert(mrpInspectionPlansTable)
    .values({
      tenantId,
      productSkuId: parsed.data.productSkuId,
      name: parsed.data.name,
      stage: parsed.data.stage ?? "incoming",
      sampleSize: parsed.data.sampleSize ?? 5,
      acceptanceCriteria: parsed.data.acceptanceCriteria ?? null,
      isActive: parsed.data.isActive ?? true,
    })
    .returning();

  void emitAuditEvent(tenantId, userOf(req), "CREATE", "inspection_plan", plan.id, "mrp-service", "success", {
    productSkuId: plan.productSkuId,
    stage: plan.stage,
  });
  return res.status(201).json(plan);
});

// PATCH /inspection-plans/:id
inspectionPlansRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = tenantOf(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = patchPlanSchema.safeParse(req.body);
  if (!parsed.success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  }

  const [existing] = await db
    .select()
    .from(mrpInspectionPlansTable)
    .where(and(eq(mrpInspectionPlansTable.id, req.params["id"] as string), eq(mrpInspectionPlansTable.tenantId, tenantId)));

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const updateData: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.productSkuId !== undefined) updateData["productSkuId"] = parsed.data.productSkuId;
  if (parsed.data.name !== undefined) updateData["name"] = parsed.data.name;
  if (parsed.data.stage !== undefined) updateData["stage"] = parsed.data.stage;
  if (parsed.data.sampleSize !== undefined) updateData["sampleSize"] = parsed.data.sampleSize;
  if (parsed.data.acceptanceCriteria !== undefined) updateData["acceptanceCriteria"] = parsed.data.acceptanceCriteria;
  if (parsed.data.isActive !== undefined) updateData["isActive"] = parsed.data.isActive;

  const [updated] = await db
    .update(mrpInspectionPlansTable)
    .set(updateData)
    .where(and(eq(mrpInspectionPlansTable.id, req.params["id"] as string), eq(mrpInspectionPlansTable.tenantId, tenantId)))
    .returning();

  void emitAuditEvent(tenantId, userOf(req), "UPDATE", "inspection_plan", updated.id, "mrp-service", "success");
  return res.json(updated);
});

// DELETE /inspection-plans/:id — hard delete only when no inspection references it
inspectionPlansRouter.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = tenantOf(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [existing] = await db
    .select()
    .from(mrpInspectionPlansTable)
    .where(and(eq(mrpInspectionPlansTable.id, req.params["id"] as string), eq(mrpInspectionPlansTable.tenantId, tenantId)));

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const [refRow] = await db
    .select({ total: count() })
    .from(mrpQualityInspectionsTable)
    .where(
      and(
        eq(mrpQualityInspectionsTable.inspectionPlanId, existing.id),
        eq(mrpQualityInspectionsTable.tenantId, tenantId),
      ),
    );

  if (Number(refRow?.total ?? 0) > 0) {
    return errorResponse(res, 409, "CONFLICT", "Inspection plan is referenced by quality inspections", {
      referencedInspections: Number(refRow?.total ?? 0),
    });
  }

  await db
    .delete(mrpInspectionPlansTable)
    .where(and(eq(mrpInspectionPlansTable.id, req.params["id"] as string), eq(mrpInspectionPlansTable.tenantId, tenantId)));

  void emitAuditEvent(tenantId, userOf(req), "DELETE", "inspection_plan", existing.id, "mrp-service", "success", {
    productSkuId: existing.productSkuId,
  });
  return res.status(204).send();
});
