/**
 * CalendarRenderer — Enterprise calendar widget.
 *
 * Features:
 * - Month navigation with prev/next
 * - Event dots with type-based colors
 * - Today highlight
 * - Upcoming events list below calendar
 * - Event count badge on busy days
 * - Accessible: role="grid"
 */
import React, { useState } from "react";
import { useTranslation } from "react-i18next";

interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  type?: string;
  color?: string;
}

interface CalendarData {
  events: CalendarEvent[];
}

const TYPE_COLORS: Record<string, string> = {
  meeting:   "var(--op-chart-1)",
  deadline:  "var(--op-danger)",
  review:    "var(--op-warning)",
  email:     "var(--op-info)",
  social:    "var(--op-success)",
  sms:       "var(--op-warning)",
  active:    "var(--op-chart-1)",
  completed: "var(--op-success)",
  paused:    "var(--op-warning)",
  task:      "var(--op-accent)",
  event:     "var(--op-chart-3)",
  default:   "var(--op-chart-1)" };

const DAY_KEYS = ["mo", "tu", "we", "th", "fr", "sa", "su"] as const;
const MONTH_KEYS = [
  "january","february","march","april","may","june",
  "july","august","september","october","november","december",
] as const;

function getEventColor(ev: CalendarEvent): string {
  return ev.color ?? TYPE_COLORS[ev.type ?? "default"] ?? TYPE_COLORS.default;
}

