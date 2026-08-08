import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListDsarRequests,
  getListDsarRequestsQueryKey,
  useCreateDsarRequest,
} from "@workspace/api-client-react";
import type { DsarRequest } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

const EMPTY_FORM = { subjectIdentifier: "", requestType: "access" as "access" | "portability" };

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    pending: "op-badge--neutral",
    in_progress: "op-badge--warning",
    completed: "op-badge--success",
    partially_failed: "op-badge--danger",
  };
  const cls = map[status] ?? "op-badge--neutral";
  return <span className={`op-badge ${cls}`}>{status.replace("_", " ")}</span>;
}

export default function DsarRequestsList() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: requests, isLoading } = useListDsarRequests();
  const createRequest = useCreateDsarRequest({
    onSuccess: () => qc.invalidateQueries({ queryKey: getListDsarRequestsQueryKey() }),
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState<{ subjectIdentifier?: string; requestType?: string }>({});

  const columns: Column<DsarRequest>[] = [
    {
      key: "id",
      header: t("compliance.fields.id", "ID"),
      width: "200px",
      render: (v) => (
        <button
          className="op-btn op-btn--ghost op-btn--sm op-font-mono op-text-xs"
          onClick={() => navigate(`dsar-requests/${v as string}`)}
        >
          {(v as string).slice(0, 8)}…
        </button>
      ),
    },
    { key: "subjectName", header: t("compliance.fields.subject", "Subject") },
    { key: "subjectEmail", header: t("compliance.fields.email", "Email") },
    { key: "requestType", header: t("compliance.fields.type", "Type"), width: "110px" },
    {
      key: "status",
      header: t("common.status", "Status"),
      width: "140px",
      render: (v) => <StatusBadge status={v as string} />,
    },
    {
      key: "createdAt",
      header: t("compliance.fields.created", "Created"),
      width: "130px",
      render: (v) => v ? new Date(v as string).toLocaleDateString() : <span className="op-text-muted">{t("common.emptyValue", "—")}</span>,
    },
  ];

  function validate() {
    const errs: { subjectIdentifier?: string; requestType?: string } = {};
    if (!form.subjectIdentifier.trim()) errs.subjectIdentifier = t("compliance.validation.subjectIdentifierRequired", "Subject identifier is required");
    if (!form.requestType) errs.requestType = t("compliance.validation.requestTypeRequired", "Request type is required");
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    createRequest.mutate(
      {
        data: {
          subjectName: form.subjectIdentifier,
          subjectEmail: form.subjectIdentifier,
          requestType: form.requestType,
        },
      },
      { onSuccess: () => { setShowForm(false); setForm(EMPTY_FORM); setErrors({}); } },
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t('compliance.dsar')}</h1>
          <p className="op-page-subtitle">{t("compliance.dsarSubtitle", "Manage data subject access requests in compliance with GDPR")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>+ {t("compliance.newDsar", "New DSAR")}</button>
        </div>
      </div>

      {showForm && (
        <form className="op-section-card op-section-card__body" onSubmit={handleSubmit} noValidate>
          <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
            <div className="op-form-group">
              <label className="op-form-label">{t("compliance.fields.subjectIdentifier", "Subject Identifier")} *</label>
              <input
                className={`op-input${errors.subjectIdentifier ? " op-input--error" : ""}`}
                placeholder={t("compliance.subjectIdentifierPlaceholder", "Email or unique identifier")}
                value={form.subjectIdentifier}
                onChange={e => setForm(f => ({ ...f, subjectIdentifier: e.target.value }))}
              />
              {errors.subjectIdentifier && (
                <span className="op-form-error">{errors.subjectIdentifier}</span>
              )}
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("compliance.fields.requestType", "Request Type")} *</label>
              <select
                className={`op-select${errors.requestType ? " op-input--error" : ""}`}
                value={form.requestType}
                onChange={e => setForm(f => ({ ...f, requestType: e.target.value as "access" | "portability" }))}
              >
                <option value="access">{t("compliance.requestTypeAccess", "Access")}</option>
                <option value="portability">{t("compliance.requestTypePortability", "Portability")}</option>
              </select>
              {errors.requestType && (
                <span className="op-form-error">{errors.requestType}</span>
              )}
            </div>
          </div>
          <div className="op-form-actions">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createRequest.isPending}>
              {createRequest.isPending ? t("actions.saving", "Saving...") : t('actions.submit')}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setShowForm(false); setErrors({}); }}>
              {t('actions.cancel')}
            </button>
          </div>
        </form>
      )}

      <div className="op-section-card__header">
        <h2 className="op-section-card__title">{t('compliance.dsar')}</h2>
      </div>

      <DataTable<DsarRequest>
        columns={columns}
        data={Array.isArray(requests) ? requests as DsarRequest[] : (requests as unknown as { items?: DsarRequest[] })?.items ?? []}
        loading={isLoading}
        emptyMessage={t("compliance.emptyDsar", "No DSAR requests found.")}
      />
    </div>
  );
}
