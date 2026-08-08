import { Router, Request, Response } from "express";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { quoteTemplatesTable, quotationsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;
const pid = (req: Request, key = "id") => String(req.params[key]);

/* GET / — list all templates for tenant */
router.get("/", async (req: Request, res: Response) => {
  try {
    const templates = await db.query.quoteTemplatesTable.findMany({ where: eq(quoteTemplatesTable.tenantId, tid(req)) });
    res.json(templates);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* POST / — create template */
router.post("/", async (req: Request, res: Response) => {
  try {
    const { name, layout, logoUrl, primaryColor, sections, isDefault } = req.body as Record<string, unknown>;
    if (!name) { errorResponse(res, 400, "VALIDATION_ERROR", "name is required"); return; }
    const [template] = await db.insert(quoteTemplatesTable).values({
      tenantId: tid(req),
      createdBy: uid(req) || undefined,
      name: String(name),
      layout: layout ? String(layout) : undefined,
      logoUrl: logoUrl ? String(logoUrl) : undefined,
      primaryColor: primaryColor ? String(primaryColor) : undefined,
      sections: sections ?? null,
      isDefault: Boolean(isDefault ?? false),
    }).returning();
    res.status(201).json(template);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* GET /:id — get single template */
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const template = await db.query.quoteTemplatesTable.findFirst({ where: and(eq(quoteTemplatesTable.id, pid(req)), eq(quoteTemplatesTable.tenantId, tid(req))) });
    if (!template) { errorResponse(res, 404, "NOT_FOUND", "Template not found"); return; }
    res.json(template);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* PATCH /:id — update template */
router.patch("/:id", async (req: Request, res: Response) => {
  try {
    const allowed = ["name", "layout", "logoUrl", "primaryColor", "sections", "isDefault"];
    const updates: Record<string, unknown> = {};
    for (const key of allowed) { if (req.body[key] !== undefined) updates[key] = req.body[key]; }
    if (Object.keys(updates).length === 0) { errorResponse(res, 400, "BAD_REQUEST", "No updatable fields provided"); return; }
    const [updated] = await db.update(quoteTemplatesTable).set(updates).where(and(eq(quoteTemplatesTable.id, pid(req)), eq(quoteTemplatesTable.tenantId, tid(req)))).returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Template not found"); return; }
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* DELETE /:id — delete template */
router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const [deleted] = await db.delete(quoteTemplatesTable).where(and(eq(quoteTemplatesTable.id, pid(req)), eq(quoteTemplatesTable.tenantId, tid(req)))).returning();
    if (!deleted) { errorResponse(res, 404, "NOT_FOUND", "Template not found"); return; }
    res.status(204).send();
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* POST /:id/apply/:quoteId — apply template to an existing quote */
router.post("/:id/apply/:quoteId", async (req: Request, res: Response) => {
  try {
    const template = await db.query.quoteTemplatesTable.findFirst({ where: and(eq(quoteTemplatesTable.id, pid(req)), eq(quoteTemplatesTable.tenantId, tid(req))) });
    if (!template) { errorResponse(res, 404, "NOT_FOUND", "Template not found"); return; }

    const quote = await db.query.quotationsTable.findFirst({ where: and(eq(quotationsTable.id, pid(req, "quoteId")), eq(quotationsTable.tenantId, tid(req))) });
    if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }

    const [updated] = await db.update(quotationsTable).set({ templateId: template.id, updatedAt: new Date() }).where(eq(quotationsTable.id, quote.id)).returning();
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

export default router;
