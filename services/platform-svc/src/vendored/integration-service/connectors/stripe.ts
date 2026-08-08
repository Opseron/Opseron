/**
 * Stripe connector — Payment Gateway Integration
 * Implements createPaymentIntent and handleWebhook per Requirement 8.
 *
 * Required env vars:
 *   STRIPE_SECRET_KEY       — Stripe secret API key
 *   STRIPE_WEBHOOK_SECRET   — Stripe webhook signing secret (whsec_...)
 */

import Stripe from "stripe";
import pino from "pino";
import { KafkaProducer } from "@Opseron/kafka-client";
import { defaultRegistry } from "@Opseron/schema-registry";

const logger = pino({ base: { service: "integration-service", connector: "stripe" } });

const COMMERCE_SERVICE_URL = process.env["COMMERCE_SERVICE_URL"] ?? "http://localhost:3003";
const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");

function getStripe(): Stripe {
  const key = process.env["STRIPE_SECRET_KEY"];
  if (!key) throw new Error("STRIPE_SECRET_KEY is not configured");
  // SDK types only cover the latest API version — pinning an older version for compatibility
  return new Stripe(key, { apiVersion: "2025-05-28.basil" as unknown as Stripe.LatestApiVersion });
}

function getWebhookSecret(): string {
  const secret = process.env["STRIPE_WEBHOOK_SECRET"];
  if (!secret) throw new Error("STRIPE_WEBHOOK_SECRET is not configured");
  return secret;
}

async function getKafkaProducer(): Promise<KafkaProducer> {
  const producer = new KafkaProducer(
    { clientId: "integration-service-stripe", brokers: KAFKA_BROKERS },
    defaultRegistry
  );
  await producer.connect();
  return producer;
}

// ─── 8.1.1: createPaymentIntent ───────────────────────────────────────────────

export async function createPaymentIntent(
  invoiceId: string,
  amount: number,
  currency: string
): Promise<{ clientSecret: string }> {
  const stripe = getStripe();

  const paymentIntent = await stripe.paymentIntents.create({
    amount: Math.round(amount * 100), // Stripe expects cents
    currency: currency.toLowerCase(),
    metadata: { invoiceId },
  });

  if (!paymentIntent.client_secret) {
    throw new Error("Stripe did not return a client_secret");
  }

  logger.info({ invoiceId, amount, currency, paymentIntentId: paymentIntent.id }, "PaymentIntent created");
  return { clientSecret: paymentIntent.client_secret };
}

// ─── 8.1.2: handleWebhook ────────────────────────────────────────────────────

export async function handleWebhook(rawBody: Buffer, signature: string): Promise<void> {
  const stripe = getStripe();
  const webhookSecret = getWebhookSecret();

  // Validate signature — throws if invalid
  const event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);

  logger.info({ eventType: event.type, eventId: event.id }, "Stripe webhook received");

  switch (event.type) {
    case "payment_intent.succeeded":
      await handlePaymentIntentSucceeded(event.data.object as Stripe.PaymentIntent);
      break;
    case "invoice.paid":
      await handleInvoicePaid(event.data.object as Stripe.Invoice);
      break;
    case "payment_intent.payment_failed":
      await handlePaymentIntentFailed(event.data.object as Stripe.PaymentIntent);
      break;
    default:
      logger.debug({ eventType: event.type }, "Unhandled Stripe event type — ignoring");
  }
}

// ─── Event handlers ───────────────────────────────────────────────────────────

async function handlePaymentIntentSucceeded(paymentIntent: Stripe.PaymentIntent): Promise<void> {
  const invoiceId = paymentIntent.metadata?.["invoiceId"];
  if (!invoiceId) {
    logger.warn({ paymentIntentId: paymentIntent.id }, "payment_intent.succeeded missing invoiceId metadata");
    return;
  }

  const amount = paymentIntent.amount / 100; // convert from cents
  const currency = paymentIntent.currency.toUpperCase();

  await updateCommerceInvoiceStatus(invoiceId, "paid");
  await publishPaymentEvent("payment.succeeded", invoiceId, amount, currency);

  logger.info({ invoiceId, paymentIntentId: paymentIntent.id }, "payment_intent.succeeded processed");
}

