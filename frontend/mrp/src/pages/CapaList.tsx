import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Wrench } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { useCurrentUserId } from "../hooks/useCurrentUserId";

interface Capa {
  id: string;
  tenantId: string;
  ncrId: string | null;
  capaNumber: string;
  title: string;
  category: string;
  status: "open" | "in_progress" | "implemented" | "verified" | "closed";
  rootCause: string | null;
  correctiveAction: string | null;
  preventiveAction: string | null;
  responsibleById: string | null;
  dueDate: string | null;
  verifiedById: string | null;
  verifiedAt: string | null;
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

const CAPA_STATUSES = ["open", "in_progress", "implemented", "verified", "closed"] as const;
const CAPA_CATEGORIES = ["corrective", "preventive", "systemic", "detection"] as const;

// Mirrors the backend CAPA state machine (CAPA_TRANSITIONS in ncr-capa.ts).
const CAPA_TRANSITIONS: Record<Capa["status"], Array<{ to: Capa["status"]; label: string }>> = {
  open: [{ to: "in_progress", label: "In Progress" }],
  in_progress: [{ to: "implemented", label: "Implement" }],
  implemented: [{ to: "verified", label: "Verify" }],
  verified: [{ to: "closed", label: "Close" }],
  closed: [],
};

const STATUS_BADGE: Record<string, string> = {
  open: "op-badge--warning",
  in_progress: "op-badge--info",
  implemented: "op-badge--accent",
  verified: "op-badge--success",
  closed: "op-badge--neutral",
};

const EMPTY_FORM = {
  title: "",
  ncrId: "",
  category: "corrective" as string,
  rootCause: "",
  correctiveAction: "",
  preventiveAction: "",
  responsibleById: "",
  dueDate: "",
};

const api = {
  list: async (params: { status?: string; category?: string; page: number; limit: number }): Promise<Paginated<Capa>> => {
    const qs = new URLSearchParams({ page: String(params.page), limit: String(params.limit) });
    if (params.status) qs.set("status", params.status);
    if (params.category) qs.set("category", params.category);
    const res = await customFetch<Partial<Paginated<Capa>>>(`/api/mrp/capa?${qs.toString()}`);
    return {
      data: Array.isArray(res.data) ? res.data : [],
      total: Number(res.total ?? 0),
      page: Number(res.page ?? params.page),
      limit: Number(res.limit ?? params.limit),
      totalPages: Number(res.totalPages ?? 0),
    };
  },
  create: (payload: Record<string, unknown>): Promise<Capa> =>
    customFetch<Capa>("/api/mrp/capa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  update: (id: string, payload: Record<string, unknown>): Promise<Capa> =>
    customFetch<Capa>(`/api/mrp/capa/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  transition: (id: string, status: string): Promise<Capa> =>
    customFetch<Capa>(`/api/mrp/capa/${id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    }),
};

function CapaFormModal({
  editing,
  error,
  pending,
  onSave,
  onCancel,
}: {
  editing: Capa | null;
  error: string | null;
  pending: boolean;
  onSave: (payload: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState(
    editing
      ? {
          title: editing.title,
          ncrId: editing.ncrId ?? "",
          category: editing.category,
          rootCause: editing.rootCause ?? "",
          correctiveAction: editing.correctiveAction ?? "",
          preventiveAction: editing.preventiveAction ?? "",
          responsibleById: editing.responsibleById ?? "",
          dueDate: editing.dueDate ? editing.dueDate.slice(0, 10) : "",
        }
      : EMPTY_FORM,
  );

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (editing) {
      const payload: Record<string, unknown> = {
        rootCause: form.rootCause || null,
        correctiveAction: form.correctiveAction || null,
        preventiveAction: form.preventiveAction || null,
      };
      if (form.responsibleById) payload.responsibleById = form.responsibleById;
      else payload.responsibleById = null;
      if (form.dueDate) payload.dueDate = new Date(`${form.dueDate}T00:00:00`).toISOString();
      else payload.dueDate = null;
      onSave(payload);
    } else {
      const payload: Record<string, unknown> = {
        title: form.title,
        category: form.category || "corrective",
      };
      if (form.ncrId) payload.ncrId = form.ncrId;
      if (form.rootCause) payload.rootCause = form.rootCause;
      if (form.correctiveAction) payload.correctiveAction = form.correctiveAction;
      if (form.preventiveAction) payload.preventiveAction = form.preventiveAction;
      if (form.responsibleById) payload.responsibleById = form.responsibleById;
      if (form.dueDate) payload.dueDate = new Date(`${form.dueDate}T00:00:00`).toISOString();
      onSave(payload);
    }
  }

  return (
    <div className="op-overlay">
      <div className="op-card" style={{ maxWidth: "560px", width: "90vw", margin: "auto" }}>
        <div className="op-card op-card--pad-md">
          <h3 className="op-section__title" style={{ marginBottom: "1rem" }}>
            {editing ? t("mrp.editCapa", "Edit CAPA") : t("mrp.newCapa", "New Corrective Action")}
          </h3>
          <form className="op-form" onSubmit={submit}>
            <div className="op-form-grid op-grid--2">
              <div className="op-form-field">
                <label className="op-form-field__label op-form-field__label--required">{t("common.title", "Title")}</label>
                <input className="op-input" value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} required />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("common.category", "Category")}</label>
                <select className="op-select" value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} disabled={!!editing}>
                  {CAPA_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("mrp.ncrId", "Linked NCR ID")}</label>
                <input className="op-input" value={form.ncrId} onChange={(e) => setForm((f) => ({ ...f, ncrId: e.target.value }))} placeholder="UUID (optional)" disabled={!!editing} />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("mrp.dueDate", "Due Date")}</label>
                <input className="op-input" type="date" value={form.dueDate} onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))} />
              </div>
              <div className="op-form-field op-col-span-full">
                <label className="op-form-field__label">{t("mrp.rootCause", "Root Cause")}</label>
                <textarea className="op-input" rows={2} value={form.rootCause} onChange={(e) => setForm((f) => ({ ...f, rootCause: e.target.value }))} />
              </div>
              <div className="op-form-field op-col-span-full">
                <label className="op-form-field__label">{t("mrp.correctiveAction", "Corrective Action")}</label>
                <textarea className="op-input" rows={2} value={form.correctiveAction} onChange={(e) => setForm((f) => ({ ...f, correctiveAction: e.target.value }))} />
              </div>
              <div className="op-form-field op-col-span-full">
                <label className="op-form-field__label">{t("mrp.preventiveAction", "Preventive Action")}</label>
                <textarea className="op-input" rows={2} value={form.preventiveAction} onChange={(e) => setForm((f) => ({ ...f, preventiveAction: e.target.value }))} />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("mrp.responsibleBy", "Responsible User ID")}</label>
                <input className="op-input" value={form.responsibleById} onChange={(e) => setForm((f) => ({ ...f, responsibleById: e.target.value }))} placeholder="UUID (optional)" />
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

