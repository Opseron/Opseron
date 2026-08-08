import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import SidePanel from "@shared/components/SidePanel";

type ReportTab = "balance-sheet" | "pnl" | "cash-flow" | "trial-balance" | "vat-return" | "income-statement";

const today = new Date().toISOString().slice(0, 10);
const firstOfYear = new Date(new Date().getFullYear(), 0, 1).toISOString().slice(0, 10);

/* ─── helpers ────────────────────────────────────────────────────────────── */
const fmt = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function downloadCsv(url: string, filename: string) {
  const res = await fetch(url);
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}

/* ─── Balance Sheet ──────────────────────────────────────────────────────── */
interface BSAccount { accountCode: string; accountName: string; type: string; balance: number }
interface BSData {
  assets: BSAccount[]; liabilities: BSAccount[]; equity: BSAccount[];
  totals: { assets: number; liabilities: number; equity: number };
  reportCurrency: string;
}

function BSSection({ title, rows, total, onRowClick }: { title: string; rows: BSAccount[]; total: number; onRowClick?: (code: string) => void }) {
  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ fontWeight: 700, fontSize: 13, padding: "6px 0", borderBottom: "2px solid var(--op-border)", marginBottom: 4 }}>{title}</div>
      {rows.length === 0 ? <div className="text-muted" style={{ fontSize: 12, padding: "4px 0" }}>No accounts</div> : rows.map(r => (
        <button key={r.accountCode} type="button" onClick={() => onRowClick?.(r.accountCode)} style={{ display: "flex", justifyContent: "space-between", padding: "3px 0 3px 12px", fontSize: 13, borderBottom: "1px solid var(--op-border)", width: "100%", background: "none", borderLeft: "none", borderRight: "none", borderTop: "none", cursor: onRowClick ? "pointer" : "default" }}>
          <span><code style={{ fontSize: 11, color: "var(--op-muted)" }}>{r.accountCode}</code> {r.accountName}</span>
          <span style={{ fontVariantNumeric: "tabular-nums", minWidth: 120, textAlign: "right", color: r.balance < 0 ? "var(--op-danger)" : undefined }}>{fmt(r.balance)}</span>
        </button>
      ))}
      <div style={{ display: "flex", justifyContent: "space-between", padding: "5px 0 5px 12px", fontWeight: 700, fontSize: 13, borderTop: "1px solid var(--op-border)", marginTop: 2 }}>
        <span>Total {title}</span>
        <span style={{ fontVariantNumeric: "tabular-nums", minWidth: 120, textAlign: "right" }}>{fmt(total)}</span>
      </div>
    </div>
  );
}

