import { Router, Request, Response } from 'express';
import { requirePermission } from '@Opseron/shared/middleware/requirePermission.js';
import { pool } from '../../db.js';
const router = Router();
const tid = (req: Request) => req.headers['x-tenant-id'] as string;

// P1: the write guard in the vendored finance-service/app.ts is dead code —
// the consolidated server mounts this router directly. Lift it here so
// state-changing finance routes keep requiring write/delete permission.
const financeWriteGuard = requirePermission('finance_invoices', 'write');
router.use((req, res, next) => {
  if (req.path.startsWith('/internal')) return next();
  if (req.method === 'OPTIONS' || req.method === 'GET' || req.method === 'HEAD') return next();
  if (req.method === 'POST' || req.method === 'PATCH') {
    return financeWriteGuard(req, res, next);
  }
  if (req.method === 'DELETE') {
    return requirePermission('finance_invoices', 'delete')(req, res, next);
  }
  next();
});

router.get('/receivable/summary', async (req: Request, res: Response) => {
  try {
    const r = await pool.query(`SELECT COALESCE(SUM(total),0) AS total_receivable, COALESCE(SUM(outstanding),0) AS total_outstanding, COUNT(*)::int AS invoice_count FROM finance_customer_invoices WHERE tenant_id = $1 AND status != 'paid'`, [tid(req)]);
    const row = r.rows[0] as { total_receivable: string; total_outstanding: string; invoice_count: number };
    res.json({ totalReceivable: parseFloat(row.total_receivable), outstanding: parseFloat(row.total_outstanding), invoiceCount: row.invoice_count, total: parseFloat(row.total_receivable) });
  } catch { res.json({ totalReceivable: 0, outstanding: 0, invoiceCount: 0, total: 0 }); }
});

router.get('/receivable/overdue', async (req: Request, res: Response) => {
  try {
    const r = await pool.query(`SELECT id, invoice_number, customer_id, total, outstanding, due_date, status FROM finance_customer_invoices WHERE tenant_id = $1 AND status != 'paid' AND due_date < NOW() ORDER BY due_date ASC`, [tid(req)]);
    const invoices = (r.rows as Array<Record<string, unknown>>).map(row => ({
      id: String(row.id),
      invoiceNumber: String(row.invoice_number),
      customerId: String(row.customer_id),
      total: parseFloat(String(row.total)),
      outstanding: parseFloat(String(row.outstanding)),
      dueDate: row.due_date,
      status: String(row.status),
    }));
    res.json({ invoices, overdue: invoices });
  } catch { res.json({ invoices: [], overdue: [] }); }
});

