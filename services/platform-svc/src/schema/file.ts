import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import type { ZodType } from "zod/v4";
import { attachmentsTable, filesFileVersionsTable } from "@workspace/db/schema";

export {
  attachmentsTable,
  filesFileVersionsTable,
  filesDocumentsTable,
  filesDocumentVersionsTable,
  filesDocumentPermissionsTable,
} from "@workspace/db/schema";

export type {
  Attachment,
  FileVersion,
  Document,
  DocumentVersion,
  DocumentPermission,
} from "@workspace/db/schema";

export type InsertAttachment = typeof attachmentsTable.$inferInsert;

export const insertAttachmentSchema = createInsertSchema(attachmentsTable, {
  entityType: z.enum(["ticket", "presales", "project", "knowledge", "avatar"]) as unknown as ZodType<unknown>,
  status: z.enum(["pending", "uploaded", "deleted", "expired"]) as unknown as ZodType<unknown>,
});
