import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { customFetch } from "@workspace/api-client-react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";

interface MaintenanceScheduleItem {
  id: string;
  name: string;
  equipmentId: string;
  frequency: string;
  description?: string;
  assignedTechnicianId?: string;
  estimatedDurationMinutes: number;
  isActive: boolean;
  lastRunAt?: string;
  nextRunAt: string;
}

interface UpcomingSchedule extends MaintenanceScheduleItem {
  equipmentName?: string;
}

const FREQ_LABELS: Record<string, string> = {
  daily: "Daily", weekly: "Weekly", monthly: "Monthly",
  quarterly: "Quarterly", semi_annual: "Semi-Annual", annual: "Annual",
};

const FREQ_BADGE_VARIANTS: Record<string, string> = {
  daily: "red", weekly: "yellow", monthly: "blue",
  quarterly: "purple", semi_annual: "teal", annual: "gray",
};

function formatDate(d: string) {
  return new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function isOverdue(nextRunAt: string) {
  return new Date(nextRunAt) < new Date();
}

export default function MaintenanceSchedule() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(() => ({
    name: "", equipmentId: "", frequency: "monthly",
    description: "", estimatedDurationMinutes: 60,
    nextRunAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16),
  }));

  const { data: equipment = [] } = useQuery<{ id: string; name: string; serialNumber?: string }[]>({
    queryKey: ["equipment-list"],
    queryFn: () => customFetch<{ id: string; name: string; serialNumber?: string }[]>("/api/service/equipment").catch(() => []),
    staleTime: 60_000,
  });

  const { data: schedules = [], isLoading } = useQuery<MaintenanceScheduleItem[]>({
    queryKey: ["maintenance-schedules"],
    queryFn: async () => {
      const res = await customFetch<MaintenanceScheduleItem[] | { data?: MaintenanceScheduleItem[]; items?: MaintenanceScheduleItem[] }>("/api/service/maintenance-schedules");
      return Array.isArray(res) ? res : (res?.items ?? res?.data ?? []);
    },
  });

  const { data: upcoming = [] } = useQuery<UpcomingSchedule[]>({
    queryKey: ["maintenance-schedules", "upcoming"],
    queryFn: async () => {
      const res = await customFetch<UpcomingSchedule[] | { data?: UpcomingSchedule[]; items?: UpcomingSchedule[] }>("/api/service/maintenance-schedules/upcoming?days=30");
      return Array.isArray(res) ? res : (res?.items ?? res?.data ?? []);
    },
  });

  const createMutation = useMutation({
    mutationFn: (data: typeof form) =>
      customFetch("/api/service/maintenance-schedules", {
        method: "POST",
        body: JSON.stringify({ ...data, nextRunAt: new Date(data.nextRunAt).toISOString() }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["maintenance-schedules"] });
      setShowForm(false);
      setForm({ name: "", equipmentId: "", frequency: "monthly", description: "", estimatedDurationMinutes: 60, nextRunAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16) });
      toast.success("Maintenance schedule created");
    },
    onError: () => toast.error("Failed to create schedule"),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      customFetch(`/api/service/maintenance-schedules/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["maintenance-schedules"] }),
    onError: () => toast.error("Failed to update schedule"),
  });

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const calDays: Date[] = [];
  for (let i = 0; i < 30; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    calDays.push(d);
  }

  const eventsByDay = new Map<string, UpcomingSchedule[]>();
  for (const s of upcoming) {
    const key = new Date(s.nextRunAt).toDateString();
    const arr = eventsByDay.get(key) ?? [];
    arr.push(s);
    eventsByDay.set(key, arr);
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Maintenance Schedules</h1>
          <p className="op-page-subtitle">Define recurring maintenance and view upcoming calendar</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--ghost" onClick={() => navigate("/service")}>← Service Orders</button>
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(true)}>+ New Schedule</button>
        </div>
      </div>

      {/* Create form */}
      {showForm && (
        <div className="op-section-card op-mb-lg">
          <div className="op-section-card__header op-inline op-inline--justify-between op-inline--align-center">
            <span className="op-font-semibold">New Maintenance Schedule</span>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}><X size={14} /></button>
          </div>
          <div className="op-section-card__body op-stack op-stack--gap-md">
            <div className="op-grid op-grid--2 op-gap-md">
              <div className="op-form-field">
                <label className="op-form-field__label">Schedule Name <span className="op-form-field__req">*</span></label>
                <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Monthly HVAC Inspection" />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("service.equipment", "Equipment")} <span className="op-form-field__req">*</span></label>
                {equipment.length > 0 ? (
                  <select className="op-input" value={form.equipmentId} onChange={e => setForm(f => ({ ...f, equipmentId: e.target.value }))}>
                    <option value="">{t("form.selectPlaceholder", "Select equipment…")}</option>
                    {equipment.map(eq => (
                      <option key={eq.id} value={eq.id}>
                        {eq.name}{eq.serialNumber ? ` (${eq.serialNumber})` : ""}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input className="op-input" value={form.equipmentId} onChange={e => setForm(f => ({ ...f, equipmentId: e.target.value }))} placeholder={t("service.equipmentIdPlaceholder", "Equipment ID")} />
                )}
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">Frequency</label>
                <select className="op-input" value={form.frequency} onChange={e => setForm(f => ({ ...f, frequency: e.target.value }))}>
                  {Object.entries(FREQ_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">Est. Duration (minutes)</label>
                <input type="number" className="op-input" value={form.estimatedDurationMinutes} min={15} onChange={e => setForm(f => ({ ...f, estimatedDurationMinutes: Number(e.target.value) }))} />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">First Run Date <span className="op-form-field__req">*</span></label>
                <input type="datetime-local" className="op-input" value={form.nextRunAt} onChange={e => setForm(f => ({ ...f, nextRunAt: e.target.value }))} />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">Description</label>
                <input className="op-input" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Optional notes" />
              </div>
            </div>
            <div className="op-inline op-inline--gap-sm op-mt-md">
              <button className="op-btn op-btn--primary" disabled={!form.name || !form.equipmentId || createMutation.isPending} onClick={() => createMutation.mutate(form)}>
                {createMutation.isPending ? "Creating…" : "Create Schedule"}
              </button>
              <button className="op-btn op-btn--ghost" onClick={() => setShowForm(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      <div className="op-grid op-grid--2 op-gap-lg op-items-start">
        {/* Schedules list */}
        <div className="op-section-card">
          <div className="op-section-card__header op-inline op-inline--justify-between op-inline--align-center">
            <span className="op-font-semibold">All Schedules</span>
            <span className="op-text-sm op-text-muted">{schedules.length} total</span>
          </div>
          {isLoading ? (
            <div className="op-section-card__body op-stack op-stack--gap-sm">
              {[...Array(4)].map((_, i) => <div key={i} className="op-skeleton-bar" style={{ height: "4rem", borderRadius: "var(--op-radius-md)" }} />)}
            </div>
          ) : schedules.length === 0 ? (
            <div className="op-section-card__body op-text-center op-text-muted op-py-xl">
              No maintenance schedules yet
            </div>
          ) : (
            <div className="op-stack">
              {schedules.map((s, i) => (
                <div key={s.id} className="op-border-b op-border-light op-py-md op-px-md op-inline op-inline--justify-between op-inline--align-start" style={{ opacity: s.isActive ? 1 : 0.5, borderBottom: i < schedules.length - 1 ? "1px solid var(--op-border)" : "none" }}>
                  <div>
                    <div className="op-text-sm op-font-semibold op-mb-xs">{s.name}</div>
                    <div className="op-inline op-inline--gap-sm op-inline--align-center op-inline--wrap">
                      <span className={`op-badge op-badge--${FREQ_BADGE_VARIANTS[s.frequency] ?? "gray"} op-badge--sm`}>
                        {FREQ_LABELS[s.frequency] ?? s.frequency}
                      </span>
                      <span className="op-text-xs op-text-muted">
                        {s.estimatedDurationMinutes} min
                      </span>
                      <span className={`op-text-xs ${isOverdue(s.nextRunAt) ? "op-font-semibold op-text-danger" : "op-text-muted"}`}>
                        Next: {formatDate(s.nextRunAt)}{isOverdue(s.nextRunAt) ? " (overdue)" : ""}
                      </span>
                    </div>
                  </div>
                  <button
                    className={`op-btn op-btn--sm ${s.isActive ? "op-btn--ghost" : "op-btn--secondary"}`}
                    onClick={() => toggleMutation.mutate({ id: s.id, isActive: !s.isActive })}
                    disabled={toggleMutation.isPending}
                  >
                    {s.isActive ? "Pause" : "Resume"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Upcoming calendar */}
        <div className="op-section-card">
          <div className="op-section-card__header op-inline op-inline--justify-between op-inline--align-center">
            <span className="op-font-semibold">Upcoming (Next 30 Days)</span>
            <span className="op-text-sm op-text-muted">{upcoming.length} events</span>
          </div>
          <div className="op-section-card__body op-stack op-stack--gap-sm op-overflow-y-auto" style={{ maxHeight: "32rem" }}>
            {calDays.filter(d => eventsByDay.has(d.toDateString())).length === 0 ? (
              <div className="op-text-center op-text-muted op-py-xl">
                No upcoming maintenance in the next 30 days
              </div>
            ) : (
              calDays.map(day => {
                const events = eventsByDay.get(day.toDateString());
                if (!events?.length) return null;
                const isToday = day.toDateString() === new Date().toDateString();
                return (
                  <div key={day.toISOString()}>
                    <div className="op-text-xs op-font-bold op-uppercase op-tracking-wide op-py-xs op-mt-sm" style={{ color: isToday ? "var(--op-accent)" : "var(--op-muted)" }}>
                      {isToday ? "Today" : day.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                    </div>
                    {events.map(e => (
                      <div key={e.id} className="op-py-sm op-px-md op-rounded-sm op-border op-border-light" style={{ background: "var(--op-surface)", borderLeft: "3px solid var(--op-gray-400)", marginBottom: "var(--op-space-1)", fontSize: "var(--op-text-sm)" }}>
                        <div className="op-font-medium">{e.name}</div>
                        <div className="op-text-xs op-text-muted">
                          {FREQ_LABELS[e.frequency]} · {e.estimatedDurationMinutes} min
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}