import { accountsRouter } from '../../../src/vendored/finance-service/routes/accounts.js';
import { journalEntriesRouter } from '../../../src/vendored/finance-service/routes/journalEntries.js';
import { fiscalPeriodsRouter } from '../../../src/vendored/finance-service/routes/fiscalPeriods.js';
import { vendorInvoicesRouter } from '../../../src/vendored/finance-service/routes/vendorInvoices.js';
import { expenseReportsRouter } from '../../../src/vendored/finance-service/routes/expenseReports.js';
import { customerInvoicesRouter } from '../../../src/vendored/finance-service/routes/customerInvoices.js';
import { reportsRouter } from '../../../src/vendored/finance-service/routes/reports.js';
import { bankStatementsRouter, bankStatementLinesRouter } from '../../../src/vendored/finance-service/routes/bankStatements.js';
import { bankAccountsRouter } from '../../../src/vendored/finance-service/routes/bankAccounts.js';
import { fixedAssetsRouter } from '../../../src/vendored/finance-service/routes/fixedAssets.js';
import { internalRouter as financeInternalRouter } from '../../../src/vendored/finance-service/routes/internal.js';
import { taxRatesRouter } from '../../../src/vendored/finance-service/routes/taxRates.js';
import { exchangeRatesRouter } from '../../../src/vendored/finance-service/routes/exchangeRates.js';
import { analyticAccountsRouter } from '../../../src/vendored/finance-service/routes/analyticAccounts.js';
import { budgetsRouter } from '../../../src/vendored/finance-service/routes/budgets.js';
import { recurringEntriesRouter } from '../../../src/vendored/finance-service/routes/recurringEntries.js';
import { csvImportRouter } from '../../../src/vendored/finance-service/routes/csvImport.js';
import { searchRouter as financeSearchRouter } from '../../../src/vendored/finance-service/routes/search.js';
import { dlqRouter as financeDlqRouter } from '../../../src/vendored/finance-service/routes/dlq.js';
import { purchaseOrdersRouter as financePurchaseOrdersRouter } from '../../../src/vendored/finance-service/routes/purchaseOrders.js';
import { paymentsRouter } from '../../../src/vendored/finance-service/routes/payments.js';
import { glPostingsRouter } from '../../../src/vendored/finance-service/routes/glPostings.js';
import { dunningRouter } from '../../../src/vendored/finance-service/routes/dunning.js';
import { auditLogRouter } from '../../../src/vendored/finance-service/routes/auditLog.js';
import { vendorInvoiceLinesRouter, customerInvoiceLinesRouter } from '../../../src/vendored/finance-service/routes/invoiceLines.js';
import { budgetRevisionsRouter } from '../../../src/vendored/finance-service/routes/budgetRevisions.js';
import { statsRouter as financeStatsRouter } from '../../../src/vendored/finance-service/routes/stats.js';
import { fiscalYearsRouter } from '../../../src/vendored/finance-service/routes/fiscalYears.js';
import { companiesRouter } from '../../../src/vendored/finance-service/routes/companies.js';
import { currenciesRouter } from '../../../src/vendored/finance-service/routes/currencies.js';
import { financialDimensionsRouter } from '../../../src/vendored/finance-service/routes/financialDimensions.js';
import { paymentBatchesRouter } from '../../../src/vendored/finance-service/routes/paymentBatches.js';
import { writeOffsRouter } from '../../../src/vendored/finance-service/routes/writeOffs.js';
import { cashManagementRouter } from '../../../src/vendored/finance-service/routes/cashManagement.js';
import { budgetControlRouter } from '../../../src/vendored/finance-service/routes/budgetControl.js';
import { assetLifecycleRouter } from '../../../src/vendored/finance-service/routes/assetLifecycle.js';

router.use('/accounts', accountsRouter);
router.use('/journal-entries', journalEntriesRouter);
router.use('/fiscal-periods', fiscalPeriodsRouter);
router.use('/vendor-invoices', vendorInvoicesRouter);
router.use('/expense-reports', expenseReportsRouter);
router.use('/customer-invoices', customerInvoicesRouter);
router.use('/invoices', customerInvoicesRouter);
router.use('/reports', reportsRouter);
router.use('/bank-accounts', bankStatementsRouter);
router.use('/bank-accounts', bankAccountsRouter);
router.use('/bank-statement-lines', bankStatementLinesRouter);
router.use('/fixed-assets', fixedAssetsRouter);
router.use('/internal', financeInternalRouter);
router.use('/tax-rates', taxRatesRouter);
router.use('/exchange-rates', exchangeRatesRouter);
router.use('/analytic-accounts', analyticAccountsRouter);
router.use('/budgets', budgetsRouter);
router.use('/recurring-entries', recurringEntriesRouter);
router.use('/csv-import', csvImportRouter);
router.use('/search', financeSearchRouter);
router.use('/internal/events/dlq', financeDlqRouter);
router.use('/purchase-orders', financePurchaseOrdersRouter);
router.use('/payments', paymentsRouter);
router.use('/gl-postings', glPostingsRouter);
router.use('/dunning', dunningRouter);
router.use('/audit-log', auditLogRouter);
router.use('/vendor-invoices/:invoiceId/lines', vendorInvoiceLinesRouter);
router.use('/customer-invoices/:invoiceId/lines', customerInvoiceLinesRouter);
router.use('/budgets/:budgetId/revisions', budgetRevisionsRouter);
router.use('/stats', financeStatsRouter);
router.use('/fiscal-years', fiscalYearsRouter);
router.use('/companies', companiesRouter);
router.use('/currencies', currenciesRouter);
router.use('/financial-dimensions', financialDimensionsRouter);
router.use('/payment-batches', paymentBatchesRouter);
router.use('/write-offs', writeOffsRouter);
router.use('/bank-accounts', cashManagementRouter);
router.use('/budgets', budgetControlRouter);
router.use('/fixed-assets', assetLifecycleRouter);

export default router;