export default function CapaList() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const userId = useCurrentUserId();

  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Capa | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ["mrp", "capa", statusFilter, categoryFilter, page],
    queryFn: () => api.list({ status: statusFilter || undefined, category: categoryFilter || undefined, page, limit: 50 }),
    placeholderData: (prev) => prev,
  });

  const list = listQuery.data?.data ?? [];
  const total = listQuery.data?.total ?? 0;
  const totalPages = Math.max(1, listQuery.data?.totalPages ?? 0);

  function invalidate() {
    qc.invalidateQueries({ queryKey: ["mrp", "capa"] });
  }

  const createMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) => {
      if (!userId) return Promise.reject(new Error("Not authenticated"));
      return api.create(payload);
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

  const columns: Column<Capa>[] = [
    { key: "capaNumber", header: t("mrp.capaNumber", "CAPA #"), width: "170px", render: (v) => <span className="op-text-xs op-font-mono">{v as string}</span> },
    { key: "title", header: t("common.title", "Title") },
    { key: "category", header: t("common.category", "Category"), width: "110px", render: (v) => <span className="op-badge op-badge--neutral">{v as string}</span> },
    { key: "status", header: t("common.status", "Status"), width: "130px", render: (v) => <span className={`op-badge ${STATUS_BADGE[v as string] ?? "op-badge--neutral"}`}>{String(v ?? "").replace(/_/g, " ")}</span> },
    { key: "dueDate", header: t("mrp.dueDate", "Due Date"), width: "120px", render: (v) => (v ? new Date(v as string).toLocaleDateString() : "—") },
    { key: "ncrId", header: "Linked NCR", width: "120px", render: (v) => (v ? <span className="op-text-xs op-font-mono op-text-muted">{(v as string).slice(0, 8)}…</span> : <span className="op-text-muted">—</span>) },
    { key: "actions", header: t("table.actions", "Actions"), width: "300px", render: (_, row) => (
      <div className="op-inline op-inline--gap-xs">
        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setEditing(row); setShowForm(true); }}>{t("actions.edit", "Edit")}</button>
        {(CAPA_TRANSITIONS[row.status] ?? []).map((tr) => (
          <button
            key={tr.to}
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => { if (confirm(`Move CAPA ${row.capaNumber} to "${tr.label}"?`)) transitionMut.mutate({ id: row.id, status: tr.to }); }}
          >
            {tr.label}
          </button>
        ))}
      </div>
    )},
  ];

  return (
    <ListPageLayout
      title={t("mrp.capas", "Corrective Actions (CAPA)")}
      subtitle={t("mrp.capasSubtitle", "Plan, implement, and verify corrective and preventive actions")}
      icon={Wrench}
      onCreateNew={() => { setEditing(null); setShowForm(true); }}
      createButtonLabel={t("mrp.newCapa", "New CAPA")}
      isLoading={listQuery.isLoading}
      showEmptyState={list.length === 0 && !showForm}
      emptyState={{ icon: Wrench, title: t("mrp.noCapas", "No CAPAs found"), description: t("mrp.createFirstCapa", "Create your first corrective action above") }}
    >
      <div className="op-filter-bar">
        <select className="op-filter-bar__field" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
          <option value="">{t("common.all", "All")} {t("common.status", "Statuses")}</option>
          {CAPA_STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
        </select>
        <select className="op-filter-bar__field" value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}>
          <option value="">{t("common.all", "All")} {t("common.category", "Categories")}</option>
          {CAPA_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {showForm && (
        <CapaFormModal
          editing={editing}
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

      <DataTable<Capa> columns={columns} data={list} loading={listQuery.isLoading} emptyMessage={t("mrp.noCapasFound", "No CAPAs found.")} />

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
