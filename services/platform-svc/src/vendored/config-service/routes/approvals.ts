import { Router, type Request, type Response } from "express";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db.js";
import { configApprovalChainsTable } from "../schema/index.js";

export const approvalsRouter = Router();

/* ── Zod schemas ── */
const approvalChainStepSchema = z.object({
  stepName: z.string().optional(),
  approverId: z.string().uuid().optional(),
  approverRole: z.string().optional(),
  order: z.number().int().optional(),
  action: z.string().optional(),
  required: z.boolean().optional(),
}).passthrough();

const createChainSchema = z.object({
  name: z.string().min(1),
  entityType: z.string().min(1),
  steps: z.array(approvalChainStepSchema).optional(),
});

const updateChainSchema = z.object({
  name: z.string().optional(),
  isActive: z.boolean().optional(),
  steps: z.array(approvalChainStepSchema).optional(),
});

function requireTenant(req: Request, res: Response): string | null {
  const raw = req.headers["x-tenant-id"];
  const tenantId = typeof raw === "string" ? raw.trim() : "";
  if (!tenantId) {
    res.status(400).json({ error: "Missing x-tenant-id header" });
    return null;
  }
  return tenantId;
}

approvalsRouter.get("/chains", async (req: Request, res: Response) => {
  try {
    const tenantId = requireTenant(req, res);
    if (!tenantId) return;
    const rows = await db.query.configApprovalChainsTable.findMany({
      where: eq(configApprovalChainsTable.tenantId, tenantId),
    });
    res.json(rows);
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

approvalsRouter.post("/chains", async (req: Request, res: Response) => {
  try {
    const tenantId = requireTenant(req, res);
    if (!tenantId) return;
    const parsed = createChainSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() }); return; }
    const { name, entityType, steps } = parsed.data;
    const [row] = await db.insert(configApprovalChainsTable)
      .values({ tenantId, name, entityType, steps: steps ?? [] })
      .returning();
    res.status(201).json(row);
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

approvalsRouter.patch("/chains/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = requireTenant(req, res);
    if (!tenantId) return;
    const { id } = req.params as { id: string };
    const parsed = updateChainSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() }); return; }
    const { isActive, steps, name } = parsed.data;
    const [row] = await db.update(configApprovalChainsTable)
      .set({ ...(isActive !== undefined && { isActive }), ...(steps && { steps }), ...(name && { name }), updatedAt: new Date() })
      .where(and(eq(configApprovalChainsTable.id, id), eq(configApprovalChainsTable.tenantId, tenantId)))
      .returning();
    if (!row) { res.status(404).json({ error: "Not found" }); return; }
    res.json(row);
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

approvalsRouter.delete("/chains/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = requireTenant(req, res);
    if (!tenantId) return;
    const { id } = req.params as { id: string };
    await db.delete(configApprovalChainsTable)
      .where(and(eq(configApprovalChainsTable.id, id), eq(configApprovalChainsTable.tenantId, tenantId)));
    res.json({ ok: true });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});
