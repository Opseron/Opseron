/**
 * P3.6.9 wave 2 — tokenized email unsubscribe (POST /api/notifications/unsubscribe).
 *
 * A per-subscriber `unsubscribe_token` is stored on the user's global email
 * preference row (notification_preferences WHERE event_type IS NULL AND
 * channel = 'email'). Emails thread `unsubscribeUrl = .../api/notifications/
 * unsubscribe?token=...` into the rendered template footer.
 *
 * Pure token/URL helpers are exported separately from the DB-backed helpers so
 * they can be unit-tested without a live database.
 */
import crypto from "node:crypto";
import { db } from "../db.js";
import { notificationPreferencesTable } from "../schema/notifications/index.js";
import { and, eq, sql } from "drizzle-orm";

const TOKEN_BYTES = 24;

export function generateUnsubscribeToken(): string {
  return crypto.randomBytes(TOKEN_BYTES).toString("hex");
}

export function buildUnsubscribeUrl(token: string, baseUrl?: string): string {
  const apiBase = (baseUrl ?? process.env["PUBLIC_API_BASE_URL"] ?? "https://app.opseron.com").replace(/\/$/, "");
  return `${apiBase}/api/notifications/unsubscribe?token=${encodeURIComponent(token)}`;
}

export function resolveUnsubscribeToken(token: string): Promise<{ userId: string; tenantId: string; eventType: string | null } | null> {
  return db.query.notificationPreferencesTable
    .findFirst({ where: and(eq(notificationPreferencesTable.unsubscribeToken, token)) })
    .then((row) => row ? { userId: row.userId, tenantId: row.tenantId, eventType: row.eventType ?? null } : null);
}

/** Returns (and creates on demand) the unsubscribe token for a user. */
export async function ensureUnsubscribeToken(userId: string, tenantId: string): Promise<string> {
  const existing = await db.query.notificationPreferencesTable.findFirst({
    where: and(
      eq(notificationPreferencesTable.userId, userId),
      sql`${notificationPreferencesTable.eventType} IS NULL`,
      eq(notificationPreferencesTable.channel, "email"),
    ),
  });
  if (existing?.unsubscribeToken) return existing.unsubscribeToken;
  const token = generateUnsubscribeToken();
  if (existing) {
    await db.update(notificationPreferencesTable)
      .set({ unsubscribeToken: token, updatedAt: new Date() })
      .where(eq(notificationPreferencesTable.id, existing.id));
  } else {
    await db.insert(notificationPreferencesTable).values({
      userId, tenantId, eventType: null, channel: "email", enabled: true, emailFrequency: "instant", unsubscribeToken: token,
    });
  }
  return token;
}

/**
 * Disables the email channel for a subscriber. When `eventType` is provided only
 * that event's email preference is disabled; otherwise every email preference
 * (including the global default) is turned off.
 */
export async function applyUnsubscribe(userId: string, eventType?: string | null): Promise<{ affected: number }> {
  const conds = [eq(notificationPreferencesTable.userId, userId), eq(notificationPreferencesTable.channel, "email")];
  if (eventType) {
    conds.push(eq(notificationPreferencesTable.eventType, eventType));
  }
  const result = await db.update(notificationPreferencesTable)
    .set({ enabled: false, updatedAt: new Date() })
    .where(and(...conds));
  return { affected: result.rowCount ?? 0 };
}
