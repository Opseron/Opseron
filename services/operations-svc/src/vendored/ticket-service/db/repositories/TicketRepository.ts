import { and, eq, type SQL } from 'drizzle-orm';
import { Repository } from '@Opseron/shared/db/Repository.js';
import { db } from '../../db.js';
import { ticketsTable, type Ticket } from '../../schema/index.js';

export class TicketRepository extends Repository<Ticket> {
  protected get table() { return ticketsTable; }
  protected get db() { return db; }

  async findByStatus(status: string, tenantId: string): Promise<Ticket[]> {
    return this.findMany({
      tenantId,
      filters: { status },
      orderBy: [{ column: 'createdAt', direction: 'desc' }],
    });
  }

  async search(query: string, tenantId: string): Promise<Ticket[]> {
    const lowerQuery = query.toLowerCase();
    return this.findMany({
      tenantId,
      orderBy: [{ column: 'createdAt', direction: 'desc' }],
    }).then(rows =>
      rows.filter(r =>
        r.title?.toLowerCase().includes(lowerQuery) ||
        r.description?.toLowerCase().includes(lowerQuery) ||
        r.ticketNumber?.toLowerCase().includes(lowerQuery) ||
        r.customerEmail?.toLowerCase().includes(lowerQuery)
      )
    );
  }

  async getStats(tenantId: string): Promise<{ total: number; byStatus: Record<string, number>; byPriority: Record<string, number> }> {
    const conditions: SQL[] = [eq(this.getColumn('tenantId'), tenantId)];
    if (this.hasColumn('deletedAt')) {
      conditions.push(eq(this.getColumn('deletedAt'), null));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const allRows = await this.db.select().from(this.table).where(whereClause) as unknown as Ticket[];

    const byStatus: Record<string, number> = {};
    const byPriority: Record<string, number> = {};

    for (const row of allRows) {
      const st = row.status ?? 'unknown';
      byStatus[st] = (byStatus[st] ?? 0) + 1;

      const pri = row.priority ?? 'unknown';
      byPriority[pri] = (byPriority[pri] ?? 0) + 1;
    }

    return {
      total: allRows.length,
      byStatus,
      byPriority,
    };
  }
}
