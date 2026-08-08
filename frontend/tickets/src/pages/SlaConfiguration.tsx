import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import api from "@shared/lib/apiClient";

interface SlaPolicy {
  id: string;
  name: string;
  priority: string;
  lowResponseHours: number;
  mediumResponseHours: number;
  highResponseHours: number;
  criticalResponseHours: number;
  isActive: boolean;
}

export default function SlaConfiguration() {
  const { t } = useTranslation();
  const [policies, setPolicies] = useState<SlaPolicy[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    const fetch = async () => {
      try {
        const { data } = await api.get("/api/tickets/sla-policies");
        const items = Array.isArray(data) ? data : data?.items ?? data?.policies ?? [];
        setPolicies(items);
      } catch { setError(t("tickets.sla.loadError", "Failed to load SLA policies")); }
      finally { setLoading(false); }
    };
    fetch();
  }, [t]);

  const handleChange = (id: string, field: string, value: number | boolean) => {
    setPolicies(prev => prev.map(p => p.id === id ? { ...p, [field]: value } : p));
    setSuccess(false);
  };

  const handleSave = async () => {
    setSaving(true);
    setError("");
    setSuccess(false);
    try {
      await api.put("/api/tickets/sla-policies", { policies });
      setSuccess(true);
      setTimeout(() => setSuccess(false), 2500);
    } catch { setError(t("tickets.sla.saveError", "Failed to save policies")); }
    finally { setSaving(false); }
  };

  return (
    <div className="op-page" style={{ maxWidth: 900, margin: "0 auto" }}>
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("tickets.sla.configTitle", "SLA Configuration")}</h1>
          <p className="op-page-subtitle">{t("tickets.sla.configDesc", "Define response time targets for each priority level")}</p>
        </div>
        <button className="op-btn op-btn--primary" onClick={handleSave} disabled={loading || saving || policies.length === 0}>
          {saving ? t("common.saving", "Saving...") : t("common.save", "Save changes")}
        </button>
      </div>

      {error && (
        <div className="op-alert op-alert--danger" style={{ marginBottom: "1rem" }}>
          {error}
        </div>
      )}

      {success && (
        <div className="op-alert op-alert--success" style={{ marginBottom: "1rem" }}>
          {t("tickets.sla.saved", "SLA policies saved successfully")}
        </div>
      )}

      {loading ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : policies.length === 0 ? (
        <div className="op-section-card">
          <div className="card-body" style={{ textAlign: "center", padding: "3rem" }}>
            <p style={{ color: "var(--op-muted)", marginBottom: "0.5rem" }}>{t("tickets.sla.noPolicies", "No SLA policies configured yet.")}</p>
            <p style={{ fontSize: "0.8125rem", color: "var(--op-muted)" }}>
              {t("tickets.sla.defaultHint", "Default response times apply until you add policies.")}
            </p>
          </div>
        </div>
      ) : (
        <div className="op-section-card" style={{ padding: 0 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1.5fr repeat(4, 1fr) 80px", gap: 0, borderBottom: "2px solid var(--op-border)", padding: "0.75rem 1rem", fontWeight: 600, fontSize: "0.75rem", color: "var(--op-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            <div>{t("tickets.sla.policyName", "Policy Name")}</div>
            <div style={{ textAlign: "center" }}>Low</div>
            <div style={{ textAlign: "center" }}>Medium</div>
            <div style={{ textAlign: "center" }}>High</div>
            <div style={{ textAlign: "center" }}>Critical</div>
            <div style={{ textAlign: "center" }}>Active</div>
          </div>
          {policies.map((policy) => (
            <div key={policy.id} style={{
              display: "grid", gridTemplateColumns: "1.5fr repeat(4, 1fr) 80px",
              gap: 0, padding: "0.75rem 1rem",
              borderBottom: "1px solid var(--op-border)",
              alignItems: "center",
              background: policy.isActive ? "transparent" : "var(--op-bg)",
            }}>
              <div style={{ fontWeight: 500, fontSize: "0.875rem" }}>{policy.name}</div>
              {(["lowResponseHours", "mediumResponseHours", "highResponseHours", "criticalResponseHours"] as const).map(field => (
                <div key={field} style={{ display: "flex", justifyContent: "center" }}>
                  <input
                    type="number"
                    min={0}
                    max={720}
                    value={policy[field]}
                    onChange={e => handleChange(policy.id, field, parseInt(e.target.value) || 0)}
                    className="op-input"
                    style={{ width: "4rem", textAlign: "center" }}
                  />
                </div>
              ))}
              <div style={{ display: "flex", justifyContent: "center" }}>
                <label style={{ display: "flex", alignItems: "center", cursor: "pointer", gap: "0.375rem" }}>
                  <input
                    type="checkbox"
                    checked={policy.isActive}
                    onChange={e => handleChange(policy.id, "isActive", e.target.checked)}
                    style={{ width: 16, height: 16, borderRadius: 4, cursor: "pointer" }}
                  />
                </label>
              </div>
            </div>
          ))}
          <div style={{ padding: "0.75rem 1rem", fontSize: "0.75rem", color: "var(--op-muted)" }}>
            {t("tickets.sla.hoursUnit", "All values in hours. Enter 0 for no SLA on that priority.")}
          </div>
        </div>
      )}
    </div>
  );
}
