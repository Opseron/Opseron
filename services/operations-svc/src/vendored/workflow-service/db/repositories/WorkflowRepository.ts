import { and, eq, type SQL } from 'drizzle-orm';
import { Repository } from '@Opseron/shared/db/Repository.js';
import { db } from '../../db.js';
import { workflowsTable } from '../../schema/index.js';
import type { WorkflowDefinition } from '@workspace/db/schema';

export class WorkflowRepository extends Repository<WorkflowDefinition> {
  protected get table() { return workflowsTable; }
  protected get db() { return db; }

  async findByStatus(status: string, tenantId: string): Promise<WorkflowDefinition[]> {
    return this.findMany({
      tenantId,
      filters: { status },
      orderBy: [{ column: 'createdAt', direction: 'desc' }],
    });
  }

  async getActive(tenantId: string): Promise<WorkflowDefinition[]> {
    return this.findMany({
      tenantId,
      filters: { status: 'active' },
      orderBy: [{ column: 'updatedAt', direction: 'desc' }],
    });
  }

  async findByName(name: string, tenantId: string): Promise<WorkflowDefinition[]> {
    return this.findMany({
      tenantId,
      orderBy: [{ column: 'createdAt', direction: 'desc' }],
    }).then(rows => {
      const lowerQuery = name.toLowerCase();
      return rows.filter(r => r.name?.toLowerCase().includes(lowerQuery));
    });
  }

  async getStats(tenantId: string): Promise<{ total: number; byStatus: Record<string, number> }> {
    const conditions: SQL[] = [eq(this.getColumn('tenantId'), tenantId)];
    if (this.hasColumn('deletedAt')) {
      conditions.push(eq(this.getColumn('deletedAt'), null));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const allRows = await this.db.select().from(this.table).where(whereClause) as unknown as WorkflowDefinition[];

    const byStatus: Record<string, number> = {};

    for (const row of allRows) {
      const s = row.status ?? 'unknown';
      byStatus[s] = (byStatus[s] ?? 0) + 1;
    }

    return {
      total: allRows.length,
      byStatus,
    };
  }
}
