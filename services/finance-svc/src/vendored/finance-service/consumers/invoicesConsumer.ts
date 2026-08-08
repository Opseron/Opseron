/**
 * Finance-service Kafka consumer for the `invoices` topic.
 *
 * REQ-BE-03: On commerce.invoice_created, create a financeCustomerInvoicesTable entry
 * with commerceInvoiceId reference and status = 'open'.
 */

import pino from "pino";
import { KafkaConsumer } from "@Opseron/kafka-client";
import type { KafkaMessage } from "@Opseron/kafka-client";
import { db } from "../db.js";
import { financeCustomerInvoicesTable, financeJournalEntriesTable, financeJournalLinesTable, financeAccountsTable, kafkaDlqTable } from "../schema/index.js";
import { eq, and, sql } from "drizzle-orm";
import { withDlqFallback } from "@Opseron/shared/kafkaDlqHelper.js";

const logger = pino({ base: { service: "finance-service", consumer: "invoices" } });

const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");
const CONSUMER_ID = "finance-service-invoices-consumer";

// ── Types ─────────────────────────────────────────────────────────────────────

interface CommerceInvoiceCreatedPayload {
  eventType: "commerce.invoice_created";
  eventId: string;
  tenantId: string;
  commerceInvoiceId: string;
  accountId?: string;
  orderId?: string;
  total: string;
  currency: string;
  dueDate?: string;
}

interface InvoicePaidPayload {
  eventType: "invoice.paid";
  eventId: string;
  tenantId: string;
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  orderId?: string;
  customerId?: string;
  total: string;
  currency: string;
  paidAt: string;
}

// ── Idempotency ───────────────────────────────────────────────────────────────

async function isAlreadyProcessed(eventId: string): Promise<boolean> {
  try {
    const result = await db.execute(
      sql`SELECT 1 FROM kafka_processed_events WHERE event_id = ${eventId} AND consumer_id = ${CONSUMER_ID} LIMIT 1`
    );
    return (result as { rows: unknown[] }).rows.length > 0;
  } catch {
    return false;
  }
}

async function markProcessed(eventId: string): Promise<void> {
  try {
    await db.execute(
      sql`INSERT INTO kafka_processed_events (event_id, consumer_id) VALUES (${eventId}, ${CONSUMER_ID}) ON CONFLICT DO NOTHING`
    );
  } catch {
    // ignore
  }
}

// ── Handler ───────────────────────────────────────────────────────────────────

async function handleCommerceInvoiceCreated(event: CommerceInvoiceCreatedPayload): Promise<void> {
  const { tenantId, commerceInvoiceId, accountId, total, currency, dueDate } = event;

  logger.info({ commerceInvoiceId, tenantId }, "Processing commerce.invoice_created");

  // Idempotency: check if we already have a finance invoice for this commerce invoice
  const existing = await db
    .select({ id: financeCustomerInvoicesTable.id })
    .from(financeCustomerInvoicesTable)
    .where(
      and(
        eq(financeCustomerInvoicesTable.tenantId, tenantId),
        eq(financeCustomerInvoicesTable.commerceInvoiceId, commerceInvoiceId)
      )
    )
    .limit(1);

  if (existing.length > 0) {
    logger.info({ commerceInvoiceId, financeInvoiceId: existing[0]!.id }, "Finance invoice already exists for commerce invoice, skipping");
    return;
  }

  const now = new Date();
  const invoiceNumber = `AR-${commerceInvoiceId.slice(0, 8).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;

  // The AR mirror and its accrual GL (DR AR / CR revenue) are created in one
  // transaction (P3.6.1 gap 5). Idempotency is guaranteed by the existing
  // finance-invoice lookup above plus the kafka_processed_events dedupe.
  await db.transaction(async (tx) => {
    await tx.insert(financeCustomerInvoicesTable).values({
      tenantId,
      customerId: accountId,
      commerceInvoiceId,
      invoiceNumber,
      invoiceDate: now,
      dueDate: dueDate ? new Date(dueDate) : new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000), // default 30 days
      currency: currency ?? "USD",
      total: total,
      outstanding: total,
      status: "open",
    });

    const arAccountId = await resolveAccountId(tx, tenantId, "accounts_receivable");
    const revenueAccountId = await resolveAccountId(tx, tenantId, "sales_revenue");

    const [entry] = await tx
      .insert(financeJournalEntriesTable)
      .values({
        tenantId,
        entryNumber: `JE-AR-${Date.now()}`,
        status: "posted",
        description: `AR accrual for commerce invoice ${commerceInvoiceId}`,
        referenceType: "invoice_issued",
        referenceId: commerceInvoiceId,
        periodYear: now.getFullYear(),
        periodMonth: now.getMonth() + 1,
        postedById: "system",
        postedAt: now,
      })
      .returning();

    await tx.insert(financeJournalLinesTable).values([
      { journalEntryId: entry.id, tenantId, accountId: arAccountId, debit: total, credit: "0", description: "Accounts receivable (invoice issuance)" },
      { journalEntryId: entry.id, tenantId, accountId: revenueAccountId, debit: "0", credit: total, description: "Sales revenue (invoice issuance)" },
    ]);

    const arNet = parseFloat(total);
    await tx
      .update(financeAccountsTable)
      .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${arNet}` })
      .where(and(eq(financeAccountsTable.id, arAccountId), eq(financeAccountsTable.tenantId, tenantId)));
    await tx
      .update(financeAccountsTable)
      .set({ runningBalance: sql`${financeAccountsTable.runningBalance} - ${arNet}` })
      .where(and(eq(financeAccountsTable.id, revenueAccountId), eq(financeAccountsTable.tenantId, tenantId)));
  });

  logger.info({ commerceInvoiceId, invoiceNumber, tenantId }, "Finance AR invoice created from commerce.invoice_created");
}

