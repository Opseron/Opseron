import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";
import { EmptyState } from "@shared/components/feedback/EmptyState";
import { FormField } from "@shared/components/forms/FormField";

interface RFQ {
  id: string;
  rfqNumber: string;
  title: string;
  description?: string;
  status: "draft" | "sent" | "closed" | "awarded" | "cancelled";
  responseDeadline?: string;
  createdAt: string;
  vendors?: RFQVendor[];
}

interface RFQVendor {
  id: string;
  vendorId: string;
  quotedPrice?: string;
  currency: string;
  leadTimeDays?: number;
  notes?: string;
  respondedAt?: string;
}

const STATUS_MAP: Record<string, { badge: string; dot: string }> = {
  draft:     { badge: "op-badge--gray",   dot: "var(--op-muted)" },
  sent:      { badge: "op-badge--info",   dot: "var(--op-accent)" },
  closed:    { badge: "op-badge--warning", dot: "var(--op-warning)" },
  awarded:   { badge: "op-badge--success", dot: "var(--op-success)" },
  cancelled: { badge: "op-badge--danger",  dot: "var(--op-danger)" },
};

function StatusBadge({ status }: { status: string }) {
  const s = STATUS_MAP[status] ?? STATUS_MAP.draft;
  return (
    <span className={`op-inline op-inline--align-center op-badge ${s.badge}`} style={{ gap: "var(--op-space-1)" }}>
      <span style={{ width: 6, height: 6, borderRadius: "50%", background: s.dot, flexShrink: 0 }} />
      {status}
    </span>
  );
}

