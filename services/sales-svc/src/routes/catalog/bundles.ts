import { Router, Request, Response } from "express";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { catalogProductBundlesTable, catalogBundleComponentsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const pid = (req: Request, key = "id") => String(req.params[key]);

// GET / — list all bundles for tenant
router.get("/", async (req: Request, res: Response) => {
  try {
    const bundles = await db.query.catalogProductBundlesTable.findMany({
      where: and(eq(catalogProductBundlesTable.tenantId, tid(req)), eq(catalogProductBundlesTable.isActive, true)),
    });
    res.json(bundles);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// POST / — create bundle
router.post("/", async (req: Request, res: Response) => {
  try {
    const { name, description, skuCode, basePrice, currency } = req.body as Record<string, unknown>;
    if (!name || !skuCode) { errorResponse(res, 400, "VALIDATION_ERROR", "name and skuCode are required"); return; }
    const [bundle] = await db.insert(catalogProductBundlesTable).values({
      tenantId: tid(req),
      name: String(name),
      description: description ? String(description) : undefined,
      skuCode: String(skuCode),
      basePrice: basePrice ? String(basePrice) : "0",
      currency: currency ? String(currency) : "USD",
    }).returning();
    res.status(201).json(bundle);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// GET /:id — get bundle with components
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const bundle = await db.query.catalogProductBundlesTable.findFirst({
      where: and(eq(catalogProductBundlesTable.id, pid(req)), eq(catalogProductBundlesTable.tenantId, tid(req))),
    });
    if (!bundle) { errorResponse(res, 404, "NOT_FOUND", "Bundle not found"); return; }
    const components = await db.query.catalogBundleComponentsTable.findMany({
      where: eq(catalogBundleComponentsTable.bundleId, bundle.id),
    });
    res.json({ ...bundle, components });
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// PATCH /:id — update bundle
router.patch("/:id", async (req: Request, res: Response) => {
  try {
    const allowed = ["name", "description", "skuCode", "basePrice", "currency", "isActive"];
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    for (const key of allowed) { if (req.body[key] !== undefined) updates[key] = req.body[key]; }
    const [updated] = await db.update(catalogProductBundlesTable)
      .set(updates)
      .where(and(eq(catalogProductBundlesTable.id, pid(req)), eq(catalogProductBundlesTable.tenantId, tid(req))))
      .returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Bundle not found"); return; }
    res.json(updated);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// DELETE /:id — delete bundle
router.delete("/:id", async (req: Request, res: Response) => {
  try {
    await db.delete(catalogBundleComponentsTable).where(eq(catalogBundleComponentsTable.bundleId, pid(req)));
    const [deleted] = await db.delete(catalogProductBundlesTable)
      .where(and(eq(catalogProductBundlesTable.id, pid(req)), eq(catalogProductBundlesTable.tenantId, tid(req))))
      .returning();
    if (!deleted) { errorResponse(res, 404, "NOT_FOUND", "Bundle not found"); return; }
    res.status(204).send();
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// POST /:id/components — add component to bundle
router.post("/:id/components", async (req: Request, res: Response) => {
  try {
    const { skuId, componentName, defaultQuantity, isOptional, priceContribution, sortOrder } = req.body as Record<string, unknown>;
    if (!skuId || !componentName) { errorResponse(res, 400, "VALIDATION_ERROR", "skuId and componentName are required"); return; }
    const [component] = await db.insert(catalogBundleComponentsTable).values({
      tenantId: tid(req),
      bundleId: pid(req),
      skuId: String(skuId),
      componentName: String(componentName),
      defaultQuantity: defaultQuantity ? Number(defaultQuantity) : 1,
      isOptional: isOptional ? Boolean(isOptional) : false,
      priceContribution: priceContribution ? String(priceContribution) : "0",
      sortOrder: sortOrder ? Number(sortOrder) : 0,
    }).returning();
    res.status(201).json(component);
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// DELETE /:id/components/:componentId — remove component
router.delete("/:id/components/:componentId", async (req: Request, res: Response) => {
  try {
    const [deleted] = await db.delete(catalogBundleComponentsTable)
      .where(and(eq(catalogBundleComponentsTable.id, pid(req, "componentId")), eq(catalogBundleComponentsTable.bundleId, pid(req))))
      .returning();
    if (!deleted) { errorResponse(res, 404, "NOT_FOUND", "Component not found"); return; }
    res.status(204).send();
  } catch (_e) { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

export { router as bundlesRouter };
