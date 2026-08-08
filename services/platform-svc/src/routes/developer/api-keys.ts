import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { eq, and, gte, count } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { randomUUID } from "crypto";
import { db } from "../../db.js";
import {
  developerApiKeysTable,
  developerApiKeyUsageTable,
  developerApiKeyRateLimitsTable,
} from "../../schema/index.js";

export const apiKeysRouter = Router();

const BCRYPT_ROUNDS = 10;

function generateApiKey(): { full: string; prefix: string } {
  const random = randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");
  const full = `vf_${random}`;
  return { full, prefix: full.slice(0, 12) };
}

const createKeySchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  scopes: z.array(z.string()).default([]),
  expiresAt: z.string().datetime().optional(),
});

// ── Scope validation middleware ───────────────────────────────────────────────

/**
 * Middleware that validates an API key's scope against the required scope.
 * Reads `x-api-key` header and `x-required-scope` header.
 * Attaches `req.apiKey = { id, tenantId, scopes }` on success.
 */
export async function validateApiKeyScope(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const rawKey = req.headers["x-api-key"] as string | undefined;
  const requiredScope = req.headers["x-required-scope"] as string | undefined;

  if (!rawKey) {
    res.status(401).json({ error: "MISSING_API_KEY" });
    return;
  }

  // Two-step lookup: first find candidates by keyPrefix (first 12 chars), then bcrypt-compare
  const prefix = rawKey.slice(0, 12);
  const candidates = await db
    .select()
    .from(developerApiKeysTable)
    .where(eq(developerApiKeysTable.keyPrefix, prefix));

  let matchedKey: (typeof candidates)[0] | undefined;
  for (const candidate of candidates) {
    const match = await bcrypt.compare(rawKey, candidate.keyHash);
    if (match) {
      matchedKey = candidate;
      break;
    }
  }

  if (!matchedKey) {
    console.error("[validateApiKeyScope] API key not found for prefix:", prefix);
    res.status(401).json({ error: "INVALID_API_KEY" });
    return;
  }

  // Check revocation
  if (matchedKey.isRevoked) {
    console.error("[validateApiKeyScope] Revoked API key used:", matchedKey.id);
    res.status(401).json({ error: "API_KEY_REVOKED" });
    return;
  }

  // Check expiry
  if (matchedKey.expiresAt && matchedKey.expiresAt < new Date()) {
    console.error("[validateApiKeyScope] Expired API key used:", matchedKey.id);
    res.status(401).json({ error: "API_KEY_EXPIRED" });
    return;
  }

  const keyScopes = (matchedKey.scopes as string[]) ?? [];

  // Check scope if required
  if (requiredScope) {
    if (!keyScopes.includes(requiredScope)) {
      console.error(
        "[validateApiKeyScope] Insufficient scope for key:",
        matchedKey.id,
        "required:",
        requiredScope,
        "provided:",
        keyScopes,
      );
      res.status(403).json({
        error: "INSUFFICIENT_SCOPE",
        required: requiredScope,
        provided: keyScopes,
      });
      return;
    }
  }

  // Attach key info to request
  (req as Request & { apiKey: { id: string; tenantId: string; scopes: string[] } }).apiKey = {
    id: matchedKey.id,
    tenantId: matchedKey.tenantId,
    scopes: keyScopes,
  };

  next();
}

// ── Routes ────────────────────────────────────────────────────────────────────

// GET /api-keys
apiKeysRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const keys = await db
    .select({
      id: developerApiKeysTable.id,
      name: developerApiKeysTable.name,
      description: developerApiKeysTable.description,
      keyPrefix: developerApiKeysTable.keyPrefix,
      scopes: developerApiKeysTable.scopes,
      expiresAt: developerApiKeysTable.expiresAt,
      isRevoked: developerApiKeysTable.isRevoked,
      revokedAt: developerApiKeysTable.revokedAt,
      createdById: developerApiKeysTable.createdById,
      createdAt: developerApiKeysTable.createdAt,
    })
    .from(developerApiKeysTable)
    .where(eq(developerApiKeysTable.tenantId, tenantId));

  return res.json(keys);
});

