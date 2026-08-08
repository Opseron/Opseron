import { Router } from "express";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { randomUUID } from "crypto";
import { db } from "../../db.js";
import {
  developerOAuthAppsTable,
  developerOAuthAuthCodesTable,
  developerOAuthTokensTable,
} from "../../schema/index.js";

export const oauthRouter = Router();

const BCRYPT_ROUNDS = 10;

const createAppSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  redirectUris: z.array(z.string()),
  scopes: z.array(z.string()),
  isPublic: z.boolean().optional(),
});

// POST /oauth/apps — register a new OAuth app
oauthRouter.post("/apps", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });
  if (!userId) return res.status(400).json({ error: "Missing x-user-id header" });

  const parsed = createAppSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const clientId = `oauth_${randomUUID()}`;
  const clientSecret = `secret_${randomUUID()}`;
  const clientSecretHash = await bcrypt.hash(clientSecret, BCRYPT_ROUNDS);

  const [app] = await db
    .insert(developerOAuthAppsTable)
    .values({
      tenantId,
      name: parsed.data.name,
      description: parsed.data.description,
      clientId,
      clientSecretHash,
      redirectUris: parsed.data.redirectUris,
      scopes: parsed.data.scopes,
      isPublic: parsed.data.isPublic ?? false,
      createdById: userId,
    })
    .returning({
      id: developerOAuthAppsTable.id,
      tenantId: developerOAuthAppsTable.tenantId,
      name: developerOAuthAppsTable.name,
      description: developerOAuthAppsTable.description,
      clientId: developerOAuthAppsTable.clientId,
      redirectUris: developerOAuthAppsTable.redirectUris,
      scopes: developerOAuthAppsTable.scopes,
      isPublic: developerOAuthAppsTable.isPublic,
      installCount: developerOAuthAppsTable.installCount,
      createdById: developerOAuthAppsTable.createdById,
      createdAt: developerOAuthAppsTable.createdAt,
      updatedAt: developerOAuthAppsTable.updatedAt,
    });

  // Return clientSecret plaintext exactly once — never stored
  return res.status(201).json({ ...app, clientSecret });
});

// GET /oauth/apps — list all OAuth apps for the tenant
oauthRouter.get("/apps", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const apps = await db
    .select({
      id: developerOAuthAppsTable.id,
      tenantId: developerOAuthAppsTable.tenantId,
      name: developerOAuthAppsTable.name,
      description: developerOAuthAppsTable.description,
      clientId: developerOAuthAppsTable.clientId,
      redirectUris: developerOAuthAppsTable.redirectUris,
      scopes: developerOAuthAppsTable.scopes,
      isPublic: developerOAuthAppsTable.isPublic,
      installCount: developerOAuthAppsTable.installCount,
      createdById: developerOAuthAppsTable.createdById,
      createdAt: developerOAuthAppsTable.createdAt,
      updatedAt: developerOAuthAppsTable.updatedAt,
    })
    .from(developerOAuthAppsTable)
    .where(eq(developerOAuthAppsTable.tenantId, tenantId));

  return res.json(apps);
});

// ── POST /oauth/authorize — issue authorization code after user consent ────────

const authorizeSchema = z.object({
  clientId: z.string(),
  redirectUri: z.string(),
  scopes: z.array(z.string()),
  state: z.string().optional(),
});

oauthRouter.post("/authorize", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });
  if (!userId) return res.status(400).json({ error: "Missing x-user-id header" });

  const parsed = authorizeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { clientId, redirectUri, scopes, state } = parsed.data;

  const [app] = await db
    .select()
    .from(developerOAuthAppsTable)
    .where(eq(developerOAuthAppsTable.clientId, clientId));

  if (!app) return res.status(401).json({ error: "APP_NOT_FOUND" });

  const appRedirectUris = app.redirectUris as string[];
  if (!appRedirectUris.includes(redirectUri)) {
    return res.status(401).json({ error: "REDIRECT_URI_MISMATCH" });
  }

  const appScopes = app.scopes as string[];
  const invalidScope = scopes.find((s) => !appScopes.includes(s));
  if (invalidScope) return res.status(401).json({ error: "SCOPE_NOT_ALLOWED" });

  const code = `code_${randomUUID()}`;
  const codeHash = await bcrypt.hash(code, BCRYPT_ROUNDS);
  const codePrefix = code.slice(0, 12);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await db.insert(developerOAuthAuthCodesTable).values({
    tenantId,
    appId: app.id,
    userId,
    codeHash,
    codePrefix,
    scopes,
    redirectUri,
    expiresAt,
  });

  return res.json({ code, state });
});

// ── POST /oauth/token — exchange authorization code for tokens ────────────────

const tokenSchema = z.object({
  grantType: z.literal("authorization_code"),
  code: z.string(),
  clientId: z.string(),
  clientSecret: z.string(),
  redirectUri: z.string(),
});

