export interface SqlClient {
  query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[]; rowCount?: number }>;
  release: () => void;
}

export interface SqlExecutor {
  query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[]; rowCount?: number }>;
  connect?: () => Promise<SqlClient>;
}

export interface RecycledItem {
  id: string;
  tenantId: string;
  entityType: string;
  entityId: string;
  originalTable: string;
  originalData: Record<string, unknown>;
  deletedById: string;
  deletedAt: Date;
  expiresAt: Date;
  restoredAt: Date | null;
  restoredById: string | null;
}

export interface SoftDeleteParams {
  entityType: string;
  entityId: string;
  originalTable: string;
  originalData: Record<string, unknown>;
  tenantId: string;
  userId: string;
}

const DEFAULT_EXPIRY_DAYS = 30;

export class RecycleBinService {
  constructor(private db: SqlExecutor) {}

  private async withTransaction<T>(fn: (exec: SqlExecutor) => Promise<T>): Promise<T> {
    if (typeof this.db.connect !== 'function') {
      return fn(this.db);
    }
    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignore rollback failure — the original error is re-thrown.
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async softDelete(params: SoftDeleteParams, client?: SqlClient): Promise<void> {
    const exec = client ?? this.db;
    await exec.query(
      `INSERT INTO recycle_bin (tenant_id, entity_type, entity_id, original_table, original_data, deleted_by_id, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW() + INTERVAL '${DEFAULT_EXPIRY_DAYS} days')`,
      [
        params.tenantId,
        params.entityType,
        params.entityId,
        params.originalTable,
        JSON.stringify(params.originalData),
        params.userId,
      ],
    );
  }

  /**
   * Restore an entity from its recycle-bin snapshot.
   *
   * @param client - optional connection bound to a caller-owned transaction.
   *   When provided, the re-insert and the restored_at update run on that
   *   connection and the caller is responsible for committing/rolling back.
   *   Defaults to opening its own transaction on the service's pool.
   */
  async restore(entityId: string, tenantId: string, restoredById?: string, client?: SqlClient): Promise<Record<string, unknown> | null> {
    const exec = client ?? this.db;
    const { rows } = await exec.query(
      `SELECT * FROM recycle_bin WHERE id = $1 AND tenant_id = $2 AND restored_at IS NULL LIMIT 1`,
      [entityId, tenantId],
    );

    if (rows.length === 0) return null;

    const item = rows[0] as RecycledItem;
    const data = item.originalData;

    // Write the record back into its original table so the entity actually
    // reappears — not just a recycled metadata row. The insert and the
    // recycle-bin update are committed atomically.
    const doRestore = async (tx: SqlExecutor): Promise<void> => {
      const table = quoteIdent(item.originalTable);
      const entries = Object.entries(data).filter(([, v]) => v !== undefined && v !== null);
      if (entries.length > 0) {
        const columns = entries.map(([k]) => quoteIdent(k)).join(", ");
        const placeholders = entries.map((_, i) => `$${i + 1}`).join(", ");
        const values = entries.map(([, v]) => (typeof v === "object" ? JSON.stringify(v) : v));
        const idIdx = entries.findIndex(([k]) => k === "id");
        const upsert = idIdx >= 0
          ? ` ON CONFLICT (id) DO UPDATE SET ${entries
              .filter(([k]) => k !== "id")
              .map(([k]) => `${quoteIdent(k)} = EXCLUDED.${quoteIdent(k)}`)
              .join(", ")}`
          : "";
        // A failure here (e.g. the original table no longer exists) PROPAGATES:
        // the transaction rolls back and the recycle-bin row stays un-restored,
        // so the snapshot data is never lost silently and the caller knows the
        // restore failed.
        await tx.query(
          `INSERT INTO ${table} (${columns}) VALUES (${placeholders})${upsert}`,
          values,
        );
      }

      await tx.query(
        `UPDATE recycle_bin SET restored_at = NOW(), restored_by_id = $3 WHERE id = $1 AND tenant_id = $2`,
        [item.id, tenantId, restoredById ?? 'system'],
      );
    };

    if (client) {
      await doRestore(client);
    } else {
      await this.withTransaction(doRestore);
    }

    return data;
  }

  /** Restore by the original entity id (searches all recycle-bin entries for that entity). */
  async restoreByEntityId(entityId: string, tenantId: string, client?: SqlClient): Promise<Record<string, unknown> | null> {
    const exec = client ?? this.db;
    const { rows } = await exec.query(
      `SELECT * FROM recycle_bin WHERE entity_id = $1 AND tenant_id = $2 AND restored_at IS NULL ORDER BY deleted_at DESC LIMIT 1`,
      [entityId, tenantId],
    );
    if (rows.length === 0) return null;
    const item = rows[0] as RecycledItem;
    return this.restore(item.id, tenantId, undefined, client);
  }

  async list(tenantId: string, entityType?: string): Promise<RecycledItem[]> {
    let query = `SELECT * FROM recycle_bin WHERE tenant_id = $1 AND restored_at IS NULL`;
    const params: unknown[] = [tenantId];

    if (entityType) {
      query += ` AND entity_type = $2`;
      params.push(entityType);
    }

    query += ` ORDER BY deleted_at DESC`;

    const { rows } = await this.db.query(query, params);
    return rows as RecycledItem[];
  }

  async permanentlyDelete(entityId: string, tenantId: string): Promise<void> {
    await this.db.query(
      `DELETE FROM recycle_bin WHERE id = $1 AND tenant_id = $2`,
      [entityId, tenantId],
    );
  }

  async emptyBin(tenantId: string): Promise<number> {
    const { rowCount } = await this.db.query(
      `DELETE FROM recycle_bin WHERE tenant_id = $1 AND expires_at < NOW() AND restored_at IS NULL`,
      [tenantId],
    );
    return rowCount ?? 0;
  }

  async count(tenantId: string): Promise<number> {
    const { rows } = await this.db.query(
      `SELECT COUNT(*)::int AS cnt FROM recycle_bin WHERE tenant_id = $1 AND restored_at IS NULL`,
      [tenantId],
    );
    const result = rows as Array<{ cnt: number }>;
    return result[0]?.cnt ?? 0;
  }

  async autoPurge(): Promise<number> {
    const { rowCount } = await this.db.query(
      `DELETE FROM recycle_bin WHERE expires_at < NOW() AND restored_at IS NULL`,
    );
    return rowCount ?? 0;
  }
}

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}
