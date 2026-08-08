import React from "react";
import { useTranslation } from "react-i18next";

export default function NotFound() {
  const { t } = useTranslation();
  return (
    <div className="op-empty-state" style={{ minHeight: "50vh" }}>
      <div
        style={{
          width: "2.5rem",
          height: "2.5rem",
          borderRadius: "var(--radius-sm)",
          border: "1px solid var(--op-border)",
          background: "var(--op-bg-muted)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "var(--text-xs)",
          fontWeight: 700,
          color: "var(--op-text-secondary)",
          marginBottom: "var(--op-space-3)" }}
        aria-hidden
      >
        404
      </div>
      <p className="op-empty-state__title">{t("errors.pageNotFound", "Page not found")}</p>
      <p className="op-empty-state__description">{t("errors.pageNotFoundDesc", "The page you're looking for doesn't exist or has been moved.")}</p>
      <a href="/" className="op-btn op-btn--primary">
        {t("errors.goHome", "Go to Dashboard")}
      </a>
    </div>
  );
}
