import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { articlesTable, knowledgeCategoriesTable } from "@workspace/db/schema";

export {
  articleStatusEnum,
  articleTypeEnum,
  knowledgeCategoriesTable,
  articlesTable,
  articleVersionsTable,
  articleFeedbackTable,
  knowledgeTagsTable,
  knowledgeArticleFeedbackTable,
} from "@workspace/db/schema";

export type {
  Article,
  KnowledgeCategory,
  ArticleVersion,
  KnowledgeTag,
  KnowledgeArticleFeedback,
} from "@workspace/db/schema";

export const insertArticleSchema = createInsertSchema(articlesTable).omit({ id: true, createdAt: true, updatedAt: true, publishedAt: true, viewCount: true, version: true, helpfulVotes: true, unhelpfulVotes: true, isPublic: true });
export const updateArticleSchema = z.object({
  title: z.string().min(1).optional(),
  content: z.string().min(1).optional(),
  summary: z.string().optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
  tags: z.array(z.string()).optional(),
  type: z.enum(["deployment_guide", "troubleshooting", "architecture", "how_to", "reference", "release_note"]).optional(),
  categoryId: z.string().uuid().optional().nullable(),
  changeSummary: z.string().optional(),
});

export const insertCategorySchema = createInsertSchema(knowledgeCategoriesTable).omit({ id: true, createdAt: true, updatedAt: true });
