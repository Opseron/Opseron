import React from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useLocation, Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "@shared/contexts/AuthContext";
import { useSelectedModules } from "@shared/hooks/useSelectedModules";
import { SETTINGS_SECTIONS } from "./settingsRegistry";
import ProfileSettings from "./ProfileSettings";
import OrganizationSettings from "./OrganizationSettings";
import TeamSettings from "./TeamSettings";
import IntegrationsSettings from "./IntegrationsSettings";
import NotificationSettings from "./NotificationSettings";
import BillingSettings from "./BillingSettings";
import SlaSettings from "./SlaSettings";
import TerritoriesSettings from "./TerritoriesSettings";
import ApprovalSettings from "./ApprovalSettings";
import DataImportSettings from "./DataImportSettings";
import SecuritySettings from "./SecuritySettings";
import AppearanceSettings from "./AppearanceSettings";
import AuditLogSettings from "./AuditLogSettings";
import PermissionsSettings from "./PermissionsSettings";
import UserProfile from "./UserProfile";
import SettingsModules from "./SettingsModules";
import SettingsFinance from "./SettingsFinance";
import SettingsHR from "./SettingsHR";
import SettingsCRM from "./SettingsCRM";
import SettingsTickets from "./SettingsTickets";
import SettingsMarketing from "./SettingsMarketing";
import SettingsCommerce from "./SettingsCommerce";
import SettingsProcurement from "./SettingsProcurement";
import SettingsService from "./SettingsService";
import AbacSettings from "./AbacSettings";
import BranchesSettings from "./BranchesSettings";

// ── Tab groups for the top nav ────────────────────────────────────────────────
const TAB_GROUPS = [
  {
    id: "personal",
    label: "personal",
    ids: ["profile", "notifications", "security", "appearance"] },
  {
    id: "organization",
    label: "organization",
    ids: ["organization", "team", "modules", "billing", "branches"] },
  {
    id: "access",
    label: "access",
    ids: ["permissions", "abac", "audit", "integrations"] },
  {
    id: "modules",
    label: "modules",
    ids: ["finance", "hr", "crm", "tickets", "marketing", "commerce", "procurement", "service"] },
  {
    id: "automation",
    label: "automation",
    ids: ["sla", "territories", "approval", "workflow", "import"] },
];

const C = {
  brand:   "var(--op-accent, var(--op-accent))",
  brandDk: "var(--op-accent-dk, var(--op-info))",
  navy:    "var(--op-brand, var(--op-text))",
  bg:      "var(--op-bg, var(--op-bg))",
  surface: "var(--op-surface, var(--op-surface))",
  border:  "var(--op-border, var(--op-border))",
  muted:   "var(--op-muted, var(--op-muted))",
  text:    "var(--op-text, var(--op-brand-dk))" };

