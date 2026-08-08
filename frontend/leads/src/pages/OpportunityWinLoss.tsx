import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";

// ── Types ─────────────────────────────────────────────────────────────────────
interface WinLossEntry {
  id: string;
  name: string;
  account?: string;
  rep?: string;
  amount: number;
  stage?: string;
  reason?: string;
  competitor?: string;
  closeDate?: string;
  outcome: "won" | "lost";
}

interface ByReasonItem { reason: string; won: number; lost: number }
interface ByRepItem    { rep: string;    won: number; lost: number }
interface ByProductItem { product: string; won: number; lost: number }
interface ByCompetitorItem { competitor: string; won: number; lost: number }

interface WinLossData {
  won:  { count: number; value: number };
  lost: { count: number; value: number };
  byReason:     ByReasonItem[];
  byRep:        ByRepItem[];
  byProduct:    ByProductItem[];
  byCompetitor: ByCompetitorItem[];
  deals?:       WinLossEntry[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function fmt(v: number) {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000)     return `$${(v / 1_000).toFixed(0)}K`;
  return `$${v.toLocaleString()}`;
}

function pct(a: number, b: number) {
  const total = a + b;
  if (total === 0) return "0%";
  return `${Math.round((a / total) * 100)}%`;
}

// ── Skeleton ──────────────────────────────────────────────────────────────────
function Skeleton() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
      <div className="grid-3" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "var(--space-4)" }}>
        {[0, 1, 2].map(i => (
          <div key={i} className="op-section-card" style={{ padding: "var(--space-4)" }}>
            <div className="op-skeleton" style={{ height: "0.75rem", width: "6rem", marginBottom: "var(--space-2)" }} />
            <div className="op-skeleton" style={{ height: "1.75rem", width: "8rem" }} />
          </div>
        ))}
      </div>
      <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-4)" }}>
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="op-section-card" style={{ padding: "var(--space-4)", height: 220 }}>
            <div className="op-skeleton" style={{ height: "1rem", width: "10rem", marginBottom: "var(--space-3)" }} />
            <div className="op-skeleton" style={{ height: 160 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Horizontal Bar Chart ──────────────────────────────────────────────────────
interface BarItem { label: string; won: number; lost: number }

function HBarChart({ items, title }: { items: BarItem[]; title: string }) {
  if (items.length === 0) {
    return (
      <div className="op-section-card" style={{ padding: "var(--space-4)" }}>
        <div style={{ fontWeight: 600, marginBottom: "var(--space-3)" }}>{title}</div>
        <div style={{ color: "var(--op-muted)", fontSize: "var(--text-sm)", textAlign: "center", padding: "var(--space-6) 0" }}>
          No data available
        </div>
      </div>
    );
  }

  const maxVal = Math.max(...items.map(it => it.won + it.lost), 1);

  return (
    <div className="op-section-card" style={{ padding: "var(--space-4)" }}>
      <div style={{ fontWeight: 600, marginBottom: "var(--space-3)" }}>{title}</div>
      <div style={{ display: "flex", gap: "var(--space-3)", marginBottom: "var(--space-3)", fontSize: "var(--text-xs)" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: "var(--op-success)", display: "inline-block" }} />
          Won
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: "var(--op-danger)", display: "inline-block" }} />
          Lost
        </span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
        {items.slice(0, 8).map(it => {
          const wonW  = (it.won  / maxVal) * 100;
          const lostW = (it.lost / maxVal) * 100;
          return (
            <div key={it.label}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "var(--text-xs)", marginBottom: 2 }}>
                <span style={{ color: "var(--op-muted)", maxWidth: "60%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {it.label || "Unknown"}
                </span>
                <span style={{ color: "var(--op-muted)" }}>{it.won}W / {it.lost}L</span>
              </div>
              <div style={{ display: "flex", height: 8, borderRadius: 4, overflow: "hidden", background: "var(--op-gray-100)" }}>
                <div style={{ width: `${wonW}%`, background: "var(--op-success)", transition: "width 0.3s" }} />
                <div style={{ width: `${lostW}%`, background: "var(--op-danger)", transition: "width 0.3s" }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Win Rate Donut ────────────────────────────────────────────────────────────
function WinRateDonut({ won, lost }: { won: number; lost: number }) {
  const total = won + lost;
  const winRate = total === 0 ? 0 : Math.round((won / total) * 100);
  const r = 40;
  const circ = 2 * Math.PI * r;
  const wonArc = total === 0 ? 0 : (won / total) * circ;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "var(--space-4)" }}>
      <svg width={100} height={100} viewBox="0 0 100 100">
        <circle cx={50} cy={50} r={r} fill="none" stroke="var(--op-danger)" strokeWidth={14} />
        <circle
          cx={50} cy={50} r={r} fill="none"
          stroke="var(--op-success)" strokeWidth={14}
          strokeDasharray={`${wonArc} ${circ}`}
          strokeLinecap="round"
          transform="rotate(-90 50 50)"
        />
        <text x={50} y={54} textAnchor="middle" fontSize={16} fontWeight={700} fill="currentColor">
          {winRate}%
        </text>
      </svg>
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
        <div>
          <div style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>Won</div>
          <div style={{ fontWeight: 700, color: "var(--op-success)" }}>{won}</div>
        </div>
        <div>
          <div style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>Lost</div>
          <div style={{ fontWeight: 700, color: "var(--op-danger)" }}>{lost}</div>
        </div>
      </div>
    </div>
  );
}

// ── Filter Bar ────────────────────────────────────────────────────────────────
interface Filters {
  period: string;
  rep: string;
  product: string;
  competitor: string;
}

function FilterBar({ filters, onChange }: { filters: Filters; onChange: (f: Filters) => void }) {
  const periods = [
    { value: "",        label: "All Time" },
    { value: "7d",      label: "Last 7 days" },
    { value: "30d",     label: "Last 30 days" },
    { value: "90d",     label: "Last 90 days" },
    { value: "this_month",    label: "This Month" },
    { value: "this_quarter",  label: "This Quarter" },
    { value: "this_year",     label: "This Year" },
  ];

  const selectStyle: React.CSSProperties = {
    padding: "var(--space-1-5) var(--space-3)",
    borderRadius: "var(--radius-md)",
    border: "1px solid var(--op-border)",
    background: "var(--op-surface)",
    fontSize: "var(--text-sm)",
    color: "var(--op-text)",
    cursor: "pointer",
    minWidth: 140,
  };

  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-3)", alignItems: "center", marginBottom: "var(--space-5)" }}>
      <span style={{ fontSize: "var(--text-sm)", color: "var(--op-muted)", fontWeight: 500 }}>Filters:</span>

      <select style={selectStyle} value={filters.period} onChange={e => onChange({ ...filters, period: e.target.value })}>
        {periods.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
      </select>

      <input
        style={{ ...selectStyle, minWidth: 160 }}
        placeholder="Rep / Owner"
        value={filters.rep}
        onChange={e => onChange({ ...filters, rep: e.target.value })}
      />

      <input
        style={{ ...selectStyle, minWidth: 160 }}
        placeholder="Product"
        value={filters.product}
        onChange={e => onChange({ ...filters, product: e.target.value })}
      />

      <input
        style={{ ...selectStyle, minWidth: 160 }}
        placeholder="Competitor"
        value={filters.competitor}
        onChange={e => onChange({ ...filters, competitor: e.target.value })}
      />

      {(filters.period || filters.rep || filters.product || filters.competitor) && (
        <button
          className="op-btn op-btn--ghost"
          style={{ fontSize: "var(--text-sm)" }}
          onClick={() => onChange({ period: "", rep: "", product: "", competitor: "" })}
        >
          Clear
        </button>
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function OpportunityWinLoss() {
  const { t } = useTranslation();
  const [filters, setFilters] = useState<Filters>({ period: "", rep: "", product: "", competitor: "" });

  const queryParams = useMemo(() => {
    const p: Record<string, string> = {};
    if (filters.period)     p.period     = filters.period;
    if (filters.rep)        p.rep        = filters.rep;
    if (filters.product)    p.product    = filters.product;
    if (filters.competitor) p.competitor = filters.competitor;
    return p;
  }, [filters]);

  const { data, isLoading, error } = useQuery<WinLossData>({
    queryKey: ["opportunity-win-loss", queryParams],
    queryFn: () => customFetch<WinLossData>(`/api/leads/opportunities/win-loss${queryParams ? `?${new URLSearchParams(queryParams)}` : ""}`),
    staleTime: 60_000,
  });

  const wonCount  = data?.won?.count  ?? 0;
  const wonValue  = data?.won?.value  ?? 0;
  const lostCount = data?.lost?.count ?? 0;
  const lostValue = data?.lost?.value ?? 0;
  const total     = wonCount + lostCount;

  const byReason:     BarItem[] = (data?.byReason     ?? []).map(r => ({ label: r.reason,     won: r.won, lost: r.lost }));
  const byRep:        BarItem[] = (data?.byRep         ?? []).map(r => ({ label: r.rep,        won: r.won, lost: r.lost }));
  const byProduct:    BarItem[] = (data?.byProduct     ?? []).map(r => ({ label: r.product,    won: r.won, lost: r.lost }));
  const byCompetitor: BarItem[] = (data?.byCompetitor  ?? []).map(r => ({ label: r.competitor, won: r.won, lost: r.lost }));

  const deals: WinLossEntry[] = data?.deals ?? [];

  return (
    <div className="op-page">
      {/* Header */}
      <div className="op-section-card" style={{ padding: "var(--space-4) var(--space-5)", marginBottom: "var(--space-4)" }}>
        <h1 style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--op-text)", margin: 0 }}>{t("leads.winLoss", "Win/Loss Analysis")}</h1>
        <p style={{ fontSize: "var(--text-sm)", color: "var(--op-muted)", margin: "var(--space-1) 0 0" }}>
          Understand why deals are won or lost — filter by period, rep, product, or competitor
        </p>
      </div>

      {/* Filters */}
      <FilterBar filters={filters} onChange={setFilters} />

      {isLoading ? (
        <Skeleton />
      ) : error ? (
        <div className="op-alert op-alert--danger">Failed to load win/loss data. Please try again.</div>
      ) : (
        <>
          {/* Summary Cards */}
          <div className="op-stats-grid">
            <div className="op-stat-card" style={{ borderLeft: "3px solid var(--op-badge-green)" }}>
              <div>
                <div className="op-stat-card__label" style={{ marginBottom: "var(--space-1)" }}>Won Deals</div>
                <div className="op-stat-card__value" style={{ color: "var(--op-success)" }}>{wonCount}</div>
                <div style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>{fmt(wonValue)}</div>
              </div>
            </div>
            <div className="op-stat-card" style={{ borderLeft: "3px solid var(--op-badge-red)" }}>
              <div>
                <div className="op-stat-card__label" style={{ marginBottom: "var(--space-1)" }}>Lost Deals</div>
                <div className="op-stat-card__value" style={{ color: "var(--op-danger)" }}>{lostCount}</div>
                <div style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>{fmt(lostValue)}</div>
              </div>
            </div>
            <div className="op-stat-card" style={{ borderLeft: "3px solid var(--op-accent-dk)" }}>
              <div>
                <div className="op-stat-card__label" style={{ marginBottom: "var(--space-1)" }}>Win Rate</div>
                <div className="op-stat-card__value">{pct(wonCount, lostCount)}</div>
                <div style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>{total} total deals</div>
              </div>
            </div>
            <div className="op-stat-card" style={{ borderLeft: "3px solid var(--op-chart-3)" }}>
              <div>
                <div className="op-stat-card__label" style={{ marginBottom: "var(--space-1)" }}>Avg Won Value</div>
                <div className="op-stat-card__value">
                  {wonCount > 0 ? fmt(Math.round(wonValue / wonCount)) : "—"}
                </div>
                <div style={{ fontSize: "var(--text-xs)", color: "var(--op-muted)" }}>per won deal</div>
              </div>
            </div>
            <div className="op-stat-card" style={{ borderLeft: "3px solid var(--op-accent-dk)" }}>
              <div>
                <div className="op-stat-card__label" style={{ marginBottom: "var(--space-1)" }}>Won vs Lost</div>
                <WinRateDonut won={wonCount} lost={lostCount} />
              </div>
            </div>
          </div>

          {/* Charts Grid */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: "var(--space-4)", marginBottom: "var(--space-6)" }}>
            <HBarChart items={byReason}     title="Win/Loss by Reason" />
            <HBarChart items={byRep}        title="Win/Loss by Rep" />
            <HBarChart items={byProduct}    title="Win/Loss by Product" />
            <HBarChart items={byCompetitor} title="Win/Loss by Competitor" />
          </div>

          {/* Deals Table */}
          <DealsTable deals={deals} />
        </>
      )}
    </div>
  );
}

// ── Sort Icon ─────────────────────────────────────────────────────────────────
function SortIcon({ col, sortKey, sortDir }: { col: keyof WinLossEntry; sortKey: keyof WinLossEntry; sortDir: "asc" | "desc" }) {
  if (sortKey !== col) return <span style={{ opacity: 0.3 }}>↕</span>;
  return <span>{sortDir === "asc" ? "↑" : "↓"}</span>;
}

// ── Deals Table ───────────────────────────────────────────────────────────────
function DealsTable({ deals }: { deals: WinLossEntry[] }) {
  const [search, setSearch] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState<"all" | "won" | "lost">("all");
  const [sortKey, setSortKey] = useState<keyof WinLossEntry>("closeDate");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const filtered = useMemo(() => {
    let rows = deals;
    if (outcomeFilter !== "all") rows = rows.filter(d => d.outcome === outcomeFilter);
    if (search.trim()) {
      const q = search.toLowerCase();
      rows = rows.filter(d =>
        d.name?.toLowerCase().includes(q) ||
        d.account?.toLowerCase().includes(q) ||
        d.rep?.toLowerCase().includes(q) ||
        d.competitor?.toLowerCase().includes(q) ||
        d.reason?.toLowerCase().includes(q)
      );
    }
    return [...rows].sort((a, b) => {
      const av = a[sortKey] ?? "";
      const bv = b[sortKey] ?? "";
      const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [deals, search, outcomeFilter, sortKey, sortDir]);

  function toggleSort(key: keyof WinLossEntry) {
    if (sortKey === key) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir("asc"); }
  }

  return (
    <div className="op-section-card">
      <div className="op-section-card__header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "var(--space-3)" }}>
        <span className="op-section-card__title">Deal Details</span>
        <div style={{ display: "flex", gap: "var(--space-3)", alignItems: "center" }}>
          <div style={{ display: "flex", gap: "var(--space-1)" }}>
            {(["all", "won", "lost"] as const).map(o => (
              <button
                key={o}
                className={`op-btn op-btn--sm ${outcomeFilter === o ? "op-btn--primary" : "op-btn--ghost"}`}
                onClick={() => setOutcomeFilter(o)}
              >
                {o}
              </button>
            ))}
          </div>
          <input
            className="op-input"
            style={{ width: "12.5rem", fontSize: "var(--text-sm)" }}
            placeholder="Search deals…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div style={{ padding: "var(--space-8)", textAlign: "center", color: "var(--op-muted)" }}>
          {deals.length === 0 ? "No deal data available for the selected filters." : "No deals match your search."}
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="op-table">
            <thead>
              <tr>
                <th style={{ cursor: "pointer" }} onClick={() => toggleSort("name")}>Deal <SortIcon col="name" sortKey={sortKey} sortDir={sortDir} /></th>
                <th style={{ cursor: "pointer" }} onClick={() => toggleSort("account")}>Account <SortIcon col="account" sortKey={sortKey} sortDir={sortDir} /></th>
                <th style={{ cursor: "pointer" }} onClick={() => toggleSort("rep")}>Rep <SortIcon col="rep" sortKey={sortKey} sortDir={sortDir} /></th>
                <th style={{ cursor: "pointer", textAlign: "right" }} onClick={() => toggleSort("amount")}>Amount <SortIcon col="amount" sortKey={sortKey} sortDir={sortDir} /></th>
                <th>Stage Lost</th>
                <th>Reason</th>
                <th>Competitor</th>
                <th style={{ cursor: "pointer" }} onClick={() => toggleSort("closeDate")}>Close Date <SortIcon col="closeDate" sortKey={sortKey} sortDir={sortDir} /></th>
                <th>Outcome</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(deal => (
                <tr key={deal.id}>
                  <td style={{ fontWeight: 500 }}>{deal.name || "—"}</td>
                  <td>{deal.account || "—"}</td>
                  <td>{deal.rep || "—"}</td>
                  <td style={{ textAlign: "right" }}>{fmt(deal.amount ?? 0)}</td>
                  <td>{deal.stage || "—"}</td>
                  <td>
                    {deal.reason ? (
                      <span style={{
                        display: "inline-block",
                        padding: "2px 8px",
                        borderRadius: "var(--radius-full)",
                        background: "var(--op-gray-100)",
                        fontSize: "var(--text-xs)",
                      }}>
                        {deal.reason}
                      </span>
                    ) : "—"}
                  </td>
                  <td>{deal.competitor || "—"}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {deal.closeDate ? new Date(deal.closeDate).toLocaleDateString() : "—"}
                  </td>
                  <td>
                    <span style={{
                      display: "inline-block",
                      padding: "2px 10px",
                      borderRadius: "var(--radius-full)",
                      fontSize: "var(--text-xs)",
                      fontWeight: 600,
                      background: deal.outcome === "won" ? "var(--op-accent-lt)" : "var(--op-danger-bg)",
                      color: deal.outcome === "won" ? "var(--op-success)" : "var(--op-badge-red)",
                    }}>
                      {deal.outcome === "won" ? "Won" : "Lost"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {filtered.length > 0 && (
        <div style={{ padding: "var(--space-3) var(--space-4)", fontSize: "var(--text-xs)", color: "var(--op-muted)", borderTop: "1px solid var(--op-border)" }}>
          Showing {filtered.length} of {deals.length} deals
          {outcomeFilter !== "all" && ` · filtered by ${outcomeFilter}`}
          {search && ` · matching "${search}"`}
        </div>
      )}
    </div>
  );
}

