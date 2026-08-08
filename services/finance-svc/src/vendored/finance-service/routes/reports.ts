import { z } from "zod";
import { Router } from "express";
import { eq, and, or, isNull, lt, lte, gte, inArray, notInArray, sql } from "drizzle-orm";
import { db } from "../db.js";
import {
  financeAccountsTable,
  financeJournalEntriesTable,
  financeJournalLinesTable,
  financeAccountCfClassTable,
  financeBankAccountsTable,
  financeCompanyConfigsTable,
  financeCustomerInvoicesTable,
  financeVendorInvoicesTable,
} from "../schema/index.js";
import { getRate } from "./exchangeRates.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

export const reportsRouter = Router();

const reportReadGuard = requirePermission("finance_reports", "read");

function getTenantId(req: import("express").Request): string | null {
  const header = req.headers["x-tenant-id"];
  if (!header || Array.isArray(header)) return null;
  return header;
}

function getUserId(req: import("express").Request): string {
  const header = req.headers["x-user-id"];
  if (!header || Array.isArray(header)) return "system";
  return header;
}

// Audit every report export so financial disclosures are traceable (governance: "Are exports audited?").
function auditExport(req: import("express").Request, tenantId: string, report: string, format: string): void {
  void emitAuditEvent(tenantId, getUserId(req), "EXPORT", report, tenantId, "finance-service", "success", {
    format,
    path: req.originalUrl,
    report,
  });
}

function toCsv(rows: Record<string, unknown>[], headers: string[]): string {
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(headers.map((h) => String(row[h] ?? "")).join(","));
  }
  return lines.join("\n");
}

function sendCsv(res: import("express").Response, filename: string, csv: string): void {
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(csv);
}

/** pg `numeric` columns come back as strings — coerce consistently. */
function num(v: unknown): number {
  const n = typeof v === "string" ? parseFloat(v) : Number(v);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Branch scope (manual filtering model): `(branch_id = X OR branch_id IS NULL)` when
 * `x-branch-id` is present; returns `[]` when the header is absent (all branches).
 */
function branchConditions(req: import("express").Request, column: any): import("drizzle-orm").SQL[] {
  const header = req.headers["x-branch-id"];
  const branchId = !header || Array.isArray(header) ? null : header;
  if (!branchId) return [];
  return [or(eq(column, branchId), isNull(column)) as import("drizzle-orm").SQL];
}

// ── Shared param validation ──────────────────────────────────────────────────
const reportDateParam = z.union([z.string().date(), z.string().datetime({ offset: true })]);
const reportFormatParam = z.enum(["json", "csv"]).optional();
const reportDateRangeSchema = z.object({
  startDate: reportDateParam,
  endDate: reportDateParam,
  format: reportFormatParam,
});

// ── Aging bucket helpers (mirrors stats.ts AR aging logic) ───────────────────
const AGING_BUCKETS = ["Current", "1-30d", "31-60d", "61-90d", "90d+"] as const;
const MS_PER_DAY = 1000 * 60 * 60 * 24;

function agingBucketFor(dueDate: Date, asOf: Date): string {
  const daysOverdue = Math.floor((asOf.getTime() - dueDate.getTime()) / MS_PER_DAY);
  if (daysOverdue <= 0) return "Current";
  if (daysOverdue <= 30) return "1-30d";
  if (daysOverdue <= 60) return "31-60d";
  if (daysOverdue <= 90) return "61-90d";
  return "90d+";
}

function emptyAgingBuckets(): Record<string, number> {
  return Object.fromEntries(AGING_BUCKETS.map((b) => [b, 0]));
}

// GET /reports/balance-sheet
reportsRouter.get("/balance-sheet", reportReadGuard, async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { date, asOf, format, reportCurrency } = req.query as Record<string, string | undefined>;
  const dateStr = date || asOf;
  if (!dateStr) {
    errorResponse(res, 400, "VALIDATION_ERROR", "Missing required query param: date or asOf");
    return;
  }

  const dateObj = new Date(dateStr);
  if (isNaN(dateObj.getTime())) {
    errorResponse(res, 400, "VALIDATION_ERROR", "Invalid date format");
    return;
  }

  const baseCurrency = "USD";
  const targetCurrency = reportCurrency?.toUpperCase() ?? baseCurrency;
  let fxRate = 1;
  if (targetCurrency !== baseCurrency) {
    try {
      fxRate = await getRate(tenantId, baseCurrency, targetCurrency, dateObj);
    } catch {
      errorResponse(res, 422, "NO_EXCHANGE_RATE", `No exchange rate found for ${baseCurrency}→${targetCurrency} on ${date}`);
      return;
    }
  }

  // Get all balance-sheet accounts for this tenant
  const accounts = await db
    .select()
    .from(financeAccountsTable)
    .where(
      and(
        eq(financeAccountsTable.tenantId, tenantId),
        inArray(financeAccountsTable.type, ["asset", "liability", "equity"])
      )
    );

  if (accounts.length === 0) {
    const empty = { assets: [], liabilities: [], equity: [], totals: { assets: 0, liabilities: 0, equity: 0 }, reportCurrency: targetCurrency };
    if (format === "csv") {
      sendCsv(res, "balance-sheet.csv", toCsv([], ["accountCode", "accountName", "type", "balance"]));
    } else {
      res.json(empty);
    }
    return;
  }

  const accountIds = accounts.map((a) => a.id);

  // Sum journal lines for posted entries up to the date (tenant + branch scoped)
  const rows = await db
    .select({
      accountId: financeJournalLinesTable.accountId,
      totalDebit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.debit}), 0)`,
      totalCredit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.credit}), 0)`,
    })
    .from(financeJournalLinesTable)
    .innerJoin(
      financeJournalEntriesTable,
      eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id)
    )
    .where(
      and(
        eq(financeJournalLinesTable.tenantId, tenantId),
        inArray(financeJournalLinesTable.accountId, accountIds),
        eq(financeJournalEntriesTable.status, "posted"),
        lte(financeJournalEntriesTable.postedAt, dateObj),
        ...branchConditions(req, financeJournalEntriesTable.branchId)
      )
    )
    .groupBy(financeJournalLinesTable.accountId);

  const balanceMap = new Map<string, number>();
  for (const row of rows) {
    // For assets: balance = debit - credit; for liabilities/equity: credit - debit
    balanceMap.set(row.accountId, parseFloat(row.totalDebit) - parseFloat(row.totalCredit));
  }

  const assets: { accountCode: string; accountName: string; type: string; balance: number }[] = [];
  const liabilities: typeof assets = [];
  const equity: typeof assets = [];

  for (const account of accounts) {
    const rawBalance = balanceMap.get(account.id) ?? 0;
    // Assets: debit-normal (positive = debit > credit)
    // Liabilities/Equity: credit-normal (positive = credit > debit, so negate)
    const balanceBase = account.type === "asset" ? rawBalance : -rawBalance;
    const balance = balanceBase * fxRate;
    const entry = { accountCode: account.code, accountName: account.name, type: account.type, balance, balanceBase };
    if (account.type === "asset") assets.push(entry);
    else if (account.type === "liability") liabilities.push(entry);
    else equity.push(entry);
  }

  const totals = {
    assets: assets.reduce((s, a) => s + a.balance, 0),
    liabilities: liabilities.reduce((s, a) => s + a.balance, 0),
    equity: equity.reduce((s, a) => s + a.balance, 0),
  };

  if (format === "csv") {
    const allRows = [...assets, ...liabilities, ...equity];
    auditExport(req, tenantId, "balance_sheet", "csv");
    sendCsv(res, "balance-sheet.csv", toCsv(allRows, ["accountCode", "accountName", "type", "balance"]));
  } else {
    res.json({ assets, liabilities, equity, totals, reportCurrency: targetCurrency, baseCurrency, fxRate });
  }
});