/**
 * Resolves an account ID by code for a given tenant, auto-creating a system
 * account when the code is not configured (graceful degradation — mirrors the
 * payments consumer's resolveAccountId).
 */
async function resolveAccountId(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  tenantId: string,
  accountCode: string,
): Promise<string> {
  const [account] = await tx
    .select({ id: financeAccountsTable.id })
    .from(financeAccountsTable)
    .where(and(eq(financeAccountsTable.tenantId, tenantId), eq(financeAccountsTable.code, accountCode)))
    .limit(1);
  if (account) return account.id;

  const accountTypeMap: Record<string, "asset" | "liability" | "equity" | "revenue" | "expense"> = {
    bank: "asset",
    accounts_receivable: "asset",
    sales_revenue: "revenue",
    salary_expense: "expense",
    payroll_liability: "liability",
    employer_tax_expense: "expense",
    tax_liability: "liability",
  };
  const type = accountTypeMap[accountCode] ?? "asset";

  const [created] = await tx
    .insert(financeAccountsTable)
    .values({
      tenantId,
      code: accountCode,
      name: accountCode.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      type,
    })
    .returning({ id: financeAccountsTable.id });

  if (!created) throw new Error(`Failed to resolve or create account: ${accountCode}`);
  return created.id;
}

/**
 * Mark the finance AR mirror as paid when the commerce invoice is paid directly
 * (P3.6.1 gap 4). Matches by commerceInvoiceId so the two invoice stores stay
 * in sync; idempotent — a finance invoice that is already paid stays paid.
 */
async function handleInvoicePaid(event: InvoicePaidPayload): Promise<void> {
  const { tenantId, invoiceId, paidAt } = event;

  logger.info({ invoiceId, tenantId }, "Processing invoice.paid");

  const [updated] = await db
    .update(financeCustomerInvoicesTable)
    .set({ status: "paid", outstanding: "0", updatedAt: new Date() })
    .where(
      and(
        eq(financeCustomerInvoicesTable.tenantId, tenantId),
        eq(financeCustomerInvoicesTable.commerceInvoiceId, invoiceId),
      ),
    )
    .returning({ id: financeCustomerInvoicesTable.id });

  if (updated) {
    logger.info({ financeInvoiceId: updated.id, invoiceId, paidAt }, "Finance AR invoice marked paid via invoice.paid");
  } else {
    logger.warn({ invoiceId, tenantId }, "No finance invoice found for invoice.paid");
  }
}

// ── Message handler ───────────────────────────────────────────────────────────

async function handleInvoiceMessage(msg: KafkaMessage<unknown>): Promise<void> {
  const event = msg.payload as { eventType?: string };

  if (event.eventType === "invoice.paid") {
    const invoiceEvent = event as InvoicePaidPayload;
    const eventId = msg.eventId ?? invoiceEvent.eventId ?? `invoice.paid-${invoiceEvent.invoiceId}`;

    if (await isAlreadyProcessed(eventId)) {
      logger.info({ eventId }, "invoice.paid: already processed, skipping");
      return;
    }

    const tenantId = invoiceEvent.tenantId ?? "system";

    await withDlqFallback(
      async (evt: InvoicePaidPayload) => {
        await handleInvoicePaid(evt);
        await markProcessed(eventId);
      },
      async (entry) => {
        await db.insert(kafkaDlqTable).values({
          tenantId: entry.tenantId,
          topic: entry.topic,
          eventId: entry.eventId,
          payload: entry.payload,
          errorMessage: entry.errorMessage,
          retryCount: entry.retryCount,
        });
      },
      "invoices",
      eventId,
      tenantId,
      invoiceEvent,
    );
    return;
  }

  if (event.eventType !== "commerce.invoice_created") {
    logger.debug({ eventType: event.eventType }, "Non-commerce.invoice_created event — skipping");
    return;
  }

  const invoiceEvent = event as CommerceInvoiceCreatedPayload;
  const eventId = msg.eventId ?? invoiceEvent.eventId ?? `commerce.invoice_created-${invoiceEvent.commerceInvoiceId}`;

  if (await isAlreadyProcessed(eventId)) {
    logger.info({ eventId }, "commerce.invoice_created: already processed, skipping");
    return;
  }

  const tenantId = invoiceEvent.tenantId ?? "system";

  await withDlqFallback(
    async (evt: CommerceInvoiceCreatedPayload) => {
      await handleCommerceInvoiceCreated(evt);
      await markProcessed(eventId);
    },
    async (entry) => {
      await db.insert(kafkaDlqTable).values({
        tenantId: entry.tenantId,
        topic: entry.topic,
        eventId: entry.eventId,
        payload: entry.payload,
        errorMessage: entry.errorMessage,
        retryCount: entry.retryCount,
      });
    },
    "invoices",
    eventId,
    tenantId,
    invoiceEvent,
  );
}

export { handleInvoiceMessage };

// ── Start consumer ────────────────────────────────────────────────────────────

export function startInvoicesConsumer(): void {
  const consumer = new KafkaConsumer(
    { clientId: "finance-service-invoices", brokers: KAFKA_BROKERS },
  );

  consumer
    .subscribe(["invoices"], "finance-service-invoices-group", handleInvoiceMessage)
    .then(() => {
      logger.info("Finance-service invoices consumer started");
    })
    .catch((err) => {
      logger.error({ err }, "Failed to start invoices consumer");
    });
}
