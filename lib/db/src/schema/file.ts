import { pgTable, uuid, text, integer, timestamp, jsonb, uniqueIndex } from "drizzle-orm/pg-core";

export const attachmentsTable = pgTable("files_attachments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  storageKey: text("storage_key").notNull(),
  status: text("status").notNull().default("pending"),
  uploadedBy: text("uploaded_by").notNull(),
  latestVersion: integer("latest_version").notNull().default(1),
  presignedAt: timestamp("presigned_at").defaultNow(),
  confirmedAt: timestamp("confirmed_at"),
  deletedAt: timestamp("deleted_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const filesFileVersionsTable = pgTable("files_file_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  fileId: uuid("file_id").notNull().references(() => attachmentsTable.id, { onDelete: "cascade" }),
  versionNumber: integer("version_number").notNull(),
  objectKey: text("object_key").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  contentType: text("content_type").notNull(),
  checksum: text("checksum"),
  uploadedBy: text("uploaded_by").notNull(),
  status: text("status").notNull().default("pending"),
  confirmedAt: timestamp("confirmed_at"),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [uniqueIndex("files_file_versions_file_version_uniq").on(t.fileId, t.versionNumber)]);

export const filesDocumentsTable = pgTable("files_documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  name: text("name").notNull(),
  mimeType: text("mime_type").notNull(),
  ownerId: text("owner_id").notNull(),
  latestVersion: integer("latest_version").notNull().default(1),
  category: text("category"),
  tags: text("tags").array(),
  description: text("description"),
  customAttributes: jsonb("custom_attributes"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const filesDocumentVersionsTable = pgTable("files_document_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  documentId: uuid("document_id").notNull().references(() => filesDocumentsTable.id),
  version: integer("version").notNull(),
  storageKey: text("storage_key").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  uploadedBy: text("uploaded_by").notNull(),
  status: text("status").notNull().default("pending"),
  confirmedAt: timestamp("confirmed_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const filesDocumentPermissionsTable = pgTable("files_document_permissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  documentId: uuid("document_id").notNull().references(() => filesDocumentsTable.id),
  visibility: text("visibility").notNull().default("private"),
  memberIds: text("member_ids").array(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const filesFoldersTable = pgTable("files_folders", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  name: text("name").notNull(),
  parentId: uuid("parent_id"),
  createdById: text("created_by_id").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export type Attachment = typeof attachmentsTable.$inferSelect;
export type FileVersion = typeof filesFileVersionsTable.$inferSelect;
export type Document = typeof filesDocumentsTable.$inferSelect;
export type DocumentVersion = typeof filesDocumentVersionsTable.$inferSelect;
export type DocumentPermission = typeof filesDocumentPermissionsTable.$inferSelect;
export type FileFolder = typeof filesFoldersTable.$inferSelect;