// GET /reports/pnl — real Profit & Loss statement over a date range
reportsRouter.get("/pnl", reportReadGuard, async (req, res) => {
  try {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

    const pnlSchema = z.object({
      startDate: reportDateParam.optional(),
      endDate: reportDateParam.optional(),
      reportCurrency: z.string().min(3).max(8).optional(),
      format: reportFormatParam,
    });
    const parsed = pnlSchema.safeParse(req.query);
    if (!parsed.success) {
      errorResponse(res, 422, "ERROR_422", "Invalid query params");
      return;
    }
    const { startDate, endDate, reportCurrency, format } = parsed.data;

    // Defaults: last 12 months (including current month)
    const now = new Date();
    const endObj = endDate ? new Date(endDate) : now;
    const startObj = startDate ? new Date(startDate) : new Date(now);
    if (!startDate) startObj.setMonth(startObj.getMonth() - 11);

    if (isNaN(startObj.getTime()) || isNaN(endObj.getTime())) {
      errorResponse(res, 400, "VALIDATION_ERROR", "Invalid date format");
      return;
    }

  const baseCurrencyPnl = "USD";
  const targetCurrencyPnl = reportCurrency?.toUpperCase() ?? baseCurrencyPnl;
  let fxRatePnl = 1;
  if (targetCurrencyPnl !== baseCurrencyPnl) {
    try {
      fxRatePnl = await getRate(tenantId, baseCurrencyPnl, targetCurrencyPnl, endObj);
    } catch {
      errorResponse(res, 422, "NO_EXCHANGE_RATE", `No exchange rate found for ${baseCurrencyPnl}→${targetCurrencyPnl} on ${endDate}`);
      return;
    }
  }

    const empty = {
      startDate: startObj.toISOString(),
      endDate: endObj.toISOString(),
      reportCurrency: targetCurrencyPnl,
      baseCurrency: baseCurrencyPnl,
      fxRate: fxRatePnl,
      revenue: [],
      cogs: [],
      operatingExpenses: [],
      totals: { revenue: 0, cogs: 0, operatingExpenses: 0, grossProfit: 0, operatingProfit: 0, netProfit: 0 },
      grossProfit: 0,
      operatingProfit: 0,
      netProfit: 0,
      monthly: [],
      items: [],
    };

    // Real P&L: revenue + expense accounts (not revenue-only)
    const accounts = await db
      .select()
      .from(financeAccountsTable)
      .where(
        and(
          eq(financeAccountsTable.tenantId, tenantId),
          inArray(financeAccountsTable.type, ["revenue", "expense"])
        )
      );

    if (accounts.length === 0) {
      if (format === "csv") {
        auditExport(req, tenantId, "pnl", "csv");
        sendCsv(res, "pnl.csv", toCsv([], ["section", "accountCode", "accountName", "balance"]));
      } else {
        res.json(empty);
      }
      return;
    }

    const accountIds = accounts.map((a) => a.id);

    // Monthly + per-account aggregation over revenue and expense accounts (branch scoped)
    const monthExpr = sql`DATE_TRUNC('month', ${financeJournalEntriesTable.postedAt})`;
    const monthLabelExpr = sql<string>`TO_CHAR(${monthExpr}, 'YYYY-MM')`;

    const rows = await db
      .select({
        month: monthLabelExpr,
        accountId: financeJournalLinesTable.accountId,
        totalDebit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.debit}), 0)`,
        totalCredit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.credit}), 0)`,
      })
      .from(financeJournalLinesTable)
      .innerJoin(
        financeJournalEntriesTable,
        eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id)
      )
      .where(
        and(
          eq(financeJournalLinesTable.tenantId, tenantId),
          inArray(financeJournalLinesTable.accountId, accountIds),
          eq(financeJournalEntriesTable.status, "posted"),
          gte(financeJournalEntriesTable.postedAt, startObj),
          lte(financeJournalEntriesTable.postedAt, endObj),
          ...branchConditions(req, financeJournalEntriesTable.branchId)
        )
      )
      .groupBy(monthExpr, financeJournalLinesTable.accountId)
      .orderBy(monthExpr);

    const accountMap = new Map(accounts.map((a) => [a.id, a]));

    // COGS heuristic: expense accounts coded 50xx or with COGS-like names
    const isCogs = (acc: { code: string; name: string }): boolean =>
      /^50/.test(acc.code) || /cogs|cost of goods|cost of sales|purchas|achat|marchandise|stock/i.test(acc.name);

    // Full-range per-account totals
    const perAccount = new Map<string, { debit: number; credit: number }>();
    for (const row of rows) {
      const cur = perAccount.get(row.accountId) ?? { debit: 0, credit: 0 };
      cur.debit += parseFloat(row.totalDebit);
      cur.credit += parseFloat(row.totalCredit);
      perAccount.set(row.accountId, cur);
    }

    let totalRevenue = 0;
    let totalCogs = 0;
    let totalOpEx = 0;
    const revenueEntries: { accountCode: string; accountName: string; balance: number }[] = [];
    const cogsEntries: typeof revenueEntries = [];
    const opExEntries: typeof revenueEntries = [];

    for (const acc of accounts) {
      const t = perAccount.get(acc.id) ?? { debit: 0, credit: 0 };
      // Revenue is credit-normal, expense is debit-normal
      const balance = (acc.type === "revenue" ? t.credit - t.debit : t.debit - t.credit) * fxRatePnl;
      const entry = { accountCode: acc.code, accountName: acc.name, balance };
      if (acc.type === "revenue") {
        totalRevenue += balance;
        revenueEntries.push(entry);
      } else if (isCogs(acc)) {
        totalCogs += balance;
        cogsEntries.push(entry);
      } else {
        totalOpEx += balance;
        opExEntries.push(entry);
      }
    }

    const grossProfit = totalRevenue - totalCogs;
    const operatingProfit = grossProfit - totalOpEx;
    const netProfit = operatingProfit;

    // Monthly series (revenue / cogs / opex / net profit per month)
    const monthlyMap = new Map<string, { revenue: number; cogs: number; operatingExpenses: number }>();
    for (const row of rows) {
      const acc = accountMap.get(row.accountId);
      if (!acc) continue;
      const debit = parseFloat(row.totalDebit);
      const credit = parseFloat(row.totalCredit);
      const bucket = monthlyMap.get(row.month) ?? { revenue: 0, cogs: 0, operatingExpenses: 0 };
      if (acc.type === "revenue") {
        bucket.revenue += (credit - debit) * fxRatePnl;
      } else if (isCogs(acc)) {
        bucket.cogs += (debit - credit) * fxRatePnl;
      } else {
        bucket.operatingExpenses += (debit - credit) * fxRatePnl;
      }
      monthlyMap.set(row.month, bucket);
    }

    const monthly = [...monthlyMap.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, v]) => ({
        month,
        revenue: v.revenue,
        cogs: v.cogs,
        operatingExpenses: v.operatingExpenses,
        netProfit: v.revenue - v.cogs - v.operatingExpenses,
      }));

    const body = {
      startDate: startObj.toISOString(),
      endDate: endObj.toISOString(),
      reportCurrency: targetCurrencyPnl,
      baseCurrency: baseCurrencyPnl,
      fxRate: fxRatePnl,
      revenue: revenueEntries,
      cogs: cogsEntries,
      operatingExpenses: opExEntries,
      totals: {
        revenue: totalRevenue,
        cogs: totalCogs,
        operatingExpenses: totalOpEx,
        grossProfit,
        operatingProfit,
        netProfit,
      },
      grossProfit,
      operatingProfit,
      netProfit,
      monthly,
      // Legacy shape the FinancialReports PnL tab consumes: monthly revenue series
      items: monthly.map((m) => ({ month: m.month, revenue: m.revenue })),
    };

    if (format === "csv") {
      const csvRows: Record<string, unknown>[] = [
        ...revenueEntries.map((r) => ({ section: "Revenue", ...r })),
        ...cogsEntries.map((r) => ({ section: "Cost of Goods Sold", ...r })),
        ...opExEntries.map((r) => ({ section: "Operating Expenses", ...r })),
        { section: "Gross Profit", accountCode: "", accountName: "", balance: grossProfit },
        { section: "Operating Profit", accountCode: "", accountName: "", balance: operatingProfit },
        { section: "Net Profit", accountCode: "", accountName: "", balance: netProfit },
      ];
      auditExport(req, tenantId, "pnl", "csv");
      sendCsv(res, "pnl.csv", toCsv(csvRows, ["section", "accountCode", "accountName", "balance"]));
    } else {
      res.json(body);
    }
  } catch (err) {
    console.error("[finance/pnl] error:", err);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /reports/cash-flow — real cash flow statement (operating/investing/financing) with opening/closing cash
reportsRouter.get("/cash-flow", reportReadGuard, async (req, res) => {
  try {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

    const parsed = reportDateRangeSchema.safeParse(req.query);
    if (!parsed.success) {
      errorResponse(res, 422, "ERROR_422", "Invalid query params");
      return;
    }
    const { startDate, endDate, format } = parsed.data;

    const startObj = new Date(startDate);
    const endObj = new Date(endDate);
    if (isNaN(startObj.getTime()) || isNaN(endObj.getTime())) {
      errorResponse(res, 400, "VALIDATION_ERROR", "Invalid date format");
      return;
    }

    const [accounts, cfClasses, bankAccounts, companyConfigs] = await Promise.all([
      db.select().from(financeAccountsTable).where(eq(financeAccountsTable.tenantId, tenantId)),
      db.select().from(financeAccountCfClassTable).where(eq(financeAccountCfClassTable.tenantId, tenantId)),
      db
        .select()
        .from(financeBankAccountsTable)
        .where(and(eq(financeBankAccountsTable.tenantId, tenantId), eq(financeBankAccountsTable.isActive, true))),
      db.select().from(financeCompanyConfigsTable).where(eq(financeCompanyConfigsTable.tenantId, tenantId)),
    ]);

    // Same classification source as /cash-flow-classified (finance_account_cf_class, default operating)
    const cfMap = new Map(cfClasses.map((c) => [c.accountId, c.cfClass]));

    // Cash & cash-equivalent accounts:
    // 1. GL accounts linked to active bank accounts (explicit)
    // 2. Company config cash account (explicit)
    // 3. Asset accounts flagged as cash equivalents by code pattern
    //    (CGNC 5xx/5xxx treasury, or 10xx/11xx with a cash/bank/caisse name marker)
    const cashAccountIds = new Set<string>();
    for (const ba of bankAccounts) if (ba.glAccountId) cashAccountIds.add(ba.glAccountId);
    for (const cc of companyConfigs) if (cc.cashAccountId) cashAccountIds.add(cc.cashAccountId);

    const isCashEquivalent = (code: string, name: string): boolean => {
      const c = code.trim();
      if (/^5\d{2,3}$/.test(c)) return true;
      if (/^(10|11)\d{2,3}$/.test(c) && /cash|bank|caisse|tresor|treasury|petty/i.test(name)) return true;
      return false;
    };

    for (const acc of accounts) {
      if (acc.type === "asset" && isCashEquivalent(acc.code, acc.name)) cashAccountIds.add(acc.id);
    }

    const accountMap = new Map(accounts.map((a) => [a.id, a]));
    const cashAccounts = accounts.filter((a) => cashAccountIds.has(a.id));
    const br = branchConditions(req, financeJournalEntriesTable.branchId);

    const lineAgg = (extra: (import("drizzle-orm").SQL)[]) =>
      db
        .select({
          accountId: financeJournalLinesTable.accountId,
          totalDebit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.debit}), 0)`,
          totalCredit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.credit}), 0)`,
        })
        .from(financeJournalLinesTable)
        .innerJoin(financeJournalEntriesTable, eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id))
        .where(and(
          eq(financeJournalLinesTable.tenantId, tenantId),
          eq(financeJournalEntriesTable.status, "posted"),
          ...extra,
          ...br,
        ))
        .groupBy(financeJournalLinesTable.accountId);

    // Period journal-line sums (for flows + cash movements)
    const periodRows = await lineAgg([
      gte(financeJournalEntriesTable.postedAt, startObj),
      lte(financeJournalEntriesTable.postedAt, endObj),
    ]);
    // Opening balances: posted strictly before the period start
    const openingRows = await lineAgg([lt(financeJournalEntriesTable.postedAt, startObj)]);
    // Closing balances: posted through the period end
    const closingRows = await lineAgg([lte(financeJournalEntriesTable.postedAt, endObj)]);

    const periodTotals = new Map(periodRows.map((r) => [r.accountId, { debit: parseFloat(r.totalDebit), credit: parseFloat(r.totalCredit) }]));
    const openingTotals = new Map(openingRows.map((r) => [r.accountId, { debit: parseFloat(r.totalDebit), credit: parseFloat(r.totalCredit) }]));
    const closingTotals = new Map(closingRows.map((r) => [r.accountId, { debit: parseFloat(r.totalDebit), credit: parseFloat(r.totalCredit) }]));

    let openingCash = 0;
    let closingCash = 0;
    let inflows = 0;
    let outflows = 0;
    const cashAccountDetails: { accountCode: string; accountName: string; debit: number; credit: number; net: number }[] = [];

    for (const acc of cashAccounts) {
      const opening = openingTotals.get(acc.id) ?? { debit: 0, credit: 0 };
      const closing = closingTotals.get(acc.id) ?? { debit: 0, credit: 0 };
      const period = periodTotals.get(acc.id) ?? { debit: 0, credit: 0 };
      openingCash += opening.debit - opening.credit;
      closingCash += closing.debit - closing.credit;
      inflows += period.debit;
      outflows += period.credit;
      cashAccountDetails.push({
        accountCode: acc.code,
        accountName: acc.name,
        debit: period.debit,
        credit: period.credit,
        net: period.debit - period.credit,
      });
    }

    // Classified flows from the counterpart (non-cash) accounts. The cash effect of any
    // non-cash account is (credit − debit): a credit releases cash, a debit consumes it.
    const buckets = { operating: 0, investing: 0, financing: 0 };
    const sections: Record<"operating" | "investing" | "financing", { accountCode: string; accountName: string; cfClass: string; net: number }[]> = {
      operating: [],
      investing: [],
      financing: [],
    };

    for (const row of periodRows) {
      const account = accountMap.get(row.accountId);
      if (!account) continue;
      if (cashAccountIds.has(row.accountId)) continue; // cash movement is the net result, not a flow
      const debit = parseFloat(row.totalDebit);
      const credit = parseFloat(row.totalCredit);
      const cfClass = cfMap.get(row.accountId) ?? "operating";
      const key = (cfClass in buckets ? cfClass : "operating") as keyof typeof buckets;
      const net = credit - debit;
      buckets[key] += net;
      sections[key].push({ accountCode: account.code, accountName: account.name, cfClass: key, net });
    }

    const netCashFlow = buckets.operating + buckets.investing + buckets.financing;
    const netCashChange = closingCash - openingCash;

    const body = {
      startDate: startObj.toISOString(),
      endDate: endObj.toISOString(),
      operating: buckets.operating,
      investing: buckets.investing,
      financing: buckets.financing,
      netCashFlow,
      netCashChange,
      inflows,
      outflows,
      openingCash,
      closingCash,
      cashAccounts: cashAccountDetails,
      sections,
      // Legacy shape the FinancialReports Cash Flow tab consumes: per-account debit/credit/net
      entries: cashAccountDetails,
    };

    if (format === "csv") {
      const csvRows: Record<string, unknown>[] = [
        ...sections.operating.map((e) => ({ section: "Operating", ...e })),
        ...sections.investing.map((e) => ({ section: "Investing", ...e })),
        ...sections.financing.map((e) => ({ section: "Financing", ...e })),
        { section: "Net Cash Flow", accountCode: "", accountName: "", cfClass: "", net: netCashFlow },
        { section: "Opening Cash", accountCode: "", accountName: "", cfClass: "", net: openingCash },
        { section: "Closing Cash", accountCode: "", accountName: "", cfClass: "", net: closingCash },
      ];
      auditExport(req, tenantId, "cash_flow", "csv");
      sendCsv(res, "cash-flow.csv", toCsv(csvRows, ["section", "accountCode", "accountName", "cfClass", "net"]));
    } else {
      res.json(body);
    }
  } catch (err) {
    console.error("[finance/cash-flow] error:", err);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /reports/drill-down?accountCode=:code&from=:start&to=:end
reportsRouter.get("/drill-down", reportReadGuard, async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }
  const { accountCode, from, to } = req.query as Record<string, string | undefined>;
  const page = Math.max(1, Number(req.query["page"] ?? 1));
  const pageSize = Math.min(200, Math.max(1, Number(req.query["pageSize"] ?? 100)));
  if (!accountCode || !from || !to) {
    errorResponse(res, 400, "VALIDATION_ERROR", "Missing required query params: accountCode, from, to");
    return;
  }
  const fromDate = new Date(from);
  const toDate = new Date(to);
  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
    errorResponse(res, 400, "VALIDATION_ERROR", "Invalid from/to date format");
    return;
  }

  const [account] = await db
    .select({ id: financeAccountsTable.id })
    .from(financeAccountsTable)
    .where(and(eq(financeAccountsTable.tenantId, tenantId), eq(financeAccountsTable.code, accountCode)));
  if (!account) {
    return res.json({ items: [] });
  }

  const rows = await db
    .select({
      journalEntryId: financeJournalEntriesTable.id,
      entryNumber: financeJournalEntriesTable.entryNumber,
      postedAt: financeJournalEntriesTable.postedAt,
      description: financeJournalEntriesTable.description,
      debit: financeJournalLinesTable.debit,
      credit: financeJournalLinesTable.credit,
    })
    .from(financeJournalLinesTable)
    .innerJoin(financeJournalEntriesTable, eq(financeJournalEntriesTable.id, financeJournalLinesTable.journalEntryId))
    .where(and(
      eq(financeJournalLinesTable.tenantId, tenantId),
      eq(financeJournalLinesTable.accountId, account.id),
      eq(financeJournalEntriesTable.status, "posted"),
      gte(financeJournalEntriesTable.postedAt, fromDate),
      lte(financeJournalEntriesTable.postedAt, toDate),
      ...branchConditions(req, financeJournalEntriesTable.branchId),
    ))
    .orderBy(sql`${financeJournalEntriesTable.postedAt} desc`);

  const mapped = rows.map((row) => ({
      journalEntryId: row.journalEntryId,
      entryNumber: row.entryNumber,
      date: row.postedAt,
      description: row.description,
      debit: Number(row.debit),
      credit: Number(row.credit),
    }));
  const total = mapped.length;
  const start = (page - 1) * pageSize;
  const items = mapped.slice(start, start + pageSize);
  return res.json({
    page,
    pageSize,
    total,
    items,
  });
});

