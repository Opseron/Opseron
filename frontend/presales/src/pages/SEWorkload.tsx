import React from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { customFetch } from "@workspace/api-client-react";

interface SEWorkloadData {
  engineers: Array<{
    seId: string;
    activeEngagements: number;
    utilization: number;
    stages: Record<string, number>;
  }>;
  total: number;
}

interface Engagement {
  id: string;
  title: string;
  customerName?: string;
  type: string;
  stage: string;
  seId?: string;
  ownerId: string;
  estimatedValue?: string;
  scheduledAt?: string;
}

interface UserProfile {
  id: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  displayName?: string;
}

const STAGE_COLOR: Record<string, string> = {
  discovery:"op-badge--blue", assessment:"op-badge--yellow", proposal:"op-badge--purple",
  demo:"op-badge--info", negotiation:"op-badge--orange", won:"op-badge--success", lost:"op-badge--danger",
};

const UTIL_COLOR = (pct: number) =>
  pct >= 80 ? "var(--op-danger)" : pct >= 60 ? "var(--op-warning)" : "var(--op-success)";

export default function SEWorkload() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const { data: _workload, isLoading: wLoading } = useQuery<SEWorkloadData>({
    queryKey: ["se-workload"],
    queryFn: () => customFetch<SEWorkloadData>("/api/presales/se-workload"),
  });

  const { data: engagements = [], isLoading: eLoading } = useQuery<Engagement[]>({
    queryKey: ["engagements"],
    queryFn: () => customFetch<Engagement[]>("/api/presales/engagements"),
  });

  const active = engagements.filter(e => !["won","lost"].includes(e.stage));

  // Collect unique SE/owner IDs
  const seIds = [...new Set(active.map(e => e.seId ?? e.ownerId))];

  // Batch-fetch user profiles
  const { data: usersRaw = [] } = useQuery<UserProfile[]>({
    queryKey: ["users-batch", seIds.join(",")],
    queryFn: () =>
      seIds.length === 0
        ? Promise.resolve([])
        : customFetch<UserProfile[] | { items?: UserProfile[]; users?: UserProfile[] }>(`/api/users?ids=${encodeURIComponent(seIds.join(","))}`).then(data =>
            Array.isArray(data) ? data : (data as { items?: UserProfile[]; users?: UserProfile[] }).items ?? (data as { items?: UserProfile[]; users?: UserProfile[] }).users ?? [],
          ),
    enabled: seIds.length > 0,
  });

  const userMap = Object.fromEntries(
    usersRaw.map((u: UserProfile) => [
      u.id,
      u.displayName ?? (`${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || u.email || u.id.slice(0, 8)),
    ]),
  );

  const displayName = (id: string) => userMap[id] ?? "Assigned engineer";

  // Group active engagements by SE
  const bySE: Record<string, Engagement[]> = {};
  for (const e of active) {
    const id = e.seId ?? e.ownerId;
    if (!bySE[id]) bySE[id] = [];
    bySE[id]!.push(e);
  }

  const isLoading = wLoading || eLoading;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("presales.seWorkload")}</h1>
          <p className="op-page-subtitle">{t("presales.seWorkloadSubtitle")}</p>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="op-stats-grid op-grid op-grid--4">
        {[
          { label:"Active Engagements", value: active.length,                                                    color:"var(--op-accent)" },
          { label:"SEs Assigned",       value: Object.keys(bySE).length,                                        color:"var(--op-warning)" },
          { label:"Avg Load / SE",      value: Object.keys(bySE).length > 0 ? (active.length / Object.keys(bySE).length).toFixed(1) : "0", color:"var(--op-chart-3)" },
          { label:"Overloaded (>4)",    value: Object.values(bySE).filter(v => v.length > 4).length,            color:"var(--op-danger)" },
        ].map(k => (
          <div key={k.label} className="op-stat-card">
            <div>
              <div className="op-stat-card__label">{k.label}</div>
              <div className="op-stat-card__value" style={{ color:k.color }}>{k.value}</div>
            </div>
          </div>
        ))}
      </div>

      {isLoading ? (
        <div style={{ display:"flex", flexDirection:"column", gap:"0.75rem" }}>
          {[1,2,3].map(i => <div key={i} className="op-skeleton" style={{ height:"8rem", borderRadius:8 }} />)}
        </div>
      ) : Object.keys(bySE).length === 0 ? (
        <div className="op-empty-state">
          <div className="op-empty-state__title">No active engagements</div>
          <div className="op-empty-state__description">All engagements are closed or no SEs assigned.</div>
        </div>
      ) : (
        <div style={{ display:"flex", flexDirection:"column", gap:"1rem" }}>
          {Object.entries(bySE).sort(([,a],[,b]) => b.length - a.length).map(([seId, items]) => {
            const utilPct = Math.min(100, Math.round((items.length / 5) * 100));
            return (
              <div key={seId} className="op-section-card">
                <div className="op-section-card__header">
                  <div style={{ display:"flex", alignItems:"center", gap:"0.75rem" }}>
                    <div style={{ width:36, height:36, borderRadius:"50%", background:"var(--op-accent-lt)", color:"var(--op-accent)", display:"flex", alignItems:"center", justifyContent:"center", fontWeight:700, fontSize:14 }}>
                      {displayName(seId).slice(0,2).toUpperCase()}
                    </div>
                    <div>
                      <div style={{ fontWeight:700, fontSize:13 }}>{displayName(seId)}</div>
                      <div style={{ fontSize:11, color:"var(--op-muted)" }}>{items.length} {t("presales.activeEngagements")}</div>
                    </div>
                  </div>
                  <div style={{ display:"flex", alignItems:"center", gap:"0.75rem" }}>
                    <div style={{ fontSize:12, fontWeight:700, color: UTIL_COLOR(utilPct) }}>{utilPct}% utilized</div>
                    <div style={{ width:120, height:6, background:"var(--op-border)", borderRadius:3, overflow:"hidden" }}>
                      <div style={{ width:`${utilPct}%`, height:"100%", background: UTIL_COLOR(utilPct), borderRadius:3, transition:"width 0.3s" }} />
                    </div>
                  </div>
                </div>
                <div className="op-section-card__body" style={{ padding:"0.75rem 1rem" }}>
                  <table className="op-table" style={{ fontSize:12 }}>
                    <thead>
                      <tr>
                        <th>Engagement</th>
                        <th>Customer</th>
                        <th>Type</th>
                        <th>Stage</th>
                        <th>Est. Value</th>
                        <th>Scheduled</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map(e => (
                        <tr key={e.id} style={{ cursor:"pointer" }} onClick={() => navigate(`/presales/engagements/${e.id}`)}>
                          <td style={{ fontWeight:600, color:"var(--op-accent)" }}>{e.title}</td>
                          <td>{e.customerName ?? "—"}</td>
                          <td><span className="op-badge op-badge--blue" style={{ fontSize:10 }}>{e.type.replace(/_/g," ")}</span></td>
                          <td><span className={`op-badge ${STAGE_COLOR[e.stage]??""}`} style={{ fontSize:10 }}>{e.stage}</span></td>
                          <td>{e.estimatedValue ? `$${Number(e.estimatedValue).toLocaleString()}` : "—"}</td>
                          <td>{e.scheduledAt ? new Date(e.scheduledAt).toLocaleDateString() : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
