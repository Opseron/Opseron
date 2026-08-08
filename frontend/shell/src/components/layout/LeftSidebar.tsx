import React, { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useLocation } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { useAuth } from "@shared/contexts/AuthContext";
import { useTheme } from "@shared/contexts/ThemeContext";
import { useNavRegistry } from "../../contexts/NavRegistryContext";
import type { NavRegistryGroup } from "../../types/nav";
import { useModuleNav } from "../../contexts/ModuleNavContext";
import { useQuickActions } from "@shared/contexts/QuickActionsContext";
import { useSelectedModules } from "@shared/hooks/useSelectedModules";
import { SidebarCrudModal } from "./SidebarCrudModal";

const SIDEBAR_ICON_WIDTH = 56;
const SIDEBAR_EXPANDED_WIDTH = 240;

function NavIcon({ id, size = 16 }: { id: string; size?: number }) {
  const icons: Record<string, React.ReactNode> = {
    dashboard:   <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    users:       <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>,
    pipeline:    <><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></>,
    opportunity: <><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></>,
    forecast:    <><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></>,
    winloss:     <><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11"/></>,
    scoring:     <><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></>,
    import:      <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></>,
    document:    <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></>,
    list:        <><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></>,
    reports:     <><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></>,
    accounts:    <><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></>,
    contacts:    <><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></>,
    activities:  <><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></>,
    ai:          <><path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7h1a1 1 0 0 1 0 2h-1v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1H2a1 1 0 0 1 0-2h1a7 7 0 0 1 7-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 0 1 2-2z"/></>,
    billing:     <><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></>,
    payments:    <><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/><line x1="6" y1="15" x2="10" y2="15"/></>,
    revenue:     <><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></>,
    expenses:    <><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></>,
    budgets:     <><path d="M2 20h.01M7 20v-4"/><path d="M12 20v-8"/><path d="M17 20V8"/><path d="M22 4v16"/></>,
    bank:        <><path d="M3 21h18"/><path d="M5 21V7l8-4 8 4v14"/><path d="M9 21v-6h6v6"/></>,
    store:       <><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></>,
    copy:        <><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></>,
    campaigns:   <><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></>,
    content:     <><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></>,
    social:      <><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></>,
    analytics:   <><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></>,
    tickets:     <><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v2z"/></>,
    sla:         <><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></>,
    escalation:  <><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></>,
    knowledge:   <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></>,
    employees:   <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>,
    payroll:     <><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></>,
    leave:       <><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></>,
    recruitment: <><path d="M21 21l-6-6m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0z"/></>,
    procurement: <><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></>,
    catalog:     <><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></>,
    mrp:         <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></>,
    board:       <><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/></>,
    gantt:       <><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></>,
    resources:   <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>,
    milestones:  <><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></>,
    timelog:     <><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></>,
    vendors:     <><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></>,
    rfq:         <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></>,
    evaluations: <><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></>,
    contracts:   <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></>,
    orders:      <><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="2"/></>,
    dispatch:    <><polygon points="3 11 22 2 13 21 11 13 3 11"/></>,
    maintenance: <><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></>,
    technicians: <><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></>,
    equipment:   <><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-8 8l-6.9 6.9a2 2 0 1 1-2.8-2.8l6.9-6.9a6 6 0 0 1 8-8z"/><circle cx="12" cy="12" r="3"/></>,
    workflows:   <><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/></>,
    approvals:   <><polyline points="20 6 9 17 4 12"/></>,
    settings:    <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></>,
    developer:   <><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></>,
    compliance:  <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></>,
    config:      <><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></>,
    notifications: <><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></>,
    integrations: <><path d="M12 22v-6"/><path d="M9 3h6v5a3 3 0 0 1-3 3 3 3 0 0 1-3-3V3z"/><path d="M5 10h14a4 4 0 0 1 4 4v2a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2v-2a4 4 0 0 1 4-10z"/></>,
    scheduled:   <><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></>,
    builder:     <><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></>,
    activity:    <><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></> };

  const path = icons[id] ?? icons["list"];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {path}
    </svg>
  );
}

