import { and, eq, lt, ne, type SQL } from 'drizzle-orm';
import { Repository } from '@Opseron/shared/db/Repository.js';
import { db } from '../../db.js';
import { projectTasksTable, type ProjectTask } from '../../schema/index.js';

export class TaskRepository extends Repository<ProjectTask> {
  protected get table() { return projectTasksTable; }
  protected get db() { return db; }

  async findByProject(projectId: string, tenantId: string): Promise<ProjectTask[]> {
    return this.findMany({
      tenantId,
      filters: { projectId },
      orderBy: [{ column: 'createdAt', direction: 'desc' }],
    });
  }

  async findByAssignee(assigneeId: string, tenantId: string): Promise<ProjectTask[]> {
    return this.findMany({
      tenantId,
      filters: { assigneeId },
      orderBy: [{ column: 'createdAt', direction: 'desc' }],
    });
  }

  async getOverdue(tenantId: string): Promise<ProjectTask[]> {
    const conditions: SQL[] = [
      eq(this.getColumn('tenantId'), tenantId),
      lt(this.getColumn('dueDate'), new Date()),
      ne(this.getColumn('status'), 'done'),
    ];
    if (this.hasColumn('deletedAt')) {
      conditions.push(eq(this.getColumn('deletedAt'), null));
    }
    const rows = await this.db.select().from(this.table).where(and(...conditions));
    return rows as unknown as ProjectTask[];
  }

  async getStats(tenantId: string): Promise<{ total: number; byStatus: Record<string, number>; byAssignee: Record<string, number> }> {
    const conditions: SQL[] = [eq(this.getColumn('tenantId'), tenantId)];
    if (this.hasColumn('deletedAt')) {
      conditions.push(eq(this.getColumn('deletedAt'), null));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const allRows = await this.db.select().from(this.table).where(whereClause) as unknown as ProjectTask[];

    const byStatus: Record<string, number> = {};
    const byAssignee: Record<string, number> = {};

    for (const row of allRows) {
      const s = row.status ?? 'unknown';
      byStatus[s] = (byStatus[s] ?? 0) + 1;

      const a = row.assigneeId ?? 'unassigned';
      byAssignee[a] = (byAssignee[a] ?? 0) + 1;
    }

    return {
      total: allRows.length,
      byStatus,
      byAssignee,
    };
  }
}
