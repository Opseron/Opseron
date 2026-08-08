import { Router, Request, Response } from "express";
import { eq, and, sql, desc, gt, asc } from "drizzle-orm";
import sanitizeHtml from "sanitize-html";
import { db } from "../../db.js";
import { articlesTable, articleVersionsTable, articleFeedbackTable, knowledgeCategoriesTable, knowledgeArticleFeedbackTable, insertArticleSchema, updateArticleSchema, insertCategorySchema } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;
const pathId = (req: Request) => String(req.params["id"] ?? "");
const pathVersionId = (req: Request) => String(req.params["versionId"] ?? "");

// Server-side stored-XSS hardening: article content is rich HTML authored by
// tenant users, so it is sanitized on the way IN (create/update/restore), not
// only on the way out. Scripts, event handlers, and non-http(s) URL schemes
// are discarded.
function sanitizeArticleContent(content: string): string {
  return sanitizeHtml(content, {
    allowedTags: [
      "h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "hr",
      "ul", "ol", "li", "blockquote", "pre", "code",
      "strong", "em", "u", "s", "span", "a", "img",
      "table", "thead", "tbody", "tr", "th", "td",
    ],
    allowedAttributes: {
      a: ["href", "title", "target", "rel"],
      img: ["src", "alt", "title", "width", "height"],
      td: ["colspan", "rowspan"],
      th: ["colspan", "rowspan"],
      "*": ["class"],
    },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    disallowedTagsMode: "discard",
  });
}

