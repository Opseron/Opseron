import { Router, Request, Response } from "express";
import { eq, and, ne, sql, desc } from "drizzle-orm";
import { z } from "zod";
import { createHash } from "crypto";
import { fileTypeFromBuffer } from "file-type";
import { db } from "../../db.js";
import { pool } from "../../db.js";
import { attachmentsTable, filesFileVersionsTable } from "../../schema/index.js";
import { generatePresignedPutUrl, generatePresignedGetUrl, deleteObject, putBuffer, s3 } from "../../s3.js";
import { HeadObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

const router = Router();
const STORAGE_ALERT_WINDOW_MS = 24 * 60 * 60 * 1000;
const storageAlertCache = new Map<string, number>();

const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;
const role = (req: Request) => req.headers["x-user-role"] as string;

const VALID_ENTITY_TYPES = ["ticket", "presales", "project", "knowledge", "avatar", "account", "contact", "opportunity", "lead", "quotation"] as const;

// Tenant-scoped tables backing each supported entity type. All carry `tenant_id`
// and are parameterized (no user-controlled identifiers reach SQL).
const ENTITY_TYPE_TABLES: Record<string, string> = {
  ticket: "tickets",
  presales: "presales_requests",
  project: "projects",
  knowledge: "knowledge_articles",
  avatar: "auth_users",
  account: "crm_accounts",
  contact: "crm_contacts",
  opportunity: "opportunities",
  lead: "leads",
  quotation: "quotations",
};

// Entity tables that are branch-scoped (branch_id column) — list queries are
// restricted to the requester's branch when x-branch-id is present.
const BRANCH_SCOPED_ENTITY_TYPES = new Set(["ticket", "project", "account", "contact", "opportunity", "lead", "quotation"]);

const bid = (req: Request) => {
  const h = req.headers["x-branch-id"];
  return !h || Array.isArray(h) ? undefined : h;
};

const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB per-file cap

const ALLOWED_MIME_PATTERNS = [
  /^application\/pdf$/,
  /^image\//,
  /^text\//,
  /^application\/json$/,
  /^application\/zip$/,
  /^application\/vnd\.openxmlformats-officedocument\./,
  /^text\/csv$/,
  /^application\/msword$/,
  /^application\/vnd\.ms-excel$/,
  /^audio\//,
  /^video\//,
];

function isAllowedMimeType(mimeType: string): boolean {
  return ALLOWED_MIME_PATTERNS.some((p) => p.test(mimeType));
}

// HTML/SVG content is never accepted regardless of the declared MIME type
// (stored-XSS guard for attachment previews rendered in the browser).
const BLOCKED_CONTENT_MIMES = new Set(["text/html", "application/xhtml+xml", "image/svg+xml"]);

function isBlockedContentMime(mime: string | undefined | null): boolean {
  return !!mime && BLOCKED_CONTENT_MIMES.has(mime.toLowerCase());
}

// ── File versioning + preview helpers ─────────────────────────────────────────

const PREVIEW_TEXT_LIMIT_BYTES = 500 * 1024; // truncate text previews to 500 KB
// text-like MIME types that can be previewed as plain text (in addition to text/*)
const PREVIEWABLE_TEXT_MIMES = new Set(["application/json", "application/xml", "text/xml", "text/markdown", "text/csv"]);

/**
 * Classify a stored MIME type for the preview endpoint.
 * Returns "image" | "pdf" | "text" when the file can be previewed inline,
 * or null when the type is blocked (HTML/SVG) or unsupported.
 */
function previewKind(mimeType: string): "image" | "pdf" | "text" | null {
  const mime = mimeType.toLowerCase();
  if (isBlockedContentMime(mime)) return null;
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("text/") || PREVIEWABLE_TEXT_MIMES.has(mime)) return "text";
  return null;
}

