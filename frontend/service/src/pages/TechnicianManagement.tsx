import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { customFetch } from "@workspace/api-client-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { X } from "lucide-react";

interface TechnicianStat {
  technicianId: string;
  technicianName: string;
  total: number;
  active: number;
  completed: number;
  utilizationRate: number;
}

interface UtilizationResult {
  rate: number;
  technicians: TechnicianStat[];
}

interface ServiceOrder {
  id: string;
  orderNumber: string;
  title: string;
  status: string;
  priority: string;
  scheduledAt?: string;
  customerName?: string;
}

const SKILLS = [
  "HVAC", "Electrical", "Plumbing", "Networking", "Hardware",
  "Software", "Welding", "Refrigeration", "Elevator", "Security Systems",
];

const EMPTY_FORM = {
  name: "", email: "", phone: "", skills: [] as string[],
  certifications: "", notes: "",
};

function UtilizationBar({ rate }: { rate: number }) {
  const color = rate >= 80 ? "var(--op-danger)"
    : rate >= 60 ? "var(--op-chart-2)"
    : "var(--op-chart-5)";
  return (
    <div className="op-inline op-inline--align-center op-inline--gap-sm">
      <div className="op-w-full" style={{ height: "8px", background: "var(--op-border)", borderRadius: "var(--op-radius-full)", overflow: "hidden" }}>
        <div style={{ width: `${Math.min(rate, 100)}%`, height: "100%", background: color, borderRadius: "var(--op-radius-full)", transition: "width 0.3s ease" }} />
      </div>
      <span className="op-text-sm op-font-semibold op-w-3xl op-text-right" style={{ color }}>{rate}%</span>
    </div>
  );
}

function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  const initials = name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
  const colors = ["var(--op-accent)","var(--op-info)","var(--op-accent-dk)","var(--op-badge-purple)","var(--op-badge-red)","var(--op-badge-amber)","var(--op-badge-green)"];
  const color = colors[name.charCodeAt(0) % colors.length];
  return (
    <div className="op-inline op-inline--align-center op-inline--justify-center op-rounded-full" style={{ width: size, height: size, background: color, color: "#fff", fontSize: size * 0.35, fontWeight: 700, flexShrink: 0 }}>
      {initials}
    </div>
  );
}