// POST /api-keys — returns full key exactly once
apiKeysRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });
  if (!userId) return res.status(400).json({ error: "Missing x-user-id header" });

  const parsed = createKeySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { full, prefix } = generateApiKey();
  const keyHash = await bcrypt.hash(full, BCRYPT_ROUNDS);

  const [key] = await db
    .insert(developerApiKeysTable)
    .values({
      tenantId,
      name: parsed.data.name,
      description: parsed.data.description,
      keyHash,
      keyPrefix: prefix,
      scopes: parsed.data.scopes,
      expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null,
      createdById: userId,
    })
    .returning({
      id: developerApiKeysTable.id,
      name: developerApiKeysTable.name,
      description: developerApiKeysTable.description,
      keyPrefix: developerApiKeysTable.keyPrefix,
      scopes: developerApiKeysTable.scopes,
      expiresAt: developerApiKeysTable.expiresAt,
      createdAt: developerApiKeysTable.createdAt,
    });

  // Return full key value exactly once — never stored in plaintext
  return res.status(201).json({ ...key, key: full });
});

// GET /api-keys/:id
apiKeysRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [key] = await db
    .select()
    .from(developerApiKeysTable)
    .where(
      and(
        eq(developerApiKeysTable.id, req.params.id as string),
        eq(developerApiKeysTable.tenantId, tenantId),
      ),
    );

  if (!key) return res.status(404).json({ error: "NOT_FOUND" });
  return res.json({
    id: key.id,
    name: key.name,
    description: key.description,
    keyPrefix: key.keyPrefix,
    scopes: key.scopes,
    expiresAt: key.expiresAt,
    isRevoked: key.isRevoked,
    revokedAt: key.revokedAt,
    createdById: key.createdById,
    createdAt: key.createdAt,
  });
});

// POST /api-keys/:id/revoke
apiKeysRouter.post("/:id/revoke", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [updated] = await db
    .update(developerApiKeysTable)
    .set({ isRevoked: true, revokedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(developerApiKeysTable.id, req.params.id as string),
        eq(developerApiKeysTable.tenantId, tenantId),
      ),
    )
    .returning({ id: developerApiKeysTable.id });

  if (!updated) return res.status(404).json({ error: "NOT_FOUND" });
  return res.json({ success: true });
});

// GET /api-keys/:id/usage — sliding-window count (60s)
apiKeysRouter.get("/:id/usage", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const now = new Date();
  const windowStart = new Date(Date.now() - 60_000);

  // Count requests in the sliding window
  const [result] = await db
    .select({ requestCount: count() })
    .from(developerApiKeyUsageTable)
    .where(
      and(
        eq(developerApiKeyUsageTable.apiKeyId, req.params.id as string),
        eq(developerApiKeyUsageTable.tenantId, tenantId),
        gte(developerApiKeyUsageTable.recordedAt, windowStart),
      ),
    );

  // Fetch rate limit (default 60 rpm)
  const [rateLimit] = await db
    .select({ requestsPerMinute: developerApiKeyRateLimitsTable.requestsPerMinute })
    .from(developerApiKeyRateLimitsTable)
    .where(
      and(
        eq(developerApiKeyRateLimitsTable.apiKeyId, req.params.id as string),
        eq(developerApiKeyRateLimitsTable.tenantId, tenantId),
      ),
    );

  return res.json({
    apiKeyId: req.params.id,
    windowStart,
    windowEnd: now,
    requestCount: result?.requestCount ?? 0,
    requestsPerMinute: rateLimit?.requestsPerMinute ?? 60,
  });
});

// GET /api-keys/:id/rate-limit
apiKeysRouter.get("/:id/rate-limit", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [row] = await db
    .select()
    .from(developerApiKeyRateLimitsTable)
    .where(
      and(
        eq(developerApiKeyRateLimitsTable.apiKeyId, req.params.id as string),
        eq(developerApiKeyRateLimitsTable.tenantId, tenantId),
      ),
    );

  if (!row) {
    return res.json({ apiKeyId: req.params.id, requestsPerMinute: 60 });
  }

  return res.json(row);
});

const rateLimitSchema = z.object({
  requestsPerMinute: z.number().int().positive(),
});

// PUT /api-keys/:id/rate-limit
apiKeysRouter.put("/:id/rate-limit", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = rateLimitSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { requestsPerMinute } = parsed.data;

  // Upsert rate limit row
  const [row] = await db
    .insert(developerApiKeyRateLimitsTable)
    .values({
      tenantId,
      apiKeyId: req.params.id as string,
      requestsPerMinute,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [developerApiKeyRateLimitsTable.apiKeyId],
      set: { requestsPerMinute, updatedAt: new Date() },
    })
    .returning();

  // Next 60-second window boundary
  const nextWindowAt = new Date(Math.ceil(Date.now() / 60_000) * 60_000);

  return res.json({ ...row, nextWindowAt });
});