function RFQComparison({ rfq, vendorOptions }: { rfq: RFQ; vendorOptions: { id: string; name: string }[] }) {
  const { t } = useTranslation();
  const vendorMap = Object.fromEntries(vendorOptions.map(v => [v.id, v.name]));
  const responded = (rfq.vendors ?? []).filter(v => v.respondedAt);
  if (responded.length === 0) {
    return <p className="op-text-muted op-text-sm">{t("vendors.rfqNoQuotes", "No vendor quotes received yet.")}</p>;
  }
  return (
    <div className="op-overflow-x-auto">
      <table className="op-table">
        <thead>
          <tr>
            {["Vendor", "Quoted Price", "Currency", "Lead Time (days)", "Notes"].map(h => (
              <th key={h}>
                {h === "Vendor" ? t("vendors.title", "Vendor") :
                 h === "Quoted Price" ? t("common.amount", "Quoted Price") :
                 h === "Currency" ? t("common.currency", "Currency") :
                 h === "Lead Time (days)" ? t("vendors.leadTimeDays", "Lead Time (days)") :
                 t("common.notes", "Notes")}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {responded.map(v => (
            <tr key={v.id}>
              <td className="op-text-secondary op-font-medium">{vendorMap[v.vendorId] ?? "Unknown Vendor"}</td>
              <td className="op-font-bold">{v.quotedPrice ? parseFloat(v.quotedPrice).toLocaleString() : "—"}</td>
              <td className="op-text-secondary">{v.currency}</td>
              <td className="op-text-secondary">{v.leadTimeDays ?? "—"}</td>
              <td className="op-text-muted">{v.notes ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface VendorOption { id: string; name: string; }

export default function RFQManagement() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [selectedRfq, setSelectedRfq] = useState<RFQ | null>(null);
  const [form, setForm] = useState({ title: "", description: "", responseDeadline: "", vendorIds: [] as string[] });

  const { data: vendorOptions = [] } = useQuery<VendorOption[]>({
    queryKey: ["vendors-list"],
    queryFn: () => api.get("/api/procurement/vendors").then(r => r.data),
    staleTime: 60_000,
  });

  const { data: rfqs = [], isLoading } = useQuery<RFQ[]>({
    queryKey: ["rfqs"],
    queryFn: () => api.get("/api/procurement/rfq").then(r => r.data),
  });

  const createRfq = useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      api.post("/api/procurement/rfq", data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rfqs"] });
      toast.success("RFQ created");
      setShowCreate(false);
      setForm({ title: "", description: "", responseDeadline: "", vendorIds: [] as string[] });
    },
    onError: () => toast.error("Failed to create RFQ"),
  });

  const sendRfq = useMutation({
    mutationFn: (id: string) =>
      api.post(`/api/procurement/rfq/${id}/send`, {}).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rfqs"] });
      toast.success("RFQ sent to vendors");
    },
    onError: () => toast.error("Failed to send RFQ"),
  });

  const { data: rfqDetail } = useQuery<RFQ>({
    queryKey: ["rfq", selectedRfq?.id],
    queryFn: () => api.get(`/api/procurement/rfq/${selectedRfq!.id}`).then(r => r.data),
    enabled: !!selectedRfq,
  });

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    createRfq.mutate({
      title: form.title,
      description: form.description || undefined,
      responseDeadline: form.responseDeadline || undefined,
      vendorIds: form.vendorIds,
    });
  }

  const set = (field: string) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm(p => ({ ...p, [field]: e.target.value }));

  const toggleVendor = (id: string) =>
    setForm(p => ({
      ...p,
      vendorIds: p.vendorIds.includes(id)
        ? p.vendorIds.filter(v => v !== id)
        : [...p.vendorIds, id],
    }));

  const active = rfqDetail ?? selectedRfq;

  return (
    <div className="op-page">
      {/* Page header */}
      <div className="op-page-header">
        <div className="op-page-header__left">
          <div className="op-w-11 op-h-11 op-rounded-lg op-bg-accent-lt op-inline op-inline--align-center op-inline--justify-center">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6z" fill="var(--op-accent-lt)" stroke="var(--op-accent)" strokeWidth="1.5"/>
              <path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" stroke="var(--op-accent)" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
          </div>
          <div>
            <h1 className="op-page-header__title">{t("vendors.rfq", "RFQ Management")}</h1>
            <p className="op-page-header__sub">{t("vendors.rfqSubtitle", "Requests for quotation from vendors")}</p>
          </div>
        </div>
        <div className="op-page-header__actions">
          {selectedRfq && (
            <button className="op-btn op-btn--secondary op-inline op-inline--align-center op-inline--gap-xs" onClick={() => setSelectedRfq(null)}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z" fill="currentColor"/>
              </svg>
              {t("vendors.rfqBackToList", "Back to list")}
            </button>
          )}
          {!selectedRfq && (
            <button className="op-btn op-btn--primary op-inline op-inline--align-center op-inline--gap-xs" onClick={() => setShowCreate(true)}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" fill="currentColor"/>
              </svg>
              {t("vendors.rfqNew", "New RFQ")}
            </button>
          )}
        </div>
      </div>

      {/* Detail view */}
      {selectedRfq && active && (
        <div className="op-stack op-stack--gap-lg">
          {/* RFQ header card */}
          <div className="op-card">
            <div className="op-px-lg op-py-md op-border-b op-bg-base op-inline op-inline--align-center op-inline--justify-between">
              <div className="op-inline op-inline--align-center op-inline--gap-sm">
                <div style={{ width: 3, height: 16, background: "var(--op-accent)", borderRadius: "var(--op-radius-sm)" }} />
                <span className="op-font-bold op-text-base">{active.title}</span>
              </div>
              <StatusBadge status={active.status} />
              {active.status === "draft" && (
                <button className="op-btn op-btn--primary op-btn--sm" onClick={() => sendRfq.mutate(selectedRfq.id)} disabled={sendRfq.isPending}>
                  {sendRfq.isPending ? t("vendors.rfqSending", "Sending…") : t("vendors.rfqSendToVendors", "Send to Vendors")}
                </button>
              )}
            </div>
            <div className="op-p-lg">
              {active.description && (
                <p className="op-text-sm op-text-secondary op-mb-md" style={{ lineHeight: 1.5 }}>{active.description}</p>
              )}
              <div className="op-inline op-inline--gap-lg op-inline--wrap">
                <div>
                  <div className="op-text-xs op-font-semibold op-text-muted op-uppercase" style={{ letterSpacing: "0.05em", marginBottom: 2 }}>{t("vendors.rfqNumber", "RFQ Number")}</div>
                  <div className="op-font-mono op-font-semibold op-text-sm">{active.rfqNumber}</div>
                </div>
                {active.responseDeadline && (
                  <div>
                    <div className="op-text-xs op-font-semibold op-text-muted op-uppercase" style={{ letterSpacing: "0.05em", marginBottom: 2 }}>{t("vendors.rfqDeadline", "Deadline")}</div>
                    <div className="op-font-semibold op-text-sm">{new Date(active.responseDeadline).toLocaleDateString()}</div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Quote comparison */}
          <div className="op-card">
            <div className="op-px-lg op-py-md op-border-b op-bg-base op-inline op-inline--align-center op-inline--gap-sm">
              <div style={{ width: 3, height: 16, background: "var(--op-accent)", borderRadius: "var(--op-radius-sm)" }} />
              <span className="op-font-semibold op-text-sm op-uppercase" style={{ letterSpacing: "0.04em" }}>{t("vendors.rfqVendorComparison", "Vendor Quote Comparison")}</span>
            </div>
            <div className="op-p-lg">
              <RFQComparison rfq={active} vendorOptions={vendorOptions} />
            </div>
          </div>
        </div>
      )}

      {/* List view */}
      {!selectedRfq && (
        <>
          {isLoading ? (
            <div className="op-stack op-stack--gap-sm">
              {[1,2,3].map(i => (
                <div key={i} className="op-skeleton" style={{ height: 60, borderRadius: "var(--op-radius-xl)", border: "1px solid var(--op-border)", background: "var(--op-surface)" }} />
              ))}
            </div>
          ) : rfqs.length === 0 ? (
            <EmptyState
              title={t("vendors.rfqNoRfqs", "No RFQs yet")}
              description={t("vendors.rfqNoRfqsDesc", "Create your first request for quotation.")}
              action={<button className="op-btn op-btn--primary" onClick={() => setShowCreate(true)}>{t("vendors.rfqNew", "New RFQ")}</button>}
            />
          ) : (
            <div className="op-card">
              <div className="op-grid--5 op-px-lg op-py-md op-border-b op-bg-base" style={{ gridTemplateColumns: "1fr 2fr 1fr 1fr 1fr" }}>
                {["RFQ #", "Title", "Status", "Deadline", "Created"].map(h => (
                  <div key={h} className="op-text-xs op-font-semibold op-text-muted op-uppercase" style={{ letterSpacing: "0.05em" }}>
                    {h === "RFQ #" ? t("vendors.rfqNumber", "RFQ #") :
                     h === "Title" ? t("common.title", "Title") :
                     h === "Status" ? t("common.status", "Status") :
                     h === "Deadline" ? t("vendors.rfqDeadline", "Deadline") :
                     t("common.createdAt", "Created")}
                  </div>
                ))}
              </div>
              {rfqs.map((rfq, i) => (
                <div
                  key={rfq.id}
                  onClick={() => setSelectedRfq(rfq)}
                  className="op-grid--5 op-px-lg op-py-md op-border-b op-table-tr--clickable"
                  style={{ gridTemplateColumns: "1fr 2fr 1fr 1fr 1fr", alignItems: "center", borderBottom: i < rfqs.length - 1 ? "1px solid var(--op-border)" : "none" }}
                >
                  <span className="op-font-mono op-text-sm op-text-secondary">{rfq.rfqNumber}</span>
                  <span className="op-font-semibold op-text-sm">{rfq.title}</span>
                  <StatusBadge status={rfq.status} />
                  <span className="op-text-sm op-text-muted">
                    {rfq.responseDeadline ? new Date(rfq.responseDeadline).toLocaleDateString() : "—"}
                  </span>
                  <span className="op-text-sm op-text-muted">
                    {new Date(rfq.createdAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Create modal */}
      {showCreate && (
        <div className="op-overlay" onClick={() => setShowCreate(false)}>
          <div className="op-overlay__content op-card op-card--pad-none" style={{ maxWidth: 560, width: "100%" }} onClick={e => e.stopPropagation()}>
            <div className="op-section__header">
              <h2 className="op-section__title">{t("vendors.rfqNew", "New RFQ")}</h2>
              <button className="op-btn op-btn--icon" aria-label="Close" onClick={() => setShowCreate(false)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" fill="currentColor"/>
                </svg>
              </button>
            </div>
            <form onSubmit={handleCreate} className="op-stack op-stack--gap-lg op-p-lg">
              <FormField label={t("vendors.rfqFormTitle", "Title")} required>
                <input className="op-input" value={form.title} onChange={set("title")} placeholder={t("vendors.rfqFormTitlePlaceholder", "Q2 Network Equipment")} required />
              </FormField>
              <FormField label={t("vendors.rfqFormDescription", "Description")}>
                <textarea className="op-input" value={form.description} onChange={set("description")} rows={3} placeholder={t("vendors.rfqFormDescPlaceholder", "Describe what you need…")} />
              </FormField>
              <FormField label={t("vendors.rfqFormDeadline", "Response deadline")}>
                <input className="op-input" type="datetime-local" value={form.responseDeadline} onChange={set("responseDeadline")} />
              </FormField>
              <FormField label={t("vendors.rfqFormVendors", "Vendors")} required>
                <div className="op-border op-rounded-md op-overflow-y-auto" style={{ maxHeight: 160 }}>
                  {vendorOptions.length === 0 && (
                    <p className="op-px-md op-py-sm op-text-sm op-text-muted op-m-0">{t("vendors.rfqNoVendors", "No vendors found")}</p>
                  )}
                  {vendorOptions.map(v => (
                    <label key={v.id} className="op-inline op-inline--align-center op-inline--gap-sm op-px-md op-py-xs op-cursor-pointer" style={{ width: "100%", display: "flex" }}
                      onMouseEnter={e => e.currentTarget.style.background = "var(--op-bg)"}
                      onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                      <input type="checkbox" checked={form.vendorIds.includes(v.id)} onChange={() => toggleVendor(v.id)} />
                      {v.name}
                    </label>
                  ))}
                </div>
                {form.vendorIds.length > 0 && (
                  <p className="op-mt-xs op-text-xs op-text-muted op-m-0">{form.vendorIds.length} vendor(s) selected</p>
                )}
              </FormField>
              <div className="op-inline op-inline--justify-end op-inline--gap-sm">
                <button type="button" className="op-btn op-btn--secondary" onClick={() => setShowCreate(false)}>{t("actions.cancel", "Cancel")}</button>
                <button type="submit" className="op-btn op-btn--primary" disabled={createRfq.isPending}>
                  {createRfq.isPending ? t("vendors.rfqCreating", "Creating…") : t("vendors.rfqCreate", "Create RFQ")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}