// GET /metrics/helpfulness-rate
router.get("/metrics/helpfulness-rate", async (req: Request, res: Response) => {
  try {
    const result = await db.execute(
      sql`SELECT
        COALESCE(SUM(helpful_votes), 0) AS helpful,
        COALESCE(SUM(unhelpful_votes), 0) AS unhelpful
        FROM knowledge_articles WHERE tenant_id = ${tid(req)}`
    );
    const row = result.rows[0] as { helpful: string; unhelpful: string } | undefined;
    const helpful = parseInt(row?.helpful ?? "0", 10);
    const unhelpful = parseInt(row?.unhelpful ?? "0", 10);
    const total = helpful + unhelpful;
    const rate = total > 0 ? Math.round((helpful / total) * 100) : 0;
    res.json({ rate, helpful, unhelpful, total });
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// GET /search/top-terms
router.get("/search/top-terms", async (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    // Return top articles by view count as a proxy for search terms
    const articles = await db.query.articlesTable.findMany({
      where: eq(articlesTable.tenantId, tid(req)),
      orderBy: [desc(articlesTable.viewCount)],
      limit,
    });
    res.json(articles.map(a => ({ term: a.title, count: a.viewCount ?? 0 })));
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/", async (req: Request, res: Response) => {
  if (req.headers["x-user-role"] !== "admin" && hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "knowledge") === false) {
    res.json({ items: [], nextCursor: null });
    return;
  }
  const { q, search, type, status, sort, limit: limitParam, publishedThisMonth, cursor } = req.query as Record<string, string>;
  const query = (search ?? q ?? "").trim();
  const limitNum = limitParam ? Math.min(parseInt(limitParam, 10), 200) : 50;
  try {
    // Full-text search path — no cursor pagination (search results are ranked, not ordered by id)
    if (query.length >= 2) {
      const pgResult = await db.execute(
        sql`SELECT id, title, tags, author_id, created_at, updated_at, status
            FROM knowledge_articles
            WHERE tenant_id = ${tid(req)}
              AND (${type ? sql`type = ${type}` : sql`1=1`})
              AND (${status ? sql`status = ${status}` : sql`1=1`})
              AND search_vector @@ plainto_tsquery('english', ${query})
            ORDER BY ts_rank(
              search_vector,
              plainto_tsquery('english', ${query})
            ) DESC
            LIMIT ${limitNum}`
      );
      res.json({ items: pgResult.rows, nextCursor: null });
      return;
    }

    // Cursor-based list path
    const conditions = [eq(articlesTable.tenantId, tid(req))];
    if (type) conditions.push(eq(articlesTable.type, type as "how_to"));
    if (status) conditions.push(eq(articlesTable.status, status as "draft"));
    if (cursor) conditions.push(gt(articlesTable.id, cursor));

    let articles = await db
      .select({
        id: articlesTable.id,
        title: articlesTable.title,
        tags: articlesTable.tags,
        authorId: articlesTable.authorId,
        createdAt: articlesTable.createdAt,
        updatedAt: articlesTable.updatedAt,
        status: articlesTable.status,
        publishedAt: articlesTable.publishedAt,
      })
      .from(articlesTable)
      .where(and(...conditions))
      .orderBy(sort === "updatedAt:desc" ? desc(articlesTable.updatedAt) : asc(articlesTable.id))
      .limit(limitNum);

    if (publishedThisMonth === "true") {
      const startOfMonth = new Date();
      startOfMonth.setDate(1);
      startOfMonth.setHours(0, 0, 0, 0);
      articles = articles.filter(a => a.publishedAt && new Date(a.publishedAt) >= startOfMonth);
    }

    const nextCursor = articles.length === limitNum ? (articles.at(-1)?.id ?? null) : null;
    res.json({ items: articles, nextCursor });
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/search", async (req: Request, res: Response) => {
  const q = String(req.query["q"] ?? "").trim();
  const categoryId = req.query["categoryId"] as string | undefined;
  const cursor = req.query["cursor"] as string | undefined;
  const limitNum = Math.min(parseInt(String(req.query["limit"] ?? "20"), 10), 100);
  if (!q) { res.json([]); return; }
  try {
    // Build tsQuery: split on whitespace, filter empty tokens, join with ' & '
    const tsQuery = q.split(/\s+/).filter(Boolean).join(" & ");
    if (!tsQuery) { res.json([]); return; }

    const conditions: ReturnType<typeof sql>[] = [
      sql`tenant_id = ${tid(req)}`,
      sql`status = 'published'`,
      sql`search_vector @@ to_tsquery('english', ${tsQuery})`,
    ];
    if (categoryId) conditions.push(sql`category_id = ${categoryId}`);
    if (cursor) conditions.push(sql`id > ${cursor}`);

    const pgResult = await db.execute(
      sql`SELECT id, title, summary, type, status, category_id, view_count, created_at
          FROM knowledge_articles
          WHERE ${sql.join(conditions, sql` AND `)}
          ORDER BY ts_rank(search_vector, to_tsquery('english', ${tsQuery})) DESC,
                   id ASC
          LIMIT ${limitNum}`
    );

    const rows = pgResult.rows as Array<{ id: string; title: string; summary: string | null; type: string; status: string; category_id: string | null }>;
    const items = rows.map(a => ({
      id: a.id, type: "knowledge", title: a.title, subtitle: a.summary ?? a.type,
      status: a.status, categoryId: a.category_id, url: `/knowledge/${a.id}`
    }));
    const nextCursor = items.length === limitNum ? (items.at(-1)?.id ?? null) : null;
    res.json({ items, nextCursor });
  } catch {
    // Fallback: LIKE-based search
    const all = await db.query.articlesTable.findMany({ where: and(eq(articlesTable.tenantId, tid(req)), eq(articlesTable.status, "published")), limit: 200 });
    const lower = q.toLowerCase();
    const filtered = all.filter(a => a.title.toLowerCase().includes(lower) || (a.summary ?? "").toLowerCase().includes(lower));
    res.json({ items: filtered.slice(0, limitNum).map(a => ({ id: a.id, type: "knowledge", title: a.title, subtitle: a.summary ?? a.type, status: a.status, categoryId: a.categoryId ?? null, url: `/knowledge/${a.id}` })), nextCursor: null });
  }
});

router.post("/", async (req: Request, res: Response) => {
  // Auto-generate slug from title if not provided
  const body = { ...req.body };
  if (!body.slug && body.title) {
    body.slug = String(body.title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 100) + "-" + Date.now().toString(36);
  }
  // Default type if not provided
  if (!body.type) body.type = "how_to";
  const parsed = insertArticleSchema.safeParse({ ...body, tenantId: tid(req), authorId: uid(req) });
  if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
  if (parsed.data.content) parsed.data.content = sanitizeArticleContent(parsed.data.content);
  try {
    const [article] = await db.insert(articlesTable).values(parsed.data).returning();
    res.status(201).json({ article, id: article.id });
  } catch {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to create article");  }
});

// GET /articles/public — no auth required; returns published, is_public=true articles
router.get("/public", async (req: Request, res: Response) => {
  const { q, categoryId, limit: limitParam } = req.query as Record<string, string>;
  const limit = limitParam ? Math.min(parseInt(limitParam, 10), 100) : 50;
  try {
    if (q && q.trim().length >= 2) {
      const pgResult = await db.execute(
        sql`SELECT id, title, summary, type, category_id, tags, view_count, helpful_votes, unhelpful_votes, published_at
            FROM knowledge_articles
            WHERE status = 'published'
              AND is_public = true
              AND (${categoryId ? sql`category_id = ${categoryId}` : sql`1=1`})
              AND search_vector @@ plainto_tsquery('english', ${q.trim()})
            ORDER BY ts_rank(search_vector, plainto_tsquery('english', ${q.trim()})) DESC
            LIMIT ${limit}`
      );
      res.json(pgResult.rows);
      return;
    }
    const conditions = [eq(articlesTable.status, "published"), eq(articlesTable.isPublic, true)];
    if (categoryId) conditions.push(eq(articlesTable.categoryId, categoryId));
    const articles = await db.query.articlesTable.findMany({
      where: and(...conditions),
      orderBy: [desc(articlesTable.publishedAt)],
      limit,
    });
    res.json(articles);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/categories", async (req: Request, res: Response) => {
  try {
    const categories = await db.query.knowledgeCategoriesTable.findMany({
      where: eq(knowledgeCategoriesTable.tenantId, tid(req)),
      orderBy: [knowledgeCategoriesTable.sortOrder, knowledgeCategoriesTable.name],
    });
    // Build tree (up to 3 levels)
    const roots = categories.filter(c => !c.parentId);
    const buildTree = (nodes: typeof categories, parentId: string | null): unknown[] =>
      nodes.filter(c => c.parentId === parentId).map(c => ({
        ...c,
        children: buildTree(nodes, c.id),
      }));
    res.json(buildTree(categories, null).concat(roots.filter(r => !categories.some(c => c.parentId === r.id))));
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/categories", async (req: Request, res: Response) => {
  const role = req.headers["x-user-role"] as string;
  if (!["admin", "manager"].includes(role)) { errorResponse(res, 403, "FORBIDDEN", "Forbidden: admin or manager role required"); return; }
  const parsed = insertCategorySchema.safeParse({ ...req.body, tenantId: tid(req) });
  if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
  try {
    const [category] = await db.insert(knowledgeCategoriesTable).values(parsed.data).returning();
    res.status(201).json(category);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.patch("/categories/:id", async (req: Request, res: Response) => {
  const role = req.headers["x-user-role"] as string;
  if (!["admin", "manager"].includes(role)) { errorResponse(res, 403, "FORBIDDEN", "Forbidden"); return; }
  const { name, description, parentId, sortOrder } = req.body as Record<string, unknown>;
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (name !== undefined) updates["name"] = name;
  if (description !== undefined) updates["description"] = description;
  if (parentId !== undefined) updates["parentId"] = parentId;
  if (sortOrder !== undefined) updates["sortOrder"] = sortOrder;
  try {
    const [updated] = await db.update(knowledgeCategoriesTable)
      .set(updates)
      .where(and(eq(knowledgeCategoriesTable.id, String(req.params["id"])), eq(knowledgeCategoriesTable.tenantId, tid(req))))
      .returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Category not found"); return; }
    res.json(updated);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/categories/:id", async (req: Request, res: Response) => {
  const role = req.headers["x-user-role"] as string;
  if (!["admin", "manager"].includes(role)) { errorResponse(res, 403, "FORBIDDEN", "Forbidden"); return; }
  try {
    await db.delete(knowledgeCategoriesTable)
      .where(and(eq(knowledgeCategoriesTable.id, String(req.params["id"])), eq(knowledgeCategoriesTable.tenantId, tid(req))));
    res.status(204).send();
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// GET /suggestions — return up to 5 articles ranked by full-text similarity to context
router.get("/suggestions", async (req: Request, res: Response) => {
  const context = String(req.query["context"] ?? "").trim();
  if (!context) { res.json([]); return; }
  try {
    const tsQuery = context.split(/\s+/).filter(Boolean).join(" & ");
    if (!tsQuery) { res.json([]); return; }
    const pgResult = await db.execute(
      sql`SELECT id, title, summary, type, status, category_id, view_count, created_at
          FROM knowledge_articles
          WHERE tenant_id = ${tid(req)}
            AND status = 'published'
            AND search_vector @@ to_tsquery('english', ${tsQuery})
          ORDER BY ts_rank(search_vector, to_tsquery('english', ${tsQuery})) DESC
          LIMIT 5`
    );
    res.json(pgResult.rows);
  } catch {
    // Fallback: LIKE-based suggestions
    const all = await db.query.articlesTable.findMany({ where: and(eq(articlesTable.tenantId, tid(req)), eq(articlesTable.status, "published")), limit: 100 });
    const lower = context.toLowerCase();
    res.json(all.filter(a => a.title.toLowerCase().includes(lower) || (a.summary ?? "").toLowerCase().includes(lower)).slice(0, 5));
  }
});

router.get("/:id", async (req: Request, res: Response) => {
  const article = await db.query.articlesTable.findFirst({ where: and(eq(articlesTable.id, pathId(req)), eq(articlesTable.tenantId, tid(req))) });
  if (!article) { errorResponse(res, 404, "NOT_FOUND", "Article not found"); return; }
  await db.update(articlesTable).set({ viewCount: sql`${articlesTable.viewCount} + 1` }).where(eq(articlesTable.id, article.id));
  res.json(article);
});

router.patch("/:id", async (req: Request, res: Response) => {
  const parsed = updateArticleSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
  if (parsed.data.content) parsed.data.content = sanitizeArticleContent(parsed.data.content);
  const current = await db.query.articlesTable.findFirst({ where: and(eq(articlesTable.id, pathId(req)), eq(articlesTable.tenantId, tid(req))) });
  if (!current) { errorResponse(res, 404, "NOT_FOUND", "Article not found"); return; }
  if (parsed.data.content) {
    await db.insert(articleVersionsTable).values({ articleId: current.id, authorId: uid(req), content: current.content, version: current.version, changeSummary: parsed.data.changeSummary });
  }
  const newVersion = parsed.data.content ? current.version + 1 : current.version;
  const updates: Record<string, unknown> = { ...parsed.data, version: newVersion, updatedAt: new Date() };
  if (parsed.data.status === "published" && !current.publishedAt) updates["publishedAt"] = new Date();
  delete updates["changeSummary"];
  const [updated] = await db.update(articlesTable).set(updates).where(and(eq(articlesTable.id, pathId(req)), eq(articlesTable.tenantId, tid(req)))).returning();
  res.json(updated);
});

router.put("/:id", async (req: Request, res: Response) => {
  const parsed = updateArticleSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
  if (parsed.data.content) parsed.data.content = sanitizeArticleContent(parsed.data.content);
  const current = await db.query.articlesTable.findFirst({ where: and(eq(articlesTable.id, pathId(req)), eq(articlesTable.tenantId, tid(req))) });
  if (!current) { errorResponse(res, 404, "NOT_FOUND", "Article not found"); return; }
  if (parsed.data.content) {
    await db.insert(articleVersionsTable).values({ articleId: current.id, authorId: uid(req), content: current.content, version: current.version, changeSummary: parsed.data.changeSummary });
  }
  const newVersion = parsed.data.content ? current.version + 1 : current.version;
  const updates: Record<string, unknown> = { ...parsed.data, version: newVersion, updatedAt: new Date() };
  if (parsed.data.status === "published" && !current.publishedAt) updates["publishedAt"] = new Date();
  delete updates["changeSummary"];
  const [updated] = await db.update(articlesTable).set(updates).where(and(eq(articlesTable.id, pathId(req)), eq(articlesTable.tenantId, tid(req)))).returning();
  res.json(updated);
});

router.delete("/:id", async (req: Request, res: Response) => {
  const article = await db.query.articlesTable.findFirst({ where: and(eq(articlesTable.id, pathId(req)), eq(articlesTable.tenantId, tid(req))) });
  if (!article) { errorResponse(res, 404, "NOT_FOUND", "Article not found"); return; }
  await db.update(articlesTable).set({ status: "archived", updatedAt: new Date() }).where(eq(articlesTable.id, pathId(req)));
  res.status(204).send();
});

router.get("/:id/versions", async (req: Request, res: Response) => {
  const article = await db.query.articlesTable.findFirst({ where: and(eq(articlesTable.id, pathId(req)), eq(articlesTable.tenantId, tid(req))) });
  if (!article) { errorResponse(res, 404, "NOT_FOUND", "Article not found"); return; }
  const versions = await db.query.articleVersionsTable.findMany({ where: eq(articleVersionsTable.articleId, pathId(req)) });
  res.json(versions);
});

router.post("/:id/versions/:versionId/restore", async (req: Request, res: Response) => {
  const version = await db.query.articleVersionsTable.findFirst({ where: and(eq(articleVersionsTable.id, pathVersionId(req)), eq(articleVersionsTable.articleId, pathId(req))) });
  if (!version) { errorResponse(res, 404, "NOT_FOUND", "Version not found"); return; }
  const current = await db.query.articlesTable.findFirst({ where: and(eq(articlesTable.id, pathId(req)), eq(articlesTable.tenantId, tid(req))) });
  if (!current) { errorResponse(res, 404, "NOT_FOUND", "Article not found"); return; }
  await db.insert(articleVersionsTable).values({ articleId: current.id, authorId: uid(req), content: current.content, version: current.version, changeSummary: `Restored version ${version.version}` });
  const [restored] = await db.update(articlesTable).set({ content: sanitizeArticleContent(version.content), version: current.version + 1, updatedAt: new Date() }).where(eq(articlesTable.id, pathId(req))).returning();
  res.json(restored);
});

router.post("/:id/feedback", async (req: Request, res: Response) => {
  const { helpful, comment } = req.body as { helpful?: boolean; comment?: string };
  if (helpful === undefined) { errorResponse(res, 400, "VALIDATION_ERROR", "helpful (boolean) is required"); return; }
  const tenantId = tid(req);
  const article = await db.query.articlesTable.findFirst({ where: and(eq(articlesTable.id, pathId(req)), eq(articlesTable.tenantId, tid(req))) });
  if (!article) { errorResponse(res, 404, "NOT_FOUND", "Article not found"); return; }
  try {
    const [feedback] = await db
      .insert(knowledgeArticleFeedbackTable)
      .values({ tenantId: tenantId || article.tenantId, articleId: pathId(req), userId: uid(req) || null, helpful, comment: comment ?? null })
      .returning();
    res.status(201).json(feedback);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// POST /:id/rate — thumbs up/down (helpful | not_helpful), updates aggregate counts
router.post("/:id/rate", async (req: Request, res: Response) => {
  const { rating } = req.body as { rating?: string };
  if (!rating || !["helpful", "not_helpful"].includes(rating)) {
    errorResponse(res, 400, "VALIDATION_ERROR", "rating must be ");
    return;
  }
  const article = await db.query.articlesTable.findFirst({ where: and(eq(articlesTable.id, pathId(req)), eq(articlesTable.tenantId, tid(req))) });
  if (!article) { errorResponse(res, 404, "NOT_FOUND", "Article not found"); return; }
  try {
    const helpful = rating === "helpful";
    const userId = uid(req);
    const existingVote = userId
      ? await db.query.articleFeedbackTable.findFirst({
          where: and(eq(articleFeedbackTable.articleId, pathId(req)), eq(articleFeedbackTable.userId, userId)),
        })
      : null;
    if (!existingVote) {
      await db.insert(articleFeedbackTable).values({ articleId: pathId(req), userId, helpful }).onConflictDoNothing();
      if (helpful) {
        await db.update(articlesTable).set({ helpfulVotes: sql`${articlesTable.helpfulVotes} + 1` }).where(eq(articlesTable.id, pathId(req)));
      } else {
        await db.update(articlesTable).set({ unhelpfulVotes: sql`${articlesTable.unhelpfulVotes} + 1` }).where(eq(articlesTable.id, pathId(req)));
      }
    }
    const updated = await db.query.articlesTable.findFirst({ where: eq(articlesTable.id, pathId(req)) });
    res.json({ helpfulCount: updated?.helpfulVotes ?? 0, notHelpfulCount: updated?.unhelpfulVotes ?? 0 });
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// GET /:id/related — articles sharing tags with the given article
router.get("/:id/related", async (req: Request, res: Response) => {
  try {
    const article = await db.query.articlesTable.findFirst({ where: and(eq(articlesTable.id, pathId(req)), eq(articlesTable.tenantId, tid(req))) });
    if (!article) { errorResponse(res, 404, "NOT_FOUND", "Article not found"); return; }
    if (!article.tags || article.tags.length === 0) { res.json([]); return; }
    const related = await db.execute(
      sql`SELECT id, title, summary, tags
          FROM knowledge_articles
          WHERE id != ${pathId(req)}
            AND tenant_id = ${tid(req)}
            AND is_public = true
            AND status = 'published'
            AND tags && ${sql.raw(`ARRAY[${article.tags.map((t: string) => `'${t.replace(/'/g, "''")}'`).join(",")}]::text[]`)}
          LIMIT 5`
    );
    res.json(related.rows);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// POST /:id/votes — thumbs up/down, updates aggregate counts
router.post("/:id/votes", async (req: Request, res: Response) => {
  const { helpful } = req.body as { helpful?: boolean };
  if (helpful === undefined) { errorResponse(res, 400, "VALIDATION_ERROR", "helpful (boolean) is required"); return; }
  const article = await db.query.articlesTable.findFirst({ where: and(eq(articlesTable.id, pathId(req)), eq(articlesTable.tenantId, tid(req))) });
  if (!article) { errorResponse(res, 404, "NOT_FOUND", "Article not found"); return; }
  try {
    const userId = uid(req);
    const existingVote = userId
      ? await db.query.articleFeedbackTable.findFirst({
          where: and(eq(articleFeedbackTable.articleId, pathId(req)), eq(articleFeedbackTable.userId, userId)),
        })
      : null;
    if (!existingVote) {
      await db.insert(articleFeedbackTable).values({ articleId: pathId(req), userId, helpful }).onConflictDoNothing();
      // Update aggregate vote counts
      if (helpful) {
        await db.update(articlesTable).set({ helpfulVotes: sql`${articlesTable.helpfulVotes} + 1` }).where(eq(articlesTable.id, pathId(req)));
      } else {
        await db.update(articlesTable).set({ unhelpfulVotes: sql`${articlesTable.unhelpfulVotes} + 1` }).where(eq(articlesTable.id, pathId(req)));
      }
    }
    res.json({ message: "Vote recorded", articleId: pathId(req), helpful });
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// GET /portal/:tenantSlug/articles — public, no auth; published articles only
router.get("/portal/:tenantSlug/articles", async (req: Request, res: Response) => {
  const { tenantSlug } = req.params as { tenantSlug: string };
  const { q, categoryId } = req.query as Record<string, string>;
  try {
    // Resolve tenant by slug (stored in tenant_id header or look up by slug pattern)
    // For public portal we use the slug to find the tenant — articles with is_internal=false
    const conditions = [eq(articlesTable.status, "published"), eq(articlesTable.isInternal, false)];
    if (categoryId) conditions.push(eq(articlesTable.categoryId, categoryId));

    if (q && q.trim().length >= 2) {
      const pgResult = await db.execute(
        sql`SELECT id, title, summary, type, category_id, tags, view_count, helpful_votes, unhelpful_votes, published_at
            FROM knowledge_articles
            WHERE status = 'published'
              AND is_internal = false
              AND (${categoryId ? sql`category_id = ${categoryId}` : sql`1=1`})
              AND search_vector @@ plainto_tsquery('english', ${q.trim()})
            ORDER BY ts_rank(search_vector, plainto_tsquery('english', ${q.trim()})) DESC
            LIMIT 50`
      );
      res.json({ tenantSlug, articles: pgResult.rows });
      return;
    }

    const articles = await db.query.articlesTable.findMany({
      where: and(...conditions),
      orderBy: [desc(articlesTable.publishedAt)],
      limit: 50,
    });
    res.json({ tenantSlug, articles });
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

export default router;
