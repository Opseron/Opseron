import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { serviceOrdersApi } from "../api";
import { format, startOfWeek, addDays, addWeeks, isSameDay } from "date-fns";
import { toast } from "sonner";
import { User, Clock } from "lucide-react";

interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  technicianId: string | null;
  technicianName: string | null;
  status: string;
  priority: string;
  orderNumber: string;
  customerName: string;
  estimatedDurationMinutes: number | null;
}

const PRIORITY_COLORS: Record<string, string> = {
  low: "gray", medium: "blue", high: "yellow", critical: "red",
};

const DAY_KEYS = [
  "service.dayMon", "service.dayTue", "service.dayWed",
  "service.dayThu", "service.dayFri", "service.daySat", "service.daySun",
];
const DAY_FALLBACKS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function toEvent(o: Record<string, unknown>): CalendarEvent {
  return {
    id: String(o["id"] ?? ""),
    title: String(o["title"] ?? ""),
    start: o["scheduledAt"] ? String(o["scheduledAt"]) : "",
    technicianId: o["technicianId"] ? String(o["technicianId"]) : null,
    technicianName: o["technicianName"] ? String(o["technicianName"]) : null,
    status: String(o["status"] ?? ""),
    priority: String(o["priority"] ?? ""),
    orderNumber: String(o["orderNumber"] ?? ""),
    customerName: String(o["customerName"] ?? ""),
    estimatedDurationMinutes: o["estimatedDurationMinutes"] != null ? Number(o["estimatedDurationMinutes"]) : null,
  };
}

function OrderCard({ event, onClick, t }: { event: CalendarEvent; onClick: () => void; t: (k: string, fb: string, opts?: Record<string, unknown>) => string }) {
  return (
    <div
      onClick={onClick}
      role="button"
      aria-label={event.title}
      className="op-section-card op-section-card--pad-sm op-mb-xs op-cursor-pointer"
    >
      <div className="op-inline op-inline--justify-between op-inline--align-center op-mb-xs">
        <span className="op-font-mono op-text-muted">{event.orderNumber}</span>
        <span className={`op-badge op-badge--${PRIORITY_COLORS[event.priority] ?? "gray"} op-badge--sm`}>
          {event.priority}
        </span>
      </div>
      <div className="op-font-semibold op-text-accent op-mb-xs op-link">{event.title}</div>
      {event.customerName && (
        <div className="op-text-secondary">{event.customerName}</div>
      )}
      {event.technicianName && (
        <div className="op-text-muted op-mt-xs" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><User size={12} /><span>{event.technicianName}</span></div>
      )}
      {event.estimatedDurationMinutes != null && (
        <div className="op-text-muted" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Clock size={12} /><span>{t("service.estDuration", "{{minutes}} min", { minutes: event.estimatedDurationMinutes })}</span></div>
      )}
    </div>
  );
}