function BalanceSheetTab() {
  const { t } = useTranslation();
  const [asOf, setAsOf] = useState(today);
  const [drillCode, setDrillCode] = useState<string | null>(null);
  const { data, isLoading } = useQuery<BSData>({
    queryKey: ["bs", asOf],
    queryFn: () => customFetch<BSData>(`/api/finance/reports/balance-sheet?asOf=${asOf}`),
    enabled: !!asOf,
  });
  const { data: drillDown, isLoading: drillLoading, isError: drillError } = useQuery<{ items: Array<{ entryNumber: string; date: string; description: string; debit: number; credit: number }> }>({
    queryKey: ["finance-drilldown-bs", asOf, drillCode],
    queryFn: () => customFetch(`/api/finance/reports/drill-down?accountCode=${encodeURIComponent(drillCode!)}&from=${asOf}&to=${asOf}`),
    enabled: !!drillCode,
  });

  return (
    <div>
      <div className="op-filter-bar" style={{ marginBottom: 20 }}>
        <div className="op-form-field" style={{ margin: 0 }}>
          <label className="op-form-field__label">As of Date</label>
          <input className="op-input" type="date" value={asOf} onChange={e => setAsOf(e.target.value)} />
        </div>
        {data && (
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => downloadCsv(`/api/finance/reports/balance-sheet?asOf=${asOf}&format=csv`, `balance-sheet-${asOf}.csv`)}>
            Export CSV
          </button>
        )}
      </div>
      {isLoading ? <div className="op-spinner" style={{ margin: "3rem auto" }} /> : !data ? null : (
        <div className="op-section-card" style={{ padding: 24 }}>
          <div className="op-section__header" style={{ marginBottom: 16 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>Balance Sheet — {asOf}</h3>
            <span className="op-badge op-badge--neutral">{data.reportCurrency}</span>
          </div>
          <div className="op-detail-grid">
            <div>
              <BSSection title="Assets" rows={data.assets} total={data.totals.assets} onRowClick={setDrillCode} />
            </div>
            <div>
              <BSSection title="Liabilities" rows={data.liabilities} total={data.totals.liabilities} onRowClick={setDrillCode} />
              <BSSection title="Equity" rows={data.equity} total={data.totals.equity} onRowClick={setDrillCode} />
              <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", fontWeight: 700, fontSize: 14, borderTop: "2px solid var(--op-border)" }}>
                <span>Total Liabilities + Equity</span>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(data.totals.liabilities + data.totals.equity)}</span>
              </div>
            </div>
          </div>
          {Math.abs(data.totals.assets - (data.totals.liabilities + data.totals.equity)) > 0.01 && (
            <div className="op-alert op-alert--error" style={{ marginTop: 12 }}>Balance sheet does not balance: Assets != Liabilities + Equity</div>
          )}
        </div>
      )}
      <SidePanel open={!!drillCode} onClose={() => setDrillCode(null)} width={720} title={t("finance.reports.drillDown.title", "Drill-down")}>
        {drillLoading ? <div className="op-spinner" /> : drillError ? <div>{t("finance.reports.drillDown.error", "Failed to load drill-down")}</div> : (
          <table className="op-data-table" style={{ width: "100%" }}>
            <thead><tr><th>Entry</th><th>Date</th><th>Description</th><th>Debit</th><th>Credit</th></tr></thead>
            <tbody>{(drillDown?.items ?? []).map((item, idx) => <tr key={`${item.entryNumber}-${idx}`}><td>{item.entryNumber}</td><td>{String(item.date).slice(0, 10)}</td><td>{item.description}</td><td>{fmt(item.debit)}</td><td>{fmt(item.credit)}</td></tr>)}</tbody>
          </table>
        )}
      </SidePanel>
    </div>
  );
}

/* ─── P&L ────────────────────────────────────────────────────────────────── */
interface PnLRow { month: string; revenue: number }

function PnLTab() {
  const [from, setFrom] = useState(firstOfYear);
  const [to, setTo] = useState(today);
  const { data, isLoading } = useQuery<PnLRow[]>({
    queryKey: ["pnl", from, to],
    queryFn: () => customFetch<PnLRow[]>(`/api/finance/reports/pnl?startDate=${from}&endDate=${to}`),
    enabled: !!from && !!to,
  });
  const rows: PnLRow[] = Array.isArray(data) ? data : (data as { items?: PnLRow[] } | undefined)?.items ?? [];
  const total = rows.reduce((s, r) => s + r.revenue, 0);

  return (
    <div>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-end", marginBottom: 20 }}>
        <div className="op-form-field" style={{ margin: 0 }}>
          <label className="op-form-field__label">From</label>
          <input className="op-input" type="date" value={from} onChange={e => setFrom(e.target.value)} />
        </div>
        <div className="op-form-field" style={{ margin: 0 }}>
          <label className="op-form-field__label">To</label>
          <input className="op-input" type="date" value={to} onChange={e => setTo(e.target.value)} />
        </div>
        {rows.length > 0 && (
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => downloadCsv(`/api/finance/reports/pnl?startDate=${from}&endDate=${to}&format=csv`, `pnl-${from}-${to}.csv`)}>
            Export CSV
          </button>
        )}
      </div>
      {isLoading ? <div className="op-spinner" style={{ margin: "3rem auto" }} /> : rows.length === 0 ? (
        <p className="op-empty-state__title">No revenue data for this period.</p>
      ) : (
        <div className="op-section-card" style={{ padding: "var(--space-6)" }}>
          <h3 style={{ margin: "0 0 16px", fontSize: 16 }}>Revenue by Month</h3>
          <table className="op-data-table" style={{ width: "100%" }}>
            <thead><tr><th>Month</th><th style={{ textAlign: "right" }}>Revenue</th><th style={{ textAlign: "right" }}>% of Total</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.month}>
                  <td>{r.month}</td>
                  <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(r.revenue)}</td>
                  <td style={{ textAlign: "right", color: "var(--op-muted)" }}>{total > 0 ? ((r.revenue / total) * 100).toFixed(1) + "%" : "—"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 700, borderTop: "2px solid var(--op-border)" }}>
                <td>Total</td>
                <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(total)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

