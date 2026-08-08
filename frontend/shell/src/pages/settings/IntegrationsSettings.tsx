import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";

interface DeliveryLog {
  id: string;
  eventType: string;
  responseStatus: number | null;
  success: boolean;
  attemptNumber: number;
  deliveredAt: string;
}

interface IntegrationCard {
  id: string;
  name: string;
  description: string;
  category: string;
  envKey: string;
  docsUrl?: string;
}

const INTEGRATIONS: IntegrationCard[] = [
  {
    id: "brevo",
    name: "Brevo (Email)",
    description: "Send transactional emails for password resets, invitations, quotes, and SLA alerts.",
    category: "Email",
    envKey: "BREVO_API_KEY",
    docsUrl: "https://developers.brevo.com" },
  {
    id: "smtp",
    name: "Custom SMTP",
    description: "Use your own SMTP server for sending emails.",
    category: "Email",
    envKey: "SMTP_HOST" },
  {
    id: "object-storage",
    name: "Object storage (S3-compatible)",
    description:
      "Store file attachments for tickets, presales, and projects. Neon hosts your Postgres data; file blobs belong in object storage (e.g. AWS S3, Cloudflare R2, or MinIO). Configure a bucket and credentials in your deployment environment.",
    category: "Storage",
    envKey: "S3_BUCKET" },
  {
    id: "webhook",
    name: "Outbound webhooks",
    description: "Send events to external systems when records are created or updated.",
    category: "Automation",
    envKey: "WEBHOOK_SECRET" },
];

