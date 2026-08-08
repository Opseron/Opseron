import React from "react";
import { useTranslation } from "react-i18next";

interface TierUpgradePromptProps {
  /** Short feature name shown in the heading, e.g. "Custom Domain" */
  feature?: string;
  onClose: () => void;
}

/**
 * Inline overlay shown when a free-tier user tries to access a paid feature.
 * Spec: Req 2 AC 11 — NOT a full-page redirect, NOT a blocking modal.
 * Renders as a centered card overlay; background app state is preserved.
 */
export function TierUpgradePrompt({ feature, onClose }: TierUpgradePromptProps) {
  const { t } = useTranslation();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tier-upgrade-title"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(3, 45, 96, 0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1200 }}
      onClick={onClose}
    >
      <div
        className="slds-card card"
        style={{
          width: 480,
          maxWidth: "92vw",
          padding: "1.5rem",
          borderRadius: 8,
          boxShadow: "0 8px 28px rgba(0,0,0,0.18)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12, marginBottom: "1rem" }}>
          <div
            style={{
              width: 40, height: 40, borderRadius: "50%", flexShrink: 0,
              background: "var(--slds-brand-light, var(--op-badge-blue-bg))",
              display: "flex", alignItems: "center", justifyContent: "center" }}
          >
            <svg
              className="slds-icon slds-icon_small"
              aria-hidden="true"
              style={{ width: 20, height: 20, fill: "var(--slds-brand, var(--op-accent))" }}
            >
              <use href="/assets/icons/utility-sprite/svg/symbols.svg#lock" />
            </svg>
          </div>
          <div style={{ flex: 1 }}>
            <h2
              id="tier-upgrade-title"
              style={{
                margin: 0,
                fontSize: "var(--slds-font-size-xx-large, 1.125rem)",
                fontWeight: 700,
                color: "var(--slds-navy, var(--op-text))" }}
            >
              {t("tier.upgrade_prompt_title", "Upgrade to Unlock")}
            </h2>
            {feature && (
              <p style={{ margin: "4px 0 0", fontSize: "var(--slds-font-size-medium, 0.8125rem)", color: "var(--slds-text-secondary, var(--op-muted))" }}>
                {t("tier.upgrade_prompt_feature", "{{feature}} is available on the paid tier.", { feature })}
              </p>
            )}
          </div>
          <button
            type="button"
            className="slds-button slds-button_icon op-btn op-btn--ghost op-btn--icon op-btn--sm"
            aria-label={t("actions.close", "Close")}
            onClick={onClose}
            style={{ flexShrink: 0 }}
          >
            <svg className="slds-icon slds-icon_x-small" aria-hidden="true" style={{ width: 16, height: 16 }}>
              <use href="/assets/icons/utility-sprite/svg/symbols.svg#close" />
            </svg>
          </button>
        </div>

        {/* Feature list */}
        <div style={{ marginBottom: "1.25rem" }}>
          <p style={{ margin: "0 0 0.75rem", fontSize: "var(--slds-font-size-medium, 0.8125rem)", color: "var(--slds-text, var(--op-brand-dk))", fontWeight: 600 }}>
            {t("tier.upgrade_features_title", "What you unlock on the paid tier:")}
          </p>
          <ul style={{ margin: 0, paddingLeft: "1.25rem", display: "flex", flexDirection: "column", gap: "0.375rem" }}>
            {[
              t("tier.upgrade_features.unlimited_users",   "Unlimited users"),
              t("tier.upgrade_features.unlimited_storage", "Unlimited storage"),
              t("tier.upgrade_features.all_modules",       "All modules — MRP, Procurement, Compliance, Commerce, Catalog, Copilot"),
              t("tier.upgrade_features.custom_domain",     "Custom domain & white-label branding"),
              t("tier.upgrade_features.full_reports",      "Full report builder & scheduled reports"),
              t("tier.upgrade_features.full_api",          "Read-write & admin API keys"),
              t("tier.upgrade_features.priority_support",  "Priority support SLA"),
            ].map((item) => (
              <li
                key={item}
                style={{ fontSize: "var(--slds-font-size-medium, 0.8125rem)", color: "var(--slds-text, var(--op-brand-dk))" }}
              >
                {item}
              </li>
            ))}
          </ul>
        </div>

        {/* Actions */}
        <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
          <button
            type="button"
            className="slds-button slds-button_neutral op-btn op-btn--ghost op-btn--sm"
            onClick={onClose}
          >
            {t("actions.cancel", "Cancel")}
          </button>
          <button
            type="button"
            className="slds-button slds-button_brand op-btn op-btn--primary op-btn--sm"
            onClick={() => {
              window.open("https://opseron.com/contact-sales", "_blank", "noopener,noreferrer");
              onClose();
            }}
          >
            {t("tier.upgrade_cta_contact_us", "Contact Sales")}
          </button>
        </div>
      </div>
    </div>
  );
}
