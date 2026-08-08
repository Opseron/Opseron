/**
 * Finance-service Kafka consumer for the `hr-events` topic.
 *
 * Requirements:
 *   9.2.1 — On payroll.finalized: create Journal Entry (debit salary_expense, credit payroll_liability)
 *   9.2.2 — On payroll.finalized: create Journal Entry (debit employer_tax_expense, credit tax_liability)
 *   9.2.3 — Route to DLQ + alert if cost center not found in chart of accounts
 */

import pino from "pino";
import { KafkaConsumer } from "@Opseron/kafka-client";
import type { KafkaMessage } from "@Opseron/kafka-client";
import { db } from "../db.js";
import {
  financeJournalEntriesTable,
  financeJournalLinesTable,
  financeAccountsTable,
  financeAnalyticAccountsTable,
  kafkaDlqTable,
} from "../schema/index.js";
import { eq, and, sql } from "drizzle-orm";
import { validateDoubleEntryBalance } from "./paymentsConsumer.js";
import type { JournalLine } from "./paymentsConsumer.js";
import { withDlqFallback } from "@Opseron/shared/kafkaDlqHelper.js";

const logger = pino({ base: { service: "finance-service", consumer: "hr-events" } });

const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");
const CONSUMER_ID = "finance-service-hr-events-consumer";

// ── Types ─────────────────────────────────────────────────────────────────────

interface PayrollCostCenter {
  costCenterId: string;
  costCenterCode: string;
  grossPay: number;
  employerTax: number;
  netPay: number;
}

