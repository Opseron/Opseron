/**
 * Finance-service Kafka consumer for the `payments` topic.
 *
 * Requirements:
 *   8.3.1 — On payment.succeeded: create Journal Entry (debit bank, credit AR)
 *   8.3.2 — Enforce double-entry balance invariant in createJournalEntry
 */

import pino from "pino";
import { KafkaConsumer } from "@Opseron/kafka-client";
import type { KafkaMessage } from "@Opseron/kafka-client";
import { defaultRegistry } from "@Opseron/schema-registry";
import { db } from "../db.js";
import { financeJournalEntriesTable, financeJournalLinesTable, financeAccountsTable, financeCustomerInvoicesTable, kafkaDlqTable } from "../schema/index.js";
import { eq, and } from "drizzle-orm";
import { withDlqFallback } from "@Opseron/shared/kafkaDlqHelper.js";
import { tryClaim, releaseClaim } from "@Opseron/shared/kafkaIdempotency.js";
import { publishPaymentRecorded } from "../kafka/producer.js";

const logger = pino({ base: { service: "finance-service", consumer: "payments" } });

const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");
const CONSUMER_ID = "finance-service-payments-consumer";

export interface PaymentEvent {
  id: string;
  tenantId: string;
  invoiceId: string;
  amount: number;
  currency: string;
  eventType: "payment.succeeded" | "payment.failed";
}

// ─── Double-entry balance invariant ──────────────────────────────────────────

export interface JournalLine {
  account: string; // account code or type identifier
  type: "debit" | "credit";
  amount: number;
}

export interface JournalEntryInput {
  lines: JournalLine[];
  reference: string;
  tenantId: string;
  description?: string;
}

/**
 * Enforces the double-entry balance invariant: sum(debits) === sum(credits).
 * Throws if the entry is unbalanced.
 */
export function validateDoubleEntryBalance(lines: JournalLine[]): void {
  const totalDebits = lines
    .filter((l) => l.type === "debit")
    .reduce((sum, l) => sum + l.amount, 0);
  const totalCredits = lines
    .filter((l) => l.type === "credit")
    .reduce((sum, l) => sum + l.amount, 0);

  if (Math.abs(totalDebits - totalCredits) > 0.0001) {
    throw new Error(
      `Double-entry balance invariant violated: debits=${totalDebits}, credits=${totalCredits}`
    );
  }
}

/**
 * Creates a journal entry in the finance-service database.
 * Enforces double-entry balance before persisting.
 */
export async function createJournalEntry(input: JournalEntryInput): Promise<void> {
  // 8.3.2: Enforce double-entry balance invariant
  validateDoubleEntryBalance(input.lines);

  const { tenantId, reference, description, lines } = input;
  const now = new Date();
  const periodYear = now.getFullYear();
  const periodMonth = now.getMonth() + 1;
  const entryNumber = `JE-PAY-${Date.now()}`;

  await db.transaction(async (tx) => {
    // Insert journal entry header
    const [entry] = await tx
      .insert(financeJournalEntriesTable)
      .values({
        tenantId,
        entryNumber,
        status: "posted",
        description: description ?? `Payment journal entry for ${reference}`,
        referenceType: "payment",
        periodYear,
        periodMonth,
        postedById: "system",
        postedAt: now,
      })
      .returning();

    if (!entry) throw new Error("Failed to insert journal entry");

    // Resolve account IDs by code/type for this tenant
    const accountLines = await Promise.all(
      lines.map(async (line) => {
        const accountId = await resolveAccountId(tx, tenantId, line.account);
        return {
          journalEntryId: entry.id,
          tenantId,
          accountId,
          debit: line.type === "debit" ? String(line.amount) : "0",
          credit: line.type === "credit" ? String(line.amount) : "0",
          description: `${line.type} ${line.account}`,
        };
      })
    );

    await tx.insert(financeJournalLinesTable).values(accountLines);

    logger.info({ entryNumber, reference, tenantId }, "Journal entry created for payment");
  });
}

/**
 * Resolves an account ID by code or name for a given tenant.
 * Falls back to creating a system account if not found.
 */
