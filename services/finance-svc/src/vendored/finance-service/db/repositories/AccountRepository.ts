import { eq, sql } from 'drizzle-orm';
import { Repository } from '@Opseron/shared/db/Repository.js';
import { db } from '../../db.js';
import { financeAccountsTable, financeJournalLinesTable, type FinanceAccount } from '../../schema/index.js';

export class AccountRepository extends Repository<FinanceAccount> {
  protected get table() { return financeAccountsTable; }
  protected get db() { return db; }

  async getChartOfAccounts(tenantId: string, parentId?: string): Promise<FinanceAccount[]> {
    return this.findMany({
      tenantId,
      filters: parentId ? { parentId } : {},
      orderBy: [{ column: 'code', direction: 'asc' }],
    });
  }

  async findByType(type: string, tenantId: string): Promise<FinanceAccount[]> {
    return this.findMany({
      tenantId,
      filters: { type },
      orderBy: [{ column: 'code', direction: 'asc' }],
    });
  }

  async getBalance(accountId: string): Promise<string> {
    const rows = await this.db.select({
      balance: sql<string>`COALESCE(SUM(${financeJournalLinesTable.debit}) - SUM(${financeJournalLinesTable.credit}), 0)`,
    })
      .from(financeJournalLinesTable)
      .where(eq(financeJournalLinesTable.accountId, accountId));
    return rows[0]?.balance ?? '0';
  }

  async getBalances(tenantId: string): Promise<Array<{ accountId: string; balance: string }>> {
    const rows = await this.db.select({
      accountId: financeJournalLinesTable.accountId,
      balance: sql<string>`COALESCE(SUM(${financeJournalLinesTable.debit}) - SUM(${financeJournalLinesTable.credit}), 0)`,
    })
      .from(financeJournalLinesTable)
      .where(eq(financeJournalLinesTable.tenantId, tenantId))
      .groupBy(financeJournalLinesTable.accountId);
    return rows;
  }
}