interface PayrollFinalizedEvent {
  eventType: "payroll.finalized";
  eventId: string;
  tenantId: string;
  payrollRunId: string;
  periodStart: string;
  periodEnd: string;
  currency: string;
  totalGrossPay: number;
  totalEmployerTax: number;
  totalNetPay: number;
  costCenters: PayrollCostCenter[];
  finalizedAt: string;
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

// ── Account resolution ────────────────────────────────────────────────────────

type TxType = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function resolveAccountId(tx: TxType, tenantId: string, accountCode: string): Promise<string> {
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

  const accountTypeMap: Record<string, "asset" | "liability" | "equity" | "revenue" | "expense"> = {
    salary_expense: "expense",
    payroll_liability: "liability",
    employer_tax_expense: "expense",
    tax_liability: "liability",
  };

  const type = accountTypeMap[accountCode] ?? "expense";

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

// ── Cost center validation ────────────────────────────────────────────────────

async function validateCostCenter(tenantId: string, costCenterCode: string): Promise<boolean> {
  if (costCenterCode === "default") return true; // default is always valid

  const [found] = await db
    .select({ id: financeAnalyticAccountsTable.id })
    .from(financeAnalyticAccountsTable)
    .where(
      and(
        eq(financeAnalyticAccountsTable.tenantId, tenantId),
        eq(financeAnalyticAccountsTable.code, costCenterCode),
        eq(financeAnalyticAccountsTable.isActive, true),
      )
    )
    .limit(1);

  return !!found;
}

async function alertFinanceManager(tenantId: string, payrollRunId: string, costCenterCode: string): Promise<void> {
  const notifUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";
  try {
    await fetch(`${notifUrl}/api/notifications/emit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        "x-user-id": "system",
      },
      body: JSON.stringify({
        type: "payroll_cost_center_not_found",
        entityType: "payroll_run",
        entityId: payrollRunId,
        role: "finance_manager",
        payload: { payrollRunId, costCenterCode, message: `Cost center '${costCenterCode}' not found in chart of accounts` },
      }),
    });
  } catch (err) {
    logger.warn({ err }, "Failed to alert finance_manager about missing cost center");
  }
}

// ── Journal entry creation ────────────────────────────────────────────────────

async function createPayrollJournalEntry(
  tenantId: string,
  payrollRunId: string,
  lines: JournalLine[],
  description: string,
  entryNumberSuffix: string,
): Promise<void> {
  // Req 9.2.1/9.2.2: Enforce double-entry balance invariant
  validateDoubleEntryBalance(lines);

  const now = new Date();
  const periodYear = now.getFullYear();
  const periodMonth = now.getMonth() + 1;
  const entryNumber = `JE-PAY-${entryNumberSuffix}-${Date.now()}`;

  await db.transaction(async (tx) => {
    const [entry] = await tx
      .insert(financeJournalEntriesTable)
      .values({
        tenantId,
        entryNumber,
        status: "posted",
        description,
        referenceType: "payroll_run",
        periodYear,
        periodMonth,
        postedById: "system",
        postedAt: now,
      })
      .returning();

    if (!entry) throw new Error("Failed to insert payroll journal entry");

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
    logger.info({ entryNumber, payrollRunId, tenantId }, "Payroll journal entry created");
  });
}

// ── Event handler ─────────────────────────────────────────────────────────────

async function handlePayrollFinalized(event: PayrollFinalizedEvent): Promise<void> {
  const { tenantId, payrollRunId, totalGrossPay, totalEmployerTax, costCenters } = event;

  logger.info({ payrollRunId, tenantId, totalGrossPay, totalEmployerTax }, "Processing payroll.finalized");

  // Req 9.2.3: Validate cost centers exist in chart of accounts
  for (const cc of costCenters) {
    const valid = await validateCostCenter(tenantId, cc.costCenterCode);
    if (!valid) {
      logger.warn({ payrollRunId, costCenterCode: cc.costCenterCode }, "Cost center not found — routing to DLQ");
      await alertFinanceManager(tenantId, payrollRunId, cc.costCenterCode);
      throw new Error(`Cost center '${cc.costCenterCode}' not found in chart of accounts for tenant ${tenantId}`);
    }
  }

  // Req 9.2.1: Debit salary_expense, credit payroll_liability (gross pay)
  await createPayrollJournalEntry(
    tenantId,
    payrollRunId,
    [
      { account: "salary_expense", type: "debit", amount: totalGrossPay },
      { account: "payroll_liability", type: "credit", amount: totalGrossPay },
    ],
    `Payroll salary expense for run ${payrollRunId}`,
    `SAL-${payrollRunId.slice(0, 8)}`,
  );

  // Req 9.2.2: Debit employer_tax_expense, credit tax_liability (employer tax)
  if (totalEmployerTax > 0) {
    await createPayrollJournalEntry(
      tenantId,
      payrollRunId,
      [
        { account: "employer_tax_expense", type: "debit", amount: totalEmployerTax },
        { account: "tax_liability", type: "credit", amount: totalEmployerTax },
      ],
      `Payroll employer tax expense for run ${payrollRunId}`,
      `TAX-${payrollRunId.slice(0, 8)}`,
    );
  }
}

// ── Message handler ───────────────────────────────────────────────────────────

async function handleHrEventMessage(msg: KafkaMessage<unknown>): Promise<void> {
  const event = msg.payload as { eventType?: string };

  if (event.eventType !== "payroll.finalized") {
    logger.debug({ eventType: event.eventType }, "Non-payroll hr event — skipping");
    return;
  }

  const payrollEvent = event as PayrollFinalizedEvent;
  const eventId = msg.eventId ?? payrollEvent.eventId ?? `${payrollEvent.payrollRunId}-finalized`;

  if (await isAlreadyProcessed(eventId)) {
    logger.info({ eventId }, "payroll.finalized: already processed, skipping");
    return;
  }

  const tenantId = payrollEvent.tenantId ?? "system";

  await withDlqFallback(
    async (evt: PayrollFinalizedEvent) => {
      await handlePayrollFinalized(evt);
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
    "hr-events",
    eventId,
    tenantId,
    payrollEvent,
  );
}

export { handleHrEventMessage };

// ── Start consumer ────────────────────────────────────────────────────────────

export function startPayrollConsumer(): void {
  const consumer = new KafkaConsumer(
    { clientId: "finance-service-hr", brokers: KAFKA_BROKERS },
  );

  consumer
    .subscribe(["hr-events"], "finance-service-hr-events-group", handleHrEventMessage)
    .then(() => {
      logger.info("Finance-service hr-events consumer started");
    })
    .catch((err) => {
      logger.error({ err }, "Failed to start hr-events consumer");
    });
}
