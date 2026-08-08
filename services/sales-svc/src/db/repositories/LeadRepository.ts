import { and, eq, type SQL } from 'drizzle-orm';
import { Repository } from '@Opseron/shared/db/Repository.js';
import { db } from '../../db.js';
import { leadsTable, type Lead } from '../../schema/index.js';

export class LeadRepository extends Repository<Lead> {
  protected get table() { return leadsTable; }
  protected get db() { return db; }

  async search(query: string, tenantId: string): Promise<Lead[]> {
    return this.findMany({
      tenantId,
      filters: {},
      orderBy: [{ column: 'createdAt', direction: 'desc' }],
    }).then(rows => {
      const lowerQuery = query.toLowerCase();
      return rows.filter(r =>
        r.companyName?.toLowerCase().includes(lowerQuery) ||
        r.contactName?.toLowerCase().includes(lowerQuery) ||
        r.contactEmail?.toLowerCase().includes(lowerQuery) ||
        r.description?.toLowerCase().includes(lowerQuery)
      );
    });
  }

  async findByStatus(status: string, tenantId: string): Promise<Lead[]> {
    return this.findMany({
      tenantId,
      filters: { status },
      orderBy: [{ column: 'createdAt', direction: 'desc' }],
    });
  }

  async bulkImport(leads: Array<Omit<Lead, 'id' | 'createdAt' | 'updatedAt'>>, tenantId: string): Promise<Lead[]> {
    const values = leads.map(l => ({ ...l, tenantId }));
    const rows = await this.db.insert(this.table).values(values as never).returning();
    return rows as unknown as Lead[];
  }

  async getStats(tenantId: string): Promise<{ total: number; byStatus: Record<string, number>; bySource: Record<string, number> }> {
    const conditions: SQL[] = [eq(this.getColumn('tenantId'), tenantId)];
    if (this.hasColumn('deletedAt')) {
      conditions.push(eq(this.getColumn('deletedAt'), null));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const allRows = await this.db.select().from(this.table).where(whereClause) as unknown as Lead[];

    const byStatus: Record<string, number> = {};
    const bySource: Record<string, number> = {};

    for (const row of allRows) {
      const s = row.status ?? 'unknown';
      byStatus[s] = (byStatus[s] ?? 0) + 1;

      const src = row.source ?? 'other';
      bySource[src] = (bySource[src] ?? 0) + 1;
    }

    return {
      total: allRows.length,
      byStatus,
      bySource,
    };
  }
}
