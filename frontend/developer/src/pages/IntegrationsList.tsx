import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { useAuth } from "@shared/contexts/AuthContext";
import { IntegrationIcon } from "@shared/ui-kit/patterns/IntegrationIcon";

// ─── Types ────────────────────────────────────────────────────────────────

type ConnectorType =
  | "microsoft_365"
  | "outlook"
  | "teams"
  | "salesforce"
  | "slack"
  | "stripe"
  | "xero"
  | "custom_rest"
  | "discord"
  | "telegram"
  | "whatsapp"
  | "gmail";

interface Connector {
  id: string;
  connectorType: ConnectorType;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface Field {
  key: string;
  label: string;
  type?: string;
  placeholder?: string;
  hint?: string;
}

interface ConnectorDef {
  type: ConnectorType;
  label: string;
  description: string;
  accentColor: string;
  category: string;
  fields: Field[];
}

// ─── Connector catalogue ──────────────────────────────────────────────────────

const CONNECTORS: ConnectorDef[] = [
  {
    type: "microsoft_365",
    label: "Azure Active Directory",
    description: "Sync users, groups, and organisation structure from Azure AD into your workspace.",
    accentColor: "var(--op-integration-microsoft)",
    category: "Microsoft",
    fields: [
      { key: "tenantId",     label: "Tenant ID",       placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" },
      { key: "clientId",     label: "App (Client) ID", placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" },
      { key: "clientSecret", label: "Client Secret",   type: "password", placeholder: "App secret value",
        hint: "Azure Portal → App Registrations → Certificates & Secrets. Required permissions: User.Read.All, Group.Read.All, Team.ReadBasic.All" },
    ],
  },
  {
    type: "outlook",
    label: "Microsoft Outlook",
    description: "Read and send emails linked to projects, tasks, and leads. Inbound and outbound mail sync.",
    accentColor: "var(--op-integration-outlook)",
    category: "Microsoft",
    fields: [
      { key: "tenantId",     label: "Tenant ID",       placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" },
      { key: "clientId",     label: "App (Client) ID", placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" },
      { key: "clientSecret", label: "Client Secret",   type: "password",
        hint: "Required permissions: Mail.Read, Mail.Send (Application)" },
    ],
  },
  {
    type: "teams",
    label: "Microsoft Teams",
    description: "List teams, channels, and members. Post notifications directly into Teams channels.",
    accentColor: "var(--op-integration-teams)",
    category: "Microsoft",
    fields: [
      { key: "tenantId",     label: "Tenant ID",       placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" },
      { key: "clientId",     label: "App (Client) ID", placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" },
      { key: "clientSecret", label: "Client Secret",   type: "password",
        hint: "Required permissions: Team.ReadBasic.All, Channel.ReadBasic.All, ChannelMessage.Send" },
    ],
  },
  {
    type: "salesforce",
    label: "Salesforce",
    description: "Pull accounts, contacts, opportunities, cases, and tasks from your Salesforce org.",
    accentColor: "var(--op-integration-salesforce)",
    category: "CRM",
    fields: [
      { key: "instanceUrl",   label: "Instance URL",    placeholder: "https://yourorg.my.salesforce.com" },
      { key: "clientId",      label: "Consumer Key",    placeholder: "Connected App consumer key" },
      { key: "clientSecret",  label: "Consumer Secret", type: "password" },
      { key: "username",      label: "Username",        placeholder: "user@yourorg.com" },
      { key: "password",      label: "Password",        type: "password" },
      { key: "securityToken", label: "Security Token",  type: "password",
        hint: "Salesforce → Settings → Reset My Security Token" },
    ],
  },
  {
    type: "slack",
    label: "Slack",
    description: "Post notifications and receive messages from Slack channels.",
    accentColor: "var(--op-integration-slack)",
    category: "Messaging",
    fields: [
      { key: "botToken",      label: "Bot Token",      type: "password", placeholder: "xoxb-..." },
      { key: "signingSecret", label: "Signing Secret", type: "password" },
    ],
  },
  {
    type: "stripe",
    label: "Stripe",
    description: "Sync invoices, payments, and subscription data.",
    accentColor: "var(--op-integration-stripe)",
    category: "Finance",
    fields: [
      { key: "secretKey", label: "Secret Key", type: "password", placeholder: "sk_live_..." },
    ],
  },
    {
      type: "xero",
      label: "Xero",
      description: "Sync accounting data, invoices, and contacts.",
      accentColor: "var(--op-integration-xero)",
      category: "Finance",
      fields: [
        { key: "clientId",     label: "Client ID",     placeholder: "Xero app client ID" },
        { key: "clientSecret", label: "Client Secret", type: "password" },
        { key: "tenantId",     label: "Tenant ID",     placeholder: "Xero organisation tenant ID" },
      ],
    },
    {
      type: "discord",
      label: "Discord",
      description: "Discord bot with channel management, role assignment, and org-scoped notifications.",
      accentColor: "var(--op-integration-discord)",
      category: "Messaging",
      fields: [
        { key: "botToken", label: "Bot Token", type: "password", placeholder: "Discord bot token",
          hint: "Discord Developer Portal → Application → Bot → Reset Token" },
        { key: "guildId", label: "Server (Guild) ID", placeholder: "Discord server ID",
          hint: "Right-click server → Copy ID (requires Developer Mode)" },
      ],
    },
    {
      type: "telegram",
      label: "Telegram",
      description: "Telegram bot for OTP authentication, notifications, and alerts.",
      accentColor: "var(--op-integration-telegram)",
      category: "Messaging",
      fields: [
        { key: "botToken", label: "Bot Token", type: "password", placeholder: "123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11",
          hint: "Talk to @BotFather on Telegram to create a bot and get its token" },
      ],
    },
    {
      type: "whatsapp",
      label: "WhatsApp",
      description: "WhatsApp Cloud API for OTP authentication and customer notifications.",
      accentColor: "var(--op-integration-whatsapp)",
      category: "Messaging",
      fields: [
        { key: "phoneNumberId", label: "Phone Number ID", placeholder: "WhatsApp Business phone number ID",
          hint: "Meta Business Suite → WhatsApp → API Setup → Phone Number ID" },
        { key: "accessToken", label: "Access Token", type: "password", placeholder: "EAAT...",
          hint: "Meta Business Suite → WhatsApp → API Setup → Temporary/ Permanent Access Token" },
      ],
    },
    {
      type: "gmail",
      label: "Gmail",
      description: "Read and send emails, sync messages with records, and send OTP via SMTP.",
      accentColor: "var(--op-integration-gmail)",
      category: "Microsoft",
      fields: [
        { key: "accessToken", label: "OAuth 2.0 Access Token", type: "password", placeholder: "ya29...",
          hint: "Google Cloud Console → APIs & Services → Credentials → OAuth 2.0" },
        { key: "refreshToken", label: "Refresh Token", type: "password", placeholder: "1//0g..." },
        { key: "clientId", label: "Client ID", placeholder: "xxxxxxxx.apps.googleusercontent.com" },
        { key: "clientSecret", label: "Client Secret", type: "password" },
      ],
    },
  ];

  const CATEGORIES = ["Microsoft", "CRM", "Messaging", "Finance"];

// ─── Component ────────────────────────────────────────────────────────────────

export default function IntegrationsList() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const qc = useQueryClient();
  const tenantId = (user as { tenantId?: string })?.tenantId ?? "";

  const [configuring, setConfiguring] = useState<ConnectorDef | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState<string | null>(null); // connectorId being tested

  const { data: connectors = [], isLoading } = useQuery<Connector[]>({
    queryKey: ["integrations", "connectors", tenantId],
    queryFn: () =>
      api.get("/api/integrations/connectors", { headers: { "x-tenant-id": tenantId } }).then(r => r.data),
    enabled: !!tenantId,
  });

  const createConnector = useMutation({
    mutationFn: (payload: { connectorType: ConnectorType; name: string; credentials: Record<string, string> }) =>
      api.post("/api/integrations/connectors", payload, { headers: { "x-tenant-id": tenantId } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["integrations", "connectors", tenantId] });
      setConfiguring(null);
      setForm({});
    },
  });

  const deleteConnector = useMutation({
    mutationFn: (id: string) =>
      api.delete(`/api/integrations/connectors/${id}`, { headers: { "x-tenant-id": tenantId } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["integrations", "connectors", tenantId] }),
  });

  const syncConnector = useMutation({
    mutationFn: (id: string) =>
      api.post(`/api/integrations/connectors/${id}/sync`, {}, { headers: { "x-tenant-id": tenantId } }),
    onSuccess: () => {
      setTestResult({ ok: true, message: "Sync triggered successfully" });
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: string } } };
      setTestResult({ ok: false, message: e.response?.data?.error ?? "Sync failed" });
    },
  });

  async function testConnection(connectorId: string, type: ConnectorType) {
    setTesting(connectorId);
    setTestResult(null);
    try {
      // outlook and teams share the microsoft365 backend endpoint (same Graph API)
      const endpointMap: Partial<Record<ConnectorType, string>> = {
        microsoft_365: "microsoft365",
        outlook: "microsoft365",
        teams: "microsoft365",
        salesforce: "salesforce",
        discord: "discord",
        telegram: "telegram",
        whatsapp: "whatsapp",
        gmail: "gmail",
      };
      const endpoint = endpointMap[type];
      if (!endpoint) {
        setTestResult({ ok: true, message: "Test not available for this connector type." });
        return;
      }
      const res = await api.post(
        `/api/integrations/${endpoint}/${connectorId}/test`,
        {},
        { headers: { "x-tenant-id": tenantId } },
      );
      setTestResult({ ok: true, message: res.data?.organization ?? res.data?.instanceUrl ?? "Connected successfully" });
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } };
      setTestResult({ ok: false, message: e.response?.data?.error ?? "Connection failed" });
    } finally {
      setTesting(null);
    }
  }