// ── 17.1 GET /reports/dgi-declaration?month=&year= ────────────────────────────
reportsRouter.get("/dgi-declaration", reportReadGuard, async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const { month, year } = req.query as Record<string, string | undefined>;
  const monthNum = parseInt(month ?? "", 10);
  const yearNum = parseInt(year ?? "", 10);
  if (!month || !year || isNaN(monthNum) || isNaN(yearNum) || monthNum < 1 || monthNum > 12) {
    errorResponse(res, 400, "VALIDATION_ERROR", "Missing or invalid query params: month (1-12), year");
    return;
  }

  const { financeCustomerInvoicesTable, financeTaxRatesTable } = await import("../schema/index.js");

  // Fetch invoices for the given month/year
  const startDate = new Date(yearNum, monthNum - 1, 1);
  const endDate = new Date(yearNum, monthNum, 0, 23, 59, 59, 999);

  const [invoices, taxRates] = await Promise.all([
    db.select().from(financeCustomerInvoicesTable).where(
      and(
        eq(financeCustomerInvoicesTable.tenantId, tenantId),
        gte(financeCustomerInvoicesTable.invoiceDate, startDate),
        lte(financeCustomerInvoicesTable.invoiceDate, endDate)
      )
    ),
    db.select().from(financeTaxRatesTable).where(
      and(eq(financeTaxRatesTable.tenantId, tenantId), eq(financeTaxRatesTable.isActive, true))
    ),
  ]);

  // Default TVA rate: use first active VAT rate or 20%
  const defaultRate = taxRates.find(t => t.taxType === "vat")
    ? parseFloat(taxRates.find(t => t.taxType === "vat")!.rate)
    : 20;

  let totalHT = 0;
  let totalTVA = 0;
  let totalTTC = 0;

  const lignes = invoices.map(inv => {
    const ttc = parseFloat(inv.total);
    const ht = ttc / (1 + defaultRate / 100);
    const tva = ttc - ht;
    totalHT += ht;
    totalTVA += tva;
    totalTTC += ttc;
    const dateStr = new Date(inv.invoiceDate).toISOString().slice(0, 10);
    return `    <LigneVente>\n      <NumeroFacture>${inv.invoiceNumber}</NumeroFacture>\n      <DateFacture>${dateStr}</DateFacture>\n      <MontantHT>${ht.toFixed(2)}</MontantHT>\n      <TauxTVA>${defaultRate}</TauxTVA>\n      <MontantTVA>${tva.toFixed(2)}</MontantTVA>\n      <MontantTTC>${ttc.toFixed(2)}</MontantTTC>\n    </LigneVente>`;
  }).join("\n");

  const mm = String(monthNum).padStart(2, "0");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<DeclarationTVA>\n  <Periode mois="${mm}" annee="${yearNum}"/>\n  <Ventes>\n${lignes}\n  </Ventes>\n  <TotalVentes>\n    <TotalHT>${totalHT.toFixed(2)}</TotalHT>\n    <TotalTVA>${totalTVA.toFixed(2)}</TotalTVA>\n    <TotalTTC>${totalTTC.toFixed(2)}</TotalTTC>\n  </TotalVentes>\n</DeclarationTVA>`;

  res.setHeader("Content-Type", "application/xml");
  res.setHeader("Content-Disposition", `attachment; filename="dgi-declaration-${yearNum}-${mm}.xml"`);
  auditExport(req, tenantId, "dgi_declaration", "xml");
  res.send(xml);
});

// ── 17.2 GET /reports/vat-return?quarter=&year= ───────────────────────────────
reportsRouter.get("/vat-return", reportReadGuard, async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const { quarter, year } = req.query as Record<string, string | undefined>;
  const quarterNum = parseInt(quarter ?? "", 10);
  const yearNum = parseInt(year ?? "", 10);
  if (!quarter || !year || isNaN(quarterNum) || isNaN(yearNum) || quarterNum < 1 || quarterNum > 4) {
    errorResponse(res, 400, "VALIDATION_ERROR", "Missing or invalid query params: quarter (1-4), year");
    return;
  }

  const { financeCustomerInvoicesTable, financeVendorInvoicesTable } = await import("../schema/index.js");

  const startMonth = (quarterNum - 1) * 3 + 1;
  const endMonth = startMonth + 2;
  const startDate = new Date(yearNum, startMonth - 1, 1);
  const endDate = new Date(yearNum, endMonth, 0, 23, 59, 59, 999);

  const [customerInvoices, vendorInvoices] = await Promise.all([
    db.select().from(financeCustomerInvoicesTable).where(
      and(
        eq(financeCustomerInvoicesTable.tenantId, tenantId),
        gte(financeCustomerInvoicesTable.invoiceDate, startDate),
        lte(financeCustomerInvoicesTable.invoiceDate, endDate)
      )
    ),
    db.select().from(financeVendorInvoicesTable).where(
      and(
        eq(financeVendorInvoicesTable.tenantId, tenantId),
        gte(financeVendorInvoicesTable.invoiceDate, startDate),
        lte(financeVendorInvoicesTable.invoiceDate, endDate)
      )
    ),
  ]);

  const vatRate = 0.2;
  let netSales = 0;
  let outputVAT = 0;
  for (const inv of customerInvoices) {
    const ttc = parseFloat(inv.total);
    const ht = ttc / (1 + vatRate);
    netSales += ht;
    outputVAT += ttc - ht;
  }

  let inputVAT = 0;
  for (const inv of vendorInvoices) {
    const ttc = parseFloat(inv.total);
    inputVAT += ttc - ttc / (1 + vatRate);
  }

  const netVATPayable = outputVAT - inputVAT;

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<VATReturn>\n  <Period quarter="${quarterNum}" year="${yearNum}"/>\n  <OutputTax>\n    <StandardRate>\n      <NetSales>${netSales.toFixed(2)}</NetSales>\n      <VATAmount>${outputVAT.toFixed(2)}</VATAmount>\n    </StandardRate>\n  </OutputTax>\n  <InputTax>\n    <TotalInputVAT>${inputVAT.toFixed(2)}</TotalInputVAT>\n  </InputTax>\n  <NetVATPayable>${netVATPayable.toFixed(2)}</NetVATPayable>\n</VATReturn>`;

  res.setHeader("Content-Type", "application/xml");
  res.setHeader("Content-Disposition", `attachment; filename="vat-return-${yearNum}-Q${quarterNum}.xml"`);
  auditExport(req, tenantId, "vat_return", "xml");
  res.send(xml);
});

