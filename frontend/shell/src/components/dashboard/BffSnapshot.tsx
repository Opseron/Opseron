import React from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import api from "@shared/lib/apiClient";

interface ErrorWrapper<T> {
  data: T | null;
  _errors?: string[];
}

interface BffDashboard {
  finance?: { revenue?: ErrorWrapper<{ total: number; thisMonth: number; lastMonth: number; growthRate: number }>; arAp?: ErrorWrapper<{ ratio: number; currentAssets: number; currentLiabilities: number }> };
  crm?: { opportunities?: ErrorWrapper<{ totalCount: number; openCount: number; wonCount: number; pipelineValue: number; wonValue: number; currency?: string }> };
  tickets?: { summary?: ErrorWrapper<{ total: number; open: number; critical: number }> };
  projects?: { summary?: ErrorWrapper<{ active: number; total: number; onTrack: number; overdue: number }> };
  presales?: { stats?: ErrorWrapper<{ active: number; total: number }>; winRate?: ErrorWrapper<{ rate: number; won: number; closed: number }> };
}

const CURRENCY = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const NUM = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });

function Stat({ label, value, sub, href }: { label: string; value: string; sub?: string; href: string }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() => navigate(href)}
      style={{
        flex: "1 1 0",
        minWidth: "8rem",
        textAlign: "left",
        padding: "0.75rem 0.9rem",
        background: "var(--op-surface)",
        border: "1px solid var(--op-border)",
        borderRadius: 10,
        cursor: "pointer",
        fontFamily: "inherit",
        transition: "box-shadow 0.15s ease, transform 0.15s ease",
      }}
      onMouseEnter={(e) => { e.currentTarget.style.boxShadow = "0 4px 14px var(--op-shadow-soft, rgba(15, 23, 42, 0.08))"; e.currentTarget.style.transform = "translateY(-1px)"; }}
      onMouseLeave={(e) => { e.currentTarget.style.boxShadow = "none"; e.currentTarget.style.transform = "none"; }}
    >
      <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--op-muted)" }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 700, color: "var(--op-text)", marginTop: 4 }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: "var(--op-muted)", marginTop: 2 }}>{sub}</div>}
    </button>
  );
}

/** Cross-module executive snapshot fed by the gateway BFF aggregator (/api/bff/dashboard). */
export default function BffSnapshot() {
  const { t } = useTranslation();
  const { data, isLoading, isError } = useQuery<BffDashboard>({
    queryKey: ["bff", "dashboard"],
    queryFn: async () => {
      const res = await api.get<BffDashboard>("/api/bff/dashboard");
      return res.data;
    },
    staleTime: 60_000,
    retry: 1,
  });

  if (isLoading) {
    return (
      <div style={{ display: "flex", gap: 10, margin: "0 12px 12px", flexWrap: "wrap" }}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="op-skeleton" style={{ flex: "1 1 0", minWidth: "8rem", height: 64, borderRadius: 10 }} />
        ))}
      </div>
    );
  }

  if (isError || !data) return null;

  const fin = data.finance;
  const crm = data.crm?.opportunities;
  const tickets = data.tickets?.summary;
  const projects = data.projects?.summary;
  const presales = data.presales;

  const hasData =
    fin?.revenue?.data || fin?.arAp?.data || crm?.data || tickets?.data || projects?.data || presales?.stats?.data;

  if (!hasData) return null;

  return (
    <div style={{ margin: "0 12px 12px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-muted)" }}>
          {t("dashboard.executiveSnapshot", { defaultValue: "Executive snapshot" })}
        </span>
        <span style={{ fontSize: 10, color: "var(--op-muted)" }}>· {t("dashboard.aggregated", { defaultValue: "aggregated via BFF" })}</span>
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {fin?.revenue?.data && (
          <Stat
            label={t("dashboard.revenue", { defaultValue: "Revenue (MTD)" })}
            value={CURRENCY.format(fin.revenue.data.thisMonth)}
            sub={fin.revenue.data.growthRate !== 0 ? `${fin.revenue.data.growthRate > 0 ? "▲" : "▼"} ${Math.abs(fin.revenue.data.growthRate)}%` : undefined}
            href="/finance/receivable"
          />
        )}
        {fin?.arAp?.data && (
          <Stat
            label={t("dashboard.arAp", { defaultValue: "Current ratio" })}
            value={String(fin.arAp.data.ratio)}
            sub={`${CURRENCY.format(fin.arAp.data.currentAssets)} / ${CURRENCY.format(fin.arAp.data.currentLiabilities)}`}
            href="/finance"
          />
        )}
        {crm?.data && (
          <Stat
            label={t("dashboard.pipelineValue", { defaultValue: "Pipeline value" })}
            value={CURRENCY.format(crm.data.pipelineValue)}
            sub={`${crm.data.openCount} ${t("dashboard.openDeals", { defaultValue: "open deals" })}`}
            href="/crm/pipeline"
          />
        )}
        {tickets?.data && (
          <Stat
            label={t("dashboard.openTickets", { defaultValue: "Open tickets" })}
            value={NUM.format(tickets.data.open)}
            sub={tickets.data.critical > 0 ? `${tickets.data.critical} ${t("dashboard.critical", { defaultValue: "critical" })}` : undefined}
            href="/tickets/list"
          />
        )}
        {projects?.data && (
          <Stat
            label={t("dashboard.activeProjects", { defaultValue: "Active projects" })}
            value={NUM.format(projects.data.active)}
            sub={projects.data.overdue > 0 ? `${projects.data.overdue} ${t("dashboard.overdue", { defaultValue: "overdue" })}` : undefined}
            href="/projects"
          />
        )}
        {presales?.winRate?.data && (
          <Stat
            label={t("dashboard.presalesWinRate", { defaultValue: "Presales win rate" })}
            value={`${presales.winRate.data.rate}%`}
            sub={`${presales.winRate.data.won} ${t("dashboard.won", { defaultValue: "won" })}`}
            href="/presales"
          />
        )}
      </div>
    </div>
  );
}