export default function Settings() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { data: selectedModules } = useSelectedModules();

  // Filter sections by role + module
  const visibleSections = SETTINGS_SECTIONS.filter(section => {
    if (section.roles && section.roles.length > 0) {
      if (!user?.role || !section.roles.includes(user.role)) return false;
    }
    if (section.requiredModules.length > 0 && selectedModules != null) {
      if (!section.requiredModules.some(m => selectedModules.includes(m))) return false;
    }
    return true;
  });

  const visibleIds = new Set(visibleSections.map(s => s.id));

  // Active section
  const activeSection = SETTINGS_SECTIONS.find(s =>
    !s.href.startsWith("/workflows") && !s.href.startsWith("/onboarding") &&
    location.pathname.startsWith(s.href)
  );

  React.useEffect(() => {
    if (location.pathname === "/settings") {
      navigate("/settings/profile", { replace: true });
    }
  }, [location.pathname, navigate]);

  // Guard: if the user navigated directly to a section they're not authorized for,
  // redirect to /403. This enforces the section's `roles` and `requiredModules`
  // at the route level, not just in the sidebar visibility filter.
  if (activeSection && !visibleSections.some(s => s.id === activeSection.id)) {
    return <Navigate to="/403" replace />;
  }

  // Active tab group
  const activeGroupId = TAB_GROUPS.find(g => g.ids.some(id => activeSection?.id === id))?.id ?? "personal";

  // Sections in the active group that are visible
  const activeGroup = TAB_GROUPS.find(g => g.id === activeGroupId);
  const groupSections = (activeGroup?.ids ?? [])
    .map(id => visibleSections.find(s => s.id === id))
    .filter(Boolean) as typeof visibleSections;

  return (
    <div style={{ minHeight: "100%", background: C.bg, fontFamily: '"Salesforce Sans","Inter",system-ui,sans-serif' }}>

      {/* ── Page header ── */}
      <div style={{
        background: C.navy,
        padding: "clamp(12px, 3vw, 20px) clamp(12px, 4vw, 32px) 0",
        position: "relative", overflow: "hidden" }}>

        <div style={{ display: "flex", alignItems: "flex-end", gap: 32, position: "relative", flexWrap: "wrap" }}>
          <div style={{ paddingBottom: 16 }}>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: "#fff", letterSpacing: "-0.02em" }}>{t("settings.title", "Settings")}</h1>
            <p style={{ margin: "3px 0 0", fontSize: 12, color: "rgba(255,255,255,0.6)" }}>
              {t(`settings.subtitles.${activeSection?.id ?? "default"}`, activeSection?.subtitle ?? t("settings.defaultSubtitle", "Manage your account, organization, and system preferences"))}
            </p>
          </div>

          {/* ── Top-level group tabs ── */}
          <div style={{ display: "flex", alignItems: "flex-end", gap: 2, marginLeft: "auto", flexWrap: "wrap", justifyContent: "flex-end" }}>
            {TAB_GROUPS.filter(g => g.ids.some(id => visibleIds.has(id))).map(group => {
              const isActive = group.id === activeGroupId;
              // Navigate to first visible section in group on click
              const firstSection = group.ids.map(id => visibleSections.find(s => s.id === id)).find(Boolean);
              return (
                <button
                  key={group.id}
                  type="button"
                  onClick={() => firstSection && navigate(firstSection.href)}
                  style={{
                    display: "flex", alignItems: "center", gap: 6,
                    padding: "8px 16px 10px",
                    background: isActive ? C.surface : "transparent",
                    border: "none",
                    borderRadius: "8px 8px 0 0",
                    cursor: "pointer",
                    color: isActive ? C.brand : "rgba(255,255,255,0.8)",
                    fontSize: "0.8125rem",
                    fontWeight: isActive ? 700 : 500,
                    fontFamily: "inherit",
                    transition: "background 0.15s, color 0.15s",
                    whiteSpace: "nowrap" }}
                  onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = "rgba(255,255,255,0.12)"; }}
                  onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = "transparent"; }}
                >
                  {t(`settings.tabs.${group.id}`, group.label)}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Section sub-tabs (within active group) ── */}
      <div style={{
        background: C.surface,
        borderBottom: `1px solid ${C.border}`,
        padding: "0 clamp(12px, 4vw, 32px)",
        display: "flex",
        alignItems: "center",
        gap: 0,
        overflowX: "auto",
        WebkitOverflowScrolling: "touch" as React.CSSProperties["WebkitOverflowScrolling"],
        scrollbarWidth: "none" as React.CSSProperties["scrollbarWidth"] }}>
        {groupSections.map(section => {
          const isExternal = section.href.startsWith("/workflows") || section.href.startsWith("/onboarding");
          const isActive = !isExternal && activeSection?.id === section.id;
          return (
            <button
              key={section.id}
              type="button"
              onClick={() => navigate(section.href)}
              style={{
                display: "flex", alignItems: "center", gap: 5,
                padding: "10px 14px",
                background: "transparent",
                border: "none",
                borderBottom: isActive ? `2px solid ${C.brand}` : "2px solid transparent",
                cursor: "pointer",
                color: isActive ? C.brand : C.muted,
                fontSize: "0.8125rem",
                fontWeight: isActive ? 700 : 400,
                fontFamily: "inherit",
                whiteSpace: "nowrap",
                transition: "color 0.1s, border-color 0.1s",
                flexShrink: 0 }}
              onMouseEnter={e => { if (!isActive) e.currentTarget.style.color = C.text; }}
              onMouseLeave={e => { if (!isActive) e.currentTarget.style.color = C.muted; }}
            >
              {t(`settings.sections.${section.id}`, section.label)}
              {section.adminOnly && (
                <span style={{
                  fontSize: "0.55rem", fontWeight: 700, letterSpacing: "0.04em",
                  background: isActive ? "var(--op-accent-lt)" : "var(--op-bg)",
                  color: isActive ? C.brandDk : C.muted,
                  padding: "1px 5px", borderRadius: 20, textTransform: "uppercase" }}>ADMIN</span>
              )}
              {isExternal && <span style={{ fontSize: "0.6rem", opacity: 0.6 }}>↗</span>}
            </button>
          );
        })}
      </div>

      {/* ── Content area ── */}
      <div style={{ padding: "clamp(12px, 3vw, 24px) clamp(12px, 4vw, 32px) 40px", maxWidth: 1100 }}>
        <Routes>
          <Route path="profile"       element={<ProfileSettings />} />
          <Route path="notifications" element={<NotificationSettings />} />
          <Route path="organization"  element={<OrganizationSettings />} />
          <Route path="team"          element={<TeamSettings />} />
          <Route path="integrations"  element={<IntegrationsSettings />} />
          <Route path="billing"       element={<BillingSettings />} />
          <Route path="modules"       element={<SettingsModules />} />
          <Route path="sla"           element={<SlaSettings />} />
          <Route path="territories"   element={<TerritoriesSettings />} />
          <Route path="approval"      element={<ApprovalSettings />} />
          <Route path="import"        element={<DataImportSettings />} />
          <Route path="security"      element={<SecuritySettings />} />
          <Route path="appearance"    element={<AppearanceSettings />} />
          <Route path="audit"         element={<AuditLogSettings />} />
          <Route path="permissions"   element={<PermissionsSettings />} />
          <Route path="abac"          element={<AbacSettings />} />
          <Route path="branches"      element={<BranchesSettings />} />
          <Route path="finance"       element={<SettingsFinance />} />
          <Route path="hr"            element={<SettingsHR />} />
          <Route path="crm"           element={<SettingsCRM />} />
          <Route path="tickets"       element={<SettingsTickets />} />
          <Route path="marketing"     element={<SettingsMarketing />} />
          <Route path="commerce"      element={<SettingsCommerce />} />
          <Route path="procurement"   element={<SettingsProcurement />} />
          <Route path="service"       element={<SettingsService />} />
          <Route path="users/:id"     element={<UserProfile />} />
          <Route path="*" element={
            <div style={{
              background: C.surface, border: `1px solid ${C.border}`,
              borderRadius: 12, padding: "3rem 2rem",
              color: C.muted, fontSize: "0.875rem", textAlign: "center" }}>
              {t("common.comingSoon", "Coming soon")}
            </div>
          } />
        </Routes>
      </div>
    </div>
  );
}