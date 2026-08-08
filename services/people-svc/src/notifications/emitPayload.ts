/**
 * P3.6.9 wave 2 — /api/notifications/emit payload validation.
 *
 * The three producers (hr hire workflow, approval-escalation worker, workflow
 * send_notification executor) previously POSTed malformed payloads (missing
 * userId/title, wrong path, no matching EventType union entry). This pure
 * validator normalises the accepted shape so producers cannot silently 400:
 *   - `userId`  (single recipient) OR `recipients[]` (broadcast)
 *   - `type`    must be a non-empty string (caller checks the EventType union)
 *   - `title`   required unless the type maps to a known email template
 */
export interface NormalizedEmitPayload {
  userId: string | null;
  recipients: string[];
  type: string;
  title: string;
  body: string | null;
  entityType: string | null;
  entityId: string | null;
  tenantId: string | null;
  channel: string;
  emailTo: string | null;
  emailSubject: string | null;
  mentions: unknown;
  mentionOriginSavedAt: string | null;
  routingUrl: string | null;
  emailParams: Record<string, string>;
  locale: string;
}

export type EmitPayloadResult =
  | { ok: true; normalized: NormalizedEmitPayload }
  | { ok: false; errors: string[] };

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item ?? "").trim())
    .filter((item) => item.length > 0);
}

export function validateEmitPayload(
  raw: Record<string, unknown>,
  opts: { fallbackTenantId?: string | null; knownTemplates?: string[] } = {},
): EmitPayloadResult {
  const errors: string[] = [];

  const type = String(raw["type"] ?? "").trim();
  if (!type) errors.push("type is required");

  const userId = raw["userId"] != null ? String(raw["userId"]).trim() : "";
  const recipients = stringArray(raw["recipients"]);
  if (!userId && recipients.length === 0) {
    errors.push("userId or recipients[] is required");
  }

  const hasKnownTemplate = Boolean(type && (opts.knownTemplates ?? []).includes(type));
  const title = raw["title"] != null ? String(raw["title"]).trim() : "";
  if (!title && !hasKnownTemplate) errors.push("title is required (or register the type as an email template)");

  if (errors.length > 0) return { ok: false, errors };

  const body = raw["body"] != null ? String(raw["body"]) : null;
  const emailParamsRaw = asRecord(raw["payload"]) ?? asRecord(raw["params"]) ?? null;
  const emailParams: Record<string, string> = {};
  if (emailParamsRaw) {
    for (const [k, v] of Object.entries(emailParamsRaw)) {
      emailParams[k] = String(v ?? "");
    }
  }

  return {
    ok: true,
    normalized: {
      userId: userId || null,
      recipients,
      type,
      title,
      body,
      entityType: raw["entityType"] != null ? String(raw["entityType"]) : null,
      entityId: raw["entityId"] != null ? String(raw["entityId"]) : null,
      tenantId: raw["tenantId"] != null ? String(raw["tenantId"]) : (opts.fallbackTenantId ?? null),
      channel: String(raw["channel"] ?? "in_app"),
      emailTo: raw["emailTo"] != null ? String(raw["emailTo"]) : null,
      emailSubject: raw["emailSubject"] != null ? String(raw["emailSubject"]) : null,
      mentions: raw["mentions"],
      mentionOriginSavedAt: raw["mentionOriginSavedAt"] != null ? String(raw["mentionOriginSavedAt"]) : null,
      routingUrl: raw["routingUrl"] != null ? String(raw["routingUrl"]) : null,
      emailParams,
      locale: String(raw["locale"] ?? "en"),
    },
  };
}