async function resolveAccountId(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  tenantId: string,
  accountCode: string
): Promise<string> {
  const [account] = await tx
    .select({ id: financeAccountsTable.id })
    .from(financeAccountsTable)
    .where(
      and(
        eq(financeAccountsTable.tenantId, tenantId),
        eq(financeAccountsTable.code, accountCode)
      )
    )
    .limit(1);

  if (account) return account.id;

  // Auto-create system account if not found (graceful degradation)
  const accountTypeMap: Record<string, "asset" | "liability" | "equity" | "revenue" | "expense"> = {
    bank: "asset",
    accounts_receivable: "asset",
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

// ─── Kafka consumer ───────────────────────────────────────────────────────────

export function startPaymentsConsumer(): void {
  const consumer = new KafkaConsumer(
    { clientId: "finance-service-payments", brokers: KAFKA_BROKERS },
    defaultRegistry
  );

  consumer
    .subscribe(["payments"], "finance-service-payments-group", handlePaymentMessage)
    .then(() => {
      logger.info("Finance-service payments consumer started");
    })
    .catch((err) => {
      logger.error({ err }, "Failed to start payments consumer");
    });
}

async function handlePaymentMessage(msg: KafkaMessage<unknown>): Promise<void> {
  const event = msg.payload as PaymentEvent;

  if (!event.invoiceId || typeof event.amount !== "number") {
    logger.warn({ payload: event }, "Invalid payment event payload — skipping");
    return;
  }

  if (event.eventType === "payment.succeeded") {
    const eventId = msg.eventId ?? `payment.succeeded-${event.invoiceId}`;
    const tenantId = event.tenantId ?? "system";

    // Atomic claim — a concurrent replica racing on the same event can never
    // double-process: exactly one INSERT ... ON CONFLICT DO NOTHING wins.
    // On final failure the claim is released so a DLQ replay can re-claim.
    if (!(await tryClaim(db, eventId, CONSUMER_ID))) {
      logger.info({ eventId }, "payment event: already claimed/processed, skipping");
      return;
    }

    const handled = await withDlqFallback(
      async (evt: PaymentEvent) => {
        await handlePaymentSucceeded(evt, msg.correlationId);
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
      "payments",
      eventId,
      tenantId,
      event,
    );

    if (!handled) {
      // Handler exhausted its retries and the event was written to the DLQ —
      // release the claim so a later replay can re-process it.
      await releaseClaim(db, eventId, CONSUMER_ID);
    }
  } else {
    logger.debug({ eventType: event.eventType }, "Non-succeeded payment event — no journal entry needed");
  }
}

export { handlePaymentMessage };

/**
 * 8.3.1: On payment.succeeded, create Journal Entry:
 *   debit  bank                (asset increases)
 *   credit accounts_receivable (asset decreases — AR cleared)
 */
async function handlePaymentSucceeded(event: PaymentEvent, correlationId?: string): Promise<void> {
  const tenantId = event.tenantId ?? "system";

  logger.info({ invoiceId: event.invoiceId, amount: event.amount, tenantId }, "Processing payment.succeeded");

  await createJournalEntry({
    tenantId,
    reference: event.invoiceId,
    description: `Payment received for invoice ${event.invoiceId}`,
    lines: [
      { account: "bank", type: "debit", amount: event.amount },
      { account: "accounts_receivable", type: "credit", amount: event.amount },
    ],
  });

  // Close the payment loop (P3.6.1 gap 4): the Stripe connector used to post a
  // journal entry but leave both the finance and sales invoices open. Mark the
  // finance AR invoice paid and re-publish finance.payment_recorded so the sales
  // mirror marks the commerce invoice paid too.
  const [financeInvoice] = await db
    .select({ id: financeCustomerInvoicesTable.id })
    .from(financeCustomerInvoicesTable)
    .where(
      and(
        eq(financeCustomerInvoicesTable.tenantId, tenantId),
        eq(financeCustomerInvoicesTable.commerceInvoiceId, event.invoiceId),
      ),
    )
    .limit(1);

  if (financeInvoice) {
    await db
      .update(financeCustomerInvoicesTable)
      .set({ status: "paid", outstanding: "0", updatedAt: new Date() })
      .where(eq(financeCustomerInvoicesTable.id, financeInvoice.id));
    logger.info({ financeInvoiceId: financeInvoice.id, invoiceId: event.invoiceId }, "Finance AR invoice marked paid");
  } else {
    logger.warn({ invoiceId: event.invoiceId, tenantId }, "No finance invoice found for payment — finance status not updated");
  }

  publishPaymentRecorded({
    eventId: `payment-recorded-${event.invoiceId}-${Date.now()}`,
    tenantId,
    financeInvoiceId: financeInvoice?.id ?? event.invoiceId,
    commerceInvoiceId: event.invoiceId,
    amount: String(event.amount),
    currency: event.currency ?? "USD",
    paidAt: new Date().toISOString(),
    correlationId,
  }).catch(() => {});
}
