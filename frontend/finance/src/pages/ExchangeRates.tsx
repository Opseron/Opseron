import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { format } from "date-fns";

/* ─── Types ──────────────────────────────────────────────────────────────── */
interface ExchangeRate {
  id: string;
  tenantId: string;
  fromCurrency: string;
  toCurrency: string;
  rate: string;
  effectiveDate: string;
  source: string;
  createdAt: string;
}

interface ExchangeRatesResponse {
  data: ExchangeRate[];
  items?: ExchangeRate[];
  page: number;
  limit: number;
}

/* ─── Simple SVG Line Chart ──────────────────────────────────────────────── */
function RateHistoryChart({
  rates,
  fromCurrency,
  toCurrency,
}: {
  rates: ExchangeRate[];
  fromCurrency: string;
  toCurrency: string;
}) {
  const filtered = useMemo(
    () =>
      rates
        .filter((r) => r.fromCurrency === fromCurrency && r.toCurrency === toCurrency)
        .sort((a, b) => new Date(a.effectiveDate).getTime() - new Date(b.effectiveDate).getTime()),
    [rates, fromCurrency, toCurrency]
  );

  if (filtered.length < 2) {
    return (
      <div className="op-empty-state" style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)" }}>
        Not enough data points to display chart. Add at least 2 rates for {fromCurrency}/{toCurrency}.
      </div>
    );
  }

  const W = 600;
  const H = 160;
  const PAD = { top: 16, right: 16, bottom: 32, left: 56 };
  const chartW = W - PAD.left - PAD.right;
  const chartH = H - PAD.top - PAD.bottom;

  const values = filtered.map((r) => parseFloat(r.rate));
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = maxVal - minVal || 1;

  const xScale = (i: number) => PAD.left + (i / (filtered.length - 1)) * chartW;
  const yScale = (v: number) => PAD.top + chartH - ((v - minVal) / range) * chartH;

  const points = filtered.map((r, i) => `${xScale(i)},${yScale(parseFloat(r.rate))}`).join(" ");

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", maxWidth: W, height: "auto", display: "block" }}>
      {/* Grid lines */}
      {[0, 0.25, 0.5, 0.75, 1].map((t) => {
        const y = PAD.top + chartH * (1 - t);
        const val = minVal + range * t;
        return (
          <g key={t}>
            <line x1={PAD.left} y1={y} x2={W - PAD.right} y2={y} stroke="var(--op-border-light)" strokeWidth="1" />
            <text x={PAD.left - 4} y={y + 4} textAnchor="end" fontSize="10" fill="var(--op-muted)">
              {val.toFixed(4)}
            </text>
          </g>
        );
      })}
      {/* Line */}
      <polyline
        points={points}
        fill="none"
        stroke="var(--op-accent)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Dots */}
      {filtered.map((r, i) => (
        <circle
          key={r.id}
          cx={xScale(i)}
          cy={yScale(parseFloat(r.rate))}
          r="3"
          fill="var(--op-accent)"
        />
      ))}
      {/* X-axis labels (first, middle, last) */}
      {[0, Math.floor((filtered.length - 1) / 2), filtered.length - 1]
        .filter((i, idx, arr) => arr.indexOf(i) === idx)
        .map((i) => (
          <text
            key={i}
            x={xScale(i)}
            y={H - 4}
            textAnchor="middle"
            fontSize="10"
            fill="var(--op-muted)"
          >
            {format(new Date(filtered[i]!.effectiveDate), "MMM d")}
          </text>
        ))}
    </svg>
  );
}

