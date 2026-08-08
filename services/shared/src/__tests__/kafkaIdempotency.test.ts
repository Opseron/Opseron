import { describe, it, expect, vi } from 'vitest';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { tryClaim, releaseClaim, isAlreadyProcessed, markProcessed } from '../kafkaIdempotency.js';

/**
 * In-memory simulation of `kafka_processed_events` with its real
 * `UNIQUE (event_id, consumer_id)` + `ON CONFLICT DO NOTHING` semantics.
 * `db.execute` inspects the drizzle sql chunk text to decide the outcome.
 */
function sqlText(q: unknown): string {
  const chunks = (q as { queryChunks?: Array<{ constructor: { name: string }; value?: unknown }> }).queryChunks ?? [];
  return chunks
    .map((c) => (c.constructor.name === 'StringChunk' ? String(c.value) : c.constructor.name === 'String' ? String(c as unknown as object) : ''))
    .join('');
}

function makeDb(store: Set<string>): {
  db: NodePgDatabase<Record<string, unknown>>;
  execute: ReturnType<typeof vi.fn>;
} {
  const execute = vi.fn(async (q: unknown) => {
    const text = sqlText(q);
    const valuesMatch = text.match(/VALUES \(\s*([^)]*?)\s*\)/);
    const whereMatch = text.match(/event_id = ([^ ]+) AND consumer_id = ([^ ]+)/);
    const key = whereMatch
      ? `${whereMatch[1]}::${whereMatch[2]}`
      : valuesMatch
        ? `${valuesMatch[1].split(',').map((s) => s.trim())[0]}::${valuesMatch[1].split(',').map((s) => s.trim())[1]}`
        : '';
    if (text.includes('INSERT INTO')) {
      if (store.has(key)) return { rows: [] }; // ON CONFLICT DO NOTHING → no row returned
      store.add(key);
      return { rows: [{ id: 'row-id' }] };
    }
    if (text.includes('DELETE FROM')) {
      store.delete(key);
      return { rows: [] };
    }
    if (text.includes('SELECT 1 FROM')) {
      return { rows: store.has(key) ? [{ eventId: 'x' }] : [] };
    }
    return { rows: [] };
  });
  return { db: { execute } as unknown as NodePgDatabase<Record<string, unknown>>, execute };
}

describe('kafkaIdempotency — tryClaim / releaseClaim (P3.6.10 wave-2)', () => {
  it('first claim wins; a concurrent claim on the same event loses (conflict)', async () => {
    const store = new Set<string>();
    const { db } = makeDb(store);

    const first = await tryClaim(db, 'evt-1', 'consumer-a');
    const second = await tryClaim(db, 'evt-1', 'consumer-a');

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(store.has('evt-1::consumer-a')).toBe(true);
  });

  it('claims for different consumers/events do not conflict', async () => {
    const store = new Set<string>();
    const { db } = makeDb(store);

    expect(await tryClaim(db, 'evt-1', 'consumer-a')).toBe(true);
    expect(await tryClaim(db, 'evt-1', 'consumer-b')).toBe(true);
    expect(await tryClaim(db, 'evt-2', 'consumer-a')).toBe(true);
  });

  it('releaseClaim frees the claim so a DLQ replay can re-claim', async () => {
    const store = new Set<string>();
    const { db } = makeDb(store);

    expect(await tryClaim(db, 'evt-9', 'consumer-a')).toBe(true);
    expect(store.has('evt-9::consumer-a')).toBe(true);

    await releaseClaim(db, 'evt-9', 'consumer-a');
    expect(store.has('evt-9::consumer-a')).toBe(false);

    // DLQ replay path — the handler can now claim and re-process.
    expect(await tryClaim(db, 'evt-9', 'consumer-a')).toBe(true);
  });

  it('isAlreadyProcessed reflects a completed claim; markProcessed is a no-op on conflict', async () => {
    const store = new Set<string>();
    const { db } = makeDb(store);

    expect(await isAlreadyProcessed(db, 'evt-5', 'consumer-a')).toBe(false);
    await tryClaim(db, 'evt-5', 'consumer-a');
    expect(await isAlreadyProcessed(db, 'evt-5', 'consumer-a')).toBe(true);

    // markProcessed on an already-claimed key → ON CONFLICT DO NOTHING (no throw).
    await expect(markProcessed(db, 'evt-5', 'consumer-a')).resolves.toBeUndefined();
  });

  it('fails open when the idempotency table is unavailable (never drops the event)', async () => {
    const throwingDb = {
      execute: vi.fn(async () => { throw new Error('relation does not exist'); }),
    } as unknown as NodePgDatabase<Record<string, unknown>>;

    expect(await tryClaim(throwingDb, 'evt-7', 'consumer-a')).toBe(true);
    await expect(releaseClaim(throwingDb, 'evt-7', 'consumer-a')).resolves.toBeUndefined();
    expect(await isAlreadyProcessed(throwingDb, 'evt-7', 'consumer-a')).toBe(false);
  });
});
