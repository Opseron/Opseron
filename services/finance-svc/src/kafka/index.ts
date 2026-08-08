/**
 * Consolidated Kafka consumers for finance-svc.
 * Absorbed from: finance-service (payments/payroll/invoices) and
 * procurement-service (work-orders/inventory) per ADR-001.
 * Consumer modules live in src/vendored/<legacy-service>/consumers/ and are
 * started here so finance-svc is the single owner. The legacy entries are
 * decommissioned stubs and no longer boot consumers.
 */
import pino from "pino";
import { startPaymentsConsumer } from "../vendored/finance-service/consumers/paymentsConsumer.js";
import { startPayrollConsumer } from "../vendored/finance-service/consumers/payrollConsumer.js";
import { startInvoicesConsumer } from "../vendored/finance-service/consumers/invoicesConsumer.js";
import { startWorkOrdersConsumer } from "../vendored/procurement-service/consumers/workOrdersConsumer.js";
import { startInventoryConsumer } from "../vendored/procurement-service/consumers/inventoryConsumer.js";

const logger = pino({ base: { service: "finance-svc", module: "consumer" } });

export function startConsumers(): void {
  if (!process.env["KAFKA_BROKERS"]) {
    logger.warn("KAFKA_BROKERS not set — payments, payroll, invoices, work-orders, and inventory consumers not started");
    return;
  }

  startPaymentsConsumer();
  startPayrollConsumer();
  startInvoicesConsumer();
  startWorkOrdersConsumer();
  startInventoryConsumer();

  logger.info("finance-svc Kafka consumers started");
}