oauthRouter.post("/token", async (req, res) => {
  const parsed = tokenSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { code, clientId, clientSecret, redirectUri } = parsed.data;

  const [app] = await db
    .select()
    .from(developerOAuthAppsTable)
    .where(eq(developerOAuthAppsTable.clientId, clientId));

  if (!app) return res.status(401).json({ error: "APP_NOT_FOUND" });

  const secretValid = await bcrypt.compare(clientSecret, app.clientSecretHash);
  if (!secretValid) return res.status(401).json({ error: "INVALID_CLIENT_SECRET" });

  const codePrefix = code.slice(0, 12);
  const now = new Date();

  const authCodes = await db
    .select()
    .from(developerOAuthAuthCodesTable)
    .where(
      and(
        eq(developerOAuthAuthCodesTable.codePrefix, codePrefix),
        eq(developerOAuthAuthCodesTable.appId, app.id),
      ),
    );

  const authCode = authCodes.find(async (c) => bcrypt.compare(code, c.codeHash));
  if (!authCode) return res.status(401).json({ error: "INVALID_CODE" });

  // Verify hash properly
  const codeValid = await bcrypt.compare(code, authCode.codeHash);
  if (!codeValid) return res.status(401).json({ error: "INVALID_CODE" });

  if (authCode.expiresAt < now) return res.status(401).json({ error: "CODE_EXPIRED" });
  if (authCode.isUsed) return res.status(401).json({ error: "CODE_ALREADY_USED" });
  if (authCode.redirectUri !== redirectUri) return res.status(401).json({ error: "REDIRECT_URI_MISMATCH" });

  // Mark code as used
  await db
    .update(developerOAuthAuthCodesTable)
    .set({ isUsed: true })
    .where(eq(developerOAuthAuthCodesTable.id, authCode.id));

  const accessToken = `at_${randomUUID()}`;
  const refreshToken = `rt_${randomUUID()}`;
  const [accessTokenHash, refreshTokenHash] = await Promise.all([
    bcrypt.hash(accessToken, BCRYPT_ROUNDS),
    bcrypt.hash(refreshToken, BCRYPT_ROUNDS),
  ]);
  const accessTokenPrefix = accessToken.slice(0, 12);
  const refreshTokenPrefix = refreshToken.slice(0, 12);
  const expiresAt = new Date(Date.now() + 3600 * 1000);
  const scopes = authCode.scopes as string[];

  await db.insert(developerOAuthTokensTable).values({
    tenantId: authCode.tenantId,
    appId: app.id,
    userId: authCode.userId,
    accessTokenHash,
    refreshTokenHash,
    accessTokenPrefix,
    refreshTokenPrefix,
    scopes,
    expiresAt,
  });

  return res.json({
    accessToken,
    refreshToken,
    tokenType: "Bearer",
    expiresIn: 3600,
    scopes,
  });
});

// ── POST /oauth/token/refresh — refresh expired access token ──────────────────

const refreshSchema = z.object({
  grantType: z.literal("refresh_token"),
  refreshToken: z.string(),
  clientId: z.string(),
  clientSecret: z.string(),
});

oauthRouter.post("/token/refresh", async (req, res) => {
  const parsed = refreshSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { refreshToken, clientId, clientSecret } = parsed.data;

  const [app] = await db
    .select()
    .from(developerOAuthAppsTable)
    .where(eq(developerOAuthAppsTable.clientId, clientId));

  if (!app) return res.status(401).json({ error: "APP_NOT_FOUND" });

  const secretValid = await bcrypt.compare(clientSecret, app.clientSecretHash);
  if (!secretValid) return res.status(401).json({ error: "INVALID_CLIENT_SECRET" });

  const refreshTokenPrefix = refreshToken.slice(0, 12);

  const tokenRecords = await db
    .select()
    .from(developerOAuthTokensTable)
    .where(
      and(
        eq(developerOAuthTokensTable.refreshTokenPrefix, refreshTokenPrefix),
        eq(developerOAuthTokensTable.appId, app.id),
      ),
    );

  let tokenRecord = null;
  for (const t of tokenRecords) {
    const match = await bcrypt.compare(refreshToken, t.refreshTokenHash);
    if (match) { tokenRecord = t; break; }
  }

  if (!tokenRecord) return res.status(401).json({ error: "TOKEN_NOT_FOUND" });
  if (tokenRecord.isRevoked) return res.status(401).json({ error: "TOKEN_REVOKED" });

  const newAccessToken = `at_${randomUUID()}`;
  const newAccessTokenHash = await bcrypt.hash(newAccessToken, BCRYPT_ROUNDS);
  const newAccessTokenPrefix = newAccessToken.slice(0, 12);
  const newExpiresAt = new Date(Date.now() + 3600 * 1000);

  await db
    .update(developerOAuthTokensTable)
    .set({
      accessTokenHash: newAccessTokenHash,
      accessTokenPrefix: newAccessTokenPrefix,
      expiresAt: newExpiresAt,
    })
    .where(eq(developerOAuthTokensTable.id, tokenRecord.id));

  return res.json({
    accessToken: newAccessToken,
    tokenType: "Bearer",
    expiresIn: 3600,
  });
});

// ── GET /marketplace — public app listing ────────────────────────────────────

oauthRouter.get("/marketplace", async (_req, res) => {
  const apps = await db
    .select({
      id: developerOAuthAppsTable.id,
      name: developerOAuthAppsTable.name,
      description: developerOAuthAppsTable.description,
      clientId: developerOAuthAppsTable.clientId,
      scopes: developerOAuthAppsTable.scopes,
      installCount: developerOAuthAppsTable.installCount,
      createdAt: developerOAuthAppsTable.createdAt,
    })
    .from(developerOAuthAppsTable)
    .where(eq(developerOAuthAppsTable.isPublic, true));

  return res.json(apps);
});
