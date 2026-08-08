/**
 * Knowledge categories route — CRUD for article taxonomy.
 *
 * Schema: knowledgeCategoriesTable (id, tenantId, name, slug, parentId,
 *         description, sortOrder, createdAt, updatedAt)
 *
 * All mutations require x-tenant-id header.
 * Reads are open to any authenticated request.
 */

import { Router, Request, Response } from "express";
import { eq, and, asc, gt } from "drizzle-orm";
import { db } from "../../db.js";
import {
  knowledgeCategoriesTable,
  articlesTable,
  insertCategorySchema,
} from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router();

const tid = (req: Request): string => req.headers["x-tenant-id"] as string;

// ── GET /categories ───────────────────────────────────────────────────────────

router.get("/", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) {
    return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  }

  try {
    const parentId = req.query["parentId"] as string | undefined;
    const cursor = req.query["cursor"] as string | undefined;
    const limitNum = Math.min(200, Math.max(1, parseInt(String(req.query["limit"] ?? "50"), 10) || 50));

    const conditions = [eq(knowledgeCategoriesTable.tenantId, tenantId)];
    if (parentId) {
      conditions.push(eq(knowledgeCategoriesTable.parentId, parentId));
    }
    if (cursor) {
      conditions.push(gt(knowledgeCategoriesTable.id, cursor));
    }

    const categories = await db
      .select()
      .from(knowledgeCategoriesTable)
      .where(and(...conditions))
      .orderBy(
        asc(knowledgeCategoriesTable.sortOrder),
        asc(knowledgeCategoriesTable.id),
      )
      .limit(limitNum);

    const nextCursor = categories.length === limitNum ? (categories.at(-1)?.id ?? null) : null;
    return res.json({ items: categories, nextCursor });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return errorResponse(res, 500, "INTERNAL_ERROR", msg);
  }
});

// ── POST /categories ──────────────────────────────────────────────────────────

router.post("/", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) {
    return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  }

  const parsed = insertCategorySchema.safeParse({ ...req.body, tenantId });
  if (!parsed.success) {
    return errorResponse(
      res,
      400,
      "VALIDATION_ERROR",
      "Validation Error",
      parsed.error.flatten() as Record<string, unknown>,
    );
  }

  try {
    // Slug uniqueness within tenant
    const [existing] = await db
      .select({ id: knowledgeCategoriesTable.id })
      .from(knowledgeCategoriesTable)
      .where(
        and(
          eq(knowledgeCategoriesTable.tenantId, tenantId),
          eq(knowledgeCategoriesTable.slug, parsed.data.slug),
        ),
      );

    if (existing) {
      return errorResponse(
        res,
        409,
        "SLUG_CONFLICT",
        `Category slug '${parsed.data.slug}' already exists for this tenant`,
      );
    }

    const [category] = await db
      .insert(knowledgeCategoriesTable)
      .values(parsed.data)
      .returning();

    return res.status(201).json(category);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return errorResponse(res, 500, "INTERNAL_ERROR", msg);
  }
});

// ── GET /categories/:id ───────────────────────────────────────────────────────

router.get("/:id", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) {
    return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  }

  try {
    const [category] = await db
      .select()
      .from(knowledgeCategoriesTable)
      .where(
        and(
          eq(knowledgeCategoriesTable.id, req.params["id"] as string),
          eq(knowledgeCategoriesTable.tenantId, tenantId),
        ),
      );

    if (!category) {
      return errorResponse(res, 404, "NOT_FOUND", "Category not found");
    }

    return res.json(category);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return errorResponse(res, 500, "INTERNAL_ERROR", msg);
  }
});

// ── PATCH /categories/:id ─────────────────────────────────────────────────────

router.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) {
    return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  }

  try {
    const { name, description, sortOrder, parentId } = req.body as Partial<{
      name: string;
      description: string;
      sortOrder: number;
      parentId: string | null;
    }>;

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (name !== undefined) updates["name"] = name;
    if (description !== undefined) updates["description"] = description;
    if (sortOrder !== undefined) updates["sortOrder"] = sortOrder;
    if (parentId !== undefined) updates["parentId"] = parentId;

    const [updated] = await db
      .update(knowledgeCategoriesTable)
      .set(updates)
      .where(
        and(
          eq(knowledgeCategoriesTable.id, req.params["id"] as string),
          eq(knowledgeCategoriesTable.tenantId, tenantId),
        ),
      )
      .returning();

    if (!updated) {
      return errorResponse(res, 404, "NOT_FOUND", "Category not found");
    }

    return res.json(updated);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return errorResponse(res, 500, "INTERNAL_ERROR", msg);
  }
});

// ── DELETE /categories/:id ────────────────────────────────────────────────────

router.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) {
    return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  }

  const categoryId = req.params["id"] as string;

  try {
    // Verify category exists and belongs to tenant
    const [category] = await db
      .select()
      .from(knowledgeCategoriesTable)
      .where(
        and(
          eq(knowledgeCategoriesTable.id, categoryId),
          eq(knowledgeCategoriesTable.tenantId, tenantId),
        ),
      );

    if (!category) {
      return errorResponse(res, 404, "NOT_FOUND", "Category not found");
    }

    // Dependency check: articles referencing this category
    const dependentArticles = await db
      .select({ id: articlesTable.id })
      .from(articlesTable)
      .where(
        and(
          eq(articlesTable.tenantId, tenantId),
          eq(articlesTable.categoryId, categoryId),
        ),
      );

    if (dependentArticles.length > 0) {
      return errorResponse(
        res,
        409,
        "CATEGORY_HAS_ARTICLES",
        `Cannot delete category '${category.name}' — it is referenced by ${dependentArticles.length} article(s). Reassign or delete those articles first.`,
        { articleCount: dependentArticles.length },
      );
    }

    // Also check for child categories
    const childCategories = await db
      .select({ id: knowledgeCategoriesTable.id })
      .from(knowledgeCategoriesTable)
      .where(
        and(
          eq(knowledgeCategoriesTable.tenantId, tenantId),
          eq(knowledgeCategoriesTable.parentId, categoryId),
        ),
      );

    if (childCategories.length > 0) {
      return errorResponse(
        res,
        409,
        "CATEGORY_HAS_CHILDREN",
        `Cannot delete category '${category.name}' — it has ${childCategories.length} child categor(ies). Delete or reassign them first.`,
        { childCount: childCategories.length },
      );
    }

    await db
      .delete(knowledgeCategoriesTable)
      .where(eq(knowledgeCategoriesTable.id, categoryId));

    return res.status(204).send();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return errorResponse(res, 500, "INTERNAL_ERROR", msg);
  }
});

export default router;
