import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useResolvedAvatar } from "@shared/hooks/useResolvedAvatar";

interface PersonNode {
  userId: string;
  name: string;
  role: string;
  department: string;
  jobTitle?: string;
  avatarUrl?: string | null;
  isActive: boolean;
}
interface OrgChartData { users?: PersonNode[] }

const DEPT_ORDER = ["management","sales","presales","project_management","finance","operations","support","hr"];

const ROLE_LABELS: Record<string, string> = {
  admin:"Admin", manager:"Manager", sales:"Sales",
  presales_engineer:"Presales Eng.", project_manager:"PM",
  support_engineer:"Support Eng.", finance_manager:"Finance Mgr",
  hr_manager:"HR Mgr", procurement_manager:"Procurement Mgr",
  mrp_operator:"MRP Operator", compliance_officer:"Compliance",
  marketing_manager:"Marketing Mgr", developer:"Developer",
  billing_admin:"Billing Admin", viewer:"Viewer" };

const DEPT_META: Record<string, { bg: string; border: string; text: string; dot: string }> = {
  management:         { bg:"var(--op-accent-lt)", border:"var(--op-accent-lt)", text:"var(--op-chart-1)", dot:"var(--op-chart-1)" },
  sales:              { bg:"var(--op-success-bg)", border:"var(--op-success-bg)", text:"var(--op-badge-green)", dot:"var(--op-success)" },
  presales:           { bg:"var(--op-warning-bg)", border:"var(--op-warning-bg)", text:"var(--op-warning)", dot:"var(--op-warning)" },
  project_management: { bg:"var(--op-warning-bg)", border:"var(--op-warning-bg)", text:"var(--op-chart-2)", dot:"var(--op-chart-2)" },
  finance:            { bg:"var(--op-success-bg)", border:"var(--op-success-bg)", text:"var(--op-badge-green)", dot:"var(--op-success)" },
  operations:         { bg:"var(--op-accent-lt)", border:"var(--op-accent-lt)", text:"var(--op-badge-purple)", dot:"var(--op-chart-3)" },
  support:            { bg:"var(--op-danger-bg)", border:"var(--op-danger-bg)", text:"var(--op-chart-6)", dot:"var(--op-badge-red)" },
  hr:                 { bg:"var(--op-accent-lt)", border:"var(--op-accent-lt)", text:"var(--op-badge-purple)", dot:"var(--op-chart-3)" } };

function Avatar({ name, url, size = 32 }: { name: string; url?: string | null; size?: number }) {
  const initials = name.split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase();
  const resolved = useResolvedAvatar(url);
  if (resolved) return <img src={resolved} alt={name} style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", flexShrink: 0, border: "2px solid var(--op-gray-200)" }} />;
  return (
    <div style={{
      width: size, height: size, borderRadius: "50%", flexShrink: 0,
      background: "var(--op-accent-lt)", border: "2px solid var(--op-accent-lt)",
      display: "flex", alignItems: "center", justifyContent: "center",
      fontSize: size * 0.33, fontWeight: 700, color: "var(--op-chart-1)" }}>{initials}</div>
  );
}

function PersonRow({ person }: { person: PersonNode }) {
  const { t } = useTranslation("widgets");
  const roleLabel = ROLE_LABELS[person.role] ?? person.role.replace(/_/g, " ");
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 10,
      padding: "7px 10px", borderRadius: 10,
      background: "#fff", border: "1px solid var(--op-gray-100)",
      transition: "all 0.12s" }}
      onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.background = "var(--op-gray-100)"; (e.currentTarget as HTMLDivElement).style.borderColor = "var(--op-gray-200)"; }}
      onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.background = "#fff"; (e.currentTarget as HTMLDivElement).style.borderColor = "var(--op-gray-100)"; }}
    >
      <Avatar name={person.name} url={person.avatarUrl} size={30} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: "var(--op-gray-900)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {person.name}
        </div>
        <div style={{ fontSize: 10, color: "var(--op-gray-400)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {person.jobTitle ?? roleLabel}
        </div>
      </div>
      {!person.isActive && (
        <span style={{ fontSize: 9, fontWeight: 600, color: "var(--op-gray-400)", background: "var(--op-gray-100)", padding: "1px 6px", borderRadius: 999 }}>
          {t("inactive", "Inactive")}
        </span>
      )}
    </div>
  );
}

function DeptGroup({ dept, people }: { dept: string; people: PersonNode[] }) {
  const { t } = useTranslation("widgets");
  const [open, setOpen] = useState(true);
  const meta = DEPT_META[dept] ?? { bg: "var(--op-gray-50)", border: "var(--op-gray-200)", text: "var(--op-gray-700)", dot: "var(--op-gray-500)" };
  // Translate known department keys, fall back to humanised dept string
  const deptLabel = t(`orgChart.departments.${dept}`, dept.replace(/_/g, " "));

  return (
    <div style={{ marginBottom: 6 }}>
      <button onClick={() => setOpen(o => !o)} style={{
        width: "100%", display: "flex", alignItems: "center", gap: 8,
        padding: "6px 10px", borderRadius: 8,
        background: meta.bg, border: `1px solid ${meta.border}`,
        cursor: "pointer", textAlign: "left", transition: "opacity 0.1s" }}>
        <span style={{ width: 7, height: 7, borderRadius: "50%", background: meta.dot, flexShrink: 0 }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: meta.text, textTransform: "uppercase", letterSpacing: "0.05em", flex: 1 }}>
          {deptLabel}
        </span>
        <span style={{ fontSize: 10, fontWeight: 600, color: meta.text, background: meta.border, padding: "1px 7px", borderRadius: 999 }}>
          {people.length}
        </span>
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.2s", flexShrink: 0 }}>
          <path d="M2 3.5L5 6.5L8 3.5" stroke={meta.text} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>
      {open && (
        <div style={{ marginTop: 4, display: "flex", flexDirection: "column", gap: 3, paddingLeft: 8, borderLeft: `2px solid ${meta.border}`, marginLeft: 10 }}>
          {people.map(p => <PersonRow key={p.userId} person={p} />)}
        </div>
      )}
    </div>
  );
}

export function OrgChartRenderer({ data, isLoading, error }: { data: unknown; isLoading: boolean; error: Error | null }) {
  const { t } = useTranslation("widgets");
  const d = data as OrgChartData | null;

  const grouped = useMemo(() => {
    const users = d?.users ?? [];
    const map = new Map<string, PersonNode[]>();
    users.forEach(u => {
      const dept = u.department || "unassigned";
      if (!map.has(dept)) map.set(dept, []);
      map.get(dept)!.push(u);
    });
    const sorted = new Map<string, PersonNode[]>();
    DEPT_ORDER.forEach(k => { if (map.has(k)) sorted.set(k, map.get(k)!); });
    map.forEach((v, k) => { if (!sorted.has(k)) sorted.set(k, v); });
    return sorted;
  }, [d]);

  if (isLoading) return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {[1,2,3].map(i => <div key={i} style={{ height: 34, borderRadius: 10, background: "var(--op-gray-100)" }} />)}
    </div>
  );

  if (error) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--op-danger)", fontSize: 12 }}>
      {t("failedToLoad", "Failed to load")}
    </div>
  );

  if (!grouped.size) return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", gap: 8, color: "var(--op-gray-400)" }}>
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="9" y="2" width="6" height="4" rx="1"/><rect x="2" y="16" width="6" height="4" rx="1"/>
        <rect x="16" y="16" width="6" height="4" rx="1"/><path d="M12 6v4M5 16v-3h14v3"/>
      </svg>
      <span style={{ fontSize: 12 }}>{t("noTeamMembers", "No team members yet")}</span>
    </div>
  );

  return (
    <div style={{ height: "100%", overflowY: "auto", paddingRight: 2 }}>
      {[...grouped.entries()].map(([dept, people]) => (
        <DeptGroup key={dept} dept={dept} people={people} />
      ))}
    </div>
  );
}
