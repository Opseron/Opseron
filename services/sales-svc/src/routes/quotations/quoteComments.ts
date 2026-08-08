import { Router, Request, Response } from "express";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { quoteCommentsTable, quotationsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router({ mergeParams: true });

const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;
const pid = (req: Request, key = "id") => String(req.params[key]);

/** Verify the quote exists and belongs to the tenant */
async function getQuote(quoteId: string, tenantId: string) {
  return db.query.quotationsTable.findFirst({
    where: and(eq(quotationsTable.id, quoteId), eq(quotationsTable.tenantId, tenantId)),
  });
}

/* GET /quotes/:id/comments */
router.get("/", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id"); return; }

    const quote = await getQuote(pid(req), tenantId);
    if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }

    const comments = await db
      .select({
        id: quoteCommentsTable.id,
        userId: quoteCommentsTable.userId,
        text: quoteCommentsTable.text,
        createdAt: quoteCommentsTable.createdAt,
      })
      .from(quoteCommentsTable)
      .where(
        and(
          eq(quoteCommentsTable.quotationId, quote.id),
          eq(quoteCommentsTable.tenantId, tenantId)
        )
      );

    res.json(comments);
  } catch (_e) {
    if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* POST /quotes/:id/comments */
router.post("/", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const userId = uid(req);
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id"); return; }
    if (!userId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-user-id"); return; }

    const { text } = req.body as { text?: string };
    if (!text || !text.trim()) { errorResponse(res, 400, "VALIDATION_ERROR", "text is required"); return; }

    const quote = await getQuote(pid(req), tenantId);
    if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }

    const [comment] = await db
      .insert(quoteCommentsTable)
      .values({
        tenantId,
        quotationId: quote.id,
        userId,
        text: text.trim(),
      })
      .returning({
        id: quoteCommentsTable.id,
        userId: quoteCommentsTable.userId,
        text: quoteCommentsTable.text,
        createdAt: quoteCommentsTable.createdAt,
      });

    res.status(201).json(comment);
  } catch (_e) {
    if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* DELETE /quotes/:id/comments/:commentId */
router.delete("/:commentId", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id"); return; }

    const quote = await getQuote(pid(req), tenantId);
    if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }

    const [deleted] = await db
      .delete(quoteCommentsTable)
      .where(
        and(
          eq(quoteCommentsTable.id, pid(req, "commentId")),
          eq(quoteCommentsTable.quotationId, quote.id),
          eq(quoteCommentsTable.tenantId, tenantId)
        )
      )
      .returning();

    if (!deleted) { errorResponse(res, 404, "NOT_FOUND", "Comment not found"); return; }

    res.status(204).send();
  } catch (_e) {
    if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
