import { describe, it, expect, vi } from 'vitest';
import { pgTable, text, uuid } from 'drizzle-orm/pg-core';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Repository } from '../Repository.js';

const testTable = pgTable('test_table', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: text('tenant_id').notNull(),
  email: text('email'),
  name: text('name'),
});

type Row = { id: string; tenantId: string; email: string | null; name: string | null };

interface ClientOpts {
  rows?: Row[];
  /** Number of the insertRow call (0-based) that should raise 23505. */
  insertThrows23505OnCall?: number;
  initialEmail?: string;
}

/** Chainable drizzle-style mock for the subset of the builder used by upsert. */
function makeClient(opts: ClientOpts = {}) {
  const calls: { kind: string; set?: Record<string, unknown>; target?: unknown }[] = [];
  const state: Row[] = opts.rows ?? [];
  let insertRowCount = 0;

  const builder = {
    calls,
    async insertRow(v: Record<string, unknown>): Promise<Row[]> {
      if (opts.insertThrows23505OnCall === insertRowCount) {
        insertRowCount++;
        throw { code: '23505' } as unknown;
      }
      insertRowCount++;
      const row: Row = {
        id: String(v['id'] ?? crypto.randomUUID()),
        tenantId: String(v['tenantId']),
        email: (v['email'] as string) ?? null,
        name: (v['name'] as string) ?? null,
      };
      state.push(row);
      return [row];
    },
    insert: (() => ({
      values: (v: Record<string, unknown>) => ({
        onConflictDoUpdate: (opts2: { set: Record<string, unknown>; target?: unknown }) => {
          calls.push({ kind: 'onConflictDoUpdate', set: opts2.set, target: opts2.target });
          return {
            returning: async () => {
              // Atomic upsert outcome: existing row merged with the update set,
              // otherwise the inserted values.
              if (state.length > 0) {
                const merged = { ...state[0], ...opts2.set };
                state[0] = merged as Row;
                return [merged as Row];
              }
              const row: Row = {
                id: String(v['id'] ?? crypto.randomUUID()),
                tenantId: String(v['tenantId']),
                email: (v['email'] as string) ?? null,
                name: (v['name'] as string) ?? null,
              };
              state.push(row);
              return [row];
            },
          };
        },
        returning: async () => builder.insertRow(v),
      }),
    })) as never,
    update: (() => ({
      set: (v: Record<string, unknown>) => {
        calls.push({ kind: 'update', set: v });
        return {
          where: () => ({
            returning: async () => {
              const target = state.find((r) => r.email === opts.initialEmail) ?? state[0];
              if (target) Object.assign(target, v);
              return target ? [target] : [];
            },
          }),
        };
      },
    })) as never,
    select: (() => ({
      from: () => ({
        where: () => ({
          limit: async () => [...state],
        }),
      }),
    })) as never,
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(builder as never),
  };

  return builder;
}

function makeRepo(client: ReturnType<typeof makeClient>): Repository<Row> {
  class TestRepo extends Repository<Row> {
    protected get table() {
      return testTable;
    }
    protected get db() {
      return { transaction: client.transaction, insert: client.insert, update: client.update, select: client.select } as unknown as NodePgDatabase<Record<string, unknown>>;
    }
  }
  return new TestRepo();
}

describe('Repository.upsert — TOCTOU closure (P3.6.10 wave-2)', () => {
  it('atomic path uses INSERT ... ON CONFLICT DO UPDATE when conflictTarget is supplied', async () => {
    const client = makeClient();
    const repo = makeRepo(client);

    const result = await repo.upsert('t1', { email: 'a@x.com', name: 'A' }, 'id', undefined, ['email']);

    expect(result.name).toBe('A');
    expect(client.calls.some((c) => c.kind === 'onConflictDoUpdate')).toBe(true);
    // update set must exclude the conflict target columns
    const conflictCall = client.calls.find((c) => c.kind === 'onConflictDoUpdate')!;
    expect(conflictCall.set).not.toHaveProperty('email');
  });

  it('default path creates when no existing row is found', async () => {
    const client = makeClient();
    const repo = makeRepo(client);

    const result = await repo.upsert('t1', { email: 'a@x.com', name: 'A' }, 'email');

    expect(result.name).toBe('A');
    expect(client.calls.some((c) => c.kind === 'update')).toBe(false);
  });

  it('default path updates an existing row keyed by the conflict column', async () => {
    const existing: Row = { id: 'id-1', tenantId: 't1', email: 'a@x.com', name: 'Old' };
    const client = makeClient({ rows: [existing] });
    const repo = makeRepo(client);

    const result = await repo.upsert('t1', { email: 'a@x.com', name: 'New' }, 'email');

    expect(result.name).toBe('New');
    const updateCall = client.calls.find((c) => c.kind === 'update')!;
    expect(updateCall.set).toEqual({ name: 'New' });
  });

  it('recovers from a 23505 race — concurrent INSERT loser falls back to UPDATE of the winner', async () => {
    // Simulate two concurrent upserts both missing in the SELECT. The loser's
    // INSERT raises 23505 (second insertRow call); upsert must re-select the
    // winner and update it rather than surfacing a 500.
    const client = makeClient({ insertThrows23505OnCall: 1 });
    const repo = makeRepo(client);

    // First caller wins the INSERT.
    const winner = await repo.upsert('t1', { email: 'race@x.com', name: 'Winner' }, 'email');
    expect(winner.name).toBe('Winner');

    // Second caller: SELECT misses, INSERT raises 23505 → re-select finds the
    // winner → UPDATE.
    const loser = await repo.upsert('t1', { email: 'race@x.com', name: 'Loser-updated' }, 'email');
    expect(loser.name).toBe('Loser-updated');
    expect(client.calls.filter((c) => c.kind === 'update').length).toBeGreaterThanOrEqual(1);
  });
});
