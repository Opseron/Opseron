export interface AuditChange {
  field: string;
  oldValue: unknown;
  newValue: unknown;
}

export interface TimelineEvent {
  id: string;
  timestamp: string;
  userId: string | null;
  action: string;
  changes: AuditChange[];
  metadata: Record<string, unknown> | null;
}

export interface AuditLogRow {
  id: string;
  user_id: string | null;
  tenant_id: string;
  action: string;
  resource: string | null;
  resource_id: string | null;
  metadata: Record<string, unknown> | null;
  outcome: string | null;
  created_at: string;
}

export interface SqlExecutor {
  query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[]; rowCount?: number }>;
}

export class TimeTravelService {
  private tableName: string;

  constructor(
    private db: SqlExecutor,
    tableName = 'auth_audit_logs',
  ) {
    this.tableName = tableName;
  }

  async getStateAt(
    entityType: string,
    entityId: string,
    pointInTime: Date,
  ): Promise<Record<string, unknown> | null> {
    const { rows } = await this.db.query(
      `SELECT action, metadata, created_at FROM ${this.tableName}
       WHERE resource = $1 AND resource_id = $2 AND created_at <= $3
       ORDER BY created_at DESC`,
      [entityType, entityId, pointInTime.toISOString()],
    );

    if (rows.length === 0) return null;

    const auditRows = rows as AuditLogRow[];
    const state: Record<string, unknown> = {};

    for (const row of auditRows) {
      const changes = this.extractChanges(row.metadata);
      if (changes.length === 0) continue;

      for (const change of changes) {
        if (!(change.field in state)) {
          state[change.field] = change.newValue;
        }
      }
    }

    return Object.keys(state).length > 0 ? state : null;
  }

  async getChangesBetween(
    entityType: string,
    entityId: string,
    from: Date,
    to: Date,
  ): Promise<AuditChange[]> {
    const { rows } = await this.db.query(
      `SELECT metadata FROM ${this.tableName}
       WHERE resource = $1 AND resource_id = $2 AND created_at >= $3 AND created_at <= $4
       ORDER BY created_at ASC`,
      [entityType, entityId, from.toISOString(), to.toISOString()],
    );

    const allChanges: AuditChange[] = [];
    for (const row of rows as AuditLogRow[]) {
      const changes = this.extractChanges(row.metadata);
      allChanges.push(...changes);
    }

    return allChanges;
  }

  async getTimeline(
    entityType: string,
    entityId: string,
  ): Promise<TimelineEvent[]> {
    const { rows } = await this.db.query(
      `SELECT id, user_id, action, metadata, outcome, created_at FROM ${this.tableName}
       WHERE resource = $1 AND resource_id = $2
       ORDER BY created_at ASC`,
      [entityType, entityId],
    );

    return (rows as AuditLogRow[]).map((row) => ({
      id: row.id,
      timestamp: row.created_at,
      userId: row.user_id,
      action: row.action,
      changes: this.extractChanges(row.metadata),
      metadata: row.metadata,
    }));
  }

  private extractChanges(metadata: Record<string, unknown> | null): AuditChange[] {
    if (!metadata) return [];
    const changes = metadata['changes'];
    if (Array.isArray(changes)) {
      return changes as AuditChange[];
    }
    if (metadata['old_values'] && metadata['new_values']) {
      const oldVals = metadata['old_values'] as Record<string, unknown>;
      const newVals = metadata['new_values'] as Record<string, unknown>;
      const fields = new Set([...Object.keys(oldVals), ...Object.keys(newVals)]);
      return Array.from(fields).map((field) => ({
        field,
        oldValue: oldVals[field] ?? null,
        newValue: newVals[field] ?? null,
      }));
    }
    return [];
  }
}
