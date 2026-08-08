/**
 * Absorbed per ADR-001, freeze owner: sales-svc, decommissioned 2026-08-01.
 * Source: services/catalog-service/src/routes/categories.ts (legacy service decommissioned)
 * Catalog categories CRUD — unique route set not present in sales-svc/src/routes/catalog/*.
 */
import { Router, Request, Response } from "express";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { catalogCategoriesTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const pid = (req: Request, key = "id") => String(req.params[key]);

// GET / — list all categories for tenant
router.get("/", async (req: Request, res: Response) => {
  try {
    const categories = await db.query.catalogCategoriesTable.findMany({
      where: and(eq(catalogCategoriesTable.tenantId, tid(req)), eq(catalogCategoriesTable.isActive, true)),
    });
    res.json(categories);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// GET /:id — get single category
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const category = await db.query.catalogCategoriesTable.findFirst({
      where: and(eq(catalogCategoriesTable.id, pid(req)), eq(catalogCategoriesTable.tenantId, tid(req))),
    });
    if (!category) { errorResponse(res, 404, "NOT_FOUND", "Category not found"); return; }
    res.json(category);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// POST / — create category
router.post("/", async (req: Request, res: Response) => {
  try {
    const { name, description } = req.body as Record<string, unknown>;
    if (!name) { errorResponse(res, 400, "VALIDATION_ERROR", "name is required"); return; }
    const [category] = await db.insert(catalogCategoriesTable).values({
      tenantId: tid(req),
      name: String(name),
      description: description ? String(description) : undefined,
    }).returning();
    res.status(201).json(category);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// PATCH /:id — update category
router.patch("/:id", async (req: Request, res: Response) => {
  try {
    const allowed = ["name", "description", "isActive"];
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    for (const key of allowed) { if (req.body[key] !== undefined) updates[key] = req.body[key]; }
    const [updated] = await db.update(catalogCategoriesTable)
      .set(updates)
      .where(and(eq(catalogCategoriesTable.id, pid(req)), eq(catalogCategoriesTable.tenantId, tid(req))))
      .returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Category not found"); return; }
    res.json(updated);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// DELETE /:id — delete category
router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const [deleted] = await db.delete(catalogCategoriesTable)
      .where(and(eq(catalogCategoriesTable.id, pid(req)), eq(catalogCategoriesTable.tenantId, tid(req))))
      .returning();
    if (!deleted) { errorResponse(res, 404, "NOT_FOUND", "Category not found"); return; }
    res.status(204).send();
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

export { router as categoriesRouter };
