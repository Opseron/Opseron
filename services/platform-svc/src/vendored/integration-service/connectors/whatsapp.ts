import pino from "pino";

const logger = pino({ base: { service: "integration-service", connector: "whatsapp" } });

export interface WhatsAppCredentials {
  phoneNumberId: string;
  accessToken: string;
  businessAccountId?: string;
}

const WHATSAPP_API = "https://graph.facebook.com/v21.0";

export async function sendWhatsAppMessage(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  body: string,
): Promise<{ messageId: string }> {
  const res = await fetch(`${WHATSAPP_API}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body },
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`WhatsApp API error ${res.status}: ${text}`);
  }

  const data = (await res.json()) as { messages?: Array<{ id: string }> };
  return { messageId: data.messages?.[0]?.id ?? "unknown" };
}

export async function sendWhatsAppOtp(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  otpCode: string,
): Promise<{ messageId: string }> {
  const body = `Your OTP code is: ${otpCode}\n\nExpires in 5 minutes. If you didn't request this, ignore.`;
  return sendWhatsAppMessage(phoneNumberId, accessToken, to, body);
}

export async function verifyWhatsAppCredentials(
  phoneNumberId: string,
  accessToken: string,
): Promise<{ ok: boolean; phoneNumber?: string; businessName?: string }> {
  try {
    const res = await fetch(`${WHATSAPP_API}/${phoneNumberId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as { display_phone_number?: string; verified_name?: string };
    return { ok: true, phoneNumber: data.display_phone_number, businessName: data.verified_name };
  } catch (err) {
    logger.error({ err }, "WhatsApp credential verification failed");
    return { ok: false };
  }
}