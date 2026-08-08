import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { useAuth } from "@shared/contexts/AuthContext";
import { useLockScreen, emitLockScreenPrefUpdated } from "../../hooks/useLockScreen";

interface SsoConfig {
  id?: string;
  protocol: "saml" | "oidc";
  idpEntityId?: string | null;
  idpSsoUrl?: string | null;
  idpCertificate?: string | null;
  oidcClientId?: string | null;
  oidcClientSecret?: string | null;
  oidcDiscoveryUrl?: string | null;
  enforceSso: boolean;
}

function SsoConfigSection() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: ssoConfig, isLoading: ssoLoading } = useQuery<SsoConfig | null>({
    queryKey: ["sso-config"],
    queryFn: () => api.get("/api/auth/sso/configure").then(r => r.data) });

  const [protocol, setProtocol] = useState<"saml" | "oidc">("saml");
  const [idpEntityId, setIdpEntityId] = useState("");
  const [idpSsoUrl, setIdpSsoUrl] = useState("");
  const [idpCertificate, setIdpCertificate] = useState("");
  const [oidcClientId, setOidcClientId] = useState("");
  const [oidcClientSecret, setOidcClientSecret] = useState("");
  const [oidcDiscoveryUrl, setOidcDiscoveryUrl] = useState("");
  const [enforceSso, setEnforceSso] = useState(false);

  React.useEffect(() => {
    if (ssoConfig) {
      setProtocol(ssoConfig.protocol ?? "saml");
      setIdpEntityId(ssoConfig.idpEntityId ?? "");
      setIdpSsoUrl(ssoConfig.idpSsoUrl ?? "");
      setIdpCertificate(ssoConfig.idpCertificate ?? "");
      setOidcClientId(ssoConfig.oidcClientId ?? "");
      setOidcClientSecret(""); // never pre-fill secret
      setOidcDiscoveryUrl(ssoConfig.oidcDiscoveryUrl ?? "");
      setEnforceSso(ssoConfig.enforceSso ?? false);
    }
  }, [ssoConfig]);

  const saveSso = useMutation({
    mutationFn: (data: Partial<SsoConfig>) => api.post("/api/auth/sso/configure", data).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["sso-config"] }); toast.success(t("settings.securitySettings.ssoSaved", "SSO configuration saved")); },
    onError: () => toast.error(t("settings.securitySettings.ssoSaveFailed", "Failed to save SSO configuration")) });

  const deleteSso = useMutation({
    mutationFn: () => api.delete("/api/auth/sso/configure").then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sso-config"] });
      toast.success(t("settings.securitySettings.ssoRemoved", "SSO configuration removed"));
      setProtocol("saml");
      setIdpEntityId(""); setIdpSsoUrl(""); setIdpCertificate("");
      setOidcClientId(""); setOidcClientSecret(""); setOidcDiscoveryUrl("");
      setEnforceSso(false);
    },
    onError: () => toast.error(t("settings.securitySettings.ssoRemoveFailed", "Failed to remove SSO configuration")) });

  const handleSave = () => {
    const payload: Partial<SsoConfig> = { protocol, enforceSso };
    if (protocol === "saml") {
      payload.idpEntityId = idpEntityId || null;
      payload.idpSsoUrl = idpSsoUrl || null;
      payload.idpCertificate = idpCertificate || null;
    } else {
      payload.oidcClientId = oidcClientId || null;
      if (oidcClientSecret) payload.oidcClientSecret = oidcClientSecret;
      payload.oidcDiscoveryUrl = oidcDiscoveryUrl || null;
    }
    saveSso.mutate(payload);
  };

  const metadataUrl = "/api/auth/sso/metadata";

  if (ssoLoading) return <div className="op-spinner" style={{ margin: "2rem auto" }} />;

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <h3 className="op-section-card__title">{t("settings.securitySettings.sso", "Single Sign-On (SSO)")}</h3>
        {ssoConfig && (
          <span className={`op-badge ${ssoConfig.enforceSso ? "op-badge-red" : "op-badge-green"}`} style={{ marginLeft: "0.75rem" }}>
            {ssoConfig.enforceSso ? t("settings.securitySettings.ssoEnforced", "Enforced") : t("settings.securitySettings.ssoEnabled", "Enabled")}
          </span>
        )}
        {!ssoConfig && <span className="op-badge badge-neutral" style={{ marginLeft: "0.75rem" }}>{t("settings.securitySettings.ssoNotConfigured", "Not configured")}</span>}
      </div>
      <div className="op-section-card__body" style={{ display: "grid", gap: "1rem" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
          <label className="op-form-label">{t("settings.securitySettings.protocol", "Protocol")}</label>
          <div style={{ display: "flex", gap: "1rem" }}>
            <label style={{ display: "flex", alignItems: "center", gap: "0.375rem", cursor: "pointer" }}>
              <input type="radio" name="sso-protocol" value="saml" checked={protocol === "saml"} onChange={() => setProtocol("saml")} />
              SAML 2.0
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: "0.375rem", cursor: "pointer" }}>
              <input type="radio" name="sso-protocol" value="oidc" checked={protocol === "oidc"} onChange={() => setProtocol("oidc")} />
              OIDC
            </label>
          </div>
        </div>

        {protocol === "saml" && (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
              <label className="op-form-label">{t("settings.securitySettings.idpEntityId", "IdP Entity ID")}</label>
              <input className="op-input" value={idpEntityId} onChange={e => setIdpEntityId(e.target.value)} placeholder="https://idp.example.com/entity" />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
              <label className="op-form-label">{t("settings.securitySettings.idpSsoUrl", "IdP SSO URL")}</label>
              <input className="op-input" value={idpSsoUrl} onChange={e => setIdpSsoUrl(e.target.value)} placeholder="https://idp.example.com/sso" />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
              <label className="op-form-label">{t("settings.securitySettings.idpCertificate", "IdP Certificate (PEM)")}</label>
              <textarea className="op-input" rows={5} value={idpCertificate} onChange={e => setIdpCertificate(e.target.value)} placeholder="-----BEGIN CERTIFICATE-----&#10;...&#10;-----END CERTIFICATE-----" style={{ fontFamily: "monospace", fontSize: "0.75rem" }} />
              <span className="form-hint">{t("settings.securitySettings.idpCertHint", "Paste the X.509 certificate from your identity provider.")}</span>
            </div>
            <div>
              <a href={metadataUrl} target="_blank" rel="noopener noreferrer" className="op-btn op-btn--ghost op-btn--sm" style={{ textDecoration: "none" }}>
                {t("settings.securitySettings.downloadMetadata", "Download SP Metadata XML")}
              </a>
              <span className="form-hint" style={{ marginLeft: "0.75rem" }}>{t("settings.securitySettings.downloadMetadataHint", "Upload this to your IdP to register this application.")}</span>
            </div>
          </>
        )}

        {protocol === "oidc" && (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
              <label className="op-form-label">{t("settings.securitySettings.clientId", "Client ID")}</label>
              <input className="op-input" value={oidcClientId} onChange={e => setOidcClientId(e.target.value)} placeholder="your-client-id" />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
              <label className="op-form-label">{t("settings.securitySettings.clientSecret", "Client Secret")}</label>
              <input className="op-input" type="password" value={oidcClientSecret} onChange={e => setOidcClientSecret(e.target.value)} placeholder={ssoConfig?.oidcClientSecret ? "••••••••" : "Enter client secret"} />
              {ssoConfig?.oidcClientSecret && <span className="form-hint">{t("settings.securitySettings.clientSecretHint", "Leave blank to keep existing secret.")}</span>}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
              <label className="op-form-label">{t("settings.securitySettings.discoveryUrl", "Discovery URL")}</label>
              <input className="op-input" value={oidcDiscoveryUrl} onChange={e => setOidcDiscoveryUrl(e.target.value)} placeholder="https://accounts.example.com" />
              <span className="form-hint">{t("settings.securitySettings.discoveryUrlHint", "Base URL of the OIDC provider (e.g. https://accounts.google.com).")}</span>
            </div>
          </>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
          <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", cursor: "pointer" }}>
            <input type="checkbox" checked={enforceSso} onChange={e => setEnforceSso(e.target.checked)} />
            <span className="op-form-label" style={{ margin: 0 }}>{t("settings.securitySettings.enforceSso", "Enforce SSO")}</span>
          </label>
          <span className="form-hint">{t("settings.securitySettings.enforceSsoHint", "When enabled, all users must authenticate via SSO. Password login will be blocked.")}</span>
        </div>

        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button className="op-btn op-btn--primary op-btn--sm" disabled={saveSso.isPending} onClick={handleSave}>
            {saveSso.isPending ? t("actions.saving", "Saving…") : t("settings.securitySettings.saveSso", "Save SSO Configuration")}
          </button>
          {ssoConfig && (
            <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger-500)" }} disabled={deleteSso.isPending} onClick={() => deleteSso.mutate()}>
              {deleteSso.isPending ? t("settings.securitySettings.removingSso", "Removing…") : t("settings.securitySettings.removeSso", "Remove SSO")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SecuritySettings() {
  const { t } = useTranslation("settings");
  const qc = useQueryClient();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const lockScreen = useLockScreen();

  const { data: sessions = [], isLoading: sessionsLoading } = useQuery<Array<{ id: string; userAgent: string; ipAddress: string; createdAt: string; isCurrent: boolean }>>({
    queryKey: ["sessions"],
    queryFn: () => api.get("/api/auth/sessions").then(r => Array.isArray(r.data) ? r.data : r.data.sessions ?? []) });

  const { data: settings } = useQuery<{ mfaEnabled: boolean; sessionTimeoutMinutes: number; ipWhitelist: string[] }>({
    queryKey: ["security-settings"],
    queryFn: () => api.get("/api/auth/security-settings").then(r => r.data) });

  const [timeout, setTimeout_] = useState(settings?.sessionTimeoutMinutes ?? 480);
  const [ipInput, setIpInput] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [pinSet, setPinSet] = useState(false);
  const [autoLockEnabled, setAutoLockEnabled] = useState(false);
  const [autoLockMinutes, setAutoLockMinutes] = useState(15);

  React.useEffect(() => { if (settings) setTimeout_(settings.sessionTimeoutMinutes ?? 480); }, [settings]);
  React.useEffect(() => {
    void api.get("/api/users/me/preferences").then((r) => {
      const ls = r.data?.lockScreen;
      const minutes = ls?.autoLockMinutes;
      const isSet = Boolean(ls?.pinSet);
      setPinSet(isSet);
      setAutoLockEnabled(typeof minutes === "number");
      if (typeof minutes === "number") setAutoLockMinutes(minutes);
    }).catch(() => undefined);
  }, []);

  const revokeSession = useMutation({
    mutationFn: (id: string) => api.delete(`/api/auth/sessions/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["sessions"] }); toast.success(t("settings.securitySettings.revokeSuccess", "Session revoked")); },
    onError: () => toast.error(t("settings.securitySettings.revokeFailed", "Failed to revoke session")) });

  const saveSettings = useMutation({
    mutationFn: (data: { sessionTimeoutMinutes: number }) => api.patch("/api/auth/security-settings", data).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["security-settings"] }); toast.success(t("settings.securitySettings.saveSuccess", "Security settings saved")); },
    onError: () => toast.error(t("settings.securitySettings.saveFailed", "Failed to save settings")) });

  const addIp = useMutation({
    mutationFn: (ip: string) => {
      const current = settings?.ipWhitelist ?? [];
      return api.patch("/api/auth/security-settings", { ipWhitelist: [...current, ip.trim()] }).then(r => r.data);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["security-settings"] }); toast.success("IP added to allowlist"); setIpInput(""); },
    onError: () => toast.error("Failed to add IP") });

  const removeIp = useMutation({
    mutationFn: (ip: string) => {
      const current = settings?.ipWhitelist ?? [];
      return api.patch("/api/auth/security-settings", { ipWhitelist: current.filter(i => i !== ip) }).then(r => r.data);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["security-settings"] }); toast.success("IP removed from allowlist"); },
    onError: () => toast.error("Failed to remove IP") });

  const savePin = useMutation({
    mutationFn: (pin: string) => api.post("/api/auth/lock-screen/set-pin", { pin }),
    onSuccess: () => {
      setPinSet(true);
      setNewPin("");
      setConfirmPin("");
      toast.success(t("lockScreen.settings.pinSaved"));
    },
    onError: () => toast.error(t("settings.securitySettings.saveFailed", "Failed to save settings")) });

  const saveAutoLock = useMutation({
    mutationFn: (minutes: number | null) => api.patch("/api/users/me/preferences", { lockScreen: { autoLockMinutes: minutes } }),
    onSuccess: (_d, minutes) => {
      emitLockScreenPrefUpdated({ autoLockMinutes: minutes });
    },
    onError: (error) => {
      // Genuine error path: surface autoLock save failures for debugging
      // eslint-disable-next-line no-console -- error reporting hook for failed preference saves
      console.error("Failed to save autoLock setting:", error);
      toast.error(t("settings.securitySettings.saveFailed", "Failed to save settings"));
    } });

  return (
    <div style={{ display: "grid", gap: "1.25rem", maxWidth: "40rem" }}>
      <div className="op-section-card">
        <div className="op-section-card__header"><h3 className="op-section-card__title">{t("settings.securitySettings.sessionSettings", "Session Settings")}</h3></div>
        <div className="op-section-card__body" style={{ display: "grid", gap: "1rem" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
            <label className="op-form-label">{t("settings.securitySettings.sessionTimeout", "Session timeout (minutes)")}</label>
            <input className="op-input" type="number" min={15} max={10080} value={timeout}
              onChange={e => setTimeout_(+e.target.value)} style={{ maxWidth: "12rem" }} />
            <span className="form-hint">{t("settings.securitySettings.sessionTimeoutHint", "Users are logged out after this period of inactivity. Min 15, max 10080 (7 days).")}</span>
          </div>
          <div>
            <button className="op-btn op-btn--primary op-btn--sm" disabled={saveSettings.isPending} onClick={() => saveSettings.mutate({ sessionTimeoutMinutes: timeout })}>
              {saveSettings.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
            </button>
          </div>
        </div>
      </div>

      <div className="op-section-card">
        <div className="op-section-card__header"><h3 className="op-section-card__title">{t("settings.securitySettings.activeSessions", "Active Sessions")}</h3></div>
        <div className="op-section-card__body" style={{ padding: 0 }}>
          {sessionsLoading ? <div className="op-spinner" style={{ margin: "2rem auto" }} /> : (
            <table className="op-table">
              <thead><tr><th>{t("settings.securitySettings.device", "Device / Browser")}</th><th>{t("settings.securitySettings.ipAddress", "IP Address")}</th><th>{t("settings.securitySettings.started", "Started")}</th><th style={{ textAlign: "right" }}>{t("table.actions", "Actions")}</th></tr></thead>
              <tbody>
                {sessions.length === 0 && <tr><td colSpan={4} style={{ textAlign: "center", color: "var(--op-text-muted)", padding: "2rem" }}>{t("settings.securitySettings.noSessions", "No active sessions found")}</td></tr>}
                {sessions.map(s => (
                  <tr key={s.id}>
                    <td style={{ fontSize: "0.8125rem" }}>
                      {s.userAgent?.slice(0, 60) ?? "Unknown"}
                      {s.isCurrent && <span className="op-badge badge-green" style={{ marginLeft: "0.5rem", fontSize: "0.6rem" }}>{t("settings.securitySettings.current", "Current")}</span>}
                    </td>
                    <td style={{ fontSize: "0.8125rem", color: "var(--op-text-muted)" }}>{s.ipAddress ?? "—"}</td>
                    <td style={{ fontSize: "0.8125rem", color: "var(--op-text-muted)" }}>{new Date(s.createdAt).toLocaleString()}</td>
                    <td style={{ textAlign: "right" }}>
                      {!s.isCurrent && (
                        <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger-500)" }} onClick={() => revokeSession.mutate(s.id)}>{t("settings.securitySettings.revoke", "Revoke")}</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="op-section-card">
        <div className="op-section-card__header"><h3 className="op-section-card__title">{t("settings.securitySettings.ipAllowlist", "IP Allowlist")}</h3></div>
        <div className="op-section-card__body">
          <p style={{ fontSize: "0.8125rem", color: "var(--op-text-muted)", marginTop: 0 }}>
            {t("settings.securitySettings.ipAllowlistHint", "Restrict login to specific IP addresses or CIDR ranges. Leave empty to allow all IPs.")}
          </p>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <input className="op-input" value={ipInput} onChange={e => setIpInput(e.target.value)} placeholder={t("settings.securitySettings.ipPlaceholder", "e.g. 192.168.1.0/24")} style={{ maxWidth: "16rem" }} />
            <button className="op-btn op-btn--ghost op-btn--sm" disabled={addIp.isPending || !ipInput.trim()} onClick={() => { if (ipInput.trim()) addIp.mutate(ipInput.trim()); }}>{addIp.isPending ? t("actions.adding", "Adding…") : t("settings.securitySettings.add", "Add")}</button>
          </div>
          {settings?.ipWhitelist?.length ? (
            <div style={{ marginTop: "0.75rem", display: "flex", flexWrap: "wrap", gap: "0.375rem" }}>
              {settings.ipWhitelist.map((ip, i) => (
                <span key={i} className="op-badge badge-neutral" style={{ fontSize: "0.75rem", cursor: "pointer" }} onClick={() => { if (confirm(`Remove ${ip} from allowlist?`)) removeIp.mutate(ip); }}>
                  {ip} <span style={{ marginLeft: "0.25rem", opacity: 0.6 }}>×</span>
                </span>
              ))}
            </div>
          ) : (
            <p style={{ fontSize: "0.8125rem", color: "var(--op-text-muted)", marginTop: "0.75rem" }}>{t("settings.securitySettings.noIpRestrictions", "No IP restrictions configured.")}</p>
          )}
        </div>
      </div>

      {/* SSO configuration — admin only */}
      {isAdmin && <SsoConfigSection />}

      <div className="op-section-card">
        <div className="op-section-card__header"><h3 className="op-section-card__title">{t("lockScreen.settings.cardTitle")}</h3></div>
        <div className="op-section-card__body" style={{ display: "grid", gap: "0.75rem" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
            <label className="op-form-label">{t("lockScreen.settings.setPin")}</label>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <input className="op-input" type="password" maxLength={6} inputMode="numeric" value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))} />
              <input className="op-input" type="password" maxLength={6} inputMode="numeric" value={confirmPin} onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ""))} />
              <button
                className="op-btn op-btn--primary op-btn--sm"
                onClick={() => {
                  if (newPin !== confirmPin) {
                    toast.error(t("lockScreen.settings.pinMismatch"));
                    return;
                  }
                  savePin.mutate(newPin);
                }}
              >
                {t("lockScreen.settings.setPin")}
              </button>
            </div>
            <span className="form-hint">
              {t("lockScreen.settings.pinStatus")}: {pinSet ? t("lockScreen.settings.pinSetValue") : t("lockScreen.settings.pinNotSetValue")}
            </span>
          </div>

          <label style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <input
              type="checkbox"
              checked={autoLockEnabled}
              onChange={(e) => {
                const enabled = e.target.checked;
                setAutoLockEnabled(enabled);
                saveAutoLock.mutate(enabled ? autoLockMinutes : null);
              }}
            />
            <span>{t("lockScreen.settings.autoLockEnabled")}</span>
          </label>
          <div>
            <label className="op-form-label">{t("lockScreen.settings.autoLockTimeout")}</label>
            <select
              className="op-select"
              disabled={!autoLockEnabled}
              value={autoLockEnabled ? String(autoLockMinutes) : "disabled"}
              onChange={(e) => {
                const value = e.target.value;
                if (value === "disabled") {
                  setAutoLockEnabled(false);
                  saveAutoLock.mutate(null);
                  return;
                }
                const minutes = Number(value);
                setAutoLockMinutes(minutes);
                setAutoLockEnabled(true);
                saveAutoLock.mutate(minutes);
              }}
            >
              <option value="disabled">{t("lockScreen.settings.autoLockDisabled")}</option>
              {[5, 10, 15, 30, 60].map((m) => (
                <option key={m} value={m}>{t("lockScreen.settings.minutes", { count: m })}</option>
              ))}
            </select>
          </div>

          {/* Immediate Lock Button */}
          <div style={{ marginTop: "0.5rem", paddingTop: "0.75rem", borderTop: "1px solid var(--op-border)" }}>
            <button
              className="op-btn op-btn--secondary"
              onClick={() => lockScreen.lock()}
              disabled={lockScreen.isLocked}
            >
              {t("lockScreen.settings.lockNow")}
            </button>
            {lockScreen.isLocked && <span className="form-hint" style={{ marginLeft: "0.5rem" }}>{t("lockScreen.settings.alreadyLocked")}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
