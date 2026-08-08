import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  useTicketPortalConfig,
  useUpdateTicketPortalConfig,
  ticketsKeys,
} from "@workspace/api-client-react";

interface CustomField {
  id: string;
  label: string;
  type: "text" | "select" | "checkbox" | "textarea";
  required: boolean;
  options?: string[];
}

interface PortalSettings {
  title: string;
  subtitle: string;
  logoUrl: string;
  primaryColor: string;
  accentColor: string;
  customFields: CustomField[];
}

const DEFAULT_SETTINGS: PortalSettings = {
  title: "Support Portal",
  subtitle: "How can we help you today?",
  logoUrl: "",
  primaryColor: "var(--op-info)",
  accentColor: "var(--op-accent)",
  customFields: [],
};

function getFieldTypes(t: (k: string, def: string) => string) {
  return [
    { value: "text", label: t("tickets.portalConfig.text", "Text") },
    { value: "textarea", label: t("tickets.portalConfig.textArea", "Text Area") },
    { value: "select", label: t("tickets.portalConfig.dropdown", "Dropdown") },
    { value: "checkbox", label: t("tickets.portalConfig.checkbox", "Checkbox") },
  ];
}

export default function PortalConfig() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [settings, setSettings] = useState<PortalSettings>(DEFAULT_SETTINGS);
  const [newField, setNewField] = useState<Omit<CustomField, "id">>({
    label: "", type: "text", required: false, options: [],
  });
  const [optionsInput, setOptionsInput] = useState("");
  const [showFieldForm, setShowFieldForm] = useState(false);
  const [activeTab, setActiveTab] = useState<"branding" | "fields">("branding");

  const { data: rawConfig, isLoading } = useTicketPortalConfig();
  const data = rawConfig as PortalSettings | undefined;

  useEffect(() => {
    if (data) {
      const id = setTimeout(() => setSettings(data), 0);
      return () => clearTimeout(id);
    }
  }, [data]);

  const saveMutation = useUpdateTicketPortalConfig({
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.portalConfig() }),
  });

  function addField() {
    const field: CustomField = {
      id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      ...newField,
      options: newField.type === "select" ? optionsInput.split(",").map(s => s.trim()).filter(Boolean) : [],
    };
    setSettings(s => ({ ...s, customFields: [...s.customFields, field] }));
    setNewField({ label: "", type: "text", required: false, options: [] });
    setOptionsInput("");
    setShowFieldForm(false);
  }

  function removeField(id: string) {
    setSettings(s => ({ ...s, customFields: s.customFields.filter(f => f.id !== id) }));
  }

  const FIELD_TYPES = getFieldTypes(t);
  const TABS = [
    { key: "branding" as const, label: t("tickets.portalConfig.brandingTab", "Branding & Title") },
    { key: "fields" as const, label: t("tickets.portalConfig.fieldsTab", "Custom Fields") },
  ];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("tickets.portalConfig.title", "Customer Portal Settings")}</h1>
          <p className="op-page-subtitle">{t("tickets.portalConfig.subtitle", "Configure the appearance and fields of your customer-facing portal")}</p>
        </div>
        <div className="op-header-actions">
          <button
            className="op-btn op-btn--primary"
            onClick={() => saveMutation.mutate(settings)}
            disabled={saveMutation.isPending}
          >
            {saveMutation.isPending ? t("actions.saving", "Saving…") : t("tickets.portalConfig.saveChanges", "Save Changes")}
          </button>
        </div>
      </div>

      {saveMutation.isSuccess && (
        <div className="op-alert op-alert--success" style={{ marginBottom: "1rem" }}>
          {t("tickets.portalConfig.savedSuccessfully", "Settings saved successfully.")}
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: "flex", borderBottom: "1px solid var(--op-border)", marginBottom: "1.5rem" }}>
        {TABS.map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className="op-tab"
            style={{
              fontWeight: activeTab === tab.key ? 600 : 400,
              color: activeTab === tab.key ? "var(--op-accent)" : "var(--op-secondary)",
              borderBottom: activeTab === tab.key ? "2px solid var(--op-accent)" : "2px solid transparent",
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : (
        <>
          {activeTab === "branding" && (
            <div className="op-section-card">
              <div className="op-section-card__body" style={{ display: "flex", flexDirection: "column", gap: "1.25rem", maxWidth: "36rem" }}>
                <div>
                  <label className="op-form-field__label">{t("tickets.portalConfig.portalTitle", "Portal Title")}</label>
                  <input
                    className="op-input"
                    value={settings.title}
                    onChange={e => setSettings(s => ({ ...s, title: e.target.value }))}
                    placeholder={t("tickets.portalConfig.portalTitlePlaceholder", "Support Portal")}
                  />
                </div>

                <div>
                  <label className="op-form-field__label">{t("tickets.portalConfig.subtitleLabel", "Subtitle / Tagline")}</label>
                  <input
                    className="op-input"
                    value={settings.subtitle}
                    onChange={e => setSettings(s => ({ ...s, subtitle: e.target.value }))}
                    placeholder={t("tickets.portalConfig.subtitlePlaceholder", "How can we help you today?")}
                  />
                </div>

                <div>
                  <label className="op-form-field__label">{t("tickets.portalConfig.logoUrl", "Logo URL")}</label>
                  <input
                    className="op-input"
                    value={settings.logoUrl}
                    onChange={e => setSettings(s => ({ ...s, logoUrl: e.target.value }))}
                    placeholder={t("tickets.portalConfig.logoUrlPlaceholder", "https://example.com/logo.png")}
                  />
                  {settings.logoUrl && (
                    <img
                      src={settings.logoUrl}
                      alt="Logo preview"
                      style={{ marginTop: "0.5rem", maxHeight: "3rem", maxWidth: "12rem", objectFit: "contain" }}
                      onError={e => { (e.target as HTMLImageElement).style.display = "none"; }}
                    />
                  )}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
                  <div>
                    <label className="op-form-field__label">{t("tickets.portalConfig.primaryColor", "Primary Color")}</label>
                    <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                      <input
                        type="color"
                        value={settings.primaryColor}
                        onChange={e => setSettings(s => ({ ...s, primaryColor: e.target.value }))}
                        style={{ width: "2.5rem", height: "2.5rem", padding: 2, border: "1px solid var(--op-border)", borderRadius: 6, cursor: "pointer" }}
                      />
                      <input
                        className="op-input"
                        value={settings.primaryColor}
                        onChange={e => setSettings(s => ({ ...s, primaryColor: e.target.value }))}
                        style={{ fontFamily: "monospace" }}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="op-form-field__label">{t("tickets.portalConfig.accentColor", "Accent Color")}</label>
                    <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                      <input
                        type="color"
                        value={settings.accentColor}
                        onChange={e => setSettings(s => ({ ...s, accentColor: e.target.value }))}
                        style={{ width: "2.5rem", height: "2.5rem", padding: 2, border: "1px solid var(--op-border)", borderRadius: 6, cursor: "pointer" }}
                      />
                      <input
                        className="op-input"
                        value={settings.accentColor}
                        onChange={e => setSettings(s => ({ ...s, accentColor: e.target.value }))}
                        style={{ fontFamily: "monospace" }}
                      />
                    </div>
                  </div>
                </div>

                {/* Preview */}
                <div>
                  <label className="op-form-field__label">{t("tickets.portalConfig.preview", "Preview")}</label>
                  <div style={{
                    background: `linear-gradient(135deg, ${settings.accentColor} 0%, ${settings.primaryColor} 100%)`,
                    borderRadius: 10, padding: "1.5rem", textAlign: "center", color: "#fff",
                  }}>
                    {settings.logoUrl && (
                      <img src={settings.logoUrl} alt="Logo" style={{ maxHeight: "2rem", marginBottom: "0.5rem", objectFit: "contain" }}
                        onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
                    )}
                    <div style={{ fontWeight: 700, fontSize: "1.1rem" }}>{settings.title || "Support Portal"}</div>
                    <div style={{ opacity: 0.85, fontSize: "0.85rem", marginTop: 4 }}>{settings.subtitle}</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "fields" && (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
                <p style={{ color: "var(--op-secondary)", fontSize: "0.875rem", margin: 0 }}>
                  {t("tickets.portalConfig.addFieldsDesc", "Add custom fields to the ticket submission form in your portal.")}
                </p>
                <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowFieldForm(true)}>
                  {t("tickets.portalConfig.addField", "+ Add Field")}
                </button>
              </div>

              {showFieldForm && (
                <div className="op-section-card" style={{ marginBottom: "1rem" }}>
                  <div className="op-section-card__body" style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                    <h3 style={{ fontSize: "0.9rem", fontWeight: 600, margin: 0 }}>{t("tickets.portalConfig.newCustomField", "New Custom Field")}</h3>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
                      <div>
                        <label className="op-form-field__label">{t("tickets.portalConfig.fieldLabel", "Field Label")}</label>
                        <input
                          className="op-input"
                          value={newField.label}
                          onChange={e => setNewField(f => ({ ...f, label: e.target.value }))}
                          placeholder={t("tickets.portalConfig.fieldLabelPlaceholder", "e.g. Department, Order Number")}
                        />
                      </div>
                      <div>
                        <label className="op-form-field__label">{t("tickets.portalConfig.fieldType", "Field Type")}</label>
                        <select
                          className="op-select"
                          value={newField.type}
                          onChange={e => setNewField(f => ({ ...f, type: e.target.value as CustomField["type"] }))}
                        >
                          {FIELD_TYPES.map(ft => <option key={ft.value} value={ft.value}>{ft.label}</option>)}
                        </select>
                      </div>
                    </div>
                    {newField.type === "select" && (
                      <div>
                        <label className="op-form-field__label">{t("tickets.portalConfig.options", "Options (comma-separated)")}</label>
                        <input
                          className="op-input"
                          value={optionsInput}
                          onChange={e => setOptionsInput(e.target.value)}
                          placeholder={t("tickets.portalConfig.optionsPlaceholder", "Option 1, Option 2, Option 3")}
                        />
                      </div>
                    )}
                    <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.875rem", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={newField.required}
                        onChange={e => setNewField(f => ({ ...f, required: e.target.checked }))}
                      />
                      {t("tickets.portalConfig.requiredField", "Required field")}
                    </label>
                    <div style={{ display: "flex", gap: "0.5rem" }}>
                      <button className="op-btn op-btn--primary op-btn--sm" onClick={addField} disabled={!newField.label}>
                        {t("tickets.portalConfig.addField", "Add Field")}
                      </button>
                      <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => setShowFieldForm(false)}>
                        {t("actions.cancel", "Cancel")}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {settings.customFields.length === 0 ? (
                <div className="op-section-card">
                  <div className="op-section-card__body" style={{ textAlign: "center", padding: "2.5rem", color: "var(--op-muted)" }}>
                    {t("tickets.portalConfig.noCustomFields", "No custom fields added yet. Custom fields appear on the portal ticket submission form.")}
                  </div>
                </div>
              ) : (
                <div className="op-table-wrapper">
                  <table className="op-table">
                    <thead>
                      <tr>
                        <th>{t("common.label", "Label")}</th>
                        <th>{t("common.type", "Type")}</th>
                        <th>{t("common.required", "Required")}</th>
                        <th>{t("common.options", "Options")}</th>
                        <th>{t("common.actions", "Actions")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {settings.customFields.map(field => (
                        <tr key={field.id}>
                          <td style={{ fontWeight: 500 }}>{field.label}</td>
                          <td><span className="op-badge op-badge--gray">{field.type}</span></td>
                          <td>
                            <span className={`op-badge op-badge--${field.required ? "blue" : "gray"}`}>
                              {field.required ? t("common.required", "Required") : t("common.optional", "Optional")}
                            </span>
                          </td>
                          <td style={{ fontSize: "0.8rem", color: "var(--op-secondary)" }}>
                            {field.options?.join(", ") || "—"}
                          </td>
                          <td>
                            <button
                              className="op-btn op-btn--sm"
                              style={{ color: "var(--op-danger)", border: "1px solid var(--op-danger-bg)", background: "#fff" }}
                              onClick={() => removeField(field.id)}
                            >
                              {t("common.remove", "Remove")}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