  function getConnected(type: ConnectorType) {
    return connectors.find(c => c.connectorType === type);
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!configuring) return;
    createConnector.mutate({
      connectorType: configuring.type,
      name: `${configuring.label} Integration`,
      credentials: form,
    });
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("developer.integrations")}</h1>
          <p className="op-page-subtitle">Connect your workspace to external services</p>
        </div>
      </div>

      {isLoading && <div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}

      {testResult && (
        <div
          className={`op-alert ${testResult.ok ? "op-alert--success" : "op-alert--danger"}`}
          style={{ marginBottom: "var(--op-space-4)", display: "flex", alignItems: "center" }}
        >
          <span>{testResult.ok ? "Connection successful — " : "Connection failed — "}{testResult.message}</span>
          <button className="op-btn op-btn--ghost op-btn--sm" style={{ marginLeft: "auto" }} onClick={() => setTestResult(null)}>
            Dismiss
          </button>
        </div>
      )}

      {CATEGORIES.map(cat => {
        const defs = CONNECTORS.filter(c => c.category === cat);
        return (
          <div key={cat} style={{ marginBottom: "var(--op-space-7)" }}>
            <div className="op-section-card__header">
              <h2 className="op-section-card__title">{cat}</h2>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
                gap: "var(--op-space-4)",
              }}
            >
              {defs.map(def => {
                const connected = getConnected(def.type);
                return (
                  <IntegrationCard
                    key={def.type}
                    def={def}
                    connected={!!connected}
                        testing={testing === connected?.id}
                    syncing={syncConnector.isPending && syncConnector.variables === connected?.id}
                    onConnect={() => { setConfiguring(def); setForm({}); setTestResult(null); }}
                    onTest={() => connected && testConnection(connected.id, def.type)}
                    onSync={() => connected && syncConnector.mutate(connected.id)}
                    onDisconnect={() => connected && deleteConnector.mutate(connected.id)}
                  />
                );
              })}
            </div>
          </div>
        );
      })}

      {/* Config modal */}
      {configuring && (
        <div
          style={{
            position: "fixed", inset: 0,
            background: "rgba(0,0,0,0.55)",
            zIndex: 1000,
            display: "flex", alignItems: "center", justifyContent: "center",
            padding: "var(--op-space-4)",
          }}
          onClick={e => { if (e.target === e.currentTarget) setConfiguring(null); }}
        >
          <div
            className="op-section-card"
            style={{ width: "100%", maxWidth: "500px", padding: "var(--op-space-5)", maxHeight: "90vh", overflowY: "auto" }}
          >
            {/* Modal header */}
            <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-3)", marginBottom: "var(--op-space-5)" }}>
              <div
                style={{
                  width: 52, height: 52, borderRadius: 10,
                  background: `${configuring.accentColor}12`,
                  border: `1px solid ${configuring.accentColor}30`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <IntegrationIcon provider={configuring.type} size={36} />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: "1rem" }}>Connect {configuring.label}</div>
                <div style={{ fontSize: "0.8125rem", color: "var(--op-muted)", marginTop: 2 }}>
                  Credentials are encrypted with AES-256-GCM before storage
                </div>
              </div>
              <button
                className="op-btn op-btn--ghost op-btn--sm"
                style={{ marginLeft: "auto", flexShrink: 0 }}
                onClick={() => setConfiguring(null)}
              >
                {t("actions.close", "Close")}
              </button>
            </div>

            <form onSubmit={handleSave}>
              {configuring.fields.map(field => (
                <div key={field.key} className="op-form-group" style={{ marginBottom: "var(--op-space-3)" }}>
                  <label className="op-form-label">{field.label}</label>
                  <input
                    className="op-input"
                    type={field.type ?? "text"}
                    placeholder={field.placeholder}
                    value={form[field.key] ?? ""}
                    onChange={e => setForm(f => ({ ...f, [field.key]: e.target.value }))}
                    required
                    autoComplete="off"
                  />
                  {field.hint && (
                    <p style={{ fontSize: "0.75rem", color: "var(--op-muted)", marginTop: "var(--op-space-1)", lineHeight: 1.4 }}>
                      {field.hint}
                    </p>
                  )}
                </div>
              ))}

              {createConnector.isError && (
                <div className="op-alert op-alert--danger" style={{ marginBottom: "var(--op-space-3)" }}>
                  Failed to save. Check your credentials and try again.
                </div>
              )}

              <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
                <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createConnector.isPending}>
                  {createConnector.isPending ? "Saving…" : "Save & Connect"}
                </button>
                <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setConfiguring(null)}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Card component ───────────────────────────────────────────────────────────