// ── 17.3 GET /reports/cgnc-balance-sheet?fiscalYear= ─────────────────────────
reportsRouter.get("/cgnc-balance-sheet", reportReadGuard, async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const { fiscalYear, format } = req.query as Record<string, string | undefined>;
  const yearNum = parseInt(fiscalYear ?? "", 10);
  if (!fiscalYear || isNaN(yearNum)) {
    errorResponse(res, 400, "VALIDATION_ERROR", "Missing or invalid query param: fiscalYear");
    return;
  }

  // Fetch balance sheet accounts
  const accounts = await db.select().from(financeAccountsTable).where(
    and(
      eq(financeAccountsTable.tenantId, tenantId),
      inArray(financeAccountsTable.type, ["asset", "liability", "equity"])
    )
  );

  if (accounts.length === 0) {
    const empty = { fiscalYear: yearNum, actif: { immobilise: [], circulant: [], tresorerie: [], total: 0 }, passif: { financementPermanent: [], passifCirculant: [], tresorerie: [], total: 0 } };
    if (format === "csv") {
      auditExport(req, tenantId, "cgnc_balance_sheet", "csv");
      sendCsv(res, "cgnc-balance-sheet.csv", toCsv([], ["section", "code", "name", "balance"]));
    } else {
      res.json(empty);
    }
    return;
  }

  const accountIds = accounts.map(a => a.id);

  const rows = await db.select({
    accountId: financeJournalLinesTable.accountId,
    totalDebit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.debit}), 0)`,
    totalCredit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.credit}), 0)`,
  })
  .from(financeJournalLinesTable)
  .innerJoin(financeJournalEntriesTable, eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id))
  .where(
    and(
      eq(financeJournalLinesTable.tenantId, tenantId),
      inArray(financeJournalLinesTable.accountId, accountIds),
      eq(financeJournalEntriesTable.status, "posted"),
      eq(financeJournalEntriesTable.periodYear, yearNum),
      ...branchConditions(req, financeJournalEntriesTable.branchId)
    )
  )
  .groupBy(financeJournalLinesTable.accountId);

  const balanceMap = new Map<string, number>();
  for (const row of rows) {
    balanceMap.set(row.accountId, parseFloat(row.totalDebit) - parseFloat(row.totalCredit));
  }

  type AccountEntry = { code: string; name: string; balance: number };
  const immobilise: AccountEntry[] = [];
  const circulant: AccountEntry[] = [];
  const actifTresorerie: AccountEntry[] = [];
  const financementPermanent: AccountEntry[] = [];
  const passifCirculant: AccountEntry[] = [];
  const passifTresorerie: AccountEntry[] = [];

  for (const acc of accounts) {
    const classDigit = acc.code.charAt(0);
    const rawBalance = balanceMap.get(acc.id) ?? 0;
    const balance = acc.type === "asset" ? rawBalance : -rawBalance;
    const entry: AccountEntry = { code: acc.code, name: acc.name, balance };

    if (classDigit === "2") immobilise.push(entry);
    else if (classDigit === "3") circulant.push(entry);
    else if (classDigit === "5" && acc.type === "asset") actifTresorerie.push(entry);
    else if (classDigit === "1") financementPermanent.push(entry);
    else if (classDigit === "4") passifCirculant.push(entry);
    else if (classDigit === "5" && acc.type === "liability") passifTresorerie.push(entry);
  }

  const actifTotal = [...immobilise, ...circulant, ...actifTresorerie].reduce((s, a) => s + a.balance, 0);
  const passifTotal = [...financementPermanent, ...passifCirculant, ...passifTresorerie].reduce((s, a) => s + a.balance, 0);

  const body = {
    fiscalYear: yearNum,
    actif: { immobilise, circulant, tresorerie: actifTresorerie, total: actifTotal },
    passif: { financementPermanent, passifCirculant, tresorerie: passifTresorerie, total: passifTotal },
  };

  if (format === "csv") {
    const csvRows: Record<string, unknown>[] = [
      ...immobilise.map(r => ({ section: "Actif Immobilisé", ...r })),
      ...circulant.map(r => ({ section: "Actif Circulant", ...r })),
      ...actifTresorerie.map(r => ({ section: "Trésorerie Actif", ...r })),
      ...financementPermanent.map(r => ({ section: "Financement Permanent", ...r })),
      ...passifCirculant.map(r => ({ section: "Passif Circulant", ...r })),
      ...passifTresorerie.map(r => ({ section: "Trésorerie Passif", ...r })),
      { section: "Total Actif", code: "", name: "", balance: actifTotal },
      { section: "Total Passif", code: "", name: "", balance: passifTotal },
    ];
    auditExport(req, tenantId, "cgnc_balance_sheet", "csv");
    sendCsv(res, "cgnc-balance-sheet.csv", toCsv(csvRows, ["section", "code", "name", "balance"]));
  } else {
    res.json(body);
  }
});

