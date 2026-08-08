import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import {
  useListWebhooks,
  getListWebhooksQueryKey,
  useCreateWebhook,
  useDeleteWebhook,
  customFetch,
} from "@workspace/api-client-react";
import type { Webhook } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

const EMPTY_FORM = { targetUrl: "", eventTypes: "", signingSecret: "" };

interface TestModalState {
  open: boolean;
  webhookId: string;
  targetUrl: string;
  eventType: string;
}

const CLOSED_TEST: TestModalState = { open: false, webhookId: "", targetUrl: "", eventType: "" };

export default function WebhooksList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: webhooks, isLoading } = useListWebhooks();
  const createWebhook = useCreateWebhook({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListWebhooksQueryKey() }) },
  });
  const deleteWebhook = useDeleteWebhook({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListWebhooksQueryKey() }) },
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [testModal, setTestModal] = useState<TestModalState>(CLOSED_TEST);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const sendTest = useMutation({
    mutationFn: ({ id, eventType }: { id: string; eventType: string }) =>
      customFetch<unknown>(`/api/developer/webhooks/${id}/test`, {
        method: "POST",
        body: JSON.stringify({ eventType }),
      }),
    onSuccess: () => {
      setTestResult({ success: true, message: "Test delivery sent successfully." });
      setTestModal(CLOSED_TEST);
    },
    onError: (err: Error) => {
      setTestResult({ success: false, message: err.message });
      setTestModal(CLOSED_TEST);
    },
  });

  const columns: Column<Webhook>[] = [
    { key: "targetUrl", header: t("developer.targetUrl", "Target URL") },
    {
      key: "eventTypes",
      header: t("developer.events", "Events"),
      render: (v) => {
        const types = v as string[] | undefined;
        if (!types?.length) return <span className="text-muted">—</span>;
        return (
          <div style={{ display: "flex", gap: "var(--op-space-1)", flexWrap: "wrap" }}>
            {types.map((t) => <span key={t} className="op-badge op-badge--neutral">{t}</span>)}
          </div>
        );
      },
    },
    {
      key: "isActive",
      header: t("common.status", "Status"),
      width: "100px",
      render: (v) => (
        <span className={`op-badge ${v ? "op-badge--success" : "op-badge--danger"}`}>
          {v ? t("status.active", "Active") : t("status.disabled", "Disabled")}
        </span>
      ),
    },
    {
      key: "id",
      header: t("table.actions", "Actions"),
      width: "220px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: "var(--op-space-1)" }}>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(`/developer/webhooks/${row.id}`)}>{t("actions.viewDetails", "View")}</button>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setTestModal({ open: true, webhookId: row.id, targetUrl: row.targetUrl, eventType: row.eventTypes[0] ?? "" })}>
            {t("developer.sendTest", "Send Test")}
          </button>
          <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={() => deleteWebhook.mutate({ id: row.id })}>
            {t("actions.delete", "Delete")}
          </button>
        </div>
      ),
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createWebhook.mutate(
      {
        data: {
          targetUrl: form.targetUrl,
          eventTypes: form.eventTypes.split(",").map(s => s.trim()).filter(Boolean),
          signingSecret: form.signingSecret || undefined,
        },
      },
      { onSuccess: () => { setShowForm(false); setForm(EMPTY_FORM); } },
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("developer.webhooks", "Webhooks")}</h1>
          <p className="op-page-subtitle">{t("developer.webhooksSubtitle", "Register outbound webhooks to receive real-time platform event notifications")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>+ {t("developer.newWebhook", "New Webhook")}</button>
        </div>
      </div>

      {testResult && (
        <div
          className={`op-alert ${testResult.success ? "op-alert--success" : "op-alert--danger"}`}
          style={{ marginBottom: "var(--op-space-4)" }}
        >
          <span>{testResult.message}</span>
          <button
            className="op-btn op-btn--ghost op-btn--sm"
            style={{ marginLeft: "auto" }}
            onClick={() => setTestResult(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">{t("developer.registeredWebhooks", "Registered Webhooks")}</h2>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit}>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group">
              <label className="op-form-label">{t("developer.targetUrl", "Target URL")}</label>
              <input className="op-input" type="url" value={form.targetUrl} onChange={e => setForm(f => ({ ...f, targetUrl: e.target.value }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("developer.eventTypes", "Event Types (comma-separated)")}</label>
              <input className="op-input" value={form.eventTypes} onChange={e => setForm(f => ({ ...f, eventTypes: e.target.value }))} placeholder="invoice_created, order_confirmed" required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("developer.signingSecret", "Signing Secret")} ({t("form.optional", "optional")})</label>
              <input className="op-input" value={form.signingSecret} onChange={e => setForm(f => ({ ...f, signingSecret: e.target.value }))} />
            </div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createWebhook.isPending}>
              {createWebhook.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </form>
      )}

      <DataTable<Webhook>
        columns={columns}
        data={Array.isArray(webhooks) ? webhooks as Webhook[] : (webhooks as unknown as { items?: Webhook[] })?.items ?? []}
        loading={isLoading}
        emptyMessage="No webhooks registered. Add one above."
      />

      {/* Send Test Modal */}
      {testModal.open && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}
          onClick={e => { if (e.target === e.currentTarget) setTestModal(CLOSED_TEST); }}
        >
          <div style={{ background: "var(--op-surface)", borderRadius: "var(--op-radius-lg)", padding: "var(--op-space-6)", width: "min(480px, 90vw)" }}>
            <h2 style={{ fontSize: "1.125rem", fontWeight: 600, marginBottom: "var(--op-space-4)" }}>{t("developer.sendTestDelivery", "Send Test Delivery")}</h2>
            <div className="op-form-group">
              <label className="op-form-label">{t("developer.targetUrl", "Target URL")}</label>
              <p style={{ fontSize: "0.875rem", padding: "var(--op-space-2) var(--op-space-3)", background: "var(--op-bg)", borderRadius: "var(--op-radius-md)", border: "1px solid var(--op-border)", wordBreak: "break-all" }}>
                {testModal.targetUrl}
              </p>
            </div>

            <div className="op-form-group" style={{ marginTop: "var(--op-space-3)" }}>
              <label className="op-form-label">{t("developer.eventType", "Event Type")}</label>
              <input className="op-input" value={testModal.eventType} onChange={e => setTestModal(m => ({ ...m, eventType: e.target.value }))} placeholder="e.g. invoice_created" />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--op-space-2)", marginTop: "var(--op-space-4)" }}>
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setTestModal(CLOSED_TEST)}>{t("actions.cancel", "Cancel")}</button>
              <button className="op-btn op-btn--primary op-btn--sm" onClick={() => sendTest.mutate({ id: testModal.webhookId, eventType: testModal.eventType })} disabled={!testModal.eventType || sendTest.isPending}>
                {sendTest.isPending ? t("actions.send", "Sending…") : t("developer.sendTest", "Send Test")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
