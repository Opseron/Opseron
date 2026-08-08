import { Router, Request, Response } from "express";
import { eq, and, gt, asc } from "drizzle-orm";
import { db } from "../../db.js";
import { knowledgeTagsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router();
const tid = (req: Request): string => req.headers["x-tenant-id"] as string;

// GET /tags — cursor-paginated list
router.get("/", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) {
    return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  }
  try {
    const cursor = req.query["cursor"] as string | undefined;
    const limitNum = Math.min(200, Math.max(1, parseInt(String(req.query["limit"] ?? "50"), 10) || 50));

    const conditions = [eq(knowledgeTagsTable.tenantId, tenantId)];
    if (cursor) conditions.push(gt(knowledgeTagsTable.id, cursor));

    const tags = await db
      .select()
      .from(knowledgeTagsTable)
      .where(and(...conditions))
      .orderBy(asc(knowledgeTagsTable.id))
      .limit(limitNum);

    const nextCursor = tags.length === limitNum ? (tags.at(-1)?.id ?? null) : null;
    return res.json({ items: tags, nextCursor });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return errorResponse(res, 500, "INTERNAL_ERROR", msg);
  }
});

// POST /tags — create tag
router.post("/", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) {
    return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  }
  const { name } = req.body as { name?: string };
  if (!name || !name.trim()) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "name is required");
  }
  try {
    const [tag] = await db
      .insert(knowledgeTagsTable)
      .values({ tenantId, name: name.trim() })
      .returning();
    return res.status(201).json(tag);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return errorResponse(res, 500, "INTERNAL_ERROR", msg);
  }
});

export default router;