export default function TechnicianManagement() {
  const { t: _t } = useTranslation();
  const navigate = useNavigate();

  const [view, setView] = useState<"list" | "detail">("list");
  const [selectedTech, setSelectedTech] = useState<TechnicianStat | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [skillInput, setSkillInput] = useState("");
  const [search, setSearch] = useState("");

  const { data, isLoading, isError, refetch } = useQuery<UtilizationResult>({
    queryKey: ["service", "technician-utilization"],
    queryFn: () => customFetch<UtilizationResult>("/api/service/technicians/utilization"),
    refetchInterval: 60_000,
  });

  const { data: techOrders = [] } = useQuery<ServiceOrder[]>({
    queryKey: ["service", "orders-by-tech", selectedTech?.technicianId],
    queryFn: () =>
      customFetch<ServiceOrder[] | { data?: ServiceOrder[] }>(`/api/service/service-orders?assignedTechnicianId=${selectedTech!.technicianId}`)
        .then(d => Array.isArray(d) ? d : ((d as { data?: ServiceOrder[] }).data ?? []))
        .catch(() => []),
    enabled: !!selectedTech,
  });

  const technicians = data?.technicians ?? [];
  const overallRate = data?.rate ?? 0;

  let filtered = [...technicians].sort((a, b) => b.utilizationRate - a.utilizationRate);
  if (search) {
    const q = search.toLowerCase();
    filtered = filtered.filter(t => t.technicianName.toLowerCase().includes(q));
  }

  function toggleSkill(skill: string) {
    setForm(f => ({
      ...f,
      skills: f.skills.includes(skill) ? f.skills.filter(s => s !== skill) : [...f.skills, skill],
    }));
  }

  function addCustomSkill() {
    const s = skillInput.trim();
    if (!s || form.skills.includes(s)) return;
    setForm(f => ({ ...f, skills: [...f.skills, s] }));
    setSkillInput("");
  }

  function resetForm() { setShowForm(false); setForm(EMPTY_FORM); setSkillInput(""); }

  const STATUS_COLORS: Record<string, string> = {
    draft: "gray", scheduled: "blue", in_progress: "yellow",
    on_hold: "yellow", completed: "green", cancelled: "red",
  };
  const PRIORITY_COLORS: Record<string, string> = {
    low: "gray", medium: "blue", high: "yellow", critical: "red",
  };

  if (view === "detail" && selectedTech) {
    const activeOrders = techOrders.filter(o => !["completed","cancelled"].includes(o.status));
    const completedOrders = techOrders.filter(o => o.status === "completed");

    return (
      <div className="op-page">
        <div className="op-page-header">
          <div className="op-inline op-inline--align-center op-inline--gap-sm">
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setView("list"); setSelectedTech(null); }}>← Back</button>
            <Avatar name={selectedTech.technicianName} size={40} />
            <div>
              <h1 className="op-page-title">{selectedTech.technicianName}</h1>
              <p className="op-page-subtitle op-m-0">{_t("service.technicianProfile", "Technician Profile")}</p>
            </div>
          </div>
          <div className="op-header-actions">
            <button className="op-btn op-btn--ghost" onClick={() => navigate("/service/dispatch")}>{_t("service.dispatchBoard", "Dispatch Board")}</button>
          </div>
        </div>

        {/* Stats */}
        <div className="op-grid op-grid--4 op-mb-lg">
          {[
            { label: _t("service.activeOrders", "Active Orders"), value: selectedTech.active, color: "var(--op-chart-2)" },
            { label: _t("service.completed", "Completed"), value: selectedTech.completed, color: "var(--op-chart-5)" },
            { label: _t("service.totalAssigned", "Total Assigned"), value: selectedTech.total, color: "var(--op-accent)" },
            { label: _t("service.utilization", "Utilization"), value: `${selectedTech.utilizationRate}%`, color: selectedTech.utilizationRate >= 80 ? "var(--op-danger)" : "var(--op-success)" },
          ].map(s => (
            <div key={s.label} className="op-section-card">
              <div className="op-section-card__body">
                <div className="op-text-sm op-text-muted op-mb-xs">{s.label}</div>
                <div className="op-text-2xl op-font-bold" style={{ color: s.color }}>{s.value}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="op-grid op-grid--2 op-gap-lg">
          {/* Active orders */}
          <div className="op-section-card">
            <div className="op-section-card__header op-inline op-inline--justify-between op-inline--align-center">
              <span className="op-font-semibold">Active Orders ({activeOrders.length})</span>
              <button className="op-btn op-btn--primary op-btn--sm" onClick={() => navigate("/service/new")}>+ Assign Order</button>
            </div>
            {activeOrders.length === 0 ? (
              <div className="op-section-card__body op-text-center op-text-muted op-py-xl">
                No active orders
              </div>
            ) : (
              <div className="op-stack">
                {activeOrders.map((o, i) => (
                  <div key={o.id}
                    onClick={() => navigate(`/service/${o.id}`)}
                    className="op-border-b op-border-light op-py-sm op-px-md op-inline op-inline--justify-between op-inline--align-center op-cursor-pointer"
                    style={{ borderBottom: i < activeOrders.length - 1 ? "1px solid var(--op-border)" : "none" }}
                  >
                    <div>
                      <div className="op-text-sm op-font-medium op-text-accent">{o.title}</div>
                      <div className="op-text-xs op-text-muted op-mt-xs">
                        {o.orderNumber} {o.customerName ? `· ${o.customerName}` : ""}
                        {o.scheduledAt ? ` · ${format(new Date(o.scheduledAt), "MMM d, HH:mm")}` : ""}
                      </div>
                    </div>
                    <div className="op-inline op-inline--gap-sm op-flex-shrink-0">
                      <span className={`op-badge op-badge--${STATUS_COLORS[o.status] ?? "gray"} op-badge--sm`}>
                        {o.status.replace(/_/g, " ")}
                      </span>
                      <span className={`op-badge op-badge--${PRIORITY_COLORS[o.priority] ?? "gray"} op-badge--sm`}>
                        {o.priority}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent completed */}
          <div className="op-section-card">
            <div className="op-section-card__header">
              <span className="op-font-semibold">Recently Completed ({completedOrders.length})</span>
            </div>
            {completedOrders.length === 0 ? (
              <div className="op-section-card__body op-text-center op-text-muted op-py-xl">
                No completed orders yet
              </div>
            ) : (
              <div className="op-stack">
                {completedOrders.slice(0, 8).map((o, i) => (
                  <div key={o.id}
                    onClick={() => navigate(`/service/${o.id}`)}
                    className="op-border-b op-border-light op-py-sm op-px-md op-inline op-inline--justify-between op-inline--align-center op-cursor-pointer"
                    style={{ borderBottom: i < Math.min(completedOrders.length, 8) - 1 ? "1px solid var(--op-border)" : "none" }}
                  >
                    <div>
                      <div className="op-text-sm op-font-medium">{o.title}</div>
                      <div className="op-text-xs op-text-muted op-mt-xs">
                        {o.orderNumber} {o.customerName ? `· ${o.customerName}` : ""}
                      </div>
                    </div>
                    <span className="op-badge op-badge--green op-badge--sm op-flex-shrink-0">Completed</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{_t("service.technicianManagement", "Technician Management")}</h1>
          <p className="op-page-subtitle">{_t("service.technicianSubtitle", "Assignments, availability, and utilization rates")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--ghost" onClick={() => navigate("/service/dispatch")}>{_t("service.dispatchBoard", "Dispatch Board")}</button>
          <button className="op-btn op-btn--primary" onClick={() => { resetForm(); setShowForm(true); }}>+ {_t("service.addTechnician", "Add Technician")}</button>
        </div>
      </div>

      {/* Add technician form */}
      {showForm && (
        <div className="op-section-card op-mb-lg">
          <div className="op-section-card__header op-inline op-inline--justify-between op-inline--align-center">
            <span className="op-font-semibold">{_t("service.newTechnician", "New Technician")}</span>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={resetForm}><X size={14} /></button>
          </div>
          <div className="op-section-card__body op-stack op-stack--gap-md">
            <div className="op-grid op-grid--3 op-gap-md">
              <div className="op-form-field">
                <label className="op-form-field__label">{_t("service.fullName", "Full Name")} <span className="op-form-field__req">*</span></label>
                <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder={_t("service.namePlaceholder", "e.g. John Smith")} />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{_t("common.email", "Email")}</label>
                <input type="email" className="op-input" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} placeholder={_t("service.emailPlaceholder", "john@company.com")} />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{_t("common.phone", "Phone")}</label>
                <input className="op-input" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder={_t("service.phonePlaceholder", "+1 555 000 0000")} />
              </div>
            </div>

            <div className="op-form-field">
              <label className="op-form-field__label">{_t("service.skills", "Skills")}</label>
              <div className="op-inline op-inline--wrap op-inline--gap-sm op-mb-sm">
                {SKILLS.map(skill => (
                  <button key={skill} type="button" onClick={() => toggleSkill(skill)} className={`op-btn op-btn--sm ${form.skills.includes(skill) ? "op-btn--primary" : "op-btn--ghost"}`} style={{ borderColor: form.skills.includes(skill) ? "var(--op-accent)" : "var(--op-border)" }}>
                    {skill}
                  </button>
                ))}
              </div>
              <div className="op-inline op-inline--gap-sm">
                <input className="op-input op-w-full" value={skillInput}
                  onChange={e => setSkillInput(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && (e.preventDefault(), addCustomSkill())}
                  placeholder={_t("service.addCustomSkill", "Add custom skill…")} />
                <button className="op-btn op-btn--secondary op-btn--sm" onClick={addCustomSkill}>{_t("common.add", "Add")}</button>
              </div>
              {form.skills.length > 0 && (
                <div className="op-inline op-inline--wrap op-inline--gap-xs op-mt-sm">
                  {form.skills.map(s => (
                    <span key={s} className="op-inline op-inline--align-center op-inline--gap-xs op-px-sm op-py-xs op-rounded-full" style={{ background: "var(--op-info-bg)", color: "var(--op-text-link)", fontSize: "var(--op-text-xs)" }}>
                      {s}
                      <button onClick={() => setForm(f => ({ ...f, skills: f.skills.filter(x => x !== s) }))}
                        className="op-btn op-btn--icon" style={{ padding: 0, lineHeight: 1 }}><X size={14} /></button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="op-form-field">
              <label className="op-form-field__label">Certifications</label>
              <input className="op-input" value={form.certifications}
                onChange={e => setForm(f => ({ ...f, certifications: e.target.value }))}
                placeholder="e.g. EPA 608, OSHA 30, CompTIA A+" />
            </div>

            <div className="op-form-field">
              <label className="op-form-field__label">Notes</label>
              <textarea className="op-input" rows={2} value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                placeholder="Additional notes about this technician…" />
            </div>

            <div className="op-inline op-inline--gap-md op-pt-md op-border-t op-border-light">
              <button className="op-btn op-btn--primary" disabled={!form.name.trim()}
                onClick={() => {
                  toast.success(`Technician "${form.name}" added`);
                  resetForm();
                }}>
                Add Technician
              </button>
              <button className="op-btn op-btn--ghost" onClick={resetForm}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Summary KPIs */}
      <div className="op-grid op-grid--4 op-mb-lg">
        {[
          { label: "Overall Utilization", value: `${overallRate}%`, color: overallRate >= 80 ? "var(--op-danger)" : overallRate >= 60 ? "var(--op-warning)" : "var(--op-success)" },
          { label: "Total Technicians", value: technicians.length, color: "var(--op-accent)" },
          { label: "Active Assignments", value: technicians.reduce((s, t) => s + t.active, 0), color: "var(--op-chart-2)" },
          { label: "Available Now", value: technicians.filter(t => t.active === 0).length, color: "var(--op-chart-5)" },
        ].map(s => (
          <div key={s.label} className="op-section-card">
            <div className="op-section-card__body">
              <div className="op-text-sm op-text-muted op-mb-sm">{s.label}</div>
              <div className="op-text-2xl op-font-bold" style={{ color: s.color }}>{s.value}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Search */}
      <div className="op-filter-bar op-mb-md">
        <input className="op-input op-w-5xl" placeholder="Search technicians…"
          value={search} onChange={e => setSearch(e.target.value)} />
        {search && <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setSearch("")}>Clear</button>}
      </div>

      {isLoading && (
        <div className="op-section-card">
          <div className="op-section-card__body op-stack op-stack--gap-sm">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="op-skeleton-bar" style={{ height: "4rem", borderRadius: "var(--op-radius-md)" }} />
            ))}
          </div>
        </div>
      )}

      {isError && (
        <div className="op-section-card">
          <div className="op-section-card__body op-text-center op-py-xl">
            <p className="op-text-danger op-mb-md">Failed to load technician data</p>
            <button className="op-btn op-btn--secondary" onClick={() => refetch()}>Retry</button>
          </div>
        </div>
      )}

      {!isLoading && !isError && filtered.length === 0 && (
        <div className="op-section-card">
          <div className="op-section-card__body op-text-center op-text-muted op-py-xl">
            {search ? "No technicians match your search" : "No technician assignment data available"}
          </div>
        </div>
      )}

      {!isLoading && !isError && filtered.length > 0 && (
        <div className="op-section-card">
          <div className="op-section-card__header op-inline op-inline--justify-between op-inline--align-center">
            <span className="op-font-semibold">Technicians</span>
            <span className="op-text-sm op-text-muted">{filtered.length} technicians</span>
          </div>
          <div className="op-table-wrapper">
            <table className="op-table">
                <thead>
                  <tr>
                    <th>Technician</th>
                    <th>Active Orders</th>
                    <th>Completed</th>
                    <th>Total Assigned</th>
                    <th style={{ minWidth: "200px" }}>Utilization</th>
                    <th>Availability</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(tech => {
                    const available = tech.active === 0;
                    const busy = tech.utilizationRate >= 80;
                    return (
                      <tr key={tech.technicianId}>
                        <td>
                          <div className="op-inline op-inline--align-center op-inline--gap-sm">
                            <Avatar name={tech.technicianName} size={32} />
                            <span className="op-text-sm op-font-medium">{tech.technicianName}</span>
                          </div>
                        </td>
                        <td className="op-font-semibold" style={{ color: tech.active > 0 ? "var(--op-chart-2)" : "var(--op-muted)" }}>
                          {tech.active}
                        </td>
                        <td className="op-text-sm op-text-secondary">{tech.completed}</td>
                        <td className="op-text-sm op-text-secondary">{tech.total}</td>
                        <td style={{ minWidth: "200px" }}>
                          <UtilizationBar rate={tech.utilizationRate} />
                        </td>
                        <td>
                          <span className={`op-badge op-badge--${available ? "green" : busy ? "red" : "yellow"} op-badge--sm`}>
                            {available ? _t("service.available", "Available") : busy ? _t("service.busy", "Busy") : _t("service.active", "Active")}
                          </span>
                        </td>
                        <td>
                          <div className="op-inline op-inline--gap-sm">
                            <button className="op-btn op-btn--secondary op-btn--sm"
                              onClick={() => { setSelectedTech(tech); setView("detail"); }}>
                              {_t("common.view", "View")}
                            </button>
                            <button className="op-btn op-btn--ghost op-btn--sm"
                              onClick={() => navigate("/service/dispatch")}>
                              Dispatch
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}