function sha256Hex(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

/**
 * Branch-scoped access check for a single attachment. Mirrors the list query:
 * branch-scoped entity types only allow access when the attached entity belongs
 * to the requester's branch (or is tenant-global — branch_id IS NULL).
 */
async function assertBranchScopedAccess(
  entityType: string,
  entityId: string,
  tenantId: string,
  branchId: string | undefined,
): Promise<boolean> {
  if (!branchId) return true;
  const branchTable = BRANCH_SCOPED_ENTITY_TYPES.has(entityType) ? ENTITY_TYPE_TABLES[entityType] : undefined;
  if (!branchTable) return true;
  const rows = await pool.query(
    `SELECT 1 FROM ${branchTable} WHERE id = $1 AND tenant_id = $2 AND (branch_id = $3::uuid OR branch_id IS NULL) LIMIT 1`,
    [entityId, tenantId, branchId],
  );
  return rows.rows.length > 0;
}

/** Resolve the latest pending version number for a file (collision-safe). */
async function nextVersionNumber(fileId: string, latestVersion: number): Promise<number> {
  const rows = await db
    .select({ max: sql<number>`COALESCE(MAX(${filesFileVersionsTable.versionNumber}), 0)` })
    .from(filesFileVersionsTable)
    .where(eq(filesFileVersionsTable.fileId, fileId));
  const maxVersion = Number(rows[0]?.max ?? 0);
  return Math.max(latestVersion, maxVersion) + 1;
}

/** Read up to `maxBytes` of an object's contents as UTF-8 text for previews. */
async function readObjectText(storageKey: string, maxBytes: number): Promise<{ text: string; truncated: boolean }> {
  if (process.env["OCI_PAR_URL"]) {
    const baseUrl = process.env["OCI_PAR_URL"].replace(/\/+$/, "");
    const upstream = await fetch(`${baseUrl}/${encodeURIComponent(storageKey)}`, {
      headers: { Range: `bytes=0-${maxBytes - 1}` },
    });
    const buf = Buffer.from(await upstream.arrayBuffer());
    return { text: buf.toString("utf8"), truncated: buf.length >= maxBytes };
  }
  const obj = await s3.send(new GetObjectCommand({
    Bucket: process.env["S3_BUCKET"] ?? "opseron-files",
    Key: storageKey,
    Range: `bytes=0-${maxBytes - 1}`,
  }));
  const bytes = await obj.Body?.transformToByteArray();
  const buf = Buffer.from(bytes ?? []);
  return { text: buf.toString("utf8"), truncated: (obj.ContentRange != null) || buf.length >= maxBytes };
}

async function emitStorageThresholdAlerts(tenantId: string, storageUsedBytes: number, maxStorageBytes: number): Promise<void> {
  if (!maxStorageBytes || maxStorageBytes <= 0) return;
  const usage = storageUsedBytes / maxStorageBytes;
  const threshold = usage >= 0.95 ? 95 : usage >= 0.8 ? 80 : 0;
  if (!threshold) return;
  const dedupeKey = `${tenantId}:${threshold}`;
  const now = Date.now();
  const last = storageAlertCache.get(dedupeKey);
  if (last && now-last < STORAGE_ALERT_WINDOW_MS) return;

  const admins = await pool.query(
    `SELECT id, email FROM auth_users WHERE tenant_id = $1 AND role = 'admin' AND is_active = true`,
    [tenantId],
  );
  if (!admins.rows.length) return;
  const notificationUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://people-svc:3010";
  const type = threshold === 95 ? "tier_storage_alert_95" : "tier_storage_alert_80";
  const title = threshold === 95 ? "tier.storage_alert_95_percent" : "tier.storage_alert_80_percent";
  const body = title;
  await Promise.all(admins.rows.map(async (row) => {
    await fetch(`${notificationUrl}/api/notifications/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
      body: JSON.stringify({
        userId: row.id,
        type,
        title,
        body,
        entityType: "settings",
        entityId: null,
        channel: "in_app",
      }),
    }).catch(() => undefined);
  }));
  storageAlertCache.set(dedupeKey, now);
}

const uploadBodySchema = z.object({
  entityType: z.enum(VALID_ENTITY_TYPES),
  entityId: z.string().min(1),
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  sizeBytes: z.number().int().positive(),
  fileContent: z.string().optional(),
}).refine((v) => isAllowedMimeType(v.mimeType), {
  path: ["mimeType"],
  message: "Unsupported file type",
});

/* ── POST /upload ── */
router.post("/upload", async (req: Request, res: Response) => {
  try {
    const parsed = uploadBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() });
      return;
    }

    const { entityType, entityId, fileName, mimeType, sizeBytes } = parsed.data;
    const tenantId = tid(req);

    // Reject path separators / traversal — the file name is embedded in the storage key
    if (fileName.includes("..") || fileName.includes("/") || fileName.includes("\\")) {
      errorResponse(res, 400, "VALIDATION_ERROR", "Invalid file name: must not contain '..', '/' or '\\'");
      return;
    }

    if (sizeBytes > MAX_FILE_SIZE_BYTES) {
      errorResponse(res, 400, "VALIDATION_ERROR", "File exceeds the 100 MB per-file size limit");
      return;
    }

    const entityTable = ENTITY_TYPE_TABLES[entityType];
    if (!entityTable) {
      errorResponse(res, 422, "VALIDATION_ERROR", `Unsupported entity type: ${entityType}`);
      return;
    }

    // Org-level assets (e.g. logo) and fallback sentinels use a non-row entityId;
    // skip the per-row existence check so a sentinel string doesn't crash the UUID cast.
    const looksLikeUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entityId);
    if (looksLikeUuid) {
      const entityExists = await pool.query(
        `SELECT 1 FROM ${entityTable} WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [entityId, tenantId],
      );
      if (entityExists.rows.length === 0) {
        errorResponse(res, 422, "VALIDATION_ERROR", `No ${entityType} with id ${entityId} exists in this tenant`);
        return;
      }
    }

    const quota = await pool.query(
      `SELECT storage_used_bytes, max_storage_bytes FROM auth_tenants WHERE id = $1`,
      [tenantId],
    );
    const quotaRow = quota.rows[0] as { storage_used_bytes: string; max_storage_bytes: string | null } | undefined;
    if (quotaRow?.max_storage_bytes !== null && quotaRow?.max_storage_bytes !== undefined) {
      const storageUsedBytes = Number(quotaRow.storage_used_bytes || 0);
      const maxStorageBytes = Number(quotaRow.max_storage_bytes);
      if (storageUsedBytes + sizeBytes > maxStorageBytes) {
        res.status(422).json({
          error: "tier.storage_quota_exceeded",
          storageUsedBytes,
          maxStorageBytes,
          incomingFileSizeBytes: sizeBytes,
        });
        return;
      }
    }

    const uploadedBy = uid(req);

    // Version bump: an existing non-deleted attachment for the same entity +
    // filename becomes a new revision instead of an overwrite. Older revisions
    // are preserved in files_file_versions.
    const existing = await db.query.attachmentsTable.findFirst({
      where: and(
        eq(attachmentsTable.tenantId, tenantId),
        eq(attachmentsTable.entityType, entityType),
        eq(attachmentsTable.entityId, entityId),
        eq(attachmentsTable.fileName, fileName),
        ne(attachmentsTable.status, "deleted"),
        ne(attachmentsTable.status, "expired"),
      ),
    });
    const fileId = existing?.id ?? crypto.randomUUID();
    const newVersion = existing ? await nextVersionNumber(existing.id, existing.latestVersion) : 1;
    const storageKey = `${tenantId}/${entityType}/${entityId}/${fileId}-v${newVersion}-${fileName}`;

    // If fileContent is provided, do a direct server-side upload (bypasses presigned URL)
    if (parsed.data.fileContent) {
      try {
        const buffer = Buffer.from(parsed.data.fileContent, "base64");
        if (buffer.length !== sizeBytes) {
          errorResponse(res, 400, "VALIDATION_ERROR", "File size mismatch", { declared: sizeBytes, actual: buffer.length });
          return;
        }
        // Content sniffing: the client-declared MIME type must match the
        // actual file content. Undetectable (plain text-like) content is only
        // accepted when the declared type is itself text-like.
        const sniffed = await fileTypeFromBuffer(buffer);
        if (isBlockedContentMime(mimeType) || (sniffed && isBlockedContentMime(sniffed.mime))) {
          errorResponse(res, 400, "INVALID_FILE_TYPE", "HTML and SVG files are not allowed");
          return;
        }
        if (sniffed) {
          if (sniffed.mime !== mimeType) {
            errorResponse(res, 415, "UNSUPPORTED_MEDIA_TYPE", "Declared MIME type does not match file content", { declared: mimeType, detected: sniffed.mime });
            return;
          }
        } else if (!/^text\/|^application\/(json|xml|x-www-form-urlencoded)/.test(mimeType)) {
          errorResponse(res, 415, "UNSUPPORTED_MEDIA_TYPE", "File content does not match declared MIME type", { declared: mimeType, detected: null });
          return;
        }
        const checksum = sha256Hex(buffer);
        await putBuffer(storageKey, buffer, mimeType);
        // Insert (or re-point) the attachment record, then mark uploaded immediately
        if (existing) {
          await db
            .update(attachmentsTable)
            .set({
              fileName,
              mimeType,
              sizeBytes,
              storageKey,
              latestVersion: newVersion,
              status: "uploaded",
              uploadedBy,
              confirmedAt: new Date(),
            })
            .where(eq(attachmentsTable.id, fileId));
        } else {
          await db.insert(attachmentsTable).values({
            id: fileId,
            tenantId,
            entityType,
            entityId,
            fileName,
            mimeType,
            sizeBytes,
            storageKey,
            latestVersion: newVersion,
            status: "uploaded",
            uploadedBy,
            confirmedAt: new Date(),
          });
        }
        await db.insert(filesFileVersionsTable).values({
          id: crypto.randomUUID(),
          tenantId,
          fileId,
          versionNumber: newVersion,
          objectKey: storageKey,
          sizeBytes,
          contentType: mimeType,
          checksum,
          uploadedBy,
          status: "uploaded",
          confirmedAt: new Date(),
        });
        const updateResult = await pool.query(
          `UPDATE auth_tenants SET storage_used_bytes = storage_used_bytes + $2 WHERE id = $1 RETURNING storage_used_bytes, max_storage_bytes`,
          [tenantId, sizeBytes],
        );
        const updatedQuota = updateResult.rows[0] as { storage_used_bytes: string; max_storage_bytes: string | null } | undefined;
        if (updatedQuota?.max_storage_bytes) {
          await emitStorageThresholdAlerts(tenantId, Number(updatedQuota.storage_used_bytes || 0), Number(updatedQuota.max_storage_bytes));
        }
      } catch (err) {
        console.error("[files-service] upload (server-side) failed:", err);
        res.status(502).json({ error: "Upload to storage failed" });
        return;
      }
      let downloadUrl: string;
      try {
        downloadUrl = await generatePresignedGetUrl(storageKey);
      } catch {
        downloadUrl = "";
      }
      res.status(201).json({ fileId, version: newVersion, downloadUrl });
      return;
    }

    // Legacy flow: insert/update pending record and return presigned URL for client-side upload
    if (existing) {
      await db
        .update(attachmentsTable)
        .set({
          fileName,
          mimeType,
          sizeBytes,
          storageKey,
          latestVersion: newVersion,
          status: "pending",
          uploadedBy,
        })
        .where(eq(attachmentsTable.id, fileId));
    } else {
      await db.insert(attachmentsTable).values({
        id: fileId,
        tenantId,
        entityType,
        entityId,
        fileName,
        mimeType,
        sizeBytes,
        storageKey,
        latestVersion: newVersion,
        status: "pending",
        uploadedBy,
      });
    }
    await db.insert(filesFileVersionsTable).values({
      id: crypto.randomUUID(),
      tenantId,
      fileId,
      versionNumber: newVersion,
      objectKey: storageKey,
      sizeBytes,
      contentType: mimeType,
      checksum: null,
      uploadedBy,
      status: "pending",
      confirmedAt: null,
    });

    let presignedUrl: string;
    try {
      presignedUrl = await generatePresignedPutUrl(storageKey, mimeType);
    } catch {
      res.status(502).json({ error: "Storage error" });
      return;
    }

    res.status(201).json({ presignedUrl, fileId, version: newVersion });
  } catch (err) {
    console.error("[files-service] upload failed:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

/* ── POST /:fileId/confirm ── */
router.post("/:fileId/confirm", async (req: Request, res: Response) => {
  try {
    const { fileId } = req.params as { fileId: string };
    const tenantId = tid(req);
    const attachment = await db.query.attachmentsTable.findFirst({
      where: and(eq(attachmentsTable.id, fileId), eq(attachmentsTable.tenantId, tenantId)),
    });

    if (!attachment || attachment.status === "deleted" || attachment.status === "expired") {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }

    const userRole = role(req);
    const userId = uid(req);
    const isAuthorized =
      !attachment.uploadedBy ||
      attachment.uploadedBy === userId ||
      userRole === "admin" ||
      userRole === "manager";

    if (!isAuthorized) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const [updated] = await db
      .update(attachmentsTable)
      .set({ status: "uploaded", confirmedAt: new Date() })
      .where(and(eq(attachmentsTable.id, fileId), eq(attachmentsTable.tenantId, tenantId), ne(attachmentsTable.status, "uploaded")))
      .returning();

    if (!updated) {
      res.json({ status: "uploaded" });
      return;
    }

    // Confirm the version row that backs this attachment revision so the
    // version list reflects the confirmed state + timestamp.
    await db
      .update(filesFileVersionsTable)
      .set({ status: "uploaded", confirmedAt: new Date() })
      .where(and(
        eq(filesFileVersionsTable.fileId, fileId),
        eq(filesFileVersionsTable.versionNumber, updated.latestVersion),
        eq(filesFileVersionsTable.status, "pending"),
      ));
    // Verify the object actually exists in storage after confirm (S3 mode only).
    // PAR mode exposes no head/stat API — the existence check is skipped there.
    if (!process.env["OCI_PAR_URL"]) {
      try {
        await s3.send(new HeadObjectCommand({
          Bucket: process.env["S3_BUCKET"] ?? "opseron-files",
          Key: updated.storageKey,
        }));
      } catch (err) {
        const name = (err as { name?: string })?.name;
        const httpStatus = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
        if (name === "NotFound" || httpStatus === 404) {
          res.status(409).json({ error: "FILE_NOT_FOUND", message: "File object not found in storage" });
          return;
        }
        console.error(`[files] headObject check failed for ${updated.storageKey}:`, err);
      }
      // Content sniffing on the confirm path: fetch the first 4 KB of the
      // object and reject HTML/SVG payloads or declared/detected MIME mismatches.
      try {
        const obj = await s3.send(new GetObjectCommand({
          Bucket: process.env["S3_BUCKET"] ?? "opseron-files",
          Key: updated.storageKey,
          Range: "bytes=0-4095",
        }));
        const bytes = await obj.Body?.transformToByteArray();
        if (bytes && bytes.length > 0) {
          const sniffed = await fileTypeFromBuffer(Buffer.from(bytes));
          if (isBlockedContentMime(updated.mimeType) || (sniffed && isBlockedContentMime(sniffed.mime))) {
            res.status(400).json({ error: "INVALID_FILE_TYPE", message: "HTML and SVG files are not allowed" });
            return;
          }
          if (sniffed && sniffed.mime !== updated.mimeType) {
            res.status(409).json({
              error: "FILE_TYPE_MISMATCH",
              message: "Declared MIME type does not match file content",
              declared: updated.mimeType,
              detected: sniffed.mime,
            });
            return;
          }
        }
      } catch (err) {
        const name = (err as { name?: string })?.name;
        const httpStatus = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
        if (name === "NotFound" || httpStatus === 404) {
          res.status(409).json({ error: "FILE_NOT_FOUND", message: "File object not found in storage" });
          return;
        }
        console.error(`[files] content sniff check failed for ${updated.storageKey}:`, err);
      }
    }
    const updateResult = await pool.query(
      `UPDATE auth_tenants
       SET storage_used_bytes = storage_used_bytes + $2
       WHERE id = $1
       RETURNING storage_used_bytes, max_storage_bytes`,
      [tid(req), updated.sizeBytes],
    );
    const updatedQuota = updateResult.rows[0] as { storage_used_bytes: string; max_storage_bytes: string | null } | undefined;
    if (updatedQuota?.max_storage_bytes) {
      await emitStorageThresholdAlerts(
        tid(req),
        Number(updatedQuota.storage_used_bytes || 0),
        Number(updatedQuota.max_storage_bytes),
      );
    }

    res.json({ status: "uploaded" });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

/* ── GET / ── */
router.get("/", async (req: Request, res: Response) => {
  try {
    const { entityType, entityId } = req.query as Record<string, string>;

    if (!entityType || !entityId) {
      res.status(400).json({ error: "entityType and entityId are required" });
      return;
    }

    const conditions = [
      eq(attachmentsTable.tenantId, tid(req)),
      eq(attachmentsTable.entityType, entityType),
      eq(attachmentsTable.entityId, entityId),
      eq(attachmentsTable.status, "uploaded"),
    ];
    const userRole = role(req);
    const userId = uid(req);
    // Admin/manager see all tenant files; regular users see only their own uploads
    if (userRole !== "admin" && userRole !== "manager") {
      conditions.push(eq(attachmentsTable.uploadedBy, userId));
    }
    // Branch-scoped entity types: only show files attached to records in the
    // requester's branch (branch_id NULL rows are tenant-global, visible everywhere).
    const branchId = bid(req);
    const branchTable = BRANCH_SCOPED_ENTITY_TYPES.has(entityType) ? ENTITY_TYPE_TABLES[entityType] : undefined;
    if (branchId && branchTable) {
      conditions.push(
        sql`${attachmentsTable.entityId} IN (SELECT id::text FROM ${sql.raw(branchTable)} WHERE tenant_id = ${tid(req)} AND (branch_id = ${branchId}::uuid OR branch_id IS NULL))`,
      );
    }

    const attachments = await db.query.attachmentsTable.findMany({
      where: and(...conditions),
    });

    res.json(attachments);
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

/* ── GET /:fileId/download ── */
router.get("/:fileId/download", async (req: Request, res: Response) => {
  try {
    const { fileId } = req.params as { fileId: string };
    const attachment = await db.query.attachmentsTable.findFirst({
      where: and(eq(attachmentsTable.id, fileId), eq(attachmentsTable.tenantId, tid(req))),
    });

    if (!attachment || attachment.status === "deleted" || attachment.status === "expired") {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }

    const userRole = role(req);
    const userId = uid(req);
    const isAuthorized =
      attachment.uploadedBy === userId ||
      userRole === "admin" ||
      userRole === "manager";

    if (!isAuthorized) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    let downloadUrl: string;
    try {
      downloadUrl = await generatePresignedGetUrl(attachment.storageKey);
    } catch {
      res.status(502).json({ error: "Storage error" });
      return;
    }

    void emitAuditEvent(tid(req), uid(req), "FILE_DOWNLOAD", "attachment", attachment.id, "files-service", "success", {
      fileName: attachment.fileName,
      entityType: attachment.entityType,
      entityId: attachment.entityId,
      sizeBytes: attachment.sizeBytes,
    });

    res.json({ downloadUrl });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

/* ── GET /:fileId/versions ── */
router.get("/:fileId/versions", async (req: Request, res: Response) => {
  try {
    const { fileId } = req.params as { fileId: string };
    const tenantId = tid(req);
    const userId = uid(req);

    const attachment = await db.query.attachmentsTable.findFirst({
      where: and(eq(attachmentsTable.id, fileId), eq(attachmentsTable.tenantId, tenantId)),
    });

    if (!attachment || attachment.status === "deleted" || attachment.status === "expired") {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }

    const userRole = role(req);
    const isAuthorized =
      attachment.uploadedBy === userId ||
      userRole === "admin" ||
      userRole === "manager";

    if (!isAuthorized) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    if (!(await assertBranchScopedAccess(attachment.entityType, attachment.entityId, attachment.tenantId, bid(req)))) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const versions = await db.query.filesFileVersionsTable.findMany({
      where: eq(filesFileVersionsTable.fileId, fileId),
      orderBy: desc(filesFileVersionsTable.versionNumber),
    });

    // Legacy attachments created before versioning have no version rows — the
    // current attachment row itself is the only revision.
    const rows = versions.length > 0 ? versions : [{
      id: attachment.id,
      tenantId: attachment.tenantId,
      fileId: attachment.id,
      versionNumber: 1,
      objectKey: attachment.storageKey,
      sizeBytes: attachment.sizeBytes,
      contentType: attachment.mimeType,
      checksum: null,
      uploadedBy: attachment.uploadedBy,
      status: attachment.status,
      confirmedAt: attachment.confirmedAt,
      createdAt: attachment.createdAt,
    }];

    res.json({ fileId: attachment.id, fileName: attachment.fileName, latestVersion: attachment.latestVersion, versions: rows });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

/* ── GET /:fileId/versions/:version ── */
router.get("/:fileId/versions/:version", async (req: Request, res: Response) => {
  try {
    const { fileId, version } = req.params as { fileId: string; version: string };
    const tenantId = tid(req);
    const userId = uid(req);
    const versionNum = parseInt(version, 10);

    const attachment = await db.query.attachmentsTable.findFirst({
      where: and(eq(attachmentsTable.id, fileId), eq(attachmentsTable.tenantId, tenantId)),
    });

    if (!attachment || attachment.status === "deleted" || attachment.status === "expired") {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }

    const userRole = role(req);
    const isAuthorized =
      attachment.uploadedBy === userId ||
      userRole === "admin" ||
      userRole === "manager";

    if (!isAuthorized) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    if (!(await assertBranchScopedAccess(attachment.entityType, attachment.entityId, attachment.tenantId, bid(req)))) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const versionRecord = await db.query.filesFileVersionsTable.findFirst({
      where: and(
        eq(filesFileVersionsTable.fileId, fileId),
        eq(filesFileVersionsTable.versionNumber, versionNum),
      ),
    });

    if (!versionRecord) {
      res.status(404).json({ error: "Version not found" });
      return;
    }

    let presignedUrl: string;
    try {
      presignedUrl = await generatePresignedGetUrl(versionRecord.objectKey);
    } catch {
      res.status(502).json({ error: "Storage error" });
      return;
    }

    void emitAuditEvent(tenantId, userId, "FILE_DOWNLOAD", "attachment_version", fileId, "files-service", "success", {
      fileName: attachment.fileName,
      version: versionRecord.versionNumber,
      sizeBytes: versionRecord.sizeBytes,
    });

    res.json({ downloadUrl: presignedUrl, version: versionRecord.versionNumber, storageKey: versionRecord.objectKey });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

/* ── POST /:fileId/versions/restore ── */
router.post("/:fileId/versions/restore", async (req: Request, res: Response) => {
  try {
    const { fileId } = req.params as { fileId: string };
    const tenantId = tid(req);
    const userId = uid(req);

    const restoreSchema = z.object({ version: z.number().int().positive() });
    const parsed = restoreSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() });
      return;
    }
    const { version: versionNum } = parsed.data;

    const attachment = await db.query.attachmentsTable.findFirst({
      where: and(eq(attachmentsTable.id, fileId), eq(attachmentsTable.tenantId, tenantId)),
    });

    if (!attachment || attachment.status === "deleted" || attachment.status === "expired") {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }

    const userRole = role(req);
    const isAuthorized =
      attachment.uploadedBy === userId ||
      userRole === "admin" ||
      userRole === "manager";

    if (!isAuthorized) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    if (!(await assertBranchScopedAccess(attachment.entityType, attachment.entityId, attachment.tenantId, bid(req)))) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const versionRecord = await db.query.filesFileVersionsTable.findFirst({
      where: and(
        eq(filesFileVersionsTable.fileId, fileId),
        eq(filesFileVersionsTable.versionNumber, versionNum),
      ),
    });

    if (!versionRecord) {
      res.status(404).json({ error: "Version not found" });
      return;
    }

    if (versionRecord.status !== "uploaded") {
      res.status(409).json({ error: "VERSION_NOT_CONFIRMED", message: "Only confirmed versions can be restored" });
      return;
    }

    // Restore = re-point the attachment's active object to this version. No new
    // object is uploaded; the revision retains its objectKey. latest_version
    // moves to the restored version number, and any later version remains
    // available in the version list.
    await db
      .update(attachmentsTable)
      .set({ storageKey: versionRecord.objectKey, mimeType: versionRecord.contentType, latestVersion: versionNum })
      .where(eq(attachmentsTable.id, fileId));

    void emitAuditEvent(tenantId, userId, "FILE_VERSION_RESTORE", "attachment", fileId, "files-service", "success", {
      fileName: attachment.fileName,
      version: versionNum,
    });

    res.json({ fileId: attachment.id, latestVersion: versionNum, restoredVersion: versionNum });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

/* ── DELETE /:fileId/versions/:version ── */
router.delete("/:fileId/versions/:version", async (req: Request, res: Response) => {
  try {
    const { fileId, version } = req.params as { fileId: string; version: string };
    const tenantId = tid(req);
    const userId = uid(req);
    const versionNum = parseInt(version, 10);

    const attachment = await db.query.attachmentsTable.findFirst({
      where: and(eq(attachmentsTable.id, fileId), eq(attachmentsTable.tenantId, tenantId)),
    });

    if (!attachment || attachment.status === "deleted" || attachment.status === "expired") {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }

    const userRole = role(req);
    const isAuthorized =
      attachment.uploadedBy === userId ||
      userRole === "admin" ||
      userRole === "manager";

    if (!isAuthorized) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    if (!(await assertBranchScopedAccess(attachment.entityType, attachment.entityId, attachment.tenantId, bid(req)))) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const versionRecord = await db.query.filesFileVersionsTable.findFirst({
      where: and(
        eq(filesFileVersionsTable.fileId, fileId),
        eq(filesFileVersionsTable.versionNumber, versionNum),
      ),
    });

    if (!versionRecord) {
      res.status(404).json({ error: "Version not found" });
      return;
    }

    // Keep at least one version — the latest may not be deleted directly.
    if (versionRecord.versionNumber === attachment.latestVersion) {
      res.status(409).json({ error: "VERSION_IS_CURRENT", message: "Cannot delete the current version" });
      return;
    }

    // If this version's object is also the attachment's active object (e.g. it
    // was restored), deleting the object would break the live download.
    const isActiveObject = versionRecord.objectKey === attachment.storageKey;
    if (!isActiveObject) {
      try {
        await deleteObject(versionRecord.objectKey);
      } catch {
        res.status(502).json({ error: "Storage error" });
        return;
      }
    }

    // Quota rollback only for confirmed versions (pending uploads were never charged).
    if (versionRecord.status === "uploaded") {
      await pool.query(
        `UPDATE auth_tenants SET storage_used_bytes = GREATEST(storage_used_bytes - $2, 0) WHERE id = $1`,
        [tenantId, versionRecord.sizeBytes],
      );
    }

    await db.delete(filesFileVersionsTable).where(and(
      eq(filesFileVersionsTable.fileId, fileId),
      eq(filesFileVersionsTable.versionNumber, versionNum),
    ));

    void emitAuditEvent(tenantId, userId, "FILE_VERSION_DELETE", "attachment", fileId, "files-service", "success", {
      fileName: attachment.fileName,
      version: versionNum,
    });

    res.status(204).send();
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

/* ── GET /:fileId/preview ── */
router.get("/:fileId/preview", async (req: Request, res: Response) => {
  try {
    const { fileId } = req.params as { fileId: string };
    const tenantId = tid(req);
    const userId = uid(req);

    const attachment = await db.query.attachmentsTable.findFirst({
      where: and(eq(attachmentsTable.id, fileId), eq(attachmentsTable.tenantId, tenantId)),
    });

    if (!attachment || attachment.status === "deleted" || attachment.status === "expired") {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }

    const userRole = role(req);
    const isAuthorized =
      attachment.uploadedBy === userId ||
      userRole === "admin" ||
      userRole === "manager";

    if (!isAuthorized) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    if (!(await assertBranchScopedAccess(attachment.entityType, attachment.entityId, attachment.tenantId, bid(req)))) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const kind = previewKind(attachment.mimeType);
    if (!kind) {
      res.status(415).json({ previewable: false, reason: "Unsupported or blocked file type" });
      return;
    }

    void emitAuditEvent(tenantId, userId, "FILE_PREVIEW", "attachment", fileId, "files-service", "success", {
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      sizeBytes: attachment.sizeBytes,
    });

    if (kind === "text") {
      let preview: { text: string; truncated: boolean };
      try {
        preview = await readObjectText(attachment.storageKey, PREVIEW_TEXT_LIMIT_BYTES);
      } catch {
        res.status(502).json({ error: "Storage error" });
        return;
      }
      res.json({ previewable: true, kind: "text", mimeType: attachment.mimeType, sizeBytes: attachment.sizeBytes, ...preview });
      return;
    }

    // image/pdf: stream the object inline with range support.
    const range = req.headers.range;
    res.setHeader("Content-Disposition", `inline; filename="${attachment.fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}"`);

    if (process.env["OCI_PAR_URL"]) {
      const baseUrl = process.env["OCI_PAR_URL"].replace(/\/+$/, "");
      const headers: Record<string, string> = {};
      if (range) headers["Range"] = range;
      const upstream = await fetch(`${baseUrl}/${encodeURIComponent(attachment.storageKey)}`, { headers });
      res.status(upstream.status);
      res.setHeader("Content-Type", attachment.mimeType);
      for (const h of ["Content-Length", "Content-Range", "Accept-Ranges"]) {
        const v = upstream.headers.get(h);
        if (v) res.setHeader(h, v);
      }
      if (!upstream.body) {
        res.end();
        return;
      }
      const reader = upstream.body.getReader();
      const pump = async (): Promise<void> => {
        const { done, value } = await reader.read();
        if (done) {
          res.end();
          return;
        }
        res.write(Buffer.from(value));
        await pump();
      };
      await pump();
      return;
    }

    const obj = await s3.send(new GetObjectCommand({
      Bucket: process.env["S3_BUCKET"] ?? "opseron-files",
      Key: attachment.storageKey,
      ...(range ? { Range: range } : {}),
    }));
    res.status(obj.ContentRange ? 206 : 200);
    res.setHeader("Content-Type", attachment.mimeType);
    if (obj.ContentLength !== undefined) res.setHeader("Content-Length", String(obj.ContentLength));
    if (obj.ContentRange) res.setHeader("Content-Range", obj.ContentRange);
    if (obj.AcceptRanges) res.setHeader("Accept-Ranges", obj.AcceptRanges);
    if (obj.Body) {
      (obj.Body as unknown as NodeJS.ReadableStream).pipe(res);
    } else {
      res.end();
    }
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

/* ── DELETE /:fileId ── */
router.delete("/:fileId", async (req: Request, res: Response) => {
  try {
    const { fileId } = req.params as { fileId: string };
    const attachment = await db.query.attachmentsTable.findFirst({
      where: and(eq(attachmentsTable.id, fileId), eq(attachmentsTable.tenantId, tid(req))),
    });

    if (!attachment || attachment.status === "deleted") {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }

    const userRole = role(req);
    const userId = uid(req);
    const isAuthorized =
      attachment.uploadedBy === userId ||
      userRole === "admin" ||
      userRole === "manager";

    if (!isAuthorized) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    try {
      await deleteObject(attachment.storageKey);
    } catch {
      res.status(502).json({ error: "Storage error" });
      return;
    }

    await db
      .update(attachmentsTable)
      .set({ status: "deleted", deletedAt: new Date() })
      .where(eq(attachmentsTable.id, fileId));
    const updateResult = await pool.query(
      `UPDATE auth_tenants
       SET storage_used_bytes = GREATEST(storage_used_bytes - $2, 0)
       WHERE id = $1
       RETURNING storage_used_bytes, max_storage_bytes`,
      [tid(req), attachment.sizeBytes],
    );
    const updatedQuota = updateResult.rows[0] as { storage_used_bytes: string; max_storage_bytes: string | null } | undefined;
    if (updatedQuota?.max_storage_bytes) {
      await emitStorageThresholdAlerts(
        tid(req),
        Number(updatedQuota.storage_used_bytes || 0),
        Number(updatedQuota.max_storage_bytes),
      );
    }

    res.status(204).send();
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

export { router as filesRouter };