function Tooltip({ label, children, disabled }: { label: string; children: React.ReactNode; disabled?: boolean }) {
  const [visible, setVisible] = useState(false);
  if (disabled) return <>{children}</>;
  return (
    <div style={{ position: "relative", display: "flex" }}
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
    >
      {children}
      {visible && (
        <div role="tooltip" style={{
          position: "absolute", left: "calc(100% + 10px)", top: "50%",
          transform: "translateY(-50%)",
          background: "var(--op-brand)", color: "var(--op-text-inverse)",
          padding: "5px 10px", borderRadius: "8px",
          fontSize: "0.75rem", fontWeight: 500,
          whiteSpace: "nowrap", pointerEvents: "none", zIndex: 400,
          boxShadow: "0 4px 12px rgba(0,0,0,0.4)",
          border: "1px solid rgba(255,255,255,0.08)" }}>
          {label}
        </div>
      )}
    </div>
  );
}

function ThemeToggle() {
  const { t } = useTranslation("sidebar");
  const { theme, toggleTheme } = useTheme();
  const isNight = theme === "night-shift";
  return (
    <button
      type="button"
      aria-label={t("toggleTheme")}
      onClick={toggleTheme}
      title={isNight ? t("themeLight") : t("themeDark")}
      style={{
        width: 36, height: 36, borderRadius: "50%", border: "none",
        background: isNight ? "var(--op-gray-200)" : "var(--op-brand)",
        color: isNight ? "var(--op-gray-800)" : "var(--op-white)",
        display: "flex", alignItems: "center", justifyContent: "center",
        cursor: "pointer", margin: "0 auto",
      }}
    >
      {isNight ? (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
        </svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="5"/>
          <line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/>
          <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
          <line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>
          <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
        </svg>
      )}
    </button>
  );
}

