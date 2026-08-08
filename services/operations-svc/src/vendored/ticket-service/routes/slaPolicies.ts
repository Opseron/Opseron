import { Router, Request, Response } from "express";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import { ticketSlaPoliciesTable, insertSlaPolicySchema } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;

router.get("/", async (req: Request, res: Response) => {
  try {
    const policies = await db.query.ticketSlaPoliciesTable.findMany({
      where: eq(ticketSlaPoliciesTable.tenantId, tid(req)),
    });
    res.json(policies);
  } catch {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

router.post("/", async (req: Request, res: Response) => {
  try {
    const parsed = insertSlaPolicySchema.safeParse(req.body);
    if (!parsed.success) {
      errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten());
      return;
    }
    const [policy] = await db.insert(ticketSlaPoliciesTable).values({ ...parsed.data, tenantId: tid(req) }).returning();
    res.status(201).json(policy);
  } catch {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// PUT / — bulk update all SLA policies
router.put("/", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const { policies } = req.body as { policies: Array<{ id: string; lowResponseHours?: number; mediumResponseHours?: number; highResponseHours?: number; criticalResponseHours?: number; isActive?: boolean }> };
    if (!Array.isArray(policies)) {
      errorResponse(res, 400, "VALIDATION_ERROR", "policies must be an array");
      return;
    }
    const updated: unknown[] = [];
    for (const policy of policies) {
      const [existing] = await db.select().from(ticketSlaPoliciesTable)
        .where(and(eq(ticketSlaPoliciesTable.id, policy.id), eq(ticketSlaPoliciesTable.tenantId, tenantId)));
      if (!existing) continue;
      const [row] = await db.update(ticketSlaPoliciesTable)
        .set({
          lowResponseHours: policy.lowResponseHours ?? existing.lowResponseHours,
          mediumResponseHours: policy.mediumResponseHours ?? existing.mediumResponseHours,
          highResponseHours: policy.highResponseHours ?? existing.highResponseHours,
          criticalResponseHours: policy.criticalResponseHours ?? existing.criticalResponseHours,
          isActive: policy.isActive ?? existing.isActive,
        })
        .where(eq(ticketSlaPoliciesTable.id, policy.id))
        .returning();
      if (row) updated.push(row);
    }
    res.json({ policies: updated });
  } catch {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

router.patch("/:id", async (req: Request, res: Response) => {
  try {
    const existing = await db.query.ticketSlaPoliciesTable.findFirst({
      where: and(eq(ticketSlaPoliciesTable.id, req.params["id"] as string), eq(ticketSlaPoliciesTable.tenantId, tid(req))),
    });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "SLA policy not found"); return; }
    const { name, isActive, lowResponseHours, mediumResponseHours, highResponseHours, criticalResponseHours, lowResolutionHours, mediumResolutionHours, highResolutionHours, criticalResolutionHours } = req.body as Partial<{
      name: string; isActive: boolean; lowResponseHours: number; mediumResponseHours: number; highResponseHours: number; criticalResponseHours: number;
      lowResolutionHours: number; mediumResolutionHours: number; highResolutionHours: number; criticalResolutionHours: number;
    }>;
    const [updated] = await db.update(ticketSlaPoliciesTable)
      .set({ ...(name !== undefined && { name }), ...(isActive !== undefined && { isActive }), ...(lowResponseHours !== undefined && { lowResponseHours }), ...(mediumResponseHours !== undefined && { mediumResponseHours }), ...(highResponseHours !== undefined && { highResponseHours }), ...(criticalResponseHours !== undefined && { criticalResponseHours }), ...(lowResolutionHours !== undefined && { lowResolutionHours }), ...(mediumResolutionHours !== undefined && { mediumResolutionHours }), ...(highResolutionHours !== undefined && { highResolutionHours }), ...(criticalResolutionHours !== undefined && { criticalResolutionHours }), updatedAt: new Date() })
      .where(and(eq(ticketSlaPoliciesTable.id, req.params["id"] as string), eq(ticketSlaPoliciesTable.tenantId, tid(req))))
      .returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "SLA policy not found"); return; }
    res.json(updated);
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const existing = await db.query.ticketSlaPoliciesTable.findFirst({
      where: and(eq(ticketSlaPoliciesTable.id, req.params["id"] as string), eq(ticketSlaPoliciesTable.tenantId, tid(req))),
    });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "SLA policy not found"); return; }
    await db.delete(ticketSlaPoliciesTable).where(and(eq(ticketSlaPoliciesTable.id, req.params["id"] as string), eq(ticketSlaPoliciesTable.tenantId, tid(req))));
    void emitAuditEvent(tid(req), uid(req), "DELETE", "sla_policy", existing.id, "ticket-service", "success", { name: existing.name });
    res.status(204).send();
  } catch (_e) { const _msg = _e instanceof Error ? _e.message : String(_e); console.error("[ticket-service] ERROR:", _msg); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

export default router;
