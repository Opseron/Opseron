import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

// ── Types ─────────────────────────────────────────────────────────────────────

interface CalendarCampaign {
  id: string;
  name: string;
  type: string;
  status: string;
  startDate: string;
  endDate: string;
}

// ── Constants ─────────────────────────────────────────────────────────────────

const CAMPAIGN_TYPES = ["email", "event", "webinar", "social", "paid", "content", "referral"] as const;
const CAMPAIGN_STATUSES = ["draft", "review", "approved", "active", "completed"] as const;

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// Status → color mapping
const STATUS_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  active:    { bg: "var(--op-badge-green-bg)", text: "var(--op-badge-green)", border: "var(--op-badge-green)" },
  draft:     { bg: "var(--op-gray-100)", text: "var(--op-secondary)", border: "var(--op-muted)" },
  review:    { bg: "var(--op-badge-amber-bg)", text: "var(--op-warning)", border: "var(--op-warning)" },
  approved:  { bg: "var(--op-badge-blue-bg)", text: "var(--op-info)", border: "var(--op-info)" },
  completed: { bg: "var(--op-badge-purple-bg)", text: "var(--op-chart-3)", border: "var(--op-chart-3)" },
};

function getStatusColor(status: string) {
  return STATUS_COLORS[status] ?? { bg: "var(--op-gray-100)", text: "var(--op-secondary)", border: "var(--op-muted)" };
}

// ── Skeleton ──────────────────────────────────────────────────────────────────

function Skeleton({ width = "100%", height = 16 }: { width?: string | number; height?: number }) {
  return (
    <div
      className="op-skeleton"
      style={{ width, height, borderRadius: 6, display: "inline-block" }}
    />
  );
}

// ── Calendar helpers ──────────────────────────────────────────────────────────

/** Returns the Date for the first cell in the calendar grid (may be in prev month) */
function getCalendarStart(year: number, month: number): Date {
  const firstOfMonth = new Date(year, month, 1);
  const dayOfWeek = firstOfMonth.getDay(); // 0=Sun
  const start = new Date(firstOfMonth);
  start.setDate(1 - dayOfWeek);
  return start;
}

/** Returns array of 42 dates (6 weeks × 7 days) for the calendar grid */
function getCalendarDays(year: number, month: number): Date[] {
  const start = getCalendarStart(year, month);
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
}

function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
}

function toDateOnly(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

// ── Campaign bar placement ────────────────────────────────────────────────────

interface CampaignBar {
  campaign: CalendarCampaign;
  /** 0-based index of the day cell where this bar segment starts */
  startCell: number;
  /** how many cells this bar spans */
  span: number;
  /** whether this is the first segment (show name) */
  isFirst: boolean;
}

/**
 * For each campaign, compute bar segments across the 42-cell grid.
 * A campaign may wrap across multiple rows, so we split it per row.
 */
function computeCampaignBars(
  campaigns: CalendarCampaign[],
  calendarDays: Date[],
): CampaignBar[] {
  const bars: CampaignBar[] = [];

  for (const campaign of campaigns) {
    if (!campaign.startDate || !campaign.endDate) continue;

    const start = toDateOnly(new Date(campaign.startDate));
    const end = toDateOnly(new Date(campaign.endDate));

    // Find first and last cell indices
    let firstCell = -1;
    let lastCell = -1;
    for (let i = 0; i < calendarDays.length; i++) {
      const d = toDateOnly(calendarDays[i]);
      if (d >= start && d <= end) {
        if (firstCell === -1) firstCell = i;
        lastCell = i;
      }
    }
    if (firstCell === -1) continue; // not visible in this month view

    // Split into row segments (each row = 7 cells)
    let cell = firstCell;
    let isFirst = true;
    while (cell <= lastCell) {
      const rowEnd = Math.floor(cell / 7) * 7 + 6; // last cell of this row
      const segEnd = Math.min(rowEnd, lastCell);
      bars.push({
        campaign,
        startCell: cell,
        span: segEnd - cell + 1,
        isFirst,
      });
      isFirst = false;
      cell = rowEnd + 1;
    }
  }

  return bars;
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function CampaignCalendar() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const today = new Date();

  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());
  const [filterType, setFilterType] = useState<string>("");
  const [filterStatus, setFilterStatus] = useState<string>("");

  // Fetch campaigns for calendar
  const { data: rawCampaigns, isLoading } = useQuery<CalendarCampaign[]>({
    queryKey: ["campaigns-calendar"],
    queryFn: () =>
      api.get("/api/marketing/campaigns/calendar").then((r) => r.data),
    staleTime: 60_000,
    retry: 1,
  });

  const campaigns = useMemo(() => {
    let list = rawCampaigns ?? [];
    if (filterType) list = list.filter((c) => c.type === filterType);
    if (filterStatus) list = list.filter((c) => c.status === filterStatus);
    return list;
  }, [rawCampaigns, filterType, filterStatus]);

  const calendarDays = useMemo(() => getCalendarDays(year, month), [year, month]);

  const bars = useMemo(
    () => computeCampaignBars(campaigns, calendarDays),
    [campaigns, calendarDays],
  );

  // Group bars by row (0–5)
  const barsByRow = useMemo(() => {
    const rows: CampaignBar[][] = Array.from({ length: 6 }, () => []);
    for (const bar of bars) {
      const row = Math.floor(bar.startCell / 7);
      rows[row].push(bar);
    }
    return rows;
  }, [bars]);

  // Navigation
  function prevMonth() {
    if (month === 0) { setYear(y => y - 1); setMonth(11); }
    else setMonth(m => m - 1);
  }
  function nextMonth() {
    if (month === 11) { setYear(y => y + 1); setMonth(0); }
    else setMonth(m => m + 1);
  }
  function goToday() {
    setYear(today.getFullYear());
    setMonth(today.getMonth());
  }

  const isCurrentMonth = year === today.getFullYear() && month === today.getMonth();

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="op-page">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 8, fontSize: 13, color: "var(--op-muted)" }}>
        <Link to="/marketing/campaigns" style={{ color: "var(--op-accent)", textDecoration: "none" }}>Campaigns</Link>
        <span>/</span>
        <span>Calendar</span>
      </nav>

      {/* Page header */}
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("marketing.campaignCalendar", "Campaign Calendar")}</h1>
          <p className="op-page-subtitle">View all campaigns on a monthly timeline</p>
        </div>
        <div className="op-header-actions">
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            onClick={() => navigate("/marketing/campaigns")}
            style={{ display: "flex", alignItems: "center", gap: 6 }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/>
              <line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/>
              <line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>
            </svg>
            List View
          </button>
        </div>
      </div>

      {/* Controls row */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
        {/* Month navigation */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={prevMonth} aria-label="Previous month">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="15 18 9 12 15 6"/>
            </svg>
          </button>
          <span style={{ fontWeight: 600, fontSize: 16, minWidth: 160, textAlign: "center" }}>
            {MONTH_NAMES[month]} {year}
          </span>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={nextMonth} aria-label="Next month">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="9 18 15 12 9 6"/>
            </svg>
          </button>
          {!isCurrentMonth && (
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={goToday}>Today</button>
          )}
        </div>

        {/* Filters */}
        <div style={{ display: "flex", gap: 8, marginLeft: "auto" }}>
          <select
            className="op-input"
            style={{ fontSize: 13, padding: "4px 8px", height: 32 }}
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
          >
            <option value="">All Types</option>
            {CAMPAIGN_TYPES.map((t) => (
              <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
            ))}
          </select>
          <select
            className="op-input"
            style={{ fontSize: 13, padding: "4px 8px", height: 32 }}
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
          >
            <option value="">All Statuses</option>
            {CAMPAIGN_STATUSES.map((s) => (
              <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Calendar grid */}
      <div className="op-section-card" style={{ padding: 0, overflow: "hidden" }}>
        {/* Day-of-week header */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(7, 1fr)",
          borderBottom: "1px solid var(--op-border)",
          background: "var(--op-bg, var(--op-bg))",
        }}>
          {DAY_NAMES.map((d) => (
            <div key={d} style={{
              padding: "8px 0",
              textAlign: "center",
              fontSize: 12,
              fontWeight: 600,
              color: "var(--op-muted)",
              textTransform: "uppercase",
              letterSpacing: "0.05em",
            }}>
              {d}
            </div>
          ))}
        </div>

        {/* Loading op-skeleton */}
        {isLoading && (
          <div style={{ padding: 24 }}>
            {Array.from({ length: 6 }).map((_, row) => (
              <div key={row} style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4, marginBottom: 8 }}>
                {Array.from({ length: 7 }).map((_, col) => (
                  <div key={col} style={{ padding: 8 }}>
                    <Skeleton width={24} height={14} />
                    {row === 1 && col < 3 && <div style={{ marginTop: 4 }}><Skeleton width="90%" height={20} /></div>}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        {/* Calendar rows */}
        {!isLoading && Array.from({ length: 6 }).map((_, rowIdx) => {
          const rowDays = calendarDays.slice(rowIdx * 7, rowIdx * 7 + 7);
          const rowBars = barsByRow[rowIdx];

          return (
            <div key={rowIdx} style={{ borderBottom: rowIdx < 5 ? "1px solid var(--op-border)" : "none", position: "relative" }}>
              {/* Day number row */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)" }}>
                {rowDays.map((day, colIdx) => {
                  const isToday = isSameDay(day, today);
                  const isOtherMonth = day.getMonth() !== month;
                  return (
                    <div
                      key={colIdx}
                      style={{
                        minHeight: 80,
                        padding: "6px 8px",
                        borderRight: colIdx < 6 ? "1px solid var(--op-border)" : "none",
                        background: isOtherMonth ? "var(--op-bg, var(--op-bg))" : "transparent",
                      }}
                    >
                      <span style={{
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        width: 24,
                        height: 24,
                        borderRadius: "50%",
                        fontSize: 13,
                        fontWeight: isToday ? 700 : 400,
                        color: isToday
                          ? "#fff"
                          : isOtherMonth
                          ? "var(--op-muted)"
                          : "var(--op-text)",
                        background: isToday ? "var(--op-accent-dk)" : "transparent",
                      }}>
                        {day.getDate()}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Campaign bars overlay */}
              {rowBars.length > 0 && (
                <div style={{
                  position: "absolute",
                  top: 32,
                  left: 0,
                  right: 0,
                  pointerEvents: "none",
                }}>
                  {/* Stack bars — assign vertical slots */}
                  {(() => {
                    // Simple slot assignment: track which slots are occupied per cell
                    const slots: Array<{ startCell: number; endCell: number }[]> = [];
                    const barSlots: number[] = [];

                    for (const bar of rowBars) {
                      const endCell = bar.startCell + bar.span - 1;
                      let slot = 0;
                      while (true) {
                        if (!slots[slot]) slots[slot] = [];
                        const occupied = slots[slot].some(
                          (r) => !(endCell < r.startCell || bar.startCell > r.endCell)
                        );
                        if (!occupied) {
                          slots[slot].push({ startCell: bar.startCell % 7, endCell: endCell % 7 });
                          barSlots.push(slot);
                          break;
                        }
                        slot++;
                      }
                    }

                    return rowBars.map((bar, i) => {
                      const slot = barSlots[i];
                      const colStart = bar.startCell % 7; // 0-based column in this row
                      const colors = getStatusColor(bar.campaign.status);
                      const cellWidthPct = 100 / 7;
                      const leftPct = colStart * cellWidthPct;
                      const widthPct = bar.span * cellWidthPct;

                      return (
                        <div
                          key={`${bar.campaign.id}-${bar.startCell}`}
                          title={`${bar.campaign.name} (${bar.campaign.status})`}
                          style={{
                            position: "absolute",
                            left: `calc(${leftPct}% + 4px)`,
                            width: `calc(${widthPct}% - 8px)`,
                            top: slot * 26,
                            height: 22,
                            background: colors.bg,
                            border: `1px solid ${colors.border}`,
                            borderRadius: bar.isFirst ? "4px 4px 4px 4px" : "0 4px 4px 0",
                            display: "flex",
                            alignItems: "center",
                            paddingLeft: 6,
                            paddingRight: 4,
                            overflow: "hidden",
                            cursor: "pointer",
                            pointerEvents: "all",
                            zIndex: 1,
                            boxSizing: "border-box",
                          }}
                          onClick={() => navigate(`/marketing/campaigns/${bar.campaign.id}`)}
                        >
                          {bar.isFirst && (
                            <span style={{
                              fontSize: 11,
                              fontWeight: 600,
                              color: colors.text,
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}>
                              {bar.campaign.name}
                            </span>
                          )}
                        </div>
                      );
                    });
                  })()}
                </div>
              )}
            </div>
          );
        })}

        {/* Empty state */}
        {!isLoading && campaigns.length === 0 && (
          <div style={{
            padding: "48px 24px",
            textAlign: "center",
            color: "var(--op-muted)",
          }}>
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ margin: "0 auto 16px", display: "block", opacity: 0.4 }}>
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
              <line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/>
              <line x1="3" y1="10" x2="21" y2="10"/>
            </svg>
            <p style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>No campaigns this month</p>
            <p style={{ fontSize: 13, marginBottom: 16 }}>
              {filterType || filterStatus
                ? "Try adjusting your filters to see more campaigns."
                : "Create a campaign with start and end dates to see it here."}
            </p>
            <button
              className="op-btn op-btn--primary op-btn--sm"
              onClick={() => navigate("/marketing/campaigns")}
            >
              Go to Campaigns
            </button>
          </div>
        )}
      </div>

      {/* Legend */}
      {!isLoading && (
        <div style={{ display: "flex", gap: 16, marginTop: 12, flexWrap: "wrap" }}>
          {CAMPAIGN_STATUSES.map((s) => {
            const c = getStatusColor(s);
            return (
              <div key={s} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                <div style={{
                  width: 12,
                  height: 12,
                  borderRadius: 3,
                  background: c.bg,
                  border: `1px solid ${c.border}`,
                }} />
                <span style={{ color: "var(--op-muted)", textTransform: "capitalize" }}>{s}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}