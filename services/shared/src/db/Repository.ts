import { and, eq, sql, asc, desc, gt, lt, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import { AppError, ErrorCategory } from '../errors/AppError.js';
import { createAuditEvent, AuditCategory, AuditSeverity, AuditOutcome, type AuditChange } from '../audit/auditTypes.js';
import { publishAuditEvent } from '../audit/auditProducer.js';
import { RecycleBinService, type SqlExecutor } from '../lifecycle/RecycleBinService.js';
import { TENANT_RLS_GUC } from '../middleware/requireTenant.js';

export interface FindManyParams {
  tenantId: string;
  limit?: number;
  offset?: number;
  cursor?: { field: string; value: string | Date; direction?: 'asc' | 'desc' };
  orderBy?: Array<{ column: string; direction: 'asc' | 'desc' }>;
  filters?: Record<string, unknown>;
  branchId?: string;
}

export interface AuditContext {
  userId: string;
  sessionId: string;
  changes?: AuditChange[];
}

export interface RepositoryOptions {
  recycleBin?: RecycleBinService;
}

export abstract class Repository<T extends Record<string, unknown>> {
  private recycleBinService: RecycleBinService | null;

  constructor(options?: RepositoryOptions) {
    this.recycleBinService = options?.recycleBin ?? null;
  }

  protected abstract get table(): PgTable;
  protected abstract get db(): NodePgDatabase<Record<string, unknown>>;

  private getRecycleBin(): RecycleBinService | undefined {
    if (this.recycleBinService) return this.recycleBinService;
    const client = (this.db as unknown as { $client?: SqlExecutor }).$client;
    if (!client) return undefined;
    this.recycleBinService = new RecycleBinService(client);
    return this.recycleBinService;
  }

  protected async beforeCreate(data: Record<string, unknown>): Promise<Record<string, unknown>> { return data; }
  protected async afterCreate(_result: T): Promise<void> {}
  protected async beforeUpdate(id: string, data: Record<string, unknown>): Promise<Record<string, unknown>> { return data; }
  protected async afterUpdate(_result: T): Promise<void> {}
  protected async beforeDelete(_id: string): Promise<void> {}
  protected async afterDelete(_id: string): Promise<void> {}
  protected async beforeFind(params: FindManyParams): Promise<FindManyParams> { return params; }

  protected hasColumn(name: string): boolean {
    return name in (this.table as unknown as Record<string, unknown>);
  }

  protected getColumn(name: string): AnyPgColumn {
    const col = (this.table as unknown as Record<string, AnyPgColumn | undefined>)[name];
    if (!col) {
      throw new AppError('INVALID_COLUMN', ErrorCategory.VALIDATION, 400, `Column '${name}' not found on table`);
    }
    return col;
  }

  private getTableName(): string {
    const meta = (this.table as unknown as { _?: { name?: string } })._?.name;
    return meta ?? 'unknown';
  }

  private async emitAudit(action: string, resourceId: string, tenantId: string, ctx?: AuditContext): Promise<void> {
    if (!ctx) return;
    try {
      const event = createAuditEvent({
        tenantId,
        userId: ctx.userId,
        sessionId: ctx.sessionId,
        action,
        category: AuditCategory.PLATFORM,
        resourceType: this.getTableName(),
        resourceId,
        outcome: AuditOutcome.SUCCESS,
        severity: AuditSeverity.INFO,
        changes: ctx.changes,
      });
      await publishAuditEvent(event);
    } catch {
      // silent
    }
  }

  async findMany(params: FindManyParams): Promise<T[]> {
    try {
      params = await this.beforeFind(params);
      const { tenantId, limit, offset, cursor, orderBy, filters, branchId } = params;

      const conditions: SQL[] = [eq(this.getColumn('tenantId'), tenantId)];

      if (filters) {
        for (const [key, value] of Object.entries(filters)) {
          if (value !== undefined && value !== null) {
            conditions.push(eq(this.getColumn(key), value));
          }
        }
      }

      if (this.hasColumn('deletedAt')) {
        conditions.push(eq(this.getColumn('deletedAt'), null));
      }

      if (branchId && this.hasColumn('branchId')) {
        conditions.push(eq(this.getColumn('branchId'), branchId));
      }

      if (cursor) {
        const col = this.getColumn(cursor.field);
        const cursorOp = cursor.direction === 'desc' ? lt : gt;
        conditions.push(cursorOp(col, cursor.value));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
      let query = this.db.select().from(this.table).where(whereClause).$dynamic();

      if (cursor) {
        const col = this.getColumn(cursor.field);
        query = query.orderBy(cursor.direction === 'desc' ? desc(col) : asc(col));
      } else if (orderBy && orderBy.length > 0) {
        for (const s of orderBy) {
          const col = this.getColumn(s.column);
          query = query.orderBy(s.direction === 'desc' ? desc(col) : asc(col));
        }
      }

      if (limit && limit > 0) query = query.limit(limit);
      if (offset && offset > 0) query = query.offset(offset);

      return await query as unknown as T[];
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('FIND_MANY_FAILED', ErrorCategory.INTERNAL, 500, `Failed to query records: ${(err as Error).message}`);
    }
  }

  async findById(tenantId: string, id: string): Promise<T | undefined> {
    try {
      const conditions: SQL[] = [
        eq(this.getColumn('tenantId'), tenantId),
        eq(this.getColumn('id'), id),
      ];
      if (this.hasColumn('deletedAt')) {
        conditions.push(eq(this.getColumn('deletedAt'), null));
      }
      const rows = await this.db.select().from(this.table)
        .where(and(...conditions))
        .limit(1);
      return rows[0] as T | undefined;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('FIND_BY_ID_FAILED', ErrorCategory.INTERNAL, 500, `Failed to find record: ${(err as Error).message}`);
    }
  }

  async create(tenantId: string, data: Record<string, unknown>, ctx?: AuditContext): Promise<T> {
    try {
      const enriched = await this.beforeCreate({ ...data, tenantId });
      const rows = await this.db.insert(this.table).values(enriched as never).returning();
      const result = rows[0] as T;
      await this.afterCreate(result);
      await this.emitAudit('CREATE', String((result as Record<string, unknown>).id ?? ''), tenantId, ctx);
      return result;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('CREATE_FAILED', ErrorCategory.INTERNAL, 500, `Failed to create record: ${(err as Error).message}`);
    }
  }

  async update(tenantId: string, id: string, data: Record<string, unknown>, ctx?: AuditContext): Promise<T | undefined> {
    try {
      const patched = await this.beforeUpdate(id, data);
      const rows = await this.db.update(this.table)
        .set(patched as never)
        .where(and(eq(this.getColumn('tenantId'), tenantId), eq(this.getColumn('id'), id)))
        .returning();
      if (rows.length === 0) return undefined;
      const result = rows[0] as T;
      await this.afterUpdate(result);
      await this.emitAudit('UPDATE', id, tenantId, ctx);
      return result;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('UPDATE_FAILED', ErrorCategory.INTERNAL, 500, `Failed to update record: ${(err as Error).message}`);
    }
  }

  async delete(tenantId: string, id: string, ctx?: AuditContext): Promise<boolean> {
    try {
      await this.beforeDelete(id);
      const rows = await this.db.delete(this.table)
        .where(and(eq(this.getColumn('tenantId'), tenantId), eq(this.getColumn('id'), id)))
        .returning({ id: this.getColumn('id') });
      const deleted = rows.length > 0;
      if (deleted) {
        await this.afterDelete(id);
        await this.emitAudit('DELETE', id, tenantId, ctx);
      }
      return deleted;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('DELETE_FAILED', ErrorCategory.INTERNAL, 500, `Failed to delete record: ${(err as Error).message}`);
    }
  }

  async softDelete(tenantId: string, id: string, ctx?: AuditContext): Promise<T | undefined> {
    if (!this.hasColumn('deletedAt')) {
      return this.delete(tenantId, id, ctx) as unknown as T | undefined;
    }
    try {
      await this.beforeDelete(id);
      const rows = await this.db.update(this.table)
        .set({ deletedAt: new Date() } as never)
        .where(and(eq(this.getColumn('tenantId'), tenantId), eq(this.getColumn('id'), id)))
        .returning();
      if (rows.length === 0) return undefined;
      const result = rows[0] as T;
      await this.snapshotToRecycleBin(tenantId, id, result, ctx);
      await this.afterDelete(id);
      await this.emitAudit('SOFT_DELETE', id, tenantId, ctx);
      return result;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('SOFT_DELETE_FAILED', ErrorCategory.INTERNAL, 500, `Failed to soft-delete record: ${(err as Error).message}`);
    }
  }

  private async snapshotToRecycleBin(tenantId: string, id: string, row: T, ctx?: AuditContext): Promise<void> {
    try {
      const service = this.getRecycleBin();
      if (!service) return;
      const tableName = this.getTableName();
      await service.softDelete({
        entityType: tableName,
        entityId: id,
        originalTable: tableName,
        originalData: row,
        tenantId,
        userId: ctx?.userId ?? 'system',
      });
    } catch {
      // Recycle-bin write is best-effort — a failure must not block the delete.
    }
  }

  async restore(tenantId: string, id: string, ctx?: AuditContext): Promise<T | undefined> {
    if (!this.hasColumn('deletedAt')) return undefined;
    try {
      const result = await this.db.transaction(async (tx) => {
        // Restore the recycle-bin snapshot and un-soft-delete the entity row in
        // a SINGLE transaction — a crash between the two can no longer leave
        // recycle_bin marked restored while the row stays soft-deleted.
        try {
          const { rows } = await tx.execute(sql`
            SELECT * FROM recycle_bin
            WHERE entity_id = ${id} AND tenant_id = ${tenantId} AND restored_at IS NULL
            ORDER BY deleted_at DESC LIMIT 1
          `);
          if (rows.length > 0) {
            const item = rows[0] as { id: string; original_table: string; original_data: Record<string, unknown> };
            const data = item.original_data;
            const quote = (name: string): string => `"${name.replace(/"/g, '""')}"`;
            const entries = Object.entries(data).filter(([, v]) => v !== undefined && v !== null);
            if (entries.length > 0) {
              const idIdx = entries.findIndex(([k]) => k === "id");
              const upsert = idIdx >= 0
                ? sql` ON CONFLICT (id) DO UPDATE SET ${sql.join(
                    entries
                      .filter(([k]) => k !== "id")
                      .map(([k]) => sql`${sql.raw(quote(k))} = EXCLUDED.${sql.raw(quote(k))}`),
                    sql`, `,
                  )}`
                : sql``;
              try {
                await tx.execute(
                  sql`INSERT INTO ${sql.raw(quote(item.original_table))} (${sql.join(
                    entries.map(([k]) => sql.raw(quote(k))),
                    sql`, `,
                  )}) VALUES (${sql.join(
                    entries.map(([, v]) => (typeof v === "object" && v !== null ? sql`${JSON.stringify(v)}` : sql`${v}`)),
                    sql`, `,
                  )})${upsert}`,
                );
              } catch {
                // If the original table no longer exists (dropped object), still
                // mark the recycle-bin entry restored — same semantics as
                // RecycleBinService.restore.
              }
            }
            await tx.execute(sql`
              UPDATE recycle_bin SET restored_at = NOW(), restored_by_id = ${ctx?.userId ?? 'system'}
              WHERE id = ${item.id} AND tenant_id = ${tenantId}
            `);
          }
        } catch {
          // Recycle-bin restore is best-effort — a failure must not block the
          // entity row restore (matches prior behavior where the service call
          // was non-fatal for the update).
        }
        const rows = await tx.update(this.table)
          .set({ deletedAt: null } as never)
          .where(and(eq(this.getColumn('tenantId'), tenantId), eq(this.getColumn('id'), id)))
          .returning();
        return rows[0] as T | undefined;
      });
      if (!result) return undefined;
      await this.emitAudit('RESTORE', id, tenantId, ctx);
      return result;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('RESTORE_FAILED', ErrorCategory.INTERNAL, 500, `Failed to restore record: ${(err as Error).message}`);
    }
  }

  async count(tenantId: string, filters?: Record<string, unknown>): Promise<number> {
    try {
      const conditions: SQL[] = [eq(this.getColumn('tenantId'), tenantId)];
      if (filters) {
        for (const [key, value] of Object.entries(filters)) {
          if (value !== undefined && value !== null) {
            conditions.push(eq(this.getColumn(key), value));
          }
        }
      }
      if (this.hasColumn('deletedAt')) {
        conditions.push(eq(this.getColumn('deletedAt'), null));
      }
      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
      const rows = await this.db.select({ count: sql<number>`count(*)::int` })
        .from(this.table)
        .where(whereClause);
      return rows[0]?.count ?? 0;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('COUNT_FAILED', ErrorCategory.INTERNAL, 500, `Failed to count records: ${(err as Error).message}`);
    }
  }

  async exists(tenantId: string, id: string): Promise<boolean> {
    try {
      const conditions: SQL[] = [
        eq(this.getColumn('tenantId'), tenantId),
        eq(this.getColumn('id'), id),
      ];
      if (this.hasColumn('deletedAt')) {
        conditions.push(eq(this.getColumn('deletedAt'), null));
      }
      const rows = await this.db.select({ id: this.getColumn('id') })
        .from(this.table)
        .where(and(...conditions))
        .limit(1);
      return rows.length > 0;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('EXISTS_FAILED', ErrorCategory.INTERNAL, 500, `Failed to check record existence: ${(err as Error).message}`);
    }
  }

  async transaction<T>(fn: (tx: NodePgDatabase<Record<string, unknown>>) => Promise<T>): Promise<T>;
  /**
   * Tenant-scoped transaction — runs `fn` inside a transaction that first
   * executes `SET LOCAL app.tenant_id = $1`, activating the RLS backstop
   * (migrations 001/003) for every statement in the transaction.
   */
  async transaction<T>(tenantId: string, fn: (tx: NodePgDatabase<Record<string, unknown>>) => Promise<T>): Promise<T>;
  async transaction<T>(
    tenantIdOrFn: string | ((tx: NodePgDatabase<Record<string, unknown>>) => Promise<T>),
    maybeFn?: (tx: NodePgDatabase<Record<string, unknown>>) => Promise<T>,
  ): Promise<T> {
    if (typeof tenantIdOrFn === 'function') {
      return this.db.transaction(tenantIdOrFn);
    }
    const tenantId = tenantIdOrFn;
    const fn = maybeFn!;
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL ${sql.raw(TENANT_RLS_GUC)} = ${tenantId}`);
      return fn(tx);
    });
  }

  async upsert(tenantId: string, data: Record<string, unknown>, conflictColumn: string = 'id', ctx?: AuditContext, conflictTarget?: string[]): Promise<T> {
    try {
      if (conflictTarget && conflictTarget.length > 0) {
        // ── Atomic path — race-free INSERT ... ON CONFLICT DO UPDATE ────────────
        // Requires the target columns to carry a unique index in the schema.
        // This is the ONLY branch that is safe under concurrency. Callers with a
        // natural business key (email, code, sku, reference, ...) MUST pass
        // `conflictTarget` (e.g. ["tenantId", "email"]) and never rely on the
        // find-then-write fallback below.
        const target = conflictTarget.map(name => this.getColumn(name));
        const updateData = Object.fromEntries(
          Object.entries(data).filter(([k]) => !conflictTarget.includes(k)),
        );
        const rows = await this.db.insert(this.table)
          .values({ ...data, tenantId } as never)
          .onConflictDoUpdate({ target, set: updateData as never })
          .returning();
        return rows[0] as T;
      }

      // ── Fallback — no unique-key target supplied ──────────────────────────────
      // ⚠ RACE-WINDOW WARNING: without a known unique constraint we cannot use
      // ON CONFLICT, so we fall back to a find-then-write INSIDE a transaction.
      // Two concurrent upserts can both miss in the SELECT and both INSERT,
      // producing a PostgreSQL 23505 (unique_violation). We recover from that
      // by re-selecting the winner and updating it, but the window still exists
      // between the SELECT and the INSERT.
      //
      // GUIDANCE: this fallback is only correct for deterministic keys that are
      // themselves unique by construction (client-generated UUID `id` values).
      // For any natural key — email, code, SKU, reference, tenant-scoped slug —
      // pass `conflictTarget` so the atomic ON CONFLICT branch above is used.
      const conflictValue = data[conflictColumn];
      return await this.db.transaction(async (tx) => {
        const updateByConflict = async (): Promise<T | undefined> => {
          const existing = await tx.select()
            .from(this.table)
            .where(and(
              eq(this.getColumn('tenantId'), tenantId),
              eq(this.getColumn(conflictColumn), conflictValue as string)
            ))
            .limit(1) as unknown as T[];
          if (existing.length === 0) return undefined;
          const existingId = String((existing[0] as Record<string, unknown>).id ?? conflictValue);
          const { [conflictColumn]: _, ...updateData } = data;
          const patched = await this.beforeUpdate(existingId, updateData);
          const rows = await tx.update(this.table)
            .set(patched as never)
            .where(and(eq(this.getColumn('tenantId'), tenantId), eq(this.getColumn('id'), existingId)))
            .returning();
          const result = rows[0] as T;
          await this.afterUpdate(result);
          await this.emitAudit('UPSERT', existingId, tenantId, ctx);
          return result;
        };

        if (conflictValue) {
          const updated = await updateByConflict();
          if (updated) return updated;
        }

        // No existing row — create. If a concurrent writer wins the race, PG
        // raises 23505 (unique_violation); fall through to update the winner.
        try {
          const enriched = await this.beforeCreate({ ...data, tenantId });
          const rows = await tx.insert(this.table).values(enriched as never).returning();
          const result = rows[0] as T;
          await this.afterCreate(result);
          await this.emitAudit('CREATE', String((result as Record<string, unknown>).id ?? ''), tenantId, ctx);
          return result;
        } catch (err) {
          const code = (err as { code?: string })?.code;
          if (code === '23505' && conflictValue) {
            const updated = await updateByConflict();
            if (updated) return updated;
          }
          throw err;
        }
      });
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('UPSERT_FAILED', ErrorCategory.INTERNAL, 500, `Failed to upsert record: ${(err as Error).message}`);
    }
  }
}
