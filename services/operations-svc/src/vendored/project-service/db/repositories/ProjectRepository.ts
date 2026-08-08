import { and, eq, type SQL } from 'drizzle-orm';
import { Repository } from '@Opseron/shared/db/Repository.js';
import { db } from '../../db.js';
import { projectsTable, type Project } from '../../schema/index.js';

export class ProjectRepository extends Repository<Project> {
  protected get table() { return projectsTable; }
  protected get db() { return db; }

  async findByStatus(status: string, tenantId: string): Promise<Project[]> {
    return this.findMany({
      tenantId,
      filters: { status },
      orderBy: [{ column: 'createdAt', direction: 'desc' }],
    });
  }

  async search(query: string, tenantId: string): Promise<Project[]> {
    return this.findMany({
      tenantId,
      orderBy: [{ column: 'createdAt', direction: 'desc' }],
    }).then(rows => {
      const lowerQuery = query.toLowerCase();
      return rows.filter(r =>
        r.name?.toLowerCase().includes(lowerQuery) ||
        r.description?.toLowerCase().includes(lowerQuery) ||
        r.customerName?.toLowerCase().includes(lowerQuery)
      );
    });
  }

  async getStats(tenantId: string): Promise<{ total: number; byStatus: Record<string, number>; byPriority: Record<string, number> }> {
    const conditions: SQL[] = [eq(this.getColumn('tenantId'), tenantId)];
    if (this.hasColumn('deletedAt')) {
      conditions.push(eq(this.getColumn('deletedAt'), null));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const allRows = await this.db.select().from(this.table).where(whereClause) as unknown as Project[];

    const byStatus: Record<string, number> = {};
    const byPriority: Record<string, number> = {};

    for (const row of allRows) {
      const s = row.status ?? 'unknown';
      byStatus[s] = (byStatus[s] ?? 0) + 1;

      const p = row.priority ?? 'unknown';
      byPriority[p] = (byPriority[p] ?? 0) + 1;
    }

    return {
      total: allRows.length,
      byStatus,
      byPriority,
    };
  }

  async findActive(tenantId: string): Promise<Project[]> {
    return this.findMany({
      tenantId,
      filters: { status: 'active' },
      orderBy: [{ column: 'createdAt', direction: 'desc' }],
    });
  }
}
