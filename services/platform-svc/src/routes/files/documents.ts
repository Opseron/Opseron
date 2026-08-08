import { Router, Request, Response } from "express";
import { eq, and, desc } from "drizzle-orm";
import { z } from "zod";
import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { db, pool } from "../../db.js";
import {
  filesDocumentsTable,
  filesDocumentVersionsTable,
  filesDocumentPermissionsTable,
} from "../../schema/index.js";
import { generatePresignedPutUrl, generatePresignedGetUrl, deleteObject, s3 } from "../../s3.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

const router = Router();
const STORAGE_ALERT_WINDOW_MS = 24 * 60 * 60 * 1000;
const storageAlertCache = new Map<string, number>();

async function emitStorageThresholdAlerts(tenantId: string, storageUsedBytes: number, maxStorageBytes: number): Promise<void> {
  if (!maxStorageBytes || maxStorageBytes <= 0) return;
  const usage = storageUsedBytes / maxStorageBytes;
  const threshold = usage >= 0.95 ? 95 : usage >= 0.8 ? 80 : 0;
  if (!threshold) return;
  const dedupeKey = `${tenantId}:${threshold}`;
  const now = Date.now();
  const last = storageAlertCache.get(dedupeKey);
  if (last && now - last < STORAGE_ALERT_WINDOW_MS) return;

  const admins = await pool.query(
    `SELECT id FROM auth_users WHERE tenant_id = $1 AND role = 'admin' AND is_active = true`,
    [tenantId],
  );
  if (!admins.rows.length) return;
  const notificationUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://people-svc:3010";
  const type = threshold === 95 ? "tier_storage_alert_95" : "tier_storage_alert_80";
  const title = threshold === 95 ? "tier.storage_alert_95_percent" : "tier.storage_alert_80_percent";
  await Promise.all(admins.rows.map(async (row) => {
    await fetch(`${notificationUrl}/api/notifications/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
      body: JSON.stringify({
        userId: row.id,
        type,
        title,
        body: title,
        entityType: "settings",
        entityId: null,
        channel: "in_app",
      }),
    }).catch(() => undefined);
  }));
  storageAlertCache.set(dedupeKey, now);
}

const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;
const role = (req: Request) => req.headers["x-user-role"] as string;

const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB per-file cap

// MIME allowlist duplicated from files.ts — kept in sync with the attachment upload policy.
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

function slugFromName(name: string): string {
  const base = name.replace(/\.[^.]*$/, "").trim();
  const slug = base.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
  return slug || "file";
}

// ── Permission check helper ──────────────────────────────────────────────────

async function canAccess(documentId: string, tenantId: string, userId: string): Promise<boolean> {
  const perm = await db.query.filesDocumentPermissionsTable.findFirst({
    where: and(
      eq(filesDocumentPermissionsTable.documentId, documentId),
      eq(filesDocumentPermissionsTable.tenantId, tenantId),
    ),
  });

  if (!perm) {
    // No permission record — check ownership
    const doc = await db.query.filesDocumentsTable.findFirst({
      where: and(
        eq(filesDocumentsTable.id, documentId),
        eq(filesDocumentsTable.tenantId, tenantId),
      ),
    });
    return doc?.ownerId === userId;
  }

  if (perm.visibility === "tenant") return true;
  if (perm.visibility === "team") return (perm.memberIds ?? []).includes(userId);
  // private
  const doc = await db.query.filesDocumentsTable.findFirst({
    where: and(
      eq(filesDocumentsTable.id, documentId),
      eq(filesDocumentsTable.tenantId, tenantId),
    ),
  });
  return doc?.ownerId === userId;
}

/**
 * Authorization for destructive/mutating operations (delete, new version,
 * metadata edit). Read visibility is NOT sufficient: the caller must be the
 * owner, hold an admin/manager/editor role, or be explicitly listed in the
 * document's permission memberIds (even for tenant-visible documents).
 */
async function canMutate(documentId: string, tenantId: string, userId: string, userRole: string | undefined): Promise<boolean> {
  const [perm, doc] = await Promise.all([
    db.query.filesDocumentPermissionsTable.findFirst({
      where: and(
        eq(filesDocumentPermissionsTable.documentId, documentId),
        eq(filesDocumentPermissionsTable.tenantId, tenantId),
      ),
    }),
    db.query.filesDocumentsTable.findFirst({
      where: and(
        eq(filesDocumentsTable.id, documentId),
        eq(filesDocumentsTable.tenantId, tenantId),
      ),
    }),
  ]);

  // Unknown document — deny (caller should 404).
  if (!doc) return false;

  // Owner always
  if (doc.ownerId === userId) return true;

  // Explicit privileged roles
  if (userRole === "admin" || userRole === "manager" || userRole === "editor") return true;

  // Visibility grants mutation only to explicitly listed members
  if (!perm) return false;
  const members = perm.memberIds ?? [];
  if (perm.visibility === "team") return members.includes(userId);
  if (perm.visibility === "tenant") return members.includes(userId);
  return false; // private — owner only
}

// ── Zod schemas ──────────────────────────────────────────────────────────────

const createDocumentSchema = z.object({
  name: z.string().min(1),
  mimeType: z.string().min(1),
  sizeBytes: z.number().int().positive(),
}).refine((v) => isAllowedMimeType(v.mimeType), {
  path: ["mimeType"],
  message: "Unsupported file type",
});

const newVersionSchema = z.object({
  mimeType: z.string().min(1).optional(),
  sizeBytes: z.number().int().positive(),
}).refine((v) => !v.mimeType || isAllowedMimeType(v.mimeType), {
  path: ["mimeType"],
  message: "Unsupported file type",
});

const metadataSchema = z.object({
  category: z.string().optional(),
  tags: z.array(z.string()).optional(),
  description: z.string().optional(),
  customAttributes: z.record(z.unknown()).optional(),
});

const permissionSchema = z.object({
  visibility: z.enum(["private", "team", "tenant"]),
  memberIds: z.array(z.string()).optional(),
});

// ── POST /documents ──────────────────────────────────────────────────────────

router.post("/", async (req: Request, res: Response) => {
  try {
    const parsed = createDocumentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() });
      return;
    }

    const { name, mimeType, sizeBytes } = parsed.data;
    const tenantId = tid(req);
    const ownerId = uid(req);

    if (name.includes("..") || name.includes("/") || name.includes("\\")) {
      res.status(400).json({ error: "Invalid file name: must not contain '..', '/' or '\\'" });
      return;
    }

    if (sizeBytes > MAX_FILE_SIZE_BYTES) {
      res.status(400).json({ error: "File exceeds the 100 MB per-file size limit" });
      return;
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

    const documentId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const storageKey = `${tenantId}/documents/${documentId}/v1-${slugFromName(name)}-${crypto.randomUUID()}`;

    await db.insert(filesDocumentsTable).values({
      id: documentId,
      tenantId,
      name,
      mimeType,
      ownerId,
      latestVersion: 1,
    });

    await db.insert(filesDocumentVersionsTable).values({
      id: versionId,
      tenantId,
      documentId,
      version: 1,
      storageKey,
      sizeBytes,
      uploadedBy: ownerId,
      status: "pending",
    });

    // Default permission: private
    await db.insert(filesDocumentPermissionsTable).values({
      tenantId,
      documentId,
      visibility: "private",
    });

    let presignedUrl: string;
    try {
      presignedUrl = await generatePresignedPutUrl(storageKey, mimeType, sizeBytes);
    } catch {
      res.status(502).json({ error: "Storage error" });
      return;
    }

    res.status(201).json({ documentId, versionId, presignedUrl });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /documents/:id/versions ─────────────────────────────────────────────

router.post("/:id/versions", async (req: Request, res: Response) => {
  try {
    const { id: documentId } = req.params as { id: string };
    const tenantId = tid(req);
    const userId = uid(req);

    const parsed = newVersionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() });
      return;
    }

    const { sizeBytes } = parsed.data;

    if (sizeBytes > MAX_FILE_SIZE_BYTES) {
      res.status(400).json({ error: "File exceeds the 100 MB per-file size limit" });
      return;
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

    const allowed = await canMutate(documentId, tenantId, userId, role(req));
    if (!allowed) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const doc = await db.query.filesDocumentsTable.findFirst({
      where: and(
        eq(filesDocumentsTable.id, documentId),
        eq(filesDocumentsTable.tenantId, tenantId),
      ),
    });

    if (!doc) {
      res.status(404).json({ error: "Document not found" });
      return;
    }

    const newVersion = doc.latestVersion + 1;
    const mimeType = parsed.data.mimeType ?? doc.mimeType;
    const versionId = crypto.randomUUID();
    const storageKey = `${tenantId}/documents/${documentId}/v${newVersion}-${slugFromName(doc.name)}-${crypto.randomUUID()}`;

    await db
      .update(filesDocumentsTable)
      .set({ latestVersion: newVersion, updatedAt: new Date() })
      .where(eq(filesDocumentsTable.id, documentId));

    await db.insert(filesDocumentVersionsTable).values({
      id: versionId,
      tenantId,
      documentId,
      version: newVersion,
      storageKey,
      sizeBytes,
      uploadedBy: userId,
      status: "pending",
    });

    let presignedUrl: string;
    try {
      presignedUrl = await generatePresignedPutUrl(storageKey, mimeType, sizeBytes);
    } catch {
      res.status(502).json({ error: "Storage error" });
      return;
    }

    res.status(201).json({ documentId, versionId, version: newVersion, presignedUrl });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /documents/:id/confirm ───────────────────────────────────────────────
// Confirms a pending upload: verifies the object exists in storage (and its
// actual size matches the declared size), marks the version "confirmed", and
// applies the tenant storage quota.

router.post("/:id/confirm", async (req: Request, res: Response) => {
  try {
    const { id: documentId } = req.params as { id: string };
    const tenantId = tid(req);

    const version = await db.query.filesDocumentVersionsTable.findFirst({
      where: and(
        eq(filesDocumentVersionsTable.documentId, documentId),
        eq(filesDocumentVersionsTable.tenantId, tenantId),
        eq(filesDocumentVersionsTable.status, "pending"),
      ),
      orderBy: [desc(filesDocumentVersionsTable.version)],
    });

    if (!version) {
      const existing = await db.query.filesDocumentVersionsTable.findFirst({
        where: and(
          eq(filesDocumentVersionsTable.documentId, documentId),
          eq(filesDocumentVersionsTable.tenantId, tenantId),
        ),
      });
      if (!existing) {
        res.status(404).json({ error: "Document not found" });
        return;
      }
      // Already confirmed — idempotent, do not double-charge quota
      res.json({ status: "confirmed" });
      return;
    }

    // Verify the object actually exists in storage and its size matches the
    // declared sizeBytes (S3 mode only). PAR mode exposes no head/stat API.
    if (!process.env["OCI_PAR_URL"]) {
      try {
        const head = await s3.send(new HeadObjectCommand({
          Bucket: process.env["S3_BUCKET"] ?? "opseron-files",
          Key: version.storageKey,
        }));
        const actualSize = head.ContentLength;
        if (actualSize !== undefined && actualSize !== version.sizeBytes) {
          res.status(409).json({
            error: "SIZE_MISMATCH",
            message: "Uploaded object size does not match declared sizeBytes",
            declared: version.sizeBytes,
            actual: actualSize,
          });
          return;
        }
      } catch (err) {
        const name = (err as { name?: string })?.name;
        const httpStatus = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
        if (name === "NotFound" || httpStatus === 404) {
          res.status(409).json({ error: "FILE_NOT_FOUND", message: "File object not found in storage" });
          return;
        }
        console.error(`[documents] headObject check failed for ${version.storageKey}:`, err);
      }
    }

    await db
      .update(filesDocumentVersionsTable)
      .set({ status: "confirmed", confirmedAt: new Date() })
      .where(eq(filesDocumentVersionsTable.id, version.id));

    // Apply storage quota
    await pool.query(
      `UPDATE auth_tenants SET storage_used_bytes = storage_used_bytes + $2 WHERE id = $1`,
      [tenantId, version.sizeBytes],
    );

    res.json({ status: "confirmed" });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── GET /documents/:id/versions/:version ─────────────────────────────────────

router.get("/:id/versions/:version", async (req: Request, res: Response) => {
  try {
    const { id: documentId, version } = req.params as { id: string; version: string };
    const tenantId = tid(req);
    const userId = uid(req);

    const allowed = await canAccess(documentId, tenantId, userId);
    if (!allowed) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const versionNum = parseInt(version, 10);
    if (isNaN(versionNum)) {
      res.status(400).json({ error: "Invalid version number" });
      return;
    }

    const versionRecord = await db.query.filesDocumentVersionsTable.findFirst({
      where: and(
        eq(filesDocumentVersionsTable.documentId, documentId),
        eq(filesDocumentVersionsTable.tenantId, tenantId),
        eq(filesDocumentVersionsTable.version, versionNum),
      ),
    });

    if (!versionRecord) {
      res.status(404).json({ error: "Version not found" });
      return;
    }

    let presignedUrl: string;
    try {
      presignedUrl = await generatePresignedGetUrl(versionRecord.storageKey);
    } catch {
      res.status(502).json({ error: "Storage error" });
      return;
    }

    void emitAuditEvent(tenantId, userId, "FILE_DOWNLOAD", "document_version", versionRecord.id, "files-service", "success", {
      documentId,
      version: versionRecord.version,
      sizeBytes: versionRecord.sizeBytes,
    });

    res.json({ presignedUrl, version: versionRecord.version, storageKey: versionRecord.storageKey });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── GET /documents ────────────────────────────────────────────────────────────

router.get("/", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const userId = uid(req);

    const documents = await db.query.filesDocumentsTable.findMany({
      where: eq(filesDocumentsTable.tenantId, tenantId),
    });

    const accessible = (
      await Promise.all(
        documents.map(async (doc) => (
          (await canAccess(doc.id, tenantId, userId)) ? doc : null
        )),
      )
    ).filter((doc): doc is NonNullable<(typeof documents)[number]> => doc !== null);

    res.json(accessible);
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── GET /documents/:id ────────────────────────────────────────────────────────

router.get("/:id", async (req: Request, res: Response) => {
  try {
    const { id: documentId } = req.params as { id: string };
    const tenantId = tid(req);
    const userId = uid(req);

    const allowed = await canAccess(documentId, tenantId, userId);
    if (!allowed) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const doc = await db.query.filesDocumentsTable.findFirst({
      where: and(
        eq(filesDocumentsTable.id, documentId),
        eq(filesDocumentsTable.tenantId, tenantId),
      ),
    });

    if (!doc) {
      res.status(404).json({ error: "Document not found" });
      return;
    }

    res.json(doc);
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── DELETE /documents/:id ────────────────────────────────────────────────────

router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const { id: documentId } = req.params as { id: string };
    const tenantId = tid(req);
    const userId = uid(req);

    const allowed = await canMutate(documentId, tenantId, userId, role(req));
    if (!allowed) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const versions = await db.query.filesDocumentVersionsTable.findMany({
      where: and(
        eq(filesDocumentVersionsTable.documentId, documentId),
        eq(filesDocumentVersionsTable.tenantId, tenantId),
      ),
    });

    // Delete the underlying storage objects first (mirrors the attachment
    // delete flow) so a storage failure aborts before rows are removed.
    try {
      for (const version of versions) {
        await deleteObject(version.storageKey);
      }
    } catch {
      res.status(502).json({ error: "Storage error" });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.delete(filesDocumentVersionsTable).where(
        and(
          eq(filesDocumentVersionsTable.documentId, documentId),
          eq(filesDocumentVersionsTable.tenantId, tenantId),
        ),
      );
      await tx.delete(filesDocumentPermissionsTable).where(
        and(
          eq(filesDocumentPermissionsTable.documentId, documentId),
          eq(filesDocumentPermissionsTable.tenantId, tenantId),
        ),
      );
      await tx.delete(filesDocumentsTable).where(
        and(
          eq(filesDocumentsTable.id, documentId),
          eq(filesDocumentsTable.tenantId, tenantId),
        ),
      );
    });

    // Roll back quota for confirmed versions only (pending uploads were never
    // charged). Mirrors the attachment flow's GREATEST-decrement pattern.
    const confirmedBytes = versions
      .filter((v) => v.status === "confirmed")
      .reduce((sum, v) => sum + Number(v.sizeBytes || 0), 0);
    if (confirmedBytes > 0) {
      const updateResult = await pool.query(
        `UPDATE auth_tenants
         SET storage_used_bytes = GREATEST(storage_used_bytes - $2, 0)
         WHERE id = $1
         RETURNING storage_used_bytes, max_storage_bytes`,
        [tenantId, confirmedBytes],
      );
      const updatedQuota = updateResult.rows[0] as { storage_used_bytes: string; max_storage_bytes: string | null } | undefined;
      if (updatedQuota?.max_storage_bytes) {
        await emitStorageThresholdAlerts(
          tenantId,
          Number(updatedQuota.storage_used_bytes || 0),
          Number(updatedQuota.max_storage_bytes),
        );
      }
    }

    res.status(204).send();
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── PATCH /documents/:id/metadata ────────────────────────────────────────────

router.patch("/:id/metadata", async (req: Request, res: Response) => {
  try {
    const { id: documentId } = req.params as { id: string };
    const tenantId = tid(req);
    const userId = uid(req);

    const allowed = await canMutate(documentId, tenantId, userId, role(req));
    if (!allowed) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const parsed = metadataSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() });
      return;
    }

    const { category, tags, description, customAttributes } = parsed.data;

    const [updated] = await db
      .update(filesDocumentsTable)
      .set({
        ...(category !== undefined && { category }),
        ...(tags !== undefined && { tags }),
        ...(description !== undefined && { description }),
        ...(customAttributes !== undefined && { customAttributes }),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(filesDocumentsTable.id, documentId),
          eq(filesDocumentsTable.tenantId, tenantId),
        ),
      )
      .returning();

    if (!updated) {
      res.status(404).json({ error: "Document not found" });
      return;
    }

    res.json(updated);
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /documents/:id/permissions ──────────────────────────────────────────

router.post("/:id/permissions", async (req: Request, res: Response) => {
  try {
    const { id: documentId } = req.params as { id: string };
    const tenantId = tid(req);
    const userId = uid(req);

    // Only owner can set permissions
    const doc = await db.query.filesDocumentsTable.findFirst({
      where: and(
        eq(filesDocumentsTable.id, documentId),
        eq(filesDocumentsTable.tenantId, tenantId),
      ),
    });

    if (!doc) {
      res.status(404).json({ error: "Document not found" });
      return;
    }

    if (doc.ownerId !== userId) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const parsed = permissionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() });
      return;
    }

    const { visibility, memberIds } = parsed.data;

    // Upsert: update existing or insert new
    const existing = await db.query.filesDocumentPermissionsTable.findFirst({
      where: and(
        eq(filesDocumentPermissionsTable.documentId, documentId),
        eq(filesDocumentPermissionsTable.tenantId, tenantId),
      ),
    });

    if (existing) {
      await db
        .update(filesDocumentPermissionsTable)
        .set({ visibility, memberIds: memberIds ?? null, updatedAt: new Date() })
        .where(eq(filesDocumentPermissionsTable.id, existing.id));
    } else {
      await db.insert(filesDocumentPermissionsTable).values({
        tenantId,
        documentId,
        visibility,
        memberIds: memberIds ?? null,
      });
    }

    res.json({ documentId, visibility, memberIds: memberIds ?? [] });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

export { router as documentsRouter };