/* ─── Add Rate Form ──────────────────────────────────────────────────────── */
function AddRateForm({
  onSave,
  onCancel,
  isPending,
}: {
  onSave: (data: { fromCurrency: string; toCurrency: string; rate: string; effectiveDate: string }) => void;
  onCancel: () => void;
  isPending: boolean;
}) {
  const [form, setForm] = useState({
    fromCurrency: "USD",
    toCurrency: "EUR",
    rate: "",
    effectiveDate: new Date().toISOString().slice(0, 16),
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSave({
      fromCurrency: form.fromCurrency.toUpperCase(),
      toCurrency: form.toCurrency.toUpperCase(),
      rate: form.rate,
      effectiveDate: new Date(form.effectiveDate).toISOString(),
    });
  }

  return (
    <form className="op-section-card" onSubmit={handleSubmit}>
      <div className="op-form-grid op-grid--2">
        <div className="op-form-field">
          <label className="op-form-field__label">From Currency</label>
          <input
            className="op-input"
            value={form.fromCurrency}
            onChange={(e) => setForm((f) => ({ ...f, fromCurrency: e.target.value }))}
            placeholder="USD"
            maxLength={8}
            required
          />
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">To Currency</label>
          <input
            className="op-input"
            value={form.toCurrency}
            onChange={(e) => setForm((f) => ({ ...f, toCurrency: e.target.value }))}
            placeholder="EUR"
            maxLength={8}
            required
          />
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">Rate</label>
          <input
            className="op-input"
            type="number"
            step="0.00000001"
            min="0"
            value={form.rate}
            onChange={(e) => setForm((f) => ({ ...f, rate: e.target.value }))}
            placeholder="1.08500000"
            required
          />
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label">Effective Date</label>
          <input
            className="op-input"
            type="datetime-local"
            value={form.effectiveDate}
            onChange={(e) => setForm((f) => ({ ...f, effectiveDate: e.target.value }))}
            required
          />
        </div>
      </div>
      <div className="op-form-actions">
        <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending}>
          {isPending ? "Saving…" : "Add Rate"}
        </button>
        <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/* ─── Fetch Live Rates Form ──────────────────────────────────────────────── */
function FetchLiveRatesForm({
  onFetch,
  isPending,
}: {
  onFetch: (data: { baseCurrency: string; targetCurrencies: string[] }) => void;
  isPending: boolean;
}) {
  const [base, setBase] = useState("USD");
  const [targets, setTargets] = useState("EUR,GBP,JPY,CAD,AUD");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const targetList = targets
      .split(",")
      .map((t) => t.trim().toUpperCase())
      .filter(Boolean);
    onFetch({ baseCurrency: base.toUpperCase(), targetCurrencies: targetList });
  }

  return (
    <form className="op-section-card" onSubmit={handleSubmit} style={{ marginBottom: 16 }}>
      <div className="op-form-grid op-grid--2">
        <div className="op-form-field">
          <label className="op-form-field__label">Base Currency</label>
          <input
            className="op-input"
            value={base}
            onChange={(e) => setBase(e.target.value)}
            maxLength={8}
            required
          />
        </div>
        <div className="op-form-field" style={{ flex: 2 }}>
          <label className="op-form-field__label">Target Currencies (comma-separated)</label>
          <input
            className="op-input"
            value={targets}
            onChange={(e) => setTargets(e.target.value)}
            placeholder="EUR,GBP,JPY"
            required
          />
        </div>
      </div>
      <div className="op-form-actions">
        <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isPending}>
          {isPending ? "Fetching…" : "Fetch Live Rates"}
        </button>
      </div>
    </form>
  );
}