interface CardProps {
  def: ConnectorDef;
  connected: boolean;
  testing: boolean;
  syncing: boolean;
  onConnect: () => void;
  onTest: () => void;
  onSync: () => void;
  onDisconnect: () => void;
}

function IntegrationCard({ def, connected, testing, syncing, onConnect, onTest, onSync, onDisconnect }: CardProps) {
  return (
    <div
      className="op-section-card"
      style={{
        padding: "var(--op-space-4)",
        display: "flex",
        flexDirection: "column",
        gap: "var(--op-space-3)",
        borderTop: connected ? `3px solid ${def.accentColor}` : "3px solid transparent",
        transition: "border-color 0.15s",
      }}
    >
      {/* Logo + title row */}
      <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-3)" }}>
        <div
          style={{
            width: 48, height: 48, borderRadius: 10,
            background: `${def.accentColor}10`,
            border: `1px solid ${def.accentColor}25`,
            display: "flex", alignItems: "center", justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <IntegrationIcon provider={def.type} size={32} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", flexWrap: "wrap" }}>
            <span style={{ fontWeight: 600, fontSize: "0.9375rem" }}>{def.label}</span>
            {connected && (
              <span
                style={{
                  fontSize: "0.6875rem", fontWeight: 600,
                  padding: "2px 7px", borderRadius: 99,
                  background: "var(--op-accent-lt)", color: "var(--op-success)",
                  border: "1px solid var(--op-success-bg)",
                }}
              >
                Connected
              </span>
            )}
          </div>
          <p style={{ fontSize: "0.8125rem", color: "var(--op-muted)", margin: "3px 0 0", lineHeight: 1.45 }}>
            {def.description}
          </p>
        </div>
      </div>

      {/* Actions */}
      <div style={{ display: "flex", gap: "var(--op-space-2)", marginTop: "auto" }}>
        {connected ? (
          <>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={onSync} disabled={syncing}>
              {syncing ? "Syncing…" : "Sync now"}
            </button>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={onTest} disabled={testing}>
              {testing ? "Testing…" : "Test"}
            </button>
            <button
              className="op-btn op-btn--ghost op-btn--sm"
              style={{ color: "var(--op-danger)", marginLeft: "auto" }}
              onClick={onDisconnect}
            >
              Disconnect
            </button>
          </>
        ) : (
          <button
            className="op-btn op-btn--sm"
            style={{
              background: def.accentColor, color: "#fff",
              border: "none", cursor: "pointer",
            }}
            onClick={onConnect}
          >
            Connect
          </button>
        )}
      </div>
    </div>
  );
}
