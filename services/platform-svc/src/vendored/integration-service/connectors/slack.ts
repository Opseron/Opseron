import pino from "pino";

const logger = pino({ base: { service: "integration-service", connector: "slack" } });

export async function sendSlackMessage(webhookUrl: string, message: string): Promise<void> {
  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: message }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    logger.error({ status: res.status, body }, "Failed to send Slack message");
    throw new Error(`Slack webhook returned ${res.status}: ${body}`);
  }

  logger.info("Slack message sent successfully");
}

export async function verifySlackCredentials(webhookUrl: string): Promise<boolean> {
  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "" }),
    });

    if (res.ok) {
      logger.info("Slack credentials verified");
      return true;
    }

    // Slack returns a plain-text error body like "no_text" for empty messages
    // on valid webhooks
    const body = await res.text().catch(() => "");
    if (body.includes("no_text")) {
      logger.info("Slack credentials verified (no_text response)");
      return true;
    }

    logger.warn({ status: res.status, body }, "Slack credential verification failed");
    return false;
  } catch (err) {
    logger.error({ err }, "Slack credential verification error");
    return false;
  }
}
