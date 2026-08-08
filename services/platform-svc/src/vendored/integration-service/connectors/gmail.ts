import pino from "pino";

const logger = pino({ base: { service: "integration-service", connector: "gmail" } });

const GMAIL_API = "https://gmail.googleapis.com/gmail/v1";

export interface GmailCredentials {
  accessToken: string;
  refreshToken?: string;
  clientId?: string;
  clientSecret?: string;
}

export async function listGmailMessages(
  accessToken: string,
  maxResults: number = 20,
  query?: string,
): Promise<Array<{ id: string; threadId: string; snippet: string }>> {
  const params = new URLSearchParams({ maxResults: String(maxResults) });
  if (query) params.set("q", query);

  const res = await fetch(`${GMAIL_API}/me/messages?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) throw new Error(`Gmail API error ${res.status}: ${await res.text().catch(() => "")}`);

  const data = (await res.json()) as { messages?: Array<{ id: string; threadId: string }>; resultSizeEstimate?: number };
  if (!data.messages?.length) return [];

  const messages = await Promise.all(
    data.messages.slice(0, maxResults).map(async (m) => {
      const detail = await getGmailMessage(accessToken, m.id);
      return { id: m.id, threadId: m.threadId, snippet: detail.snippet };
    }),
  );
  return messages;
}

export async function getGmailMessage(
  accessToken: string,
  messageId: string,
): Promise<{ id: string; snippet: string; from?: string; subject?: string; date?: string; body?: string }> {
  const res = await fetch(`${GMAIL_API}/me/messages/${messageId}?format=full`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Gmail API error ${res.status}`);

  const data = (await res.json()) as {
    id: string;
    snippet: string;
    payload?: { headers?: Array<{ name: string; value: string }> };
  };

  const headers = data.payload?.headers ?? [];
  const from = headers.find((h) => h.name === "From")?.value;
  const subject = headers.find((h) => h.name === "Subject")?.value;
  const date = headers.find((h) => h.name === "Date")?.value;

  return { id: data.id, snippet: data.snippet, from, subject, date };
}

export async function sendGmail(
  accessToken: string,
  to: string,
  subject: string,
  bodyHtml: string,
): Promise<{ id: string }> {
  const email = [
    `From: me`,
    `To: ${to}`,
    `Subject: ${subject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/html; charset=UTF-8",
    "",
    bodyHtml,
  ].join("\r\n");

  const encoded = Buffer.from(email).toString("base64url");

  const res = await fetch(`${GMAIL_API}/me/messages/send`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ raw: encoded }),
  });

  if (!res.ok) throw new Error(`Gmail API error ${res.status}: ${await res.text().catch(() => "")}`);
  return (await res.json()) as { id: string };
}

export async function verifyGmailCredentials(accessToken: string): Promise<{ ok: boolean; email?: string }> {
  try {
    const res = await fetch(`${GMAIL_API}/me/profile`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as { emailAddress?: string };
    return { ok: true, email: data.emailAddress };
  } catch (err) {
    logger.error({ err }, "Gmail credential verification failed");
    return { ok: false };
  }
}