/* ─── Trial Balance ──────────────────────────────────────────────────────── */
interface TBRow { accountCode: string; accountName: string; type: string; totalDebit: number; totalCredit: number; balance: number }
interface TBData { asOf: string; rows: TBRow[]; totals: { totalDebit: number; totalCredit: number } }

function TrialBalanceTab() {
  const { t } = useTranslation();
  const [asOf, setAsOf] = useState(today);
  const { data, isLoading } = useQuery<TBData>({
    queryKey: ["tb", asOf],
    queryFn: () => customFetch<TBData>(`/api/finance/reports/trial-balance?asOf=${asOf}`),
    enabled: !!asOf,
  });
  const isBalanced = data ? Math.abs(data.totals.totalDebit - data.totals.totalCredit) < 0.01 : true;

  return (
    <div>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-end", marginBottom: 20 }}>
        <div className="op-form-field" style={{ margin: 0 }}>
          <label className="op-form-field__label">As of Date</label>
          <input className="op-input" type="date" value={asOf} onChange={e => setAsOf(e.target.value)} />
        </div>
        {data && (
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => downloadCsv(`/api/finance/reports/trial-balance?asOf=${asOf}&format=csv`, `trial-balance-${asOf}.csv`)}>
            Export CSV
          </button>
        )}
      </div>
      {isLoading ? <div className="op-spinner" style={{ margin: "3rem auto" }} /> : !data || data.rows.length === 0 ? (
        <p className="op-empty-state__title">No posted journal entries found.</p>
      ) : (
        <div className="op-section-card" style={{ padding: "var(--space-4)" }}>
          {!isBalanced && <div className="op-alert op-alert--error" style={{ marginBottom: 12 }}>{t("finance.trialBalanceOutOfBalance", "Trial balance is out of balance")}</div>}
          <table className="op-data-table" style={{ width: "100%" }}>
            <thead>
              <tr>
                <th>Code</th><th>Account</th><th>Type</th>
                <th style={{ textAlign: "right" }}>Debit</th>
                <th style={{ textAlign: "right" }}>Credit</th>
                <th style={{ textAlign: "right" }}>Balance</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map(r => (
                <tr key={r.accountCode}>
                  <td><code style={{ fontSize: 11 }}>{r.accountCode}</code></td>
                  <td>{r.accountName}</td>
                  <td><span className="op-badge op-badge--neutral" style={{ fontSize: 11 }}>{r.type}</span></td>
                  <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{r.totalDebit > 0 ? fmt(r.totalDebit) : "—"}</td>
                  <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{r.totalCredit > 0 ? fmt(r.totalCredit) : "—"}</td>
                  <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: r.balance < 0 ? "var(--op-danger)" : undefined }}>{fmt(r.balance)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 700, borderTop: "2px solid var(--op-border)" }}>
                <td colSpan={3}>Totals</td>
                <td style={{ textAlign: "right" }}>{fmt(data.totals.totalDebit)}</td>
                <td style={{ textAlign: "right" }}>{fmt(data.totals.totalCredit)}</td>
                <td style={{ textAlign: "right", color: isBalanced ? "var(--op-success)" : "var(--op-danger)" }}>
                  {isBalanced
                    ? t("common.balanced", "Balanced")
                    : `${t("common.difference", "Difference")}: ${fmt(Math.abs(data.totals.totalDebit - data.totals.totalCredit))}`
                  }
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

/* ─── Cash Flow ──────────────────────────────────────────────────────────── */
interface CFEntry { accountCode: string; accountName: string; debit: number; credit: number; net: number }
interface CFData { inflows: number; outflows: number; netCashFlow: number; entries: CFEntry[] }

function CashFlowTab() {
  const [from, setFrom] = useState(firstOfYear);
  const [to, setTo] = useState(today);
  const { data, isLoading } = useQuery<CFData>({
    queryKey: ["cf", from, to],
    queryFn: () => customFetch<CFData>(`/api/finance/reports/cash-flow?startDate=${from}&endDate=${to}`),
    enabled: !!from && !!to,
  });

  return (
    <div>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-end", marginBottom: 20 }}>
        <div className="op-form-field" style={{ margin: 0 }}>
          <label className="op-form-field__label">From</label>
          <input className="op-input" type="date" value={from} onChange={e => setFrom(e.target.value)} />
        </div>
        <div className="op-form-field" style={{ margin: 0 }}>
          <label className="op-form-field__label">To</label>
          <input className="op-input" type="date" value={to} onChange={e => setTo(e.target.value)} />
        </div>
        {data && (
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => downloadCsv(`/api/finance/reports/cash-flow?startDate=${from}&endDate=${to}&format=csv`, `cash-flow-${from}-${to}.csv`)}>
            Export CSV
          </button>
        )}
      </div>
      {isLoading ? <div className="op-spinner" style={{ margin: "3rem auto" }} /> : !data ? null : (
        <>
          <div className="grid-3" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 20 }}>
            {[
              { label: "Total Inflows", value: data.inflows, color: "var(--op-success)" },
              { label: "Total Outflows", value: data.outflows, color: "var(--op-danger)" },
              { label: "Net Cash Flow", value: data.netCashFlow, color: data.netCashFlow >= 0 ? "var(--op-success)" : "var(--op-danger)" },
            ].map(s => (
              <div key={s.label} className="op-section-card" style={{ padding: "var(--space-4)", textAlign: "center" }}>
                <div className="op-stat-card__label">{s.label}</div>
                <div style={{ fontSize: 22, fontWeight: 700, color: s.color, fontVariantNumeric: "tabular-nums" }}>{fmt(s.value)}</div>
              </div>
            ))}
          </div>
          {data.entries.length > 0 && (
            <div className="op-section-card" style={{ padding: "var(--space-4)" }}>
              <table className="op-data-table" style={{ width: "100%" }}>
                <thead><tr><th>Code</th><th>Account</th><th style={{ textAlign: "right" }}>Inflow</th><th style={{ textAlign: "right" }}>Outflow</th><th style={{ textAlign: "right" }}>Net</th></tr></thead>
                <tbody>
                  {data.entries.map(e => (
                    <tr key={e.accountCode}>
                      <td><code style={{ fontSize: 11 }}>{e.accountCode}</code></td>
                      <td>{e.accountName}</td>
                      <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: "var(--op-success)" }}>{e.debit > 0 ? fmt(e.debit) : "—"}</td>
                      <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: "var(--op-danger)" }}>{e.credit > 0 ? fmt(e.credit) : "—"}</td>
                      <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: e.net < 0 ? "var(--op-danger)" : undefined }}>{fmt(e.net)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ─── VAT Return ─────────────────────────────────────────────────────────── */
function VatReturnTab() {
  const currentQ = Math.ceil((new Date().getMonth() + 1) / 3);
  const [quarter, setQuarter] = useState(String(currentQ));
  const [year, setYear] = useState(String(new Date().getFullYear()));

  return (
    <div>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-end", marginBottom: 20 }}>
        <div className="op-form-field" style={{ margin: 0 }}>
          <label className="op-form-field__label">Quarter</label>
          <select className="op-input" value={quarter} onChange={e => setQuarter(e.target.value)}>
            {[1, 2, 3, 4].map(q => <option key={q} value={q}>Q{q}</option>)}
          </select>
        </div>
        <div className="op-form-field" style={{ margin: 0 }}>
          <label className="op-form-field__label">Year</label>
          <input className="op-input" type="number" value={year} onChange={e => setYear(e.target.value)} style={{ width: 90 }} />
        </div>
        <button
          className="op-btn op-btn--primary op-btn--sm"
          onClick={() => downloadCsv(`/api/finance/reports/vat-return?quarter=${quarter}&year=${year}`, `vat-return-${year}-Q${quarter}.xml`)}
        >
          Download XML
        </button>
      </div>
      <div className="op-section-card" style={{ padding: "var(--space-6)" }}>
        <p style={{ color: "var(--op-muted)", fontSize: 13 }}>
          Downloads a VAT Return XML for Q{quarter} {year} covering output tax (sales) and input tax (purchases).
          The file is ready for submission to your tax authority.
        </p>
      </div>
    </div>
  );
}

/* ─── Income Statement ───────────────────────────────────────────────────── */
interface ISEntry { code: string; name: string; balance: number }
interface ISData {
  fiscalYear: number;
  produits: { exploitation: ISEntry[]; financiers: ISEntry[]; nonCourants: ISEntry[]; total: number };
  charges: { exploitation: ISEntry[]; financieres: ISEntry[]; nonCourantes: ISEntry[]; impots: ISEntry[]; total: number };
  resultatNet: number;
}

/* ─── Income Statement ───────────────────────────────────────────────────── */
function ISSection({ title, rows }: { title: string; rows: ISEntry[] }) {
  if (rows.length === 0) return null;
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 4 }}>{title}</div>
      {rows.map(r => (
        <div key={r.code} style={{ display: "flex", justifyContent: "space-between", padding: "2px 0 2px 12px", fontSize: 13 }}>
          <span><code style={{ fontSize: 11, color: "var(--op-muted)" }}>{r.code}</code> {r.name}</span>
          <span style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(r.balance)}</span>
        </div>
      ))}
    </div>
  );
}

