import { and, eq, lt, type SQL } from 'drizzle-orm';
import { Repository } from '@Opseron/shared/db/Repository.js';
import { db } from '../../db.js';
import { mrpWorkOrdersTable, type MrpWorkOrder } from '../../schema/index.js';

export class WorkOrderRepository extends Repository<MrpWorkOrder> {
  protected get table() { return mrpWorkOrdersTable; }
  protected get db() { return db; }

  async findByStatus(status: string, tenantId: string): Promise<MrpWorkOrder[]> {
    return this.findMany({
      tenantId,
      filters: { status },
      orderBy: [{ column: 'scheduledEnd', direction: 'asc' }],
    });
  }

  async getOverdue(tenantId: string): Promise<MrpWorkOrder[]> {
    const now = new Date();
    const rows = await this.db.select().from(mrpWorkOrdersTable)
      .where(and(eq(mrpWorkOrdersTable.tenantId, tenantId), lt(mrpWorkOrdersTable.scheduledEnd, now))) as unknown as MrpWorkOrder[];
    return rows.filter(r => r.status !== 'completed' && r.status !== 'cancelled');
  }

  async getInProgress(tenantId: string): Promise<MrpWorkOrder[]> {
    return this.findMany({
      tenantId,
      filters: { status: 'in_progress' },
      orderBy: [{ column: 'scheduledEnd', direction: 'asc' }],
    });
  }

  async getStats(tenantId: string): Promise<{ total: number; byStatus: Record<string, number>; scheduledHours: number }> {
    const conditions: SQL[] = [eq(mrpWorkOrdersTable.tenantId, tenantId)];
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const allRows = await this.db.select().from(this.table).where(whereClause) as unknown as MrpWorkOrder[];

    const byStatus: Record<string, number> = {};
    let scheduledHours = 0;

    for (const row of allRows) {
      const st = row.status ?? 'unknown';
      byStatus[st] = (byStatus[st] ?? 0) + 1;
      scheduledHours += Number(row.scheduledHours ?? 0);
    }

    return {
      total: allRows.length,
      byStatus,
      scheduledHours,
    };
  }
}