export function CalendarRenderer({
  data,
  isLoading }: {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}) {
  const { t, i18n } = useTranslation("widgets");
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth());
  const [year, setYear] = useState(now.getFullYear());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  // Translated month and day arrays
  const MONTHS = MONTH_KEYS.map(k => t(`calendar.months.${k}`));
  const DAYS   = DAY_KEYS.map(k => t(`calendar.days.${k}`));

  if (isLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8, height: "100%" }}>
        <div style={{ height: 18, width: "55%", borderRadius: 6, background: "var(--op-gray-100)" }} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 3 }}>
          {Array.from({ length: 35 }).map((_, i) => (
            <div key={i} style={{ height: 26, borderRadius: 6, background: "var(--op-gray-100)" }} />
          ))}
        </div>
      </div>
    );
  }

  const d = data as CalendarData | undefined;
  const events = d?.events ?? [];

  // Build event map: date string → events
  const eventMap = new Map<string, CalendarEvent[]>();
  events.forEach((ev) => {
    const k = ev.date.slice(0, 10);
    if (!eventMap.has(k)) eventMap.set(k, []);
    eventMap.get(k)!.push(ev);
  });

  // Calendar grid
  const firstDow = (() => {
    let dow = new Date(year, month, 1).getDay() - 1;
    return dow < 0 ? 6 : dow;
  })();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = Math.ceil((firstDow + daysInMonth) / 7) * 7;
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const cells = Array.from({ length: totalCells }, (_, i) => {
    const day = i - firstDow + 1;
    if (day < 1 || day > daysInMonth) return { day: null, dateStr: null };
    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    return { day, dateStr };
  });

  const prev = () => {
    if (month === 0) { setMonth(11); setYear((y) => y - 1); }
    else setMonth((m) => m - 1);
  };
  const next = () => {
    if (month === 11) { setMonth(0); setYear((y) => y + 1); }
    else setMonth((m) => m + 1);
  };

  // Upcoming events (next 5 from today)
  const upcoming = events
    .filter((e) => e.date >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 4);

  // Selected day events
  const selectedEvents = selectedDate ? (eventMap.get(selectedDate) ?? []) : [];

  return (
    <div
      style={{ display: "flex", flexDirection: "column", height: "100%", gap: 6 }}
      role="region"
      aria-label={t("calendar", "Calendar")}
    >
      {/* Month navigation */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: "var(--op-text, var(--op-text))" }}>
          {MONTHS[month]} {year}
        </span>
        <div style={{ display: "flex", gap: 3 }}>
          {[{ label: "‹", fn: prev }, { label: "›", fn: next }].map((btn) => (
            <button
              key={btn.label}
              type="button"
              onClick={btn.fn}
              aria-label={btn.label === "‹" ? t("calendar.previousMonth", "Previous month") : t("calendar.nextMonth", "Next month")}
              style={{
                width: 24, height: 24, borderRadius: 6,
                border: "1px solid var(--op-border, var(--op-gray-200))",
                background: "var(--op-surface, #fff)",
                cursor: "pointer", fontSize: 14,
                color: "var(--op-muted, var(--op-muted))",
                display: "flex", alignItems: "center", justifyContent: "center",
                transition: "background 0.1s" }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "var(--op-bg, var(--op-gray-50))"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "var(--op-surface, #fff)"; }}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* Day headers */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2 }} role="row">
        {DAYS.map((day, i) => (
          <div
            key={i}
            role="columnheader"
            style={{ textAlign: "center", fontSize: 9, fontWeight: 700, color: "var(--op-muted, var(--op-gray-400))", letterSpacing: "0.04em" }}
          >
            {day}
          </div>
        ))}
      </div>

      {/* Calendar grid */}
      <div
        role="grid"
        style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2, flex: 1 }}
      >
        {cells.map((cell, i) => {
          const evs = cell.dateStr ? (eventMap.get(cell.dateStr) ?? []) : [];
          const isToday = cell.dateStr === todayStr;
          const isSelected = cell.dateStr === selectedDate;
          const hasEvs = evs.length > 0;

          return (
            <div
              key={i}
              role="gridcell"
              aria-label={cell.dateStr ?? undefined}
              title={evs.map((e) => e.title).join(", ")}
              onClick={() => cell.dateStr && setSelectedDate(isSelected ? null : cell.dateStr)}
              style={{
                display: "flex", flexDirection: "column", alignItems: "center",
                gap: 2, padding: "3px 1px", borderRadius: 7, minHeight: 28,
                background: isToday
                  ? "var(--op-text, var(--op-text))"
                  : isSelected
                    ? "var(--op-accent-lt, var(--op-info-bg))"
                    : hasEvs
                      ? "var(--op-bg, var(--op-gray-100))"
                      : "transparent",
                cursor: hasEvs || cell.day ? "pointer" : "default",
                transition: "background 0.1s",
                border: isSelected && !isToday ? "1px solid var(--op-accent, var(--op-accent))" : "1px solid transparent" }}
            >
              {cell.day !== null && (
                <span style={{
                  fontSize: 11, lineHeight: 1.4,
                  fontWeight: isToday ? 700 : hasEvs ? 600 : 400,
                  color: isToday ? "#fff" : hasEvs ? "var(--op-text, var(--op-text))" : "var(--op-muted, var(--op-muted))" }}>
                  {cell.day}
                </span>
              )}
              {hasEvs && !isToday && (
                <div style={{ display: "flex", gap: 2, justifyContent: "center" }}>
                  {evs.slice(0, 3).map((ev, j) => (
                    <div
                      key={j}
                      style={{ width: 4, height: 4, borderRadius: "50%", background: getEventColor(ev) }}
                    />
                  ))}
                  {evs.length > 3 && (
                    <div style={{ width: 4, height: 4, borderRadius: "50%", background: "var(--op-gray-300)" }} />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Selected day events or upcoming events */}
      {(selectedEvents.length > 0 || upcoming.length > 0) && (
        <div style={{
          borderTop: "1px solid var(--op-border, var(--op-gray-100))",
          paddingTop: 6,
          display: "flex", flexDirection: "column", gap: 4,
          maxHeight: 100, overflowY: "auto" }}>
          {(selectedEvents.length > 0 ? selectedEvents : upcoming).map((ev) => (
            <div key={ev.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{
                width: 3, height: 28, borderRadius: 999,
                background: getEventColor(ev), flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontSize: 11, fontWeight: 600,
                  color: "var(--op-text, var(--op-text))",
                  overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {ev.title}
                </div>
                <div style={{ fontSize: 9, color: "var(--op-muted, var(--op-gray-400))" }}>
                  {new Date(ev.date + "T00:00:00").toLocaleDateString(i18n.language === "ar" ? "ar-SA" : i18n.language === "fr" ? "fr-FR" : i18n.language === "es" ? "es-ES" : i18n.language === "de" ? "de-DE" : i18n.language === "zh" ? "zh-CN" : "en-US", { month: "short", day: "numeric" })}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}