// ── Left icon strip: Quick Actions + Plugins + Extensions ──
function IconStrip({
  fromCache, registryError, isRegistryEmpty,
  onShowQuickActionCrud, onShowPluginCrud: _onShowPluginCrud,
}: {
  fromCache: boolean; registryError: boolean; isRegistryEmpty: boolean;
  onShowQuickActionCrud: () => void; onShowPluginCrud: () => void;
}) {
  const { quickActions, plugins } = useQuickActions();
  const navigate = useNavigate();
  const { current } = useModuleNav();
  const { data: selectedModules } = useSelectedModules();
  const moduleId = current?.moduleId ?? "";
  const hasModules = selectedModules && selectedModules.length > 0;
  const developerEnabled = !hasModules || selectedModules.includes("developer");

  const moduleQuickActions = quickActions.filter((a) => a.moduleId === moduleId || a.moduleId === "");
  const modulePlugins = plugins.filter((p) => p.moduleId === moduleId || p.moduleId === "");

  return (
    <div style={{
      width: `${SIDEBAR_ICON_WIDTH}px`, flexShrink: 0,
      display: "flex", flexDirection: "column", alignItems: "center",
      overflowY: "auto", overflowX: "hidden",
      padding: "8px 0", gap: 4,
      flex: 1,
    }}>
      {fromCache && (
        <div role="alert" style={{ background: "rgba(245,158,11,0.12)", padding: "4px", fontSize: "0.5rem", color: "var(--op-warning)", textAlign: "center", width: "100%" }}>!</div>
      )}
      {isRegistryEmpty && registryError && <RetrySection />}

      {/* Active module label */}
      {moduleId && (
        <div style={{
          fontSize: "0.5rem", fontWeight: 700,
          textTransform: "uppercase", letterSpacing: "0.05em",
          color: "var(--op-accent)",
          padding: "4px 0 2px", textAlign: "center",
          width: "100%", lineHeight: 1.1,
        }}>
          {moduleId}
        </div>
      )}

      {/* Quick Actions - show all available actions for this module */}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%", gap: 2 }}>
        {moduleQuickActions.length === 0 ? (
          <div style={{ fontSize: "0.6rem", color: "var(--op-muted)", textAlign: "center", padding: "4px 0", lineHeight: 1.2 }}>
            No quick actions
          </div>
        ) : (
          moduleQuickActions.map((a) => (
            <Tooltip key={a.id} label={a.label}>
              <button type="button" onClick={() => navigate(a.route)}
                style={{ width: 36, height: 36, borderRadius: "50%", border: "none", background: "var(--op-bg)", color: "var(--op-secondary)", cursor: "pointer", margin: "1px auto" }}>
                <NavIcon id={a.icon} size={16} />
              </button>
            </Tooltip>
          ))
        )}
      </div>

      {modulePlugins.length > 0 && <div style={{ height: 1, background: "var(--op-border)", width: 28 }} />}

      {/* Plugins - show all available plugins */}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%", gap: 2 }}>
        {modulePlugins.map((p) => (
          <Tooltip key={p.id} label={p.name}>
            <button type="button"
              aria-label={p.name}
              onClick={() => window.dispatchEvent(new CustomEvent("op:plugin:launch", { detail: { pluginId: p.id } }))}
              style={{ width: 36, height: 36, borderRadius: "50%", border: "none", background: "var(--op-bg)", cursor: "pointer", margin: "1px auto", padding: 0, overflow: "hidden" }}>
              {p.iconUrl ? <img src={p.iconUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <NavIcon id="developer" size={16} />}
            </button>
          </Tooltip>
        ))}
      </div>

      {/* Bottom: Extensions + Quick actions/plugins CRUD + Help/SignOut */}
      <div style={{ 
        width: "100%", 
        display: "flex", 
        flexDirection: "column", 
        alignItems: "center", 
        gap: 4,
        marginTop: "auto",
        paddingTop: 8,
        borderTop: "1px solid var(--op-border)"
      }}>
        {/* Add Quick Action button */}
        <button
          type="button"
          onClick={onShowQuickActionCrud}
          style={{ width: 36, height: 36, borderRadius: "50%", border: "1px dashed var(--op-border)", background: "var(--op-bg)", color: "var(--op-muted)", cursor: "pointer", margin: "1px auto", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, fontWeight: 700 }}
          aria-label="Add Quick Action"
          title="Add Quick Action"
        >
          +
        </button>
        {/* Extensions / Plugin page link — only if developer module is selected */}
        {developerEnabled && (
          <button
            type="button"
            onClick={() => navigate("/developer/extensions")}
            style={{ width: 36, height: 36, borderRadius: "50%", border: "none", background: "var(--op-bg)", color: "var(--op-secondary)", cursor: "pointer", margin: "1px auto" }}
            aria-label="Extensions"
            title="Extensions"
          >
            <NavIcon id="integrations" size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

// ── Right panel: subpages (hover to expand) ──
function SubPagePanel({
  moduleNav,
  currentPath,
}: {
  moduleNav: { moduleId: string; items: Array<{ label: string; route: string }> } | null;
  currentPath: string;
}) {
  const navigate = useNavigate();
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);

  const nav = moduleNav;
  const hasItems = nav && nav.items.length > 0;
  const showPanel = (hovered || pinned) && hasItems;

  if (!hasItems) return null;

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => { if (!pinned) setHovered(false); }}
      style={{
        position: "relative",
        width: showPanel ? `${12 + SIDEBAR_EXPANDED_WIDTH}px` : "12px",
        flexShrink: 0,
      }}
    >
      {/* Trigger strip (always visible) */}
      <div
        data-testid="subpage-panel-trigger"
        style={{
          position: "absolute",
          left: 0, top: 0,
          width: 12, height: "100%",
          background: "transparent",
          borderLeft: "1px solid var(--op-border)",
          borderRight: "1px solid var(--op-border)",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 1,
        }}
        title="Sub-pages"
      >
        <div style={{
          width: 6,
          height: 6,
          borderRight: "2px solid var(--op-accent)",
          borderBottom: "2px solid var(--op-accent)",
          transform: showPanel ? "rotate(135deg)" : "rotate(-45deg)",
          opacity: 0.6,
          transition: "opacity 0.2s ease, transform 0.2s ease",
        }} />
      </div>

      {/* Panel (shown on hover / pin) */}
      <div
        style={{
          position: "absolute",
          left: "12px", top: 0,
          width: SIDEBAR_EXPANDED_WIDTH,
          background: "var(--op-white)", borderRadius: "16px",
          border: "1px solid var(--op-border)",
          boxShadow: "0 4px 24px rgba(0,0,0,0.12)",
          overflowY: "auto", padding: "8px 0",
          display: showPanel ? "block" : "none",
          zIndex: 2,
          maxHeight: "calc(100vh - 200px)",
        }}
      >
        <div style={{
          padding: "8px 12px 4px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}>
          <span style={{
            fontSize: "0.625rem",
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.1em",
            color: "var(--op-muted)",
          }}>
            {nav.moduleId.charAt(0).toUpperCase() + nav.moduleId.slice(1)}
          </span>
          {/* Pin toggle */}
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setPinned(!pinned); }}
            style={{
              width: 20, height: 20, borderRadius: "50%", border: "none",
              background: pinned ? "var(--op-accent-lt)" : "transparent",
              cursor: "pointer",
              color: pinned ? "var(--op-accent)" : "var(--op-muted)",
              display: "flex", alignItems: "center", justifyContent: "center",
              padding: 0,
            }}
            title={pinned ? "Unpin panel" : "Pin panel open"}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill={pinned ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2z"/>
            </svg>
          </button>
        </div>
        {nav.items.map((item) => {
          const active = currentPath === item.route || (item.route !== `/${nav.moduleId}` && currentPath.startsWith(item.route + "/"));
          return (
            <button key={item.route} type="button" onClick={() => navigate(item.route)}
              aria-current={active ? "page" : undefined}
              style={{
                display: "flex", alignItems: "center", gap: "0.5rem",
                width: "100%", padding: "8px 12px",
                border: "none", background: "transparent",
                color: active ? "var(--op-accent)" : "var(--op-secondary)",
                fontWeight: active ? 600 : 400,
                fontSize: "0.8125rem", textAlign: "left", cursor: "pointer",
                borderLeft: active ? "2px solid var(--op-accent)" : "2px solid transparent",
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "var(--op-bg)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
            >
              <span style={{ flex: 1 }}>{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function LeftSidebar({
  registry, currentPath, favorites: _favorites, onPinToggle: _onPinToggle,
}: {
  registry: NavRegistryGroup[]; currentPath: string;
  favorites: string[]; onPinToggle: (id: string) => void;
}) {
  const { user } = useAuth();
  const { fromCache, error: registryError } = useNavRegistry();
  const role = user?.role ?? "";
  const permissions = user?.permissions ?? [];
  const moduleRoles = user?.moduleRoles ?? {};
  const { current } = useModuleNav();
  const { addQuickAction } = useQuickActions();
  const [showQaCrud, setShowQaCrud] = useState(false);
  const [showPluginCrud, setShowPluginCrud] = useState(false);

  const visibleGroups = registry
    .map(group => ({
      ...group,
      items: group.items.filter(item => {
        if (role === "admin" || permissions.includes("*:*") || permissions.includes("admin:access")) return true;
        const moduleRoleValues = Object.values(moduleRoles ?? {});
        const hasRole = item.requiredRoles.length === 0 || item.requiredRoles.includes(role) || moduleRoleValues.some(r => item.requiredRoles.includes(r));
        const hasPerm = item.requiredPermissions.length === 0 || item.requiredPermissions.some(p => permissions.includes(p));
        return hasRole && hasPerm;
      }).sort((a, b) => a.sortOrder - b.sortOrder),
    }))
    .filter(group => group.items.length > 0);

  const isRegistryEmpty = visibleGroups.length === 0;

  return (
    <div className="left-sidebar-desktop-floating" style={{ position: "relative" }}>
      {/* Card 1: Theme toggle */}
      <div style={{
        position: "fixed", left: "12px", top: "64px",
        width: "56px", height: "56px",
        background: "var(--op-white)", borderRadius: "16px",
        border: "1px solid var(--op-border)", boxShadow: "0 4px 20px rgba(0,0,0,0.08)",
        display: "flex", alignItems: "center", justifyContent: "center",
        zIndex: 100 }}>
        <ThemeToggle />
      </div>

      {/* Main nav strip: icon strip + subpage panel */}
      <nav aria-label="Primary navigation" data-testid="left-sidebar" style={{
        position: "fixed", left: "12px", top: "128px", bottom: "12px",
        zIndex: 100, display: "flex",
      }}>
        {/* LEFT: icon strip (always visible) — Quick Actions + Plugins */}
        <div style={{
          background: "var(--op-white)", borderRadius: "16px",
          border: "1px solid var(--op-border)",
          boxShadow: "0 4px 20px rgba(0,0,0,0.08)",
          pointerEvents: "auto",
        }}>
          <IconStrip
            fromCache={fromCache} registryError={registryError}
            isRegistryEmpty={isRegistryEmpty}
            onShowQuickActionCrud={() => setShowQaCrud(true)}
            onShowPluginCrud={() => setShowPluginCrud(true)}
          />
        </div>

        {/* RIGHT: hover-expand subpage panel (overlays content) */}
        <SubPagePanel moduleNav={current} currentPath={currentPath} />
      </nav>

      {showQaCrud && (
        <SidebarCrudModal
          type="quickAction" mode="create"
          onConfirm={(data) => {
            addQuickAction({ label: data.label, icon: data.icon, route: data.route, moduleId: current?.moduleId ?? "" });
            setShowQaCrud(false);
          }}
          onClose={() => setShowQaCrud(false)}
        />
      )}
      {showPluginCrud && (
        <SidebarCrudModal
          type="plugin" mode="create"
          onConfirm={() => setShowPluginCrud(false)}
          onClose={() => setShowPluginCrud(false)}
        />
      )}
    </div>
  );
}

function RetrySection() {
  const { t: ts } = useTranslation("sidebar");
  const { t: ta } = useTranslation("actions");
  const { refetch } = useNavRegistry();
  return (
    <div style={{ padding: "1rem 0.75rem", textAlign: "center", color: "var(--op-muted)", fontSize: "0.8125rem" }}>
      <div style={{ marginBottom: "0.5rem" }}>{ts("failedToLoad")}</div>
      <button type="button" onClick={() => refetch()} style={{
        background: "var(--op-accent-lt)", color: "var(--op-accent)",
        border: "1px solid rgba(14,165,164,0.3)", borderRadius: "8px",
        padding: "0.375rem 0.75rem", fontSize: "0.75rem", cursor: "pointer", fontWeight: 600,
      }}>{ta("retry")}</button>
    </div>
  );
}

export function LeftSidebarContainer() {
  const { groups } = useNavRegistry();
  const location = useLocation();
  const queryClient = useQueryClient();

  const { data: favoritesData } = useQuery<string[]>({
    queryKey: ["nav", "favorites"],
    queryFn: async () => {
      const res = await api.get<string[]>("/api/nav/favorites");
      return res.data ?? [];
    },
    initialData: [] });

  const pinMutation = useMutation({
    mutationFn: (itemId: string) => api.post("/api/nav/favorites", { itemId }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["nav", "favorites"] }) });

  const unpinMutation = useMutation({
    mutationFn: (itemId: string) => api.delete(`/api/nav/favorites/${itemId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["nav", "favorites"] }) });

  const handlePinToggle = useCallback((itemId: string) => {
    if (favoritesData.includes(itemId)) unpinMutation.mutate(itemId);
    else pinMutation.mutate(itemId);
  }, [favoritesData, pinMutation, unpinMutation]);

  const [visible, setVisible] = useState<boolean>(() => {
    try { return localStorage.getItem("shell:sidebar:visible") !== "false"; }
    catch { return true; }
  });

  useEffect(() => {
    const onToggle = (event: Event) => {
      const detail = (event as CustomEvent<{ visible?: boolean }>).detail;
      if (typeof detail?.visible === "boolean") setVisible(detail.visible);
    };
    window.addEventListener("op:shell:sidebar-toggle", onToggle);
    return () => window.removeEventListener("op:shell:sidebar-toggle", onToggle);
  }, []);

  if (!visible) return null;

  return (
    <LeftSidebar
      registry={groups} currentPath={location.pathname}
      favorites={favoritesData} onPinToggle={handlePinToggle}
    />
  );
}

export default LeftSidebarContainer;