// ── 17.4 GET /reports/income-statement?fiscalYear= ────────────────────────────
reportsRouter.get("/income-statement", reportReadGuard, async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const { fiscalYear, format } = req.query as Record<string, string | undefined>;
  const yearNum = parseInt(fiscalYear ?? "", 10);
  if (!fiscalYear || isNaN(yearNum)) {
    errorResponse(res, 400, "VALIDATION_ERROR", "Missing or invalid query param: fiscalYear");
    return;
  }

  const accounts = await db.select().from(financeAccountsTable).where(
    and(
      eq(financeAccountsTable.tenantId, tenantId),
      inArray(financeAccountsTable.type, ["revenue", "expense"])
    )
  );

  if (accounts.length === 0) {
    const empty = { fiscalYear: yearNum, produits: { exploitation: [], financiers: [], nonCourants: [], total: 0 }, charges: { exploitation: [], financieres: [], nonCourantes: [], impots: [], total: 0 }, resultatNet: 0 };
    if (format === "csv") {
      auditExport(req, tenantId, "income_statement", "csv");
      sendCsv(res, "income-statement.csv", toCsv([], ["section", "code", "name", "balance"]));
    } else {
      res.json(empty);
    }
    return;
  }

  const accountIds = accounts.map(a => a.id);

  const rows = await db.select({
    accountId: financeJournalLinesTable.accountId,
    totalDebit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.debit}), 0)`,
    totalCredit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.credit}), 0)`,
  })
  .from(financeJournalLinesTable)
  .innerJoin(financeJournalEntriesTable, eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id))
  .where(
    and(
      eq(financeJournalLinesTable.tenantId, tenantId),
      inArray(financeJournalLinesTable.accountId, accountIds),
      eq(financeJournalEntriesTable.status, "posted"),
      eq(financeJournalEntriesTable.periodYear, yearNum),
      ...branchConditions(req, financeJournalEntriesTable.branchId)
    )
  )
  .groupBy(financeJournalLinesTable.accountId);

  const balanceMap = new Map<string, number>();
  for (const row of rows) {
    balanceMap.set(row.accountId, parseFloat(row.totalDebit) - parseFloat(row.totalCredit));
  }

  type AccountEntry = { code: string; name: string; balance: number };
  const exploitation71: AccountEntry[] = [];
  const financiers73: AccountEntry[] = [];
  const nonCourants75: AccountEntry[] = [];
  const charges61: AccountEntry[] = [];
  const financieres63: AccountEntry[] = [];
  const nonCourantes65: AccountEntry[] = [];
  const impots67: AccountEntry[] = [];

  for (const acc of accounts) {
    const prefix2 = acc.code.slice(0, 2);
    const rawBalance = balanceMap.get(acc.id) ?? 0;
    // Revenue: credit-normal → balance = credit - debit = -rawBalance
    // Expense: debit-normal → balance = debit - credit = rawBalance
    const balance = acc.type === "revenue" ? -rawBalance : rawBalance;
    const entry: AccountEntry = { code: acc.code, name: acc.name, balance };

    if (acc.type === "revenue") {
      if (prefix2 === "71") exploitation71.push(entry);
      else if (prefix2 === "73") financiers73.push(entry);
      else if (prefix2 === "75") nonCourants75.push(entry);
    } else {
      if (prefix2 === "61") charges61.push(entry);
      else if (prefix2 === "63") financieres63.push(entry);
      else if (prefix2 === "65") nonCourantes65.push(entry);
      else if (prefix2 === "67") impots67.push(entry);
    }
  }

  const totalProduits = [...exploitation71, ...financiers73, ...nonCourants75].reduce((s, a) => s + a.balance, 0);
  const totalCharges = [...charges61, ...financieres63, ...nonCourantes65, ...impots67].reduce((s, a) => s + a.balance, 0);
  const resultatNet = totalProduits - totalCharges;

  const body = {
    fiscalYear: yearNum,
    produits: { exploitation: exploitation71, financiers: financiers73, nonCourants: nonCourants75, total: totalProduits },
    charges: { exploitation: charges61, financieres: financieres63, nonCourantes: nonCourantes65, impots: impots67, total: totalCharges },
    resultatNet,
  };

  if (format === "csv") {
    const csvRows: Record<string, unknown>[] = [
      ...exploitation71.map(r => ({ section: "Produits d'Exploitation", ...r })),
      ...financiers73.map(r => ({ section: "Produits Financiers", ...r })),
      ...nonCourants75.map(r => ({ section: "Produits Non Courants", ...r })),
      ...charges61.map(r => ({ section: "Charges d'Exploitation", ...r })),
      ...financieres63.map(r => ({ section: "Charges Financières", ...r })),
      ...nonCourantes65.map(r => ({ section: "Charges Non Courantes", ...r })),
      ...impots67.map(r => ({ section: "Impôts", ...r })),
      { section: "Total Produits", code: "", name: "", balance: totalProduits },
      { section: "Total Charges", code: "", name: "", balance: totalCharges },
      { section: "Résultat Net", code: "", name: "", balance: resultatNet },
    ];
    auditExport(req, tenantId, "income_statement", "csv");
    sendCsv(res, "income-statement.csv", toCsv(csvRows, ["section", "code", "name", "balance"]));
  } else {
    res.json(body);
  }
});