export default function IntegrationsSettings() {
  const { t } = useTranslation();
  const [apiKeyInputs, setApiKeyInputs] = useState<Record<string, string>>({});
  const [visibleKeys, setVisibleKeys] = useState<Record<string, boolean>>({});

  const testEmail = useMutation({
    mutationFn: (email: string) =>
      api.post("/api/notifications/send-email", {
        to: email,
        subject: "Opseron Email Test",
        textBody: "If you received this, email integration is working correctly.",
        templateId: "generic" }),
    onSuccess: () => toast.success(t("settings.integrations.testEmailQueued", "Test email queued (check your inbox)")),
    onError: () => toast.error(t("settings.integrations.testEmailFailed", "Failed to queue test email — check Brevo/SMTP configuration")) });

  const [testEmail_, setTestEmail_] = useState("");

  const { data: deliveryLogs = [], isLoading: logsLoading } = useQuery<DeliveryLog[]>({
    queryKey: ["integration-delivery-logs"],
    queryFn: () =>
      api.get("/api/integrations/delivery-logs")
        .then((r) => Array.isArray(r.data) ? r.data : r.data?.logs ?? r.data?.items ?? [])
        .catch(() => []),   // 404 / not-implemented → empty list, no crash
    staleTime: 30_000,
    retry: false });

  return (
    <div className="op-page">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "1rem 1.25rem", background: "#fff", border: "1px solid var(--op-border)", borderRadius: "4px", boxShadow: "0 1px 2px rgba(0,0,0,0.05)", marginBottom: "1rem" }}>
        <div>
          <h1 style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--op-text)", margin: 0 }}>{t("settings.sections.integrations", "Integrations")}</h1>
          <p style={{ fontSize: "0.8125rem", color: "var(--op-muted)", margin: "0.125rem 0 0" }}>{t("settings.integrations.subtitle", "Connect Opseron to email, storage, and external systems")}</p>
        </div>
      </div>

      <div style={{ display: "grid", gap: "1.5rem" }}>
        {["Email", "Storage", "Automation"].map((category) => (
          <div key={category}>
            <h2
              style={{
                fontSize: "var(--text-base)",
                fontWeight: "600",
                color: "var(--op-text-secondary)",
                marginBottom: "1rem",
                textTransform: "uppercase",
                letterSpacing: "0.05em" }}
            >
              {category}
            </h2>
            <div style={{ display: "grid", gap: "1rem" }}>
              {INTEGRATIONS.filter((i) => i.category === category).map((integration) => (
                <div key={integration.id} className="op-section-card">
                  <div className="op-section-card__body">
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "0.25rem" }}>
                        <h3 style={{ fontWeight: "600", margin: 0 }}>{integration.name}</h3>
                        <span className="op-badge badge-neutral" style={{ fontSize: "0.65rem" }}>
                          {integration.category}
                        </span>
                      </div>
                      <p style={{ color: "var(--op-text-secondary)", fontSize: "var(--text-sm)", margin: "0 0 1rem" }}>
                        {integration.description}
                      </p>

                      <div style={{ display: "flex", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
                        <div style={{ flex: "1 1 12rem", margin: 0, minWidth: 0 }}>
                          <label className="op-form-label" style={{ fontSize: "var(--text-xs)" }}>
                            {integration.envKey}
                          </label>
                          <div style={{ display: "flex", gap: "0.5rem" }}>
                            <input
                              className="op-input"
                              type={visibleKeys[integration.id] ? "text" : "password"}
                              placeholder="Set in server environment or secrets manager"
                              value={apiKeyInputs[integration.id] ?? ""}
                              onChange={(e) => setApiKeyInputs((p) => ({ ...p, [integration.id]: e.target.value }))}
                              style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-sm)" }}
                              autoComplete="off"
                            />
                            <button
                              type="button"
                              className="op-btn op-btn--ghost op-btn--sm"
                              onClick={() => setVisibleKeys((p) => ({ ...p, [integration.id]: !p[integration.id] }))}
                            >
                              {visibleKeys[integration.id] ? t("actions.hide", "Hide") : t("actions.show", "Show")}
                            </button>
                          </div>
                        </div>
                        {integration.docsUrl && (
                          <a
                            href={integration.docsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="op-btn op-btn--ghost op-btn--sm"
                            style={{ flexShrink: 0 }}
                          >
                            {t("settings.integrations.documentation", "Documentation")}
                          </a>
                        )}
                      </div>

                      {integration.id === "brevo" && (
                        <div style={{ marginTop: "0.75rem", display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
                          <input
                            className="op-input"
                            type="email"
                            placeholder={t("settings.integrations.testEmailPlaceholder", "Send test email to…")}
                            value={testEmail_}
                            onChange={(e) => setTestEmail_(e.target.value)}
                            style={{ maxWidth: "16rem" }}
                          />
                          <button
                            type="button"
                            className="op-btn op-btn--secondary op-btn--sm"
                            onClick={() => testEmail_.includes("@") && testEmail.mutate(testEmail_)}
                            disabled={testEmail.isPending || !testEmail_}
                          >
                            {testEmail.isPending ? t("actions.sending", "Sending…") : t("settings.integrations.sendTest", "Send test")}
                          </button>
                        </div>
                      )}

                      <p style={{ marginTop: "0.75rem", fontSize: "var(--text-xs)", color: "var(--op-text-muted)" }}>
                        Values are read from the API and notification services at runtime — set{" "}
                        <code style={{ fontFamily: "var(--font-mono)", backgroundColor: "var(--op-bg-muted)", padding: "1px 4px", borderRadius: "3px" }}>
                          {integration.envKey}
                        </code>{" "}
                        in your deployment environment (e.g. <code className="font-mono">.env</code>), not in this UI.
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Delivery Logs */}
      <div style={{ marginTop: "2rem" }}>
        <h2 style={{ fontSize: "var(--text-base)", fontWeight: "600", color: "var(--op-text-secondary)", marginBottom: "1rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
          {t("settings.integrations.deliveryLogs", "Delivery Logs")}
        </h2>
        <div className="op-section-card">
          <div className="op-section-card__body" style={{ padding: 0 }}>
            {logsLoading ? (
              <div style={{ padding: "1.5rem", textAlign: "center", color: "var(--op-text-muted)" }}>{t("common.loading", "Loading…")}</div>
            ) : deliveryLogs.length === 0 ? (
              <div style={{ padding: "1.5rem", textAlign: "center", color: "var(--op-text-muted)" }}>{t("settings.integrations.noLogs", "No delivery logs yet.")}</div>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--text-sm)" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--op-border)" }}>
                    <th style={{ padding: "0.75rem 1rem", textAlign: "left", fontWeight: "600" }}>{t("common.type", "Event")}</th>
                    <th style={{ padding: "0.75rem 1rem", textAlign: "left", fontWeight: "600" }}>{t("common.status", "Status")}</th>
                    <th style={{ padding: "0.75rem 1rem", textAlign: "left", fontWeight: "600" }}>{t("settings.integrations.attempt", "Attempt")}</th>
                    <th style={{ padding: "0.75rem 1rem", textAlign: "left", fontWeight: "600" }}>{t("settings.integrations.deliveredAt", "Delivered At")}</th>
                    <th style={{ padding: "0.75rem 1rem", textAlign: "left", fontWeight: "600" }}>{t("settings.integrations.result", "Result")}</th>
                  </tr>
                </thead>
                <tbody>
                  {deliveryLogs.map((log) => (
                    <tr key={log.id} style={{ borderBottom: "1px solid var(--op-border)" }}>
                      <td style={{ padding: "0.75rem 1rem" }}>{log.eventType}</td>
                      <td style={{ padding: "0.75rem 1rem" }}>{log.responseStatus ?? "—"}</td>
                      <td style={{ padding: "0.75rem 1rem" }}>#{log.attemptNumber}</td>
                      <td style={{ padding: "0.75rem 1rem" }}>{new Date(log.deliveredAt).toLocaleString()}</td>
                      <td style={{ padding: "0.75rem 1rem" }}>
                        <span className={`op-badge ${log.success ? "op-badge-success" : "op-badge-error"}`}>
                          {log.success ? t("common.success", "Success") : t("common.failed", "Failed")}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
