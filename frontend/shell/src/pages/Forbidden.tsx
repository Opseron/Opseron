import React from "react";
import { useAuth, getHomeSubdomain } from "@shared/contexts/AuthContext";
import { redirectToSubdomain } from "@shared/lib/domain";
import { useTranslation } from "react-i18next";

export default function Forbidden() {
  const { t } = useTranslation();
  const { user } = useAuth();

  const handleGoBack = () => {
    if (!user) return;
    const homeSubdomain = getHomeSubdomain(user.role);
    if (homeSubdomain !== "app") {
      redirectToSubdomain(homeSubdomain, "/");
    } else {
      redirectToSubdomain("app", "/");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "60vh", gap: "1rem", textAlign: "center" }}>
      <h1 style={{ fontSize: "4rem", fontWeight: 700, margin: 0 }}>403</h1>
      <p style={{ fontSize: "1.25rem", color: "var(--muted-foreground, var(--op-muted))" }}>
        {t("errors.forbidden", "You don't have permission to access this page.")}
      </p>
      <button onClick={handleGoBack} style={{ background: "none", border: "none", color: "var(--primary, var(--op-info))", textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", fontSize: "inherit" }}>
        {t("errors.goBack", "Go back")}
      </button>
    </div>
  );
}