// ── GET /reports/trial-balance?asOf= ─────────────────────────────────────────
reportsRouter.get("/trial-balance", reportReadGuard, async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const { asOf, format } = req.query as Record<string, string | undefined>;
  const dateObj = asOf ? new Date(asOf) : new Date();
  if (isNaN(dateObj.getTime())) { errorResponse(res, 400, "VALIDATION_ERROR", "Invalid asOf date"); return; }

  const accounts = await db.select().from(financeAccountsTable).where(eq(financeAccountsTable.tenantId, tenantId));
  if (accounts.length === 0) {
    if (format === "csv") { sendCsv(res, "trial-balance.csv", toCsv([], ["accountCode", "accountName", "type", "totalDebit", "totalCredit", "balance"])); }
    else { res.json({ asOf: dateObj.toISOString(), rows: [], totals: { totalDebit: 0, totalCredit: 0 } }); }
    return;
  }

  const accountIds = accounts.map(a => a.id);

  const rows = await db
    .select({
      accountId: financeJournalLinesTable.accountId,
      totalDebit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.debit}), 0)`,
      totalCredit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.credit}), 0)`,
    })
    .from(financeJournalLinesTable)
    .innerJoin(financeJournalEntriesTable, eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id))
    .where(
      and(
        eq(financeJournalLinesTable.tenantId, tenantId),
        inArray(financeJournalLinesTable.accountId, accountIds),
        eq(financeJournalEntriesTable.status, "posted"),
        lte(financeJournalEntriesTable.postedAt, dateObj),
        ...branchConditions(req, financeJournalEntriesTable.branchId)
      )
    )
    .groupBy(financeJournalLinesTable.accountId);

  const balanceMap = new Map(rows.map(r => [r.accountId, { debit: parseFloat(r.totalDebit), credit: parseFloat(r.totalCredit) }]));

  const trialRows = accounts.map(acc => {
    const b = balanceMap.get(acc.id) ?? { debit: 0, credit: 0 };
    return {
      accountCode: acc.code,
      accountName: acc.name,
      type: acc.type,
      totalDebit: b.debit,
      totalCredit: b.credit,
      balance: b.debit - b.credit,
    };
  }).filter(r => r.totalDebit !== 0 || r.totalCredit !== 0);

  const totals = {
    totalDebit: trialRows.reduce((s, r) => s + r.totalDebit, 0),
    totalCredit: trialRows.reduce((s, r) => s + r.totalCredit, 0),
  };

  if (format === "csv") {
    auditExport(req, tenantId, "trial_balance", "csv");
    sendCsv(res, "trial-balance.csv", toCsv(trialRows, ["accountCode", "accountName", "type", "totalDebit", "totalCredit", "balance"]));
  } else {
    res.json({ asOf: dateObj.toISOString(), rows: trialRows, totals });
  }
});

