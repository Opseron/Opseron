/**
 * Stripe webhook route
 * POST /integrations/stripe/webhook
 *
 * Requirements:
 *   8.2.1 — Validate Stripe-Signature header → 401 if invalid
 *   8.2.2 — Route payment_intent.succeeded
 *   8.2.3 — Route invoice.paid
 *   8.2.4 — Route payment_intent.payment_failed
 */

import { Router, Request, Response } from "express";
import pino from "pino";
import { handleWebhook } from "../connectors/stripe.js";

export const stripeRouter = Router();

const logger = pino({ base: { service: "integration-service", route: "stripe-webhook" } });

/**
 * POST /integrations/stripe/webhook
 *
 * IMPORTANT: raw body must be preserved as Buffer for Stripe signature validation.
 * This route uses express.raw() middleware — do NOT use express.json() here.
 */
stripeRouter.post(
  "/webhook",
  // express.raw() is applied per-route to preserve the raw body for signature validation
  (req: Request, res: Response, next) => {
    // If body is already a Buffer (from express.raw applied upstream), proceed
    if (Buffer.isBuffer(req.body)) return next();
    // Otherwise collect raw body manually
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      req.body = Buffer.concat(chunks);
      next();
    });
    req.on("error", next);
  },
  async (req: Request, res: Response) => {
    const signature = req.headers["stripe-signature"];

    // 8.2.1: Validate Stripe-Signature header
    if (!signature || Array.isArray(signature)) {
      logger.warn("Missing or invalid Stripe-Signature header");
      return res.status(401).json({ error: "Missing Stripe-Signature header" });
    }

    const rawBody: Buffer = req.body as Buffer;
    if (!rawBody || rawBody.length === 0) {
      return res.status(400).json({ error: "Empty request body" });
    }

    try {
      // handleWebhook validates signature and routes to appropriate handler
      await handleWebhook(rawBody, signature);
      return res.status(200).json({ received: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);

      // Stripe throws on invalid signature
      if (message.includes("No signatures found") || message.includes("signature") || message.includes("timestamp")) {
        logger.warn({ err: message }, "Invalid Stripe webhook signature");
        return res.status(401).json({ error: "Invalid Stripe-Signature" });
      }

      logger.error({ err }, "Stripe webhook processing error");
      return res.status(500).json({ error: "Webhook processing failed" });
    }
  }
);