/* ─── Main Page ──────────────────────────────────────────────────────────── */
export default function ExchangeRates() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [showAddForm, setShowAddForm] = useState(false);
  const [showFetchForm, setShowFetchForm] = useState(false);
  const [filterFrom, setFilterFrom] = useState("");
  const [filterTo, setFilterTo] = useState("");
  const [chartPair, setChartPair] = useState<{ from: string; to: string } | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [fetchSuccess, setFetchSuccess] = useState<string | null>(null);

  const queryKey = ["exchange-rates", filterFrom, filterTo];

  const { data, isLoading } = useQuery<ExchangeRatesResponse>({
    queryKey,
    queryFn: () => {
      const params = new URLSearchParams({ limit: "100" });
      if (filterFrom) params.set("fromCurrency", filterFrom.toUpperCase());
      if (filterTo) params.set("toCurrency", filterTo.toUpperCase());
      return customFetch(`/finance/exchange-rates?${params}`);
    },
  });

  const rates = useMemo(() => data?.items ?? data?.data ?? [], [data]);

  // Unique currency pairs for chart selector
  const pairs = useMemo(() => {
    const seen = new Set<string>();
    return rates
      .filter((r: ExchangeRate) => {
        const key = `${r.fromCurrency}/${r.toCurrency}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((r: ExchangeRate) => ({ from: r.fromCurrency, to: r.toCurrency }));
  }, [rates]);

  const addRate = useMutation({
    mutationFn: (body: { fromCurrency: string; toCurrency: string; rate: string; effectiveDate: string }) =>
      customFetch("/finance/exchange-rates", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["exchange-rates"] });
      setShowAddForm(false);
    },
  });

  const deleteRate = useMutation({
    mutationFn: (id: string) =>
      customFetch(`/finance/exchange-rates/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["exchange-rates"] }),
  });

  const fetchLiveRates = useMutation<{ count: number }, Error, { baseCurrency: string; targetCurrencies: string[] }>({
    mutationFn: (body) =>
      customFetch("/finance/exchange-rates/fetch", { method: "POST", body: JSON.stringify(body) }) as Promise<{ count: number }>,
    onSuccess: (result: { count: number }) => {
      qc.invalidateQueries({ queryKey: ["exchange-rates"] });
      setShowFetchForm(false);
      setFetchSuccess(`Fetched ${result.count} live rate(s) successfully.`);
      setFetchError(null);
      setTimeout(() => setFetchSuccess(null), 5000);
    },
    onError: (err: Error) => {
      setFetchError(err.message || "Failed to fetch live rates. Check EXCHANGE_RATE_API_KEY is configured.");
    },
  });

  const columns: Column<ExchangeRate>[] = [
    {
      key: "fromCurrency",
      header: "From",
      width: "80px",
      render: (v) => <span className="op-badge op-badge--neutral">{v as string}</span>,
    },
    {
      key: "toCurrency",
      header: "To",
      width: "80px",
      render: (v) => <span className="op-badge op-badge--primary">{v as string}</span>,
    },
    {
      key: "rate",
      header: "Rate",
      width: "130px",
      render: (v) => parseFloat(v as string).toFixed(8),
    },
    {
      key: "effectiveDate",
      header: "Effective Date",
      width: "160px",
      render: (v) => format(new Date(v as string), "MMM d, yyyy HH:mm"),
    },
    {
      key: "source",
      header: "Source",
      width: "90px",
      render: (v) => (
        <span className={`op-badge ${v === "auto" ? "op-badge--success" : "op-badge--outline"}`}>
          {v as string}
        </span>
      ),
    },
    {
      key: "id",
      header: "Actions",
      width: "130px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: 4 }}>
          <button
            className="op-btn op-btn--ghost op-btn--xs"
            onClick={() => setChartPair({ from: row.fromCurrency, to: row.toCurrency })}
          >
            Chart
          </button>
          <button
            className="op-btn op-btn--ghost op-btn--xs"
            style={{ color: "var(--op-danger)" }}
            onClick={() => deleteRate.mutate(row.id)}
            disabled={deleteRate.isPending}
          >
            Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("finance.exchangeRates", "Exchange Rates")}</h1>
          <p className="op-page-subtitle">Manage multi-currency exchange rates for invoice conversion and reporting</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            className="op-btn op-btn--secondary op-btn--sm"
            onClick={() => { setShowFetchForm(!showFetchForm); setShowAddForm(false); }}
          >
            Fetch Live Rates
          </button>
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => { setShowAddForm(!showAddForm); setShowFetchForm(false); }}
          >
            + Add Rate
          </button>
        </div>
      </div>

      {fetchError && (
        <div className="op-alert op-alert--error" style={{ marginBottom: 12 }}>
          {fetchError}
        </div>
      )}
      {fetchSuccess && (
        <div className="op-alert op-alert--success" style={{ marginBottom: 12 }}>
          {fetchSuccess}
        </div>
      )}

      {showFetchForm && (
        <FetchLiveRatesForm
          onFetch={(data) => fetchLiveRates.mutate(data)}
          isPending={fetchLiveRates.isPending}
        />
      )}

      {showAddForm && (
        <AddRateForm
          onSave={(data) => addRate.mutate(data)}
          onCancel={() => setShowAddForm(false)}
          isPending={addRate.isPending}
        />
      )}

      {/* Filters */}
      <div className="op-form-grid op-grid--2" style={{ marginBottom: 16 }}>
        <div className="op-form-field" style={{ maxWidth: 160 }}>
          <label className="op-form-field__label">Filter From</label>
          <input
            className="op-input"
            value={filterFrom}
            onChange={(e) => setFilterFrom(e.target.value)}
            placeholder="e.g. USD"
            maxLength={8}
          />
        </div>
        <div className="op-form-field" style={{ maxWidth: 160 }}>
          <label className="op-form-field__label">Filter To</label>
          <input
            className="op-input"
            value={filterTo}
            onChange={(e) => setFilterTo(e.target.value)}
            placeholder="e.g. EUR"
            maxLength={8}
          />
        </div>
      </div>

      <DataTable<ExchangeRate>
        columns={columns}
        data={rates}
        loading={isLoading}
        emptyMessage="No exchange rates configured. Add a manual rate or fetch live rates."
      />

      {/* Rate History Chart */}
      <div style={{ marginTop: 32 }}>
        <div className="op-section__header">
          <h2 className="op-section__title">Rate History Chart</h2>
          {pairs.length > 0 && (
            <select
              className="op-select"
              style={{ width: "auto" }}
              value={chartPair ? `${chartPair.from}/${chartPair.to}` : ""}
              onChange={(e) => {
                const [from, to] = e.target.value.split("/");
                if (from && to) setChartPair({ from, to });
              }}
            >
              <option value="">Select currency pair…</option>
              {pairs.map((p: { from: string; to: string }) => (
                <option key={`${p.from}/${p.to}`} value={`${p.from}/${p.to}`}>
                  {p.from} / {p.to}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="op-section-card" style={{ padding: 16 }}>
          {chartPair ? (
            <>
              <div style={{ marginBottom: 8, fontWeight: 600, fontSize: 14 }}>
                {chartPair.from} → {chartPair.to} rate history
              </div>
              <RateHistoryChart
                rates={rates}
                fromCurrency={chartPair.from}
                toCurrency={chartPair.to}
              />
            </>
          ) : (
            <div className="op-empty-state" style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)" }}>
              Select a currency pair above to view its rate history chart.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

