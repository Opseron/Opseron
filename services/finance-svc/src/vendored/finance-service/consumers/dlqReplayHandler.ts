/**
 * DLQ replay handler for finance-service.
 * Re-processes a failed event from the DLQ by routing it to the appropriate consumer.
 */
import type { KafkaDlqEntry } from '../schema/index.js';

export async function handleDlqReplay(entry: KafkaDlqEntry): Promise<void> {
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(entry.payload) as Record<string, unknown>;
  } catch {
    throw new Error(`Invalid JSON payload in DLQ entry ${entry.id}`);
  }

  const { topic } = entry;

  if (topic === 'payments') {
    const { handlePaymentMessage } = await import('./paymentsConsumer.js');
    // Re-invoke the handler directly
    await (handlePaymentMessage as unknown as (payload: Record<string, unknown>) => Promise<void>)(payload);
  } else if (topic === 'hr-events') {
    const { handleHrEventMessage } = await import('./payrollConsumer.js');
    await (handleHrEventMessage as unknown as (payload: Record<string, unknown>) => Promise<void>)(payload);
  } else {
    throw new Error(`Unknown topic for replay: ${topic}`);
  }
}