async function handleInvoicePaid(stripeInvoice: Stripe.Invoice): Promise<void> {
  // Locate commerce_invoice by Stripe invoice ID stored in metadata or by matching
  const invoiceId = (stripeInvoice.metadata as Record<string, string>)?.["invoiceId"]
    ?? await findCommerceInvoiceByStripeId(stripeInvoice.id);

  if (!invoiceId) {
    logger.warn({ stripeInvoiceId: stripeInvoice.id }, "invoice.paid: could not locate commerce_invoice");
    return;
  }

  const amount = (stripeInvoice.amount_paid ?? 0) / 100;
  const currency = (stripeInvoice.currency ?? "usd").toUpperCase();

  await updateCommerceInvoiceStatus(invoiceId, "paid");
  await publishPaymentEvent("payment.succeeded", invoiceId, amount, currency);

  logger.info({ invoiceId, stripeInvoiceId: stripeInvoice.id }, "invoice.paid processed");
}

async function handlePaymentIntentFailed(paymentIntent: Stripe.PaymentIntent): Promise<void> {
  const invoiceId = paymentIntent.metadata?.["invoiceId"];
  if (!invoiceId) {
    logger.warn({ paymentIntentId: paymentIntent.id }, "payment_intent.payment_failed missing invoiceId metadata");
    return;
  }

  const amount = paymentIntent.amount / 100;
  const currency = paymentIntent.currency.toUpperCase();

  await updateCommerceInvoiceStatus(invoiceId, "payment_failed");
  await publishPaymentEvent("payment.failed", invoiceId, amount, currency);

  logger.info({ invoiceId, paymentIntentId: paymentIntent.id }, "payment_intent.payment_failed processed");
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function updateCommerceInvoiceStatus(invoiceId: string, status: string): Promise<void> {
  try {
    const res = await fetch(`${COMMERCE_SERVICE_URL}/api/commerce/invoices/${invoiceId}/stripe-status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) {
      logger.warn({ invoiceId, status, httpStatus: res.status }, "Failed to update commerce invoice status");
    }
  } catch (err) {
    logger.error({ err, invoiceId, status }, "Error calling commerce-service to update invoice status");
  }
}

async function findCommerceInvoiceByStripeId(stripeInvoiceId: string): Promise<string | null> {
  try {
    const res = await fetch(
      `${COMMERCE_SERVICE_URL}/api/commerce/invoices/by-stripe-id/${encodeURIComponent(stripeInvoiceId)}`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string };
    return data.id ?? null;
  } catch {
    return null;
  }
}

/**
 * Resolve the tenant owning a commerce invoice so the payment event carries a
 * real tenantId. The finance payments consumer uses tenantId for the journal
 * entry insert and the AR invoice lookup — the previous hardcoded "system"
 * value made the JE insert fail on an invalid uuid and the loop unreliable.
 */
async function resolveTenantId(invoiceId: string): Promise<string | null> {
  try {
    const res = await fetch(
      `${COMMERCE_SERVICE_URL}/api/commerce/internal/invoices/${encodeURIComponent(invoiceId)}/tenant`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { tenantId?: string };
    return data.tenantId ?? null;
  } catch {
    return null;
  }
}

async function publishPaymentEvent(
  eventType: "payment.succeeded" | "payment.failed",
  invoiceId: string,
  amount: number,
  currency: string
): Promise<void> {
  let producer: KafkaProducer | null = null;
  try {
    const tenantId = (await resolveTenantId(invoiceId)) ?? "system";
    producer = await getKafkaProducer();
    await producer.publish({
      topic: "payments",
      key: invoiceId,
      payload: {
        id: `${eventType}-${invoiceId}-${Date.now()}`,
        tenantId,
        invoiceId,
        amount,
        currency,
        eventType,
      },
      schemaVersion: "1.0",
    });
    logger.info({ eventType, invoiceId, amount, currency, tenantId }, "Payment event published to Kafka");
  } catch (err) {
    logger.error({ err, eventType, invoiceId }, "Failed to publish payment event to Kafka");
    throw err;
  } finally {
    if (producer) await producer.disconnect().catch(() => {});
  }
}
