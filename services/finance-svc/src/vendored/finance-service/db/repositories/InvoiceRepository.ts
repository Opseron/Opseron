import { and, asc, eq, gt, lt, type SQL } from 'drizzle-orm';
import { Repository } from '@Opseron/shared/db/Repository.js';
import { db } from '../../db.js';
import { financeCustomerInvoicesTable, type FinanceCustomerInvoice } from '../../schema/index.js';

export class InvoiceRepository extends Repository<FinanceCustomerInvoice> {
  protected get table() { return financeCustomerInvoicesTable; }
  protected get db() { return db; }

  async findByStatus(status: string, tenantId: string): Promise<FinanceCustomerInvoice[]> {
    return this.findMany({
      tenantId,
      filters: { status },
      orderBy: [{ column: 'dueDate', direction: 'asc' }],
    });
  }

  async getAging(tenantId: string, asOf: Date): Promise<Array<{ bucket: string; amount: number; count: number }>> {
    const rows = await this.db.select().from(financeCustomerInvoicesTable)
      .where(and(eq(financeCustomerInvoicesTable.tenantId, tenantId), gt(financeCustomerInvoicesTable.outstanding, '0')))
      .orderBy(asc(financeCustomerInvoicesTable.dueDate)) as unknown as FinanceCustomerInvoice[];

    const buckets: Record<string, { amount: number; count: number }> = {
      current: { amount: 0, count: 0 },
      '1_30': { amount: 0, count: 0 },
      '31_60': { amount: 0, count: 0 },
      '61_90': { amount: 0, count: 0 },
      '90_plus': { amount: 0, count: 0 },
    };

    for (const invoice of rows) {
      const days = Math.floor((asOf.getTime() - invoice.dueDate.getTime()) / 86400000);
      const key = days <= 0 ? 'current' : days <= 30 ? '1_30' : days <= 60 ? '31_60' : days <= 90 ? '61_90' : '90_plus';
      buckets[key].amount += Number(invoice.outstanding ?? 0);
      buckets[key].count += 1;
    }

    return Object.entries(buckets).map(([bucket, value]) => ({ bucket, amount: value.amount, count: value.count }));
  }

  async getOverdue(tenantId: string): Promise<FinanceCustomerInvoice[]> {
    const now = new Date();
    const rows = await this.db.select().from(financeCustomerInvoicesTable)
      .where(and(
        eq(financeCustomerInvoicesTable.tenantId, tenantId),
        gt(financeCustomerInvoicesTable.outstanding, '0'),
        lt(financeCustomerInvoicesTable.dueDate, now),
      ))
      .orderBy(asc(financeCustomerInvoicesTable.dueDate)) as unknown as FinanceCustomerInvoice[];
    return rows;
  }

  async getStats(tenantId: string): Promise<{ total: number; byStatus: Record<string, number>; totalOutstanding: number }> {
    const conditions: SQL[] = [eq(financeCustomerInvoicesTable.tenantId, tenantId)];
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const allRows = await this.db.select().from(this.table).where(whereClause) as unknown as FinanceCustomerInvoice[];

    const byStatus: Record<string, number> = {};
    let totalOutstanding = 0;

    for (const row of allRows) {
      const st = row.status ?? 'unknown';
      byStatus[st] = (byStatus[st] ?? 0) + 1;
      totalOutstanding += Number(row.outstanding ?? 0);
    }

    return {
      total: allRows.length,
      byStatus,
      totalOutstanding,
    };
  }
}
