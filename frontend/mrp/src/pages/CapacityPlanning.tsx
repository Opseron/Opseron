import { customFetch } from "@workspace/api-client-react";
import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { addWeeks, format, startOfWeek, eachWeekOfInterval } from "date-fns";

interface WorkCenter {
  id: string;
  name: string;
  capacityPerHour: string;
}

interface CapacityUtilization {
  workCenterId: string;
  workCenterName: string;
  weekStart: string;
  scheduledHours: number;
  availableHours: number;
  utilizationPct: number;
}

// The backend returns `{ items, nextCursor }`; some environments return bare
// arrays. Normalize both shapes.
function unwrapItems<T>(res: T[] | { items?: T[] } | null | undefined): T[] {
  if (Array.isArray(res)) return res;
  return res?.items ?? [];
}

async function fetchWorkCenters(): Promise<WorkCenter[]> {
  const res = await customFetch<WorkCenter[] | { items?: WorkCenter[] }>("/api/mrp/work-centers");
  return unwrapItems(res);
}

async function fetchUtilization(
  workCenterId: string,
  from: string,
  to: string,
): Promise<CapacityUtilization[]> {
  const params = new URLSearchParams({ workCenterId, from, to });
  const data = await customFetch<CapacityUtilization[]>("/api/mrp/capacity-planning?" + params.toString());
  return data ?? [];
}

function utilizationColor(pct: number): string {
  if (pct >= 90) return "var(--op-danger)";
  if (pct >= 70) return "var(--op-warning)";
  if (pct >= 40) return "var(--op-info)";
  return "var(--op-success)";
}

function utilizationBg(pct: number): string {
  if (pct >= 90) return "var(--op-danger-bg)";
  if (pct >= 70) return "var(--op-warning-bg)";
  if (pct >= 40) return "var(--op-accent-lt)";
  return "var(--op-accent-lt)";
}

interface UtilizationBarProps {
  pct: number;
  scheduledHours: number;
  availableHours: number;
}

function UtilizationBar({ pct, scheduledHours, availableHours }: UtilizationBarProps) {
  const clamped = Math.min(pct, 100);
  const color = utilizationColor(pct);
  return (
    <div
      title={`${scheduledHours}h scheduled / ${availableHours}h available (${pct.toFixed(0)}%)`}
      className="op-overflow-hidden op-relative"
      style={{ width: "100%" }}
    >
      <div className="op-rounded-sm op-border op-overflow-hidden" style={{ height: "20px", background: "var(--op-bg)" }}>
        <div
          style={{
            height: "100%",
            width: `${clamped}%`,
            background: color,
            transition: "width 0.3s ease",
          }}
        />
      </div>
      <div
        className="op-inline op-inline--align-center op-inline--justify-center op-absolute op-inset-0"
        style={{
          fontSize: "0.7rem",
          fontWeight: 600,
          color: clamped > 50 ? "#fff" : "var(--op-text)",
          pointerEvents: "none",
        }}
      >
        {pct.toFixed(0)}%
      </div>
    </div>
  );
}

const HORIZON_OPTIONS = [
  { label: "4 weeks", weeks: 4 },
  { label: "8 weeks", weeks: 8 },
  { label: "12 weeks", weeks: 12 },
];