// ── GET /reports/cash-flow-classified — indirect method with Operating/Investing/Financing ──
reportsRouter.get("/cash-flow-classified", reportReadGuard, async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const { startDate, endDate, format } = req.query as Record<string, string | undefined>;
  if (!startDate || !endDate) { errorResponse(res, 400, "VALIDATION_ERROR", "Missing required query params: startDate, endDate"); return; }
  const startObj = new Date(startDate);
  const endObj = new Date(endDate);
  if (isNaN(startObj.getTime()) || isNaN(endObj.getTime())) { errorResponse(res, 400, "VALIDATION_ERROR", "Invalid date format"); return; }

  // Get all accounts with their CF classification
  const accounts = await db.select().from(financeAccountsTable)
    .where(eq(financeAccountsTable.tenantId, tenantId));
  const cfClasses = await db.select().from(financeAccountCfClassTable)
    .where(eq(financeAccountCfClassTable.tenantId, tenantId));
  const cfMap = new Map(cfClasses.map(c => [c.accountId, c.cfClass]));

  if (accounts.length === 0) {
    const empty = { operating: 0, investing: 0, financing: 0, netCashFlow: 0, entries: [] };
    if (format === "csv") {
      auditExport(req, tenantId, "cash_flow_classified", "csv");
      sendCsv(res, "cash-flow-classified.csv", toCsv([], ["accountCode", "accountName", "cfClass", "net"]));
    } else {
      res.json(empty);
    }
    return;
  }

  const accountIds = accounts.map(a => a.id);
  const rows = await db.select({
    accountId: financeJournalLinesTable.accountId,
    totalDebit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.debit}), 0)`,
    totalCredit: sql<string>`COALESCE(SUM(${financeJournalLinesTable.credit}), 0)`,
  })
  .from(financeJournalLinesTable)
  .innerJoin(financeJournalEntriesTable, eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id))
  .where(and(
    eq(financeJournalLinesTable.tenantId, tenantId),
    inArray(financeJournalLinesTable.accountId, accountIds),
    eq(financeJournalEntriesTable.status, "posted"),
    gte(financeJournalEntriesTable.postedAt, startObj),
    lte(financeJournalEntriesTable.postedAt, endObj),
    ...branchConditions(req, financeJournalEntriesTable.branchId)
  ))
  .groupBy(financeJournalLinesTable.accountId);

  const accountMap = new Map(accounts.map(a => [a.id, a]));
  const buckets = { operating: 0, investing: 0, financing: 0 };
  const entries: { accountCode: string; accountName: string; cfClass: string; net: number }[] = [];

  for (const row of rows) {
    const account = accountMap.get(row.accountId);
    if (!account) continue;
    const debit = parseFloat(row.totalDebit);
    const credit = parseFloat(row.totalCredit);
    const net = account.type === "asset" ? debit - credit : credit - debit;
    const cfClass = cfMap.get(row.accountId) ?? "operating";
    const key = (cfClass in buckets ? cfClass : "operating") as keyof typeof buckets;
    buckets[key] = (buckets[key] ?? 0) + net;
    entries.push({ accountCode: account.code, accountName: account.name, cfClass: key, net });
  }

  const body = { ...buckets, netCashFlow: buckets.operating + buckets.investing + buckets.financing, entries };

  if (format === "csv") {
    auditExport(req, tenantId, "cash_flow_classified", "csv");
    sendCsv(res, "cash-flow-classified.csv", toCsv(entries, ["accountCode", "accountName", "cfClass", "net"]));
  } else {
    res.json(body);
  }
});

// ── GET/POST /reports/cf-classification — manage account CF classifications ──
reportsRouter.get("/cf-classification", reportReadGuard, async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const classes = await db.select().from(financeAccountCfClassTable)
    .where(eq(financeAccountCfClassTable.tenantId, tenantId));
  res.json(classes);
});

reportsRouter.post("/cf-classification", reportReadGuard, async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const { accountId, cfClass } = req.body as { accountId: string; cfClass: string };
  if (!accountId || !["operating", "investing", "financing"].includes(cfClass)) {
    errorResponse(res, 422, "ERROR_422", "accountId and cfClass (operating|investing|financing) required"); return;
  }
  // Upsert
  const existing = await db.select().from(financeAccountCfClassTable)
    .where(and(eq(financeAccountCfClassTable.accountId, accountId), eq(financeAccountCfClassTable.tenantId, tenantId))).limit(1);
  if (existing.length > 0) {
    const [updated] = await db.update(financeAccountCfClassTable)
      .set({ cfClass, updatedAt: new Date() })
      .where(eq(financeAccountCfClassTable.id, existing[0]!.id)).returning();
    res.json(updated);
  } else {
    const [created] = await db.insert(financeAccountCfClassTable).values({ tenantId, accountId, cfClass }).returning();
    res.status(201).json(created);
  }
});

// ── GET /reports/general-ledger?startDate=&endDate=&accountCode=&format= ─────
reportsRouter.get("/general-ledger", reportReadGuard, async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    if (!tenantId) {
      errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
      return;
    }

    const glSchema = z.object({
      startDate: reportDateParam,
      endDate: reportDateParam,
      accountCode: z.string().max(32).optional(),
      format: reportFormatParam,
    });
    const parsed = glSchema.safeParse(req.query);
    if (!parsed.success) {
      errorResponse(res, 422, "ERROR_422", "Invalid query params");
      return;
    }
    const { startDate, endDate, accountCode, format } = parsed.data;

    const startObj = new Date(startDate);
    const endObj = new Date(endDate);
    if (isNaN(startObj.getTime()) || isNaN(endObj.getTime())) {
      errorResponse(res, 400, "VALIDATION_ERROR", "Invalid date format");
      return;
    }

    const accountFilter = accountCode
      ? [eq(financeAccountsTable.code, accountCode)]
      : [];

    const rows = await db
      .select({
        postedAt: financeJournalEntriesTable.postedAt,
        entryNumber: financeJournalEntriesTable.entryNumber,
        accountCode: financeAccountsTable.code,
        accountName: financeAccountsTable.name,
        accountType: financeAccountsTable.type,
        lineDescription: financeJournalLinesTable.description,
        entryDescription: financeJournalEntriesTable.description,
        debit: financeJournalLinesTable.debit,
        credit: financeJournalLinesTable.credit,
      })
      .from(financeJournalLinesTable)
      .innerJoin(financeJournalEntriesTable, eq(financeJournalLinesTable.journalEntryId, financeJournalEntriesTable.id))
      .innerJoin(financeAccountsTable, eq(financeJournalLinesTable.accountId, financeAccountsTable.id))
      .where(and(
        eq(financeJournalLinesTable.tenantId, tenantId),
        eq(financeJournalEntriesTable.status, "posted"),
        gte(financeJournalEntriesTable.postedAt, startObj),
        lte(financeJournalEntriesTable.postedAt, endObj),
        ...branchConditions(req, financeJournalEntriesTable.branchId),
        ...accountFilter,
      ))
      .orderBy(sql`${financeJournalEntriesTable.postedAt} ASC, ${financeJournalEntriesTable.entryNumber} ASC`);

    let runningBalance = 0;
    let totalDebit = 0;
    let totalCredit = 0;
    const ledger = rows.map((r) => {
      const debit = num(r.debit);
      const credit = num(r.credit);
      totalDebit += debit;
      totalCredit += credit;
      // Debit-normal: assets & expenses; Credit-normal: liabilities, equity, revenue
      const debitNormal = r.accountType === "asset" || r.accountType === "expense";
      runningBalance += debitNormal ? debit - credit : credit - debit;
      return {
        date: r.postedAt ? r.postedAt.toISOString() : null,
        entryNumber: r.entryNumber,
        accountCode: r.accountCode,
        accountName: r.accountName,
        description: r.lineDescription ?? r.entryDescription ?? "",
        debit,
        credit,
        balance: runningBalance,
      };
    });

    const body = {
      startDate: startObj.toISOString(),
      endDate: endObj.toISOString(),
      accountCode: accountCode ?? null,
      totalDebit,
      totalCredit,
      runningBalance,
      rows: ledger,
    };

    if (format === "csv") {
      auditExport(req, tenantId, "general_ledger", "csv");
      sendCsv(res, "general-ledger.csv", toCsv(ledger, ["date", "entryNumber", "accountCode", "accountName", "description", "debit", "credit", "balance"]));
    } else {
      res.json(body);
    }
  } catch (err) {
    console.error("[finance/general-ledger] error:", err);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── GET /reports/ar-aging?asOf=&format= ──────────────────────────────────────
reportsRouter.get("/ar-aging", reportReadGuard, async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    if (!tenantId) {
      errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
      return;
    }

    const agingSchema = z.object({
      asOf: reportDateParam.optional(),
      format: reportFormatParam,
    });
    const parsed = agingSchema.safeParse(req.query);
    if (!parsed.success) {
      errorResponse(res, 422, "ERROR_422", "Invalid query params");
      return;
    }
    const { asOf, format } = parsed.data;
    const asOfDate = asOf ? new Date(asOf) : new Date();
    if (isNaN(asOfDate.getTime())) {
      errorResponse(res, 400, "VALIDATION_ERROR", "Invalid asOf date");
      return;
    }

    // Only issued invoices (not paid/voided), with an outstanding balance
    const invoices = await db
      .select({
        invoiceNumber: financeCustomerInvoicesTable.invoiceNumber,
        customerId: financeCustomerInvoicesTable.customerId,
        invoiceDate: financeCustomerInvoicesTable.invoiceDate,
        dueDate: financeCustomerInvoicesTable.dueDate,
        total: financeCustomerInvoicesTable.total,
        outstanding: financeCustomerInvoicesTable.outstanding,
        status: financeCustomerInvoicesTable.status,
      })
      .from(financeCustomerInvoicesTable)
      .where(and(
        eq(financeCustomerInvoicesTable.tenantId, tenantId),
        notInArray(financeCustomerInvoicesTable.status, ["paid", "voided"]),
        ...branchConditions(req, financeCustomerInvoicesTable.branchId),
      ))
      .orderBy(sql`${financeCustomerInvoicesTable.dueDate} ASC`);

    const buckets = emptyAgingBuckets();
    const withBucket = invoices.map((inv) => {
      const bucket = agingBucketFor(new Date(inv.dueDate), asOfDate);
      const outstanding = num(inv.outstanding);
      if (outstanding > 0) buckets[bucket] += outstanding;
      return {
        invoiceNumber: inv.invoiceNumber,
        customerId: inv.customerId ?? null,
        invoiceDate: inv.invoiceDate ? inv.invoiceDate.toISOString() : null,
        dueDate: inv.dueDate ? inv.dueDate.toISOString() : null,
        total: num(inv.total),
        outstanding,
        status: inv.status,
        bucket,
        daysOverdue: Math.floor((asOfDate.getTime() - new Date(inv.dueDate).getTime()) / MS_PER_DAY),
      };
    });

    const totalOutstanding = withBucket.reduce((s, r) => s + r.outstanding, 0);

    const body = {
      asOf: asOfDate.toISOString(),
      totalOutstanding,
      buckets: AGING_BUCKETS.map((b) => ({ bucket: b, amount: buckets[b] })),
      invoices: withBucket,
    };

    if (format === "csv") {
      auditExport(req, tenantId, "ar_aging", "csv");
      sendCsv(res, "ar-aging.csv", toCsv(withBucket, ["invoiceNumber", "customerId", "invoiceDate", "dueDate", "total", "outstanding", "status", "bucket", "daysOverdue"]));
    } else {
      res.json(body);
    }
  } catch (err) {
    console.error("[finance/ar-aging] error:", err);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── GET /reports/ap-aging?asOf=&format= ──────────────────────────────────────
reportsRouter.get("/ap-aging", reportReadGuard, async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    if (!tenantId) {
      errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
      return;
    }

    const agingSchema = z.object({
      asOf: reportDateParam.optional(),
      format: reportFormatParam,
    });
    const parsed = agingSchema.safeParse(req.query);
    if (!parsed.success) {
      errorResponse(res, 422, "ERROR_422", "Invalid query params");
      return;
    }
    const { asOf, format } = parsed.data;
    const asOfDate = asOf ? new Date(asOf) : new Date();
    if (isNaN(asOfDate.getTime())) {
      errorResponse(res, 400, "VALIDATION_ERROR", "Invalid asOf date");
      return;
    }

    // Only approved vendor invoices (not paid), with an outstanding balance
    const invoices = await db
      .select({
        invoiceNumber: financeVendorInvoicesTable.invoiceNumber,
        vendorId: financeVendorInvoicesTable.vendorId,
        invoiceDate: financeVendorInvoicesTable.invoiceDate,
        dueDate: financeVendorInvoicesTable.dueDate,
        total: financeVendorInvoicesTable.total,
        outstanding: financeVendorInvoicesTable.outstanding,
        status: financeVendorInvoicesTable.status,
      })
      .from(financeVendorInvoicesTable)
      .where(and(
        eq(financeVendorInvoicesTable.tenantId, tenantId),
        eq(financeVendorInvoicesTable.status, "approved"),
        ...branchConditions(req, financeVendorInvoicesTable.branchId),
      ))
      .orderBy(sql`${financeVendorInvoicesTable.dueDate} ASC`);

    const buckets = emptyAgingBuckets();
    const withBucket = invoices.map((inv) => {
      const bucket = agingBucketFor(new Date(inv.dueDate), asOfDate);
      const outstanding = num(inv.outstanding);
      if (outstanding > 0) buckets[bucket] += outstanding;
      return {
        invoiceNumber: inv.invoiceNumber,
        vendorId: inv.vendorId ?? null,
        invoiceDate: inv.invoiceDate ? inv.invoiceDate.toISOString() : null,
        dueDate: inv.dueDate ? inv.dueDate.toISOString() : null,
        total: num(inv.total),
        outstanding,
        status: inv.status,
        bucket,
        daysOverdue: Math.floor((asOfDate.getTime() - new Date(inv.dueDate).getTime()) / MS_PER_DAY),
      };
    });

    const totalOutstanding = withBucket.reduce((s, r) => s + r.outstanding, 0);

    const body = {
      asOf: asOfDate.toISOString(),
      totalOutstanding,
      buckets: AGING_BUCKETS.map((b) => ({ bucket: b, amount: buckets[b] })),
      invoices: withBucket,
    };

    if (format === "csv") {
      auditExport(req, tenantId, "ap_aging", "csv");
      sendCsv(res, "ap-aging.csv", toCsv(withBucket, ["invoiceNumber", "vendorId", "invoiceDate", "dueDate", "total", "outstanding", "status", "bucket", "daysOverdue"]));
    } else {
      res.json(body);
    }
  } catch (err) {
    console.error("[finance/ap-aging] error:", err);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});
