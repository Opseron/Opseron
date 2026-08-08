import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Wrench, Clock, CheckCircle, AlertTriangle } from "lucide-react";
import { useServiceStats, useServiceSlaStats } from "../hooks";

function StatCard({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string; color: string }) {
  return (
    <div className="op-stat-card">
      <div className="op-stat-card__content">
        <div className="op-stat-card__icon" style={{ background: `var(--op-${color}-bg, transparent)` }}>
          {icon}
        </div>
        <div>
          <div className="op-stat-card__label">{label}</div>
          <div className="op-stat-card__value">{value}</div>
        </div>
      </div>
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="op-stat-card">
      <div className="op-stat-card__content">
        <div className="op-skeleton" style={{ width: 40, height: 40, borderRadius: "var(--radius-md)" }} />
        <div>
          <div className="op-skeleton" style={{ width: 80, height: 12, marginBottom: 6 }} />
          <div className="op-skeleton" style={{ width: 50, height: 20 }} />
        </div>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const { data: stats, isLoading: statsLoading } = useServiceStats();
  const { data: slaStats, isLoading: _slaLoading } = useServiceSlaStats();
  const { data: utilization } = useQuery({
    queryKey: ["service-utilization"],
    queryFn: () => customFetch<Record<string, unknown>>("/api/service/stats/utilization"),
  });

  const s = (stats ?? {}) as Record<string, unknown>;
  const sla = (slaStats ?? {}) as Record<string, unknown>;
  const util = (utilization ?? {}) as Record<string, unknown>;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("service.dashboard", "Service Dashboard")}</h1>
          <p className="op-page-subtitle">{t("service.dashboardSubtitle", "Field service operations at a glance")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => navigate("/service/new")}>
            + {t("service.createOrder", "New Order")}
          </button>
        </div>
      </div>

      {/* KPI Stats */}
      <div className="op-stats-grid op-mb-lg">
        {statsLoading ? (
          <>
            <SkeletonCard /><SkeletonCard /><SkeletonCard /><SkeletonCard />
          </>
        ) : (
          <>
            <StatCard icon={<Wrench size={20} />} label={String(s["label"] ?? "Active Orders")} value={String(s["value"] ?? s["active"] ?? "—")} color="accent" />
            <StatCard icon={<Clock size={20} />} label={String(sla["label"] ?? "SLA Compliance")} value={String(sla["value"] ?? sla["rate"] ?? "—")} color="success" />
            <StatCard icon={<CheckCircle size={20} />} label={String(util["label"] ?? "Technician Utilization")} value={String(util["value"] ?? util["active"] ?? "—")} color="info" />
            <StatCard icon={<AlertTriangle size={20} />} label="Open Orders" value={String(s["total"] ?? "—")} color="warning" />
          </>
        )}
      </div>

      {/* Quick Actions */}
      <div className="op-grid op-grid--4 op-gap-md">
        <button className="op-section-card" style={{ cursor: "pointer", textAlign: "left", padding: "1.25rem" }} onClick={() => navigate("/service/dispatch")}>
          <div className="op-stat-card__icon" style={{ background: "var(--op-accent-bg)", marginBottom: "0.5rem", width: 36, height: 36 }}>
            <Wrench size={18} />
          </div>
          <h3 style={{ fontSize: "0.9rem", fontWeight: 600, marginBottom: "0.25rem" }}>Dispatch Board</h3>
          <p style={{ fontSize: "0.8rem", color: "var(--op-muted)" }}>Assign and route technicians</p>
        </button>
        <button className="op-section-card" style={{ cursor: "pointer", textAlign: "left", padding: "1.25rem" }} onClick={() => navigate("/service/list")}>
          <div className="op-stat-card__icon" style={{ background: "var(--op-info-bg)", marginBottom: "0.5rem", width: 36, height: 36 }}>
            <Clock size={18} />
          </div>
          <h3 style={{ fontSize: "0.9rem", fontWeight: 600, marginBottom: "0.25rem" }}>Service Orders</h3>
          <p style={{ fontSize: "0.8rem", color: "var(--op-muted)" }}>View and manage all orders</p>
        </button>
        <button className="op-section-card" style={{ cursor: "pointer", textAlign: "left", padding: "1.25rem" }} onClick={() => navigate("/service/maintenance")}>
          <div className="op-stat-card__icon" style={{ background: "var(--op-success-bg)", marginBottom: "0.5rem", width: 36, height: 36 }}>
            <AlertTriangle size={18} />
          </div>
          <h3 style={{ fontSize: "0.9rem", fontWeight: 600, marginBottom: "0.25rem" }}>Maintenance</h3>
          <p style={{ fontSize: "0.8rem", color: "var(--op-muted)" }}>Scheduled preventive maintenance</p>
        </button>
        <button className="op-section-card" style={{ cursor: "pointer", textAlign: "left", padding: "1.25rem" }} onClick={() => navigate("/service/sla")}>
          <div className="op-stat-card__icon" style={{ background: "var(--op-warning-bg)", marginBottom: "0.5rem", width: 36, height: 36 }}>
            <CheckCircle size={18} />
          </div>
          <h3 style={{ fontSize: "0.9rem", fontWeight: 600, marginBottom: "0.25rem" }}>SLA Tracking</h3>
          <p style={{ fontSize: "0.8rem", color: "var(--op-muted)" }}>Monitor SLA compliance</p>
        </button>
      </div>

      {/* AI Insights Widget */}
      <div className="op-section-card op-mt-lg">
        <div className="op-section-card__header op-inline op-inline--justify-between">
          <h3 className="op-section-card__title">AI Insights</h3>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate("/service/ai-insights")}>
            View Details
          </button>
        </div>
        <div className="op-section-card__body">
          <div className="op-grid op-grid--2 op-gap-md">
            <div className="op-inline op-inline--align-center op-inline--gap-md op-p-md op-rounded-md" style={{ background: "var(--op-accent-bg)" }}>
              <div>
                <div className="op-text-sm op-text-muted">Active Orders</div>
                <div className="op-text-lg op-font-bold">{String(s["active"] ?? "—")}</div>
              </div>
            </div>
            <div className="op-inline op-inline--align-center op-inline--gap-md op-p-md op-rounded-md" style={{ background: "var(--op-success-bg)" }}>
              <div>
                <div className="op-text-sm op-text-muted">SLA Compliance</div>
                <div className="op-text-lg op-font-bold">{String(sla["rate"] ?? sla["value"] ?? "—")}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