export default function CapacityPlanning() {
  const [selectedWorkCenterId, setSelectedWorkCenterId] = useState<string>("");
  const [horizonWeeks, setHorizonWeeks] = useState(8);

  const today = new Date();
  const fromDate = startOfWeek(today, { weekStartsOn: 1 });
  const toDate = addWeeks(fromDate, horizonWeeks);
  const fromStr = format(fromDate, "yyyy-MM-dd");
  const toStr = format(toDate, "yyyy-MM-dd");

  const { data: workCenters, isLoading: loadingWC } = useQuery({
    queryKey: ["mrp", "work-centers"],
    queryFn: fetchWorkCenters,
  });

  const activeWorkCenterId = selectedWorkCenterId || workCenters?.[0]?.id || "";

  const { data: utilization, isLoading: loadingUtil } = useQuery({
    queryKey: ["mrp", "capacity-planning", activeWorkCenterId, fromStr, toStr],
    queryFn: () => fetchUtilization(activeWorkCenterId, fromStr, toStr),
    enabled: !!activeWorkCenterId,
  });

  const activeWorkCenter = Array.isArray(workCenters) ? workCenters.find((wc) => wc.id === activeWorkCenterId) : undefined;

  const weeks = eachWeekOfInterval(
    { start: fromDate, end: toDate },
    { weekStartsOn: 1 },
  );

  const utilByWeek = new Map<string, CapacityUtilization>();
  for (const u of utilization ?? []) {
    utilByWeek.set(u.weekStart, u);
  }

  // Backend reports `capacityPerHour` (units/hr) — derive daily capacity.
  const capacityPerHour = Number(activeWorkCenter?.capacityPerHour ?? 0);
  const capacityPerDay = capacityPerHour * 8;

  // Prefer the calendar-backed hours returned per week; fall back to a
  // standard 5-day week so empty horizons still render.
  const calendarAvailableHoursPerWeek =
    utilization && utilization.length > 0
      ? utilization.reduce((sum, u) => sum + (u.availableHours ?? 0), 0) / utilization.length
      : 0;
  const availableHoursPerWeek = calendarAvailableHoursPerWeek > 0 ? calendarAvailableHoursPerWeek : capacityPerDay * 5;
  const workDaysPerWeek = capacityPerDay > 0 ? Math.round(availableHoursPerWeek / capacityPerDay) : 0;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Capacity Planning</h1>
          <p className="op-page-subtitle">Work center utilization over the planning horizon</p>
        </div>
      </div>

      {/* Controls */}
      <div className="op-filter-bar op-mb-lg">
        <div className="op-form-field op-m-0">
          <label className="op-form-field__label" htmlFor="wc-select">Work Center</label>
          <select
            id="wc-select"
            className="op-select op-w-md"
            value={activeWorkCenterId}
            onChange={(e) => setSelectedWorkCenterId(e.target.value)}
            disabled={loadingWC}
          >
            {loadingWC && <option>Loading…</option>}
            {(Array.isArray(workCenters) ? workCenters : []).map((wc) => (
              <option key={wc.id} value={wc.id}>
                {wc.name}
              </option>
            ))}
          </select>
        </div>
        <div className="op-form-field op-m-0">
          <label className="op-form-field__label" htmlFor="horizon-select">Planning Horizon</label>
          <select
            id="horizon-select"
            className="op-select op-w-sm"
            value={horizonWeeks}
            onChange={(e) => setHorizonWeeks(Number(e.target.value))}
          >
            {HORIZON_OPTIONS.map((o) => (
              <option key={o.weeks} value={o.weeks}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Legend */}
      <div className="op-inline op-inline--wrap op-inline--gap-md op-text-sm op-mb-md">
        {[
          { label: "Low (< 40%)", color: "var(--op-success)" },
          { label: "Normal (40–70%)", color: "var(--op-info)" },
          { label: "High (70–90%)", color: "var(--op-warning)" },
          { label: "Over (≥ 90%)", color: "var(--op-danger)" },
        ].map(({ label, color }) => (
          <span key={label} className="op-inline op-inline--align-center op-inline--gap-xs">
            <span
              className="op-rounded-sm"
              style={{
                width: 12,
                height: 12,
                background: color,
                display: "inline-block",
              }}
            />
            {label}
          </span>
        ))}
      </div>

      {/* Summary stats */}
      {activeWorkCenter && (
        <div className="op-stats-grid op-grid op-grid--4">
          <div className="op-stat-card op-card op-card--pad-md">
            <div className="op-stat-card__label">Capacity / Day</div>
            <div className="op-stat-card__value">{capacityPerDay}h</div>
          </div>
          <div className="op-stat-card op-card op-card--pad-md">
            <div className="op-stat-card__label">Work Days / Week</div>
            <div className="op-stat-card__value">{workDaysPerWeek}</div>
          </div>
          <div className="op-stat-card op-card op-card--pad-md">
            <div className="op-stat-card__label">Available Hours / Week</div>
            <div className="op-stat-card__value">{availableHoursPerWeek}h</div>
          </div>
          <div className="op-stat-card op-card op-card--pad-md">
            <div className="op-stat-card__label">Planning Horizon</div>
            <div className="op-stat-card__value op-inline op-inline--align-baseline op-inline--gap-xs">
              {horizonWeeks} <span className="op-text-base">wks</span>
            </div>
          </div>
        </div>
      )}

      {/* Utilization chart */}
      {loadingUtil && <div className="op-spinner op-spinner--lg op-mx-auto op-my-2xl" />}

      {!loadingUtil && (
        <div className="op-card op-card--pad-md" style={{ overflowX: "auto" }}>
          <div
            className="op-grid"
            style={{
              gridTemplateColumns: `120px repeat(${weeks.length}, minmax(80px, 1fr))`,
              gap: "4px",
              minWidth: `${120 + weeks.length * 84}px`,
            }}
          >
            {/* Header row */}
            <div className="op-text-sm op-font-semibold op-text-muted op-p-xs">
              Week
            </div>
            {weeks.map((w) => (
              <div
                key={w.toISOString()}
                className="op-text-sm op-font-semibold op-text-muted op-text-center op-p-xs"
              >
                {format(w, "MMM d")}
              </div>
            ))}

            {/* Utilization row */}
            <div className="op-text-sm op-font-semibold op-p-xs op-inline op-inline--align-center">
              {activeWorkCenter?.name ?? "—"}
            </div>
            {weeks.map((w) => {
              const weekKey = format(w, "yyyy-MM-dd");
              const u = utilByWeek.get(weekKey);
              const scheduled = u?.scheduledHours ?? 0;
              const available = u?.availableHours ?? availableHoursPerWeek;
              const pct = available > 0 ? (scheduled / available) * 100 : 0;
              const bg = utilizationBg(pct);

              return (
                <div
                  key={weekKey}
                  className="op-rounded-sm op-stack op-stack--gap-xs op-p-sm"
                  style={{ background: bg }}
                >
                  <UtilizationBar pct={pct} scheduledHours={scheduled} availableHours={available} />
                  <div className="op-text-[0.65rem] op-text-muted op-text-center">
                    {scheduled}h / {available}h
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!loadingWC && (!workCenters || workCenters.length === 0) && (
        <div className="op-card op-card--pad-lg">
          <div className="op-empty-state op-text-center">
            <div className="op-empty-state__icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="op-text-accent">
                <rect x="2" y="3" width="20" height="14" rx="2" />
                <path d="M8 21h8M12 17v4" />
              </svg>
            </div>
            <div className="op-empty-state__title">No work centers configured</div>
            <div className="op-empty-state__description">Add work centers to start viewing capacity planning and utilization data.</div>
          </div>
        </div>
      )}
    </div>
  );
}