export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, string>;
  badge?: number;
}

export interface PushResult {
  success: boolean;
  error?: string;
  platform: "fcm" | "apns";
}

async function sendFcm(deviceToken: string, payload: PushPayload): Promise<PushResult> {
  const serverKey = process.env["FCM_SERVER_KEY"];
  if (!serverKey) {
    console.log(`[push-fcm] No FCM_SERVER_KEY configured. Would send to token=${deviceToken.slice(0, 8)}… title="${payload.title}"`);
    return { success: true, platform: "fcm" };
  }

  const body = JSON.stringify({
    to: deviceToken,
    notification: { title: payload.title, body: payload.body },
    data: payload.data ?? {},
    priority: "high",
  });

  try {
    const response = await fetch("https://fcm.googleapis.com/fcm/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `key=${serverKey}` },
      body,
    });

    if (!response.ok) {
      const text = await response.text();
      return { success: false, error: `FCM HTTP ${response.status}: ${text}`, platform: "fcm" };
    }

    const json = (await response.json()) as { success?: number; failure?: number; results?: Array<{ error?: string }> };
    if (json.failure && json.failure > 0) {
      const err = json.results?.[0]?.error ?? "Unknown FCM error";
      return { success: false, error: err, platform: "fcm" };
    }

    return { success: true, platform: "fcm" };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err), platform: "fcm" };
  }
}

async function sendApns(deviceToken: string, payload: PushPayload): Promise<PushResult> {
  const keyId = process.env["APNS_KEY_ID"];
  const teamId = process.env["APNS_TEAM_ID"];
  const bundleId = process.env["APNS_BUNDLE_ID"];
  const privateKeyPem = process.env["APNS_PRIVATE_KEY"]?.replace(/\\n/g, "\n");

  if (!keyId || !teamId || !bundleId || !privateKeyPem) {
    console.log(`[push-apns] APNS not configured. Would send to token=${deviceToken.slice(0, 8)}… title="${payload.title}"`);
    return { success: true, platform: "apns" };
  }

  const isProduction = process.env["APNS_PRODUCTION"] === "true";
  const host = isProduction ? "https://api.push.apple.com" : "https://api.sandbox.push.apple.com";

  const jwt = await buildApnsJwt(keyId, teamId, privateKeyPem);

  const apnsPayload = {
    aps: {
      alert: { title: payload.title, body: payload.body },
      badge: payload.badge ?? 1,
      sound: "default",
    },
    ...payload.data,
  };

  try {
    const response = await fetch(`${host}/3/device/${deviceToken}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `bearer ${jwt}`,
        "apns-topic": bundleId,
        "apns-push-type": "alert",
        "apns-priority": "10",
      },
      body: JSON.stringify(apnsPayload),
    });

    if (response.status === 200) return { success: true, platform: "apns" };

    const json = (await response.json().catch(() => ({}))) as { reason?: string };
    return { success: false, error: json.reason ?? `APNS HTTP ${response.status}`, platform: "apns" };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err), platform: "apns" };
  }
}

async function buildApnsJwt(keyId: string, teamId: string, privateKeyPem: string): Promise<string> {
  const header = { alg: "ES256", kid: keyId };
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: teamId, iat: now };

  const encode = (obj: object) => Buffer.from(JSON.stringify(obj)).toString("base64url");

  const headerB64 = encode(header);
  const claimsB64 = encode(claims);
  const signingInput = `${headerB64}.${claimsB64}`;

  const pemBody = privateKeyPem
    .replace(/-----BEGIN (?:EC )?PRIVATE KEY-----/, "")
    .replace(/-----END (?:EC )?PRIVATE KEY-----/, "")
    .replace(/\s+/g, "");
  const keyDer = Buffer.from(pemBody, "base64");

  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8", keyDer, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"],
  );

  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, cryptoKey, Buffer.from(signingInput),
  );

  const sigB64 = Buffer.from(signature).toString("base64url");
  return `${signingInput}.${sigB64}`;
}

export async function sendPushNotification(
  deviceToken: string, platform: "fcm" | "apns", payload: PushPayload,
): Promise<PushResult> {
  if (platform === "apns") return sendApns(deviceToken, payload);
  return sendFcm(deviceToken, payload);
}

export async function sendPushToUser(
  subscriptions: Array<{ deviceToken: string; platform: string }>,
  payload: PushPayload,
): Promise<PushResult[]> {
  const results = await Promise.allSettled(
    subscriptions.map((sub) => sendPushNotification(sub.deviceToken, sub.platform as "fcm" | "apns", payload)),
  );

  return results.map((r) =>
    r.status === "fulfilled"
      ? r.value
      : { success: false, error: String(r.reason), platform: "fcm" as const },
  );
}
