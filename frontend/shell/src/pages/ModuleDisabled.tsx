import React from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "@shared/contexts/AuthContext";

const ADMIN_ROLES = ["admin", "cto", "ceo"];

/** Role → primary module route the user CAN access (safe fallback from a 403). */
const ROLE_HOMES: Record<string, string> = {
  admin: "/settings",
  cto: "/settings",
  ceo: "/settings",
  sales: "/leads",
  presales_engineer: "/presales/list",
  project_manager: "/projects/list",
  support_engineer: "/tickets/list",
  manager: "/leads",
  finance_manager: "/finance",
  hr_manager: "/hr",
  procurement_manager: "/procurement/purchase-orders",
  mrp_operator: "/mrp/work-orders",
  compliance_officer: "/compliance/dsar-requests",
  marketing_manager: "/marketing",
  developer: "/developer/api-keys",
  billing_admin: "/finance",
};

function formatModuleName(module: string): string {
  return module
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, c => c.toUpperCase());
}

export default function ModuleDisabled() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const module = searchParams.get("module");

  const isAdmin = user?.role ? ADMIN_ROLES.includes(user.role) : false;

  // Navigate to the user's own module based on their role, not the blocked one
  const userRole = user?.role ?? "";
  const fallbackRoute = ROLE_HOMES[userRole] ?? "/403";

  return (
    <div style={{
      display: "flex", alignItems: "center", justifyContent: "center",
      minHeight: "calc(100vh - 84px)",
      background: "var(--op-bg)",
      fontFamily: '"Salesforce Sans","Inter",system-ui,sans-serif',
      padding: "2rem" }}>
      <div style={{
        background: "#fff", borderRadius: 14,
        border: "1px solid var(--op-border)",
        boxShadow: "0 4px 20px rgba(0,0,0,0.08)",
        padding: "3rem 2.5rem",
        maxWidth: 480, width: "100%",
        textAlign: "center" }}>
        <div style={{
          width: 64, height: 64, borderRadius: "50%",
          background: "var(--op-warning-bg)", border: "1px solid var(--op-warning-bg)",
          display: "flex", alignItems: "center", justifyContent: "center",
          margin: "0 auto 1.5rem" }}>
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--op-warning)" strokeWidth="2">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
            <line x1="12" y1="8" x2="12" y2="12"/>
            <line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
        </div>

        <div style={{
          display: "inline-block",
          padding: "2px 10px", borderRadius: 4,
          background: "var(--op-warning-bg)", color: "var(--op-warning)",
          fontSize: 11, fontWeight: 700, letterSpacing: "0.06em",
          textTransform: "uppercase", marginBottom: "0.75rem" }}>
          403 — Module Disabled
        </div>

        <h2 style={{ fontSize: 20, fontWeight: 700, color: "var(--op-text)", margin: "0 0 0.5rem", letterSpacing: "-0.01em" }}>
          {t("errors.moduleDisabled", "This module is not enabled")}
        </h2>
        <p style={{ fontSize: 13, color: "var(--op-muted)", margin: "0 0 1.75rem", lineHeight: 1.65 }}>
          {module
            ? <>{t("errors.moduleDisabledDesc", "The")} <strong style={{ color: "var(--op-gray-700)" }}>{formatModuleName(module)}</strong> {t("errors.moduleNotInPlan", "module is not part of your current plan.")}</>
            : t("errors.moduleDisabledDesc", "This module is not part of your current plan.")
          }
          {isAdmin
            ? " " + t("errors.enableFromSettings", "Enable it from the modules settings or contact your administrator.")
            : " " + t("errors.contactAdmin", "Contact your administrator for access.")
          }
        </p>
        <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
          <button onClick={() => navigate(fallbackRoute, { replace: true })} style={{ height: 34, padding: "0 16px", borderRadius: 6, border: "1px solid var(--op-border)", background: "#fff", color: "var(--op-gray-700)", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
            ← {t("actions.goBack", "Go Back")}
          </button>
          {isAdmin && (
            <Link to="/settings/modules" style={{ display: "inline-flex", alignItems: "center", height: 34, padding: "0 16px", borderRadius: 6, border: "none", background: "var(--op-accent)", color: "#fff", fontSize: 13, fontWeight: 600, textDecoration: "none", fontFamily: "inherit" }}>
              {t("actions.manage", "Manage Modules")}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
