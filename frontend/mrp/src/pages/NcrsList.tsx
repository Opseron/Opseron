import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { useCurrentUserId } from "../hooks/useCurrentUserId";

interface Ncr {
  id: string;
  tenantId: string;
  ncrNumber: string;
  productSkuId: string;
  source: string | null;
  sourceId: string | null;
  description: string;
  severity: "low" | "medium" | "high" | "critical";
  status: "open" | "investigating" | "approved" | "rejected" | "closed";
  rootCause: string | null;
  disposition: string | null;
  actionRequired: string | null;
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

interface SkuOption {
  id: string;
  skuCode: string;
  isActive: boolean;
}

const NCR_STATUSES = ["open", "investigating", "approved", "rejected", "closed"] as const;
const NCR_SEVERITIES = ["low", "medium", "high", "critical"] as const;

// Mirrors the backend NCR state machine (NCR_TRANSITIONS in ncr-capa.ts).
const NCR_TRANSITIONS: Record<Ncr["status"], Array<{ to: Ncr["status"]; label: string }>> = {
  open: [{ to: "investigating", label: "Investigate" }],
  investigating: [
    { to: "approved", label: "Approve" },
    { to: "rejected", label: "Reject" },
  ],
  approved: [{ to: "closed", label: "Close" }],
  rejected: [{ to: "closed", label: "Close" }],
  closed: [],
};

const SEVERITY_BADGE: Record<string, string> = {
  low: "op-badge--neutral",
  medium: "op-badge--info",
  high: "op-badge--warning",
  critical: "op-badge--danger",
};

const STATUS_BADGE: Record<string, string> = {
  open: "op-badge--warning",
  investigating: "op-badge--info",
  approved: "op-badge--success",
  rejected: "op-badge--danger",
  closed: "op-badge--neutral",
};

const EMPTY_FORM = {
  productSkuId: "",
  description: "",
  source: "",
  severity: "medium" as Ncr["severity"],
  rootCause: "",
  disposition: "",
  actionRequired: "",
};

const api = {
  list: async (params: { status?: string; severity?: string; page: number; limit: number }): Promise<Paginated<Ncr>> => {
    const qs = new URLSearchParams({ page: String(params.page), limit: String(params.limit) });
    if (params.status) qs.set("status", params.status);
    if (params.severity) qs.set("severity", params.severity);
    const res = await customFetch<Partial<Paginated<Ncr>>>(`/api/mrp/ncrs?${qs.toString()}`);
    return {
      data: Array.isArray(res.data) ? res.data : [],
      total: Number(res.total ?? 0),
      page: Number(res.page ?? params.page),
      limit: Number(res.limit ?? params.limit),
      totalPages: Number(res.totalPages ?? 0),
    };
  },
  getSkus: async (): Promise<SkuOption[]> => {
    const res = await customFetch<SkuOption[] | { items?: SkuOption[] }>("/api/catalog/skus");
    return Array.isArray(res) ? res : res?.items ?? [];
  },
  create: (payload: Record<string, unknown>): Promise<Ncr> =>
    customFetch<Ncr>("/api/mrp/ncrs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  update: (id: string, payload: Record<string, unknown>): Promise<Ncr> =>
    customFetch<Ncr>(`/api/mrp/ncrs/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  transition: (id: string, status: string): Promise<Ncr> =>
    customFetch<Ncr>(`/api/mrp/ncrs/${id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    }),
  remove: (id: string): Promise<void> =>
    customFetch<void>(`/api/mrp/ncrs/${id}`, { method: "DELETE" }),
};

function NcrFormModal({
  editing,
  skus,
  error,
  pending,
  onSave,
  onCancel,
}: {
  editing: Ncr | null;
  skus: SkuOption[];
  error: string | null;
  pending: boolean;
  onSave: (payload: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState(
    editing
      ? {
          productSkuId: editing.productSkuId,
          description: editing.description,
          source: editing.source ?? "",
          severity: editing.severity,
          rootCause: editing.rootCause ?? "",
          disposition: editing.disposition ?? "",
          actionRequired: editing.actionRequired ?? "",
        }
      : EMPTY_FORM,
  );

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (editing) {
      const payload: Record<string, unknown> = {
        severity: form.severity,
        rootCause: form.rootCause || null,
        disposition: form.disposition || null,
        actionRequired: form.actionRequired || null,
      };
      onSave(payload);
    } else {
      const payload: Record<string, unknown> = {
        productSkuId: form.productSkuId,
        description: form.description,
        severity: form.severity,
      };
      if (form.source) payload.source = form.source;
      if (form.rootCause) payload.rootCause = form.rootCause;
      if (form.disposition) payload.disposition = form.disposition;
      if (form.actionRequired) payload.actionRequired = form.actionRequired;
      onSave(payload);
    }
  }

  return (
    <div className="op-overlay">
      <div className="op-card" style={{ maxWidth: "560px", width: "90vw", margin: "auto" }}>
        <div className="op-card op-card--pad-md">
          <h3 className="op-section__title" style={{ marginBottom: "1rem" }}>
            {editing ? t("mrp.editNcr", "Edit NCR") : t("mrp.newNcr", "New Nonconformance Report")}
          </h3>
          <form className="op-form" onSubmit={submit}>
            <div className="op-form-grid op-grid--2">
              <div className="op-form-field">
                <label className="op-form-field__label op-form-field__label--required">{t("mrp.productSku", "Product SKU")}</label>
                <input
                  className="op-input"
                  list="ncr-sku-options"
                  value={form.productSkuId}
                  onChange={(e) => setForm((f) => ({ ...f, productSkuId: e.target.value }))}
                  placeholder="UUID"
                  disabled={!!editing}
                  required
                />
                <datalist id="ncr-sku-options">
                  {skus.map((s) => <option key={s.id} value={s.id}>{s.skuCode}</option>)}
                </datalist>
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("common.severity", "Severity")}</label>
                <select className="op-select" value={form.severity} onChange={(e) => setForm((f) => ({ ...f, severity: e.target.value as Ncr["severity"] }))}>
                  {NCR_SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              {!editing && (
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("mrp.ncrSource", "Source")}</label>
                  <input className="op-input" value={form.source} onChange={(e) => setForm((f) => ({ ...f, source: e.target.value }))} placeholder="inspection" />
                </div>
              )}
              {!editing && (
                <div className="op-form-field op-col-span-full">
                  <label className="op-form-field__label op-form-field__label--required">{t("common.description", "Description")}</label>
                  <textarea className="op-input" rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} required />
                </div>
              )}
              <div className="op-form-field op-col-span-full">
                <label className="op-form-field__label">{t("mrp.rootCause", "Root Cause")}</label>
                <textarea className="op-input" rows={2} value={form.rootCause} onChange={(e) => setForm((f) => ({ ...f, rootCause: e.target.value }))} />
              </div>
              <div className="op-form-field op-col-span-full">
                <label className="op-form-field__label">{t("mrp.disposition", "Disposition")}</label>
                <textarea className="op-input" rows={2} value={form.disposition} onChange={(e) => setForm((f) => ({ ...f, disposition: e.target.value }))} />
              </div>
              <div className="op-form-field op-col-span-full">
                <label className="op-form-field__label">{t("mrp.actionRequired", "Action Required")}</label>
                <textarea className="op-input" rows={2} value={form.actionRequired} onChange={(e) => setForm((f) => ({ ...f, actionRequired: e.target.value }))} />
              </div>
            </div>
            {error && <div className="op-alert op-alert--danger" style={{ marginTop: "0.75rem" }}>{error}</div>}
            <div className="op-form-actions op-form-actions--right" style={{ marginTop: "1rem" }}>
              <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={pending}>
                {pending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
              </button>
              <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>
                {t("actions.cancel", "Cancel")}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function NcrsList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const userId = useCurrentUserId();

  const [statusFilter, setStatusFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Ncr | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ["mrp", "ncrs", statusFilter, severityFilter, page],
    queryFn: () => api.list({ status: statusFilter || undefined, severity: severityFilter || undefined, page, limit: 50 }),
    placeholderData: (prev) => prev,
  });
  const skusQuery = useQuery({ queryKey: ["mrp", "skus"], queryFn: api.getSkus, retry: false });

  const list = listQuery.data?.data ?? [];
  const total = listQuery.data?.total ?? 0;
  const totalPages = Math.max(1, listQuery.data?.totalPages ?? 0);

  function invalidate() {
    qc.invalidateQueries({ queryKey: ["mrp", "ncrs"] });
  }

  const createMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) => {
      if (!userId) return Promise.reject(new Error("Not authenticated"));
      return api.create({ ...payload, sourceId: null });
    },
    onSuccess: () => { invalidate(); setShowForm(false); setFormError(null); },
    onError: (e: Error) => setFormError(e.message),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) => api.update(id, payload),
    onSuccess: () => { invalidate(); setShowForm(false); setEditing(null); setFormError(null); },
    onError: (e: Error) => setFormError(e.message),
  });

  const transitionMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.transition(id, status),
    onSuccess: () => invalidate(),
    onError: (e: Error) => setFormError(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: api.remove,
    onSuccess: () => invalidate(),
    onError: (e: Error) => setFormError(e.message),
  });

  const columns: Column<Ncr>[] = [
    { key: "ncrNumber", header: t("mrp.ncrNumber", "NCR #"), width: "170px", render: (v) => <span className="op-text-xs op-font-mono">{v as string}</span> },
    { key: "description", header: t("common.description", "Description"), render: (v) => (v as string) || "—" },
    { key: "severity", header: t("common.severity", "Severity"), width: "110px", render: (v) => <span className={`op-badge ${SEVERITY_BADGE[v as string] ?? "op-badge--neutral"}`}>{v as string}</span> },
    { key: "status", header: t("common.status", "Status"), width: "120px", render: (v) => <span className={`op-badge ${STATUS_BADGE[v as string] ?? "op-badge--neutral"}`}>{String(v ?? "").replace(/_/g, " ")}</span> },
    { key: "source", header: t("mrp.ncrSource", "Source"), width: "110px", render: (v) => (v as string) || "—" },
    { key: "createdAt", header: t("common.createdAt", "Created"), width: "140px", render: (v) => new Date(v as string).toLocaleDateString() },
    { key: "actions", header: t("table.actions", "Actions"), width: "300px", render: (_, row) => (
      <div className="op-inline op-inline--gap-xs">
        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(`ncrs/${row.id}`)}>{t("actions.view", "View")}</button>
        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setEditing(row); setShowForm(true); }}>{t("actions.edit", "Edit")}</button>
        {(NCR_TRANSITIONS[row.status] ?? []).map((tr) => (
          <button
            key={tr.to}
            className={`op-btn op-btn--sm ${tr.to === "rejected" ? "op-btn--danger" : tr.to === "closed" ? "op-btn--ghost" : "op-btn--primary"}`}
            onClick={() => { if (confirm(`Move NCR ${row.ncrNumber} to "${tr.label}"?`)) transitionMut.mutate({ id: row.id, status: tr.to }); }}
          >
            {tr.label}
          </button>
        ))}
        {row.status === "open" && (
          <button className="op-btn op-btn--ghost op-btn--sm op-text-danger" onClick={() => { if (confirm(`Delete NCR ${row.ncrNumber}?`)) deleteMut.mutate(row.id); }}>
            {t("actions.delete", "Delete")}
          </button>
        )}
      </div>
    )},
  ];

  return (
    <ListPageLayout
      title={t("mrp.ncrs", "Nonconformances (NCR)")}
      subtitle={t("mrp.ncrsSubtitle", "Track, investigate, and resolve production nonconformances")}
      icon={ShieldAlert}
      onCreateNew={() => { setEditing(null); setShowForm(true); }}
      createButtonLabel={t("mrp.newNcr", "New NCR")}
      isLoading={listQuery.isLoading}
      showEmptyState={list.length === 0 && !showForm}
      emptyState={{ icon: ShieldAlert, title: t("mrp.noNcrs", "No NCRs found"), description: t("mrp.createFirstNcr", "Create your first NCR above") }}
    >
      <div className="op-filter-bar">
        <select className="op-filter-bar__field" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
          <option value="">{t("common.all", "All")} {t("common.status", "Statuses")}</option>
          {NCR_STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
        </select>
        <select className="op-filter-bar__field" value={severityFilter} onChange={(e) => { setSeverityFilter(e.target.value); setPage(1); }}>
          <option value="">{t("common.all", "All")} {t("common.severity", "Severities")}</option>
          {NCR_SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {showForm && (
        <NcrFormModal
          editing={editing}
          skus={skusQuery.data ?? []}
          error={formError}
          pending={createMut.isPending || updateMut.isPending}
          onSave={(payload) => {
            setFormError(null);
            if (editing) updateMut.mutate({ id: editing.id, payload });
            else createMut.mutate(payload);
          }}
          onCancel={() => { setShowForm(false); setEditing(null); setFormError(null); }}
        />
      )}

      <DataTable<Ncr> columns={columns} data={list} loading={listQuery.isLoading} emptyMessage={t("mrp.noNcrsFound", "No NCRs found.")} />

      {total > 0 && (
        <div className="op-inline op-inline--justify-between op-inline--align-center" style={{ marginTop: "1rem" }}>
          <span className="op-text-sm op-text-muted">{total} {t("common.records", "records")}</span>
          <div className="op-inline op-inline--gap-sm op-inline--align-center">
            <button className="op-btn op-btn--ghost op-btn--sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Prev</button>
            <span className="op-text-sm op-text-muted">Page {page} of {totalPages}</span>
            <button className="op-btn op-btn--ghost op-btn--sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</button>
          </div>
        </div>
      )}
    </ListPageLayout>
  );
}