function IncomeStatementTab() {
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const { data, isLoading } = useQuery<ISData>({
    queryKey: ["is", year],
    queryFn: () => customFetch<ISData>(`/api/finance/reports/income-statement?fiscalYear=${year}`),
    enabled: !!year,
  });

  return (
    <div>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-end", marginBottom: 20 }}>
        <div className="op-form-field" style={{ margin: 0 }}>
          <label className="op-form-field__label">Fiscal Year</label>
          <input className="op-input" type="number" value={year} onChange={e => setYear(e.target.value)} style={{ width: 90 }} />
        </div>
      </div>
      {isLoading ? <div className="op-spinner" style={{ margin: "3rem auto" }} /> : !data ? null : (
        <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
          <div className="op-section-card" style={{ padding: "var(--space-5)" }}>
            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 12, borderBottom: "2px solid var(--op-border)", paddingBottom: 6 }}>Revenue (Produits)</div>
            <ISSection title="Operating" rows={data.produits.exploitation} />
            <ISSection title="Financial" rows={data.produits.financiers} />
            <ISSection title="Non-recurring" rows={data.produits.nonCourants} />
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, borderTop: "1px solid var(--op-border)", paddingTop: 6, marginTop: 4 }}>
              <span>Total Revenue</span><span style={{ fontVariantNumeric: "tabular-nums", color: "var(--op-success)" }}>{fmt(data.produits.total)}</span>
            </div>
          </div>
          <div className="op-section-card" style={{ padding: "var(--space-5)" }}>
            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 12, borderBottom: "2px solid var(--op-border)", paddingBottom: 6 }}>Expenses (Charges)</div>
            <ISSection title="Operating" rows={data.charges.exploitation} />
            <ISSection title="Financial" rows={data.charges.financieres} />
            <ISSection title="Non-recurring" rows={data.charges.nonCourantes} />
            <ISSection title="Taxes" rows={data.charges.impots} />
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, borderTop: "1px solid var(--op-border)", paddingTop: 6, marginTop: 4 }}>
              <span>Total Expenses</span><span style={{ fontVariantNumeric: "tabular-nums", color: "var(--op-danger)" }}>{fmt(data.charges.total)}</span>
            </div>
          </div>
          <div className="op-section-card" style={{ padding: "var(--space-5)", gridColumn: "1 / -1", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontWeight: 700, fontSize: 16 }}>Net Income (Résultat Net) — {data.fiscalYear}</span>
            <span style={{ fontWeight: 700, fontSize: 22, fontVariantNumeric: "tabular-nums", color: data.resultatNet >= 0 ? "var(--op-success)" : "var(--op-danger)" }}>{fmt(data.resultatNet)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Main page ──────────────────────────────────────────────────────────── */
const TABS: { id: ReportTab; label: string }[] = [
  { id: "balance-sheet",    label: "Balance Sheet" },
  { id: "trial-balance",    label: "Trial Balance" },
  { id: "pnl",              label: "P&L" },
  { id: "income-statement", label: "Income Statement" },
  { id: "cash-flow",        label: "Cash Flow" },
  { id: "vat-return",       label: "VAT Return" },
];

export default function FinancialReports() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<ReportTab>("balance-sheet");

  return (
    <div className="op-page">
      <div className="op-page-header">
        <h1 className="op-page-title">{t("finance.reports", "Financial Reports")}</h1>
      </div>

      {/* Tab strip */}
      <nav className="module-nav-slot">
        {TABS.map(t => (
          <button
            key={t.id}
            className={`module-nav-slot__tab${tab === t.id ? ' module-nav-slot__tab--active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "balance-sheet"    && <BalanceSheetTab />}
      {tab === "trial-balance"    && <TrialBalanceTab />}
      {tab === "pnl"              && <PnLTab />}
      {tab === "income-statement" && <IncomeStatementTab />}
      {tab === "cash-flow"        && <CashFlowTab />}
      {tab === "vat-return"       && <VatReturnTab />}
    </div>
  );
}
