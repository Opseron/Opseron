import { and, desc, eq, gte, lte, sql, type SQL } from 'drizzle-orm';
import { Repository } from '@Opseron/shared/db/Repository.js';
import { db } from '../../db.js';
import {
  financeJournalEntriesTable, financeJournalLinesTable, financeFiscalPeriodsTable,
  type FinanceJournalEntry, type FinanceJournalLine,
} from '../../schema/index.js';

export class JournalRepository extends Repository<FinanceJournalEntry> {
  protected get table() { return financeJournalEntriesTable; }
  protected get db() { return db; }

  async findByPeriod(periodId: string, tenantId: string): Promise<FinanceJournalEntry[]> {
    const periods = await this.db.select().from(financeFiscalPeriodsTable)
      .where(and(eq(financeFiscalPeriodsTable.id, periodId), eq(financeFiscalPeriodsTable.tenantId, tenantId)))
      .limit(1);
    const period = periods[0];
    if (!period) return [];
    return this.findMany({
      tenantId,
      filters: { periodYear: period.fiscalYear, periodMonth: period.periodMonth },
      orderBy: [{ column: 'createdAt', direction: 'desc' }],
    });
  }

  async findByAccount(accountId: string, tenantId: string): Promise<FinanceJournalLine[]> {
    const rows = await this.db.select().from(financeJournalLinesTable)
      .where(and(eq(financeJournalLinesTable.accountId, accountId), eq(financeJournalLinesTable.tenantId, tenantId)))
      .orderBy(desc(financeJournalLinesTable.journalEntryId));
    return rows as unknown as FinanceJournalLine[];
  }

  async getTrialBalance(tenantId: string, from: Date, to: Date): Promise<Array<{ accountId: string; debit: string; credit: string }>> {
    const rows = await this.db.select({
      accountId: financeJournalLinesTable.accountId,
      debit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.debit}), 0)`,
      credit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.credit}), 0)`,
    })
      .from(financeJournalLinesTable)
      .innerJoin(financeJournalEntriesTable, eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id))
      .where(and(
        eq(financeJournalLinesTable.tenantId, tenantId),
        eq(financeJournalEntriesTable.status, 'posted'),
        gte(financeJournalEntriesTable.postedAt, from),
        lte(financeJournalEntriesTable.postedAt, to),
      ))
      .groupBy(financeJournalLinesTable.accountId)
      .orderBy(financeJournalLinesTable.accountId);
    return rows;
  }

  async getPostings(tenantId: string, from: Date, to: Date): Promise<FinanceJournalEntry[]> {
    const conditions: SQL[] = [
      eq(financeJournalEntriesTable.tenantId, tenantId),
      eq(financeJournalEntriesTable.status, 'posted'),
      gte(financeJournalEntriesTable.postedAt, from),
      lte(financeJournalEntriesTable.postedAt, to),
    ];
    const rows = await this.db.select().from(financeJournalEntriesTable)
      .where(and(...conditions))
      .orderBy(desc(financeJournalEntriesTable.postedAt));
    return rows as unknown as FinanceJournalEntry[];
  }
}