export default function DispatchBoard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [weekOffset, setWeekOffset] = useState(0);

  const weekStart = startOfWeek(addWeeks(new Date(), weekOffset), { weekStartsOn: 1 });
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  const { data = [], isLoading } = useQuery({
    queryKey: ["service-orders-dispatch"],
    queryFn: () => serviceOrdersApi.list({ status: "scheduled,in_progress,on_hold,completed" }),
    refetchInterval: 30_000,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      serviceOrdersApi.update(id, { status }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["service-orders-dispatch"] }); },
    onError: () => toast.error(t("errors.updateFailed", "Failed to update status")),
  });

  void updateMutation;

  const orders: CalendarEvent[] = (Array.isArray(data) ? data as Record<string, unknown>[] : (data as { items?: Record<string, unknown>[] } | undefined)?.items ?? []).map(toEvent);
  const scheduled = orders.filter(o => o.start);
  const unscheduled = orders.filter(o => !o.start);

  const eventsForDay = (day: Date) => scheduled.filter(o => isSameDay(new Date(o.start), day));

  if (isLoading) return (
    <div className="op-page">
      <div className="op-page-header">
        <h1 className="op-page-title">{t("service.dispatchBoard", "Dispatch Board")}</h1>
      </div>
      <div className="op-grid op-grid--5 op-gap-sm">
        {DAY_FALLBACKS.map(d => (
          <div key={d} className="op-section-card">
            <div className="op-section-card__header">
              <div className="op-skeleton-bar" style={{ height: "var(--op-space-4)", width: "var(--op-space-12)" }} />
            </div>
            <div className="op-section-card__body">
              {[...Array(2)].map((_, i) => (
                <div key={i} className="op-skeleton-bar" style={{ height: "var(--op-space-16)", marginBottom: "var(--op-space-2)" }} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("service.dispatchBoard", "Dispatch Board")}</h1>
          <p className="op-page-subtitle">
            {t("service.calendarWeek", "Week of {{start}} – {{end}}", {
              start: format(weekStart, "MMM d"),
              end: format(weekDays[6]!, "MMM d, yyyy"),
            })}
            {" · "}
            {t("service.activeOrders", "{{count}} orders", { count: orders.length })}
          </p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--ghost" onClick={() => navigate("/service")}>
            {t("service.allOrders", "← All Orders")}
          </button>
          <button className="op-btn op-btn--ghost" onClick={() => setWeekOffset(w => w - 1)}>
            {t("service.prevWeek", "← Prev")}
          </button>
          <button className="op-btn op-btn--ghost" onClick={() => setWeekOffset(0)}>
            {t("service.today", "Today")}
          </button>
          <button className="op-btn op-btn--ghost" onClick={() => setWeekOffset(w => w + 1)}>
            {t("service.nextWeek", "Next →")}
          </button>
          <button className="op-btn op-btn--primary" onClick={() => navigate("/service/new")}>
            + {t("service.createOrder", "New Order")}
          </button>
        </div>
      </div>

      {/* Weekly calendar grid */}
      <div className="op-grid" style={{ gridTemplateColumns: "repeat(7, 1fr)", gap: "var(--op-space-3)", alignItems: "start" }}>
        {weekDays.map((day, i) => {
          const dayEvents = eventsForDay(day);
          const isToday = isSameDay(day, new Date());
          return (
            <div key={i}>
              <div className="op-flex-col op-inline--align-center" style={{
                fontWeight: isToday ? 700 : 500,
                fontSize: "var(--op-text-sm)",
                color: isToday ? "var(--op-accent)" : "var(--op-secondary)",
                background: "var(--op-surface)",
                border: `1px solid ${isToday ? "var(--op-accent)" : "var(--op-border)"}`,
                borderRadius: "var(--op-radius-md)",
                marginBottom: "var(--op-space-2)",
                textAlign: "center",
              }}>
                <div>{t(DAY_KEYS[i]!, DAY_FALLBACKS[i]!)}</div>
                <div className="op-text-xs op-text-muted">
                  {format(day, "MMM d")}
                </div>
              </div>
              <div style={{ minHeight: "var(--op-space-32)" }}>
                {dayEvents.length === 0 ? (
                  <div className="op-section-card op-text-center op-text-muted op-text-xs" style={{ padding: "var(--op-space-4)", border: "1px dashed var(--op-border)" }}>
                    {t("service.dropHere", "—")}
                  </div>
                ) : (
                  dayEvents.map(ev => (
                    <OrderCard
                      key={ev.id}
                      event={ev}
                      t={t as (k: string, fb: string, opts?: Record<string, unknown>) => string}
                      onClick={() => navigate(`/service/${ev.id}`)}
                    />
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Unscheduled section */}
      {unscheduled.length > 0 && (
        <div className="op-mt-xl">
          <h2 className="op-text-sm op-font-semibold op-text-secondary op-mb-sm">
            {t("service.unscheduled", "Unscheduled ({{count}})", { count: unscheduled.length })}
          </h2>
          <div className="op-inline op-inline--wrap op-inline--gap-sm">
            {unscheduled.map(ev => (
              <div key={ev.id} style={{ width: "var(--op-space-56)" }}>
                <OrderCard
                  event={ev}
                  t={t as (k: string, fb: string, opts?: Record<string, unknown>) => string}
                  onClick={() => navigate(`/service/${ev.id}`)}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}