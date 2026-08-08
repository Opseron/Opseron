import pino from "pino";

const logger = pino({ base: { service: "integration-service", connector: "telegram" } });

const TELEGRAM_API = "https://api.telegram.org/bot";

export interface TelegramCredentials {
  botToken: string;
}

export async function sendTelegramMessage(botToken: string, chatId: string, text: string, parseMode?: "HTML" | "MarkdownV2"): Promise<{ messageId: number }> {
  const res = await fetch(`${TELEGRAM_API}${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: parseMode ?? "HTML",
      disable_web_page_preview: true,
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Telegram API error ${res.status}: ${body}`);
  }

  const data = (await res.json()) as { ok: boolean; result?: { message_id: number } };
  if (!data.ok) throw new Error("Telegram API returned not ok");
  return { messageId: data.result!.message_id };
}

export async function sendTelegramOtp(botToken: string, chatId: string, otpCode: string): Promise<{ messageId: number }> {
  const text = `<b>Your OTP Code</b>\n\n<code>${otpCode}</code>\n\nThis code expires in 5 minutes. If you didn't request this, please ignore.`;
  return sendTelegramMessage(botToken, chatId, text, "HTML");
}

export async function verifyTelegramBot(botToken: string): Promise<{ ok: boolean; botName?: string; botId?: number }> {
  try {
    const res = await fetch(`${TELEGRAM_API}${botToken}/getMe`);
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as { ok: boolean; result?: { id: number; username: string } };
    if (!data.ok || !data.result) return { ok: false };
    return { ok: true, botName: `@${data.result.username}`, botId: data.result.id };
  } catch (err) {
    logger.error({ err }, "Telegram bot verification failed");
    return { ok: false };
  }
}

export async function setTelegramWebhook(botToken: string, webhookUrl: string): Promise<boolean> {
  const res = await fetch(`${TELEGRAM_API}${botToken}/setWebhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: webhookUrl, allowed_updates: ["message"] }),
  });
  if (!res.ok) return false;
  const data = (await res.json()) as { ok: boolean };
  return data.ok;
}