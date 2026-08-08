import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate, Outlet } from "react-router-dom";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  useQuotation, useAddLineItem, useDeleteLineItem,
  useSubmitQuotation, useApproveQuotation, useDuplicateQuotation,
  useQuoteTemplates,
} from "../hooks";
import { useAuth } from "@shared/contexts/AuthContext";
import { RecordDetailShell } from "@shared/components/RecordDetailShell";
import { ActivityTimeline } from "@shared/components/ActivityTimeline";
import { CrossModuleLink } from "@shared/components/CrossModuleLink";
import { FormField } from "@shared/components/forms/FormField";
import ProductConfigurator from "../components/ProductConfigurator";
import QuoteCommentThread from "../components/QuoteCommentThread";
import ViewTrackingBadge from "../components/ViewTrackingBadge";
import CurrencySwitcher from "../components/CurrencySwitcher";
import TaxShippingRows from "../components/TaxShippingRows";
import ESignaturePanel from "../components/ESignaturePanel";
import SendQuoteEmailModal from "../components/SendQuoteEmailModal";
import QuoteTemplateCard, { QuoteTemplate } from "../components/QuoteTemplateCard";
import QuoteVersionDiff, { type QuoteSnapshot } from "../components/QuoteVersionDiff";
import api from "@shared/lib/apiClient";
import * as apiClient from "../api";

// ── Status helpers ────────────────────────────────────────────────────────────

const STATUS_COLOR_MAP: Record<string, "green" | "yellow" | "red" | "blue" | "gray"> = {
  draft:            "gray",
  pending_approval: "yellow",
  approved:         "green",
  sent:             "blue",
  accepted:         "green",
  rejected:         "red",
  expired:          "red",
};

function formatAmt(n: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(n);
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}

// ── Template Selector Modal ───────────────────────────────────────────────────

function TemplateSelectorModal({ quoteId, onClose }: { quoteId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: templatesRaw = [], isLoading } = useQuoteTemplates();
  const templates: QuoteTemplate[] = Array.isArray(templatesRaw)
    ? templatesRaw as QuoteTemplate[]
    : ((templatesRaw as { items?: QuoteTemplate[] } | undefined)?.items ?? []);

  const apply = useMutation({
    mutationFn: (templateId: string) => apiClient.applyQuoteTemplate(templateId, quoteId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["quotations", quoteId] });
      toast.success("Template applied");
      onClose();
    },
    onError: () => toast.error("Failed to apply template"),
  });

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        background: "rgba(0,0,0,0.45)",
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: "var(--op-space-4)",
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="op-section-card" style={{ width: "min(56rem, 95vw)", maxHeight: "80vh", display: "flex", flexDirection: "column" }}>
        <div className="op-section-card__header" style={{ justifyContent: "space-between" }}>
          <span className="op-section-card__title">Choose a Template</span>
          <button className="op-btn op-btn--ghost" onClick={onClose}>Close</button>
        </div>
        <div className="op-section-card__body" style={{ overflowY: "auto", flex: 1 }}>
          {isLoading ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(12rem, 1fr))", gap: "var(--op-space-4)" }}>
              {[1, 2, 3].map(i => (
                <div key={i} className="op-skeleton" style={{ height: "12rem", borderRadius: "var(--op-radius-lg)" }} />
              ))}
            </div>
          ) : templates.length === 0 ? (
            <p className="text-muted text-sm" style={{ textAlign: "center", padding: "var(--op-space-8) 0" }}>
              No templates found. Create one in the Template Library.
            </p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(12rem, 1fr))", gap: "var(--op-space-4)" }}>
              {(templates as unknown as QuoteTemplate[]).map(t => (
                <QuoteTemplateCard key={t.id} template={t} onSelect={() => apply.mutate(t.id)} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Overview Tab ──────────────────────────────────────────────────────────────

export function QuotationOverviewTab() {
  const { id } = useParams<{ id: string }>();
  const { data: quotation, isLoading } = useQuotation(id!);
  const { user } = useAuth();
  const submit = useSubmitQuotation();
  const approve = useApproveQuotation();
  const [showConfigurator, setShowConfigurator] = useState(false);
  const [showTemplateSelector, setShowTemplateSelector] = useState(false);
  const [showSendEmail, setShowSendEmail] = useState(false);

  if (isLoading) return <div className="op-spinner" style={{ margin: "4rem auto" }} />;
  if (!quotation) return <div className="alert alert-danger">Quotation not found</div>;

  const currency: string = String(quotation.currency ?? "USD");
  const taxAmount: number = Number(quotation.taxAmount ?? quotation.tax_amount ?? 0);
  const shippingAmount: number = Number(quotation.shippingAmount ?? quotation.shipping_amount ?? 0);
  const esignStatus: string = String(quotation.esignStatus ?? quotation.esign_status ?? "not_sent");
  const viewCount: number | undefined = quotation.viewCount !== undefined ? Number(quotation.viewCount) : undefined;
  const firstViewedAt: string | undefined = quotation.firstViewedAt ?? quotation.first_viewed_at ?? undefined;
  const items: Record<string, unknown>[] = quotation.items ?? [];
  const subtotal = items.reduce(
    (s, i) => s + Number(i.qty ?? 1) * Number(i.unitPrice ?? 0) * (1 - Number(i.discount ?? 0) / 100),
    0,
  );
  const total = subtotal + taxAmount + shippingAmount;
  const isAdmin = user?.role === "admin" || user?.role === "manager";
  const hasHighDiscount = items.some(i => Number(i.discountPercent ?? i.discount ?? 0) > 20);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}>
      {/* E-Signature + Currency row */}
      <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-4)", flexWrap: "wrap" }}>
        <ESignaturePanel quoteId={id!} status={esignStatus} />
        <CurrencySwitcher quoteId={id!} value={currency} />
        <ViewTrackingBadge quoteId={id!} viewedAt={firstViewedAt} viewCount={viewCount} />
      </div>

      {hasHighDiscount && quotation.status === "draft" ? (
        <div className="op-alert op-alert--warning">
          One or more line items have a discount that may require approval. Submit for approval to proceed.
        </div>
      ) : null}

      {/* Summary cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: "var(--op-space-3)" }}>
        {(
          [
            { label: "Subtotal", value: formatAmt(subtotal, currency) },
            { label: "Tax", value: formatAmt(taxAmount, currency) },
            { label: "Shipping", value: formatAmt(shippingAmount, currency) },
            { label: "Total", value: formatAmt(total, currency) },
          ] as Array<{ label: string; value: string }>
        ).map(card => (
          <div key={card.label} className="op-section-card" style={{ padding: "var(--op-space-4)" }}>
            <div className="text-muted text-sm">{card.label}</div>
            <div style={{ fontSize: "1.25rem", fontWeight: 700, marginTop: "var(--op-space-1)" }}>{card.value}</div>
          </div>
        ))}
      </div>

      {/* Cross-module links */}
      {Boolean(quotation.opportunityId || quotation.opportunity_id) && (
        <div style={{ display: "flex", gap: "var(--op-space-2)", flexWrap: "wrap", alignItems: "center" }}>
          <span className="text-muted text-sm">Linked to:</span>
          <CrossModuleLink
            module="opportunity"
            id={String(quotation.opportunityId ?? quotation.opportunity_id)}
            label={String(quotation.opportunityName ?? quotation.opportunity_name ?? "Opportunity")}
          />
        </div>
      )}

      {/* Quick actions for draft */}
      {quotation.status === "draft" && (
        <div style={{ display: "flex", gap: "var(--op-space-2)", flexWrap: "wrap" }}>
          <button className="op-btn op-btn--secondary" onClick={() => setShowTemplateSelector(true)}>
            Apply template
          </button>
          <button className="op-btn op-btn--secondary" onClick={() => setShowConfigurator(true)}>
            Configure Bundle
          </button>
          <button className="op-btn op-btn--secondary" onClick={() => setShowSendEmail(true)}>
            Send by Email
          </button>
          <button
            className="op-btn op-btn--primary"
            disabled={submit.isPending}
            onClick={() => submit.mutate(id!)}
          >
            Submit for Approval
          </button>
        </div>
      )}
      {(quotation.status === "approved" || quotation.status === "sent") && (
        <div style={{ display: "flex", gap: "var(--op-space-2)", flexWrap: "wrap" }}>
          <button className="op-btn op-btn--secondary" onClick={() => setShowSendEmail(true)}>
            Send by Email
          </button>
        </div>
      )}
      {isAdmin && quotation.status === "pending_approval" && (
        <div>
          <button className="op-btn op-btn--primary" disabled={approve.isPending} onClick={() => approve.mutate(id!)}>
            Approve
          </button>
        </div>
      )}

      {/* Comments */}
      <QuoteCommentThread quoteId={id!} />

      {showConfigurator && (
        <ProductConfigurator quotationId={id!} onClose={() => setShowConfigurator(false)} />
      )}
      {showTemplateSelector && (
        <TemplateSelectorModal quoteId={id!} onClose={() => setShowTemplateSelector(false)} />
      )}
      {showSendEmail && (
        <SendQuoteEmailModal quoteId={id!} onClose={() => setShowSendEmail(false)} />
      )}
    </div>
  );
}

// ── Line Items Tab ────────────────────────────────────────────────────────────

export function QuotationLineItemsTab() {
  const { id } = useParams<{ id: string }>();
  const { data: quotation, isLoading } = useQuotation(id!);
  const addItem = useAddLineItem(id!);
  const deleteItem = useDeleteLineItem(id!);
  const [itemForm, setItemForm] = useState({
    description: "", sku: "", qty: "1", unitPrice: "0", discount: "0",
  });

  if (isLoading) return <div className="op-spinner" style={{ margin: "4rem auto" }} />;
  if (!quotation) return <div className="op-alert op-alert--danger">Quotation not found</div>;

  const items: Record<string, unknown>[] = quotation.items ?? [];
  const currency: string = String(quotation.currency ?? "USD");
  const taxAmount: number = Number(quotation.taxAmount ?? quotation.tax_amount ?? 0);
  const shippingAmount: number = Number(quotation.shippingAmount ?? quotation.shipping_amount ?? 0);
  const subtotal = items.reduce(
    (s, i) => s + Number(i.qty ?? 1) * Number(i.unitPrice ?? 0) * (1 - Number(i.discount ?? 0) / 100),
    0,
  );
  const total = subtotal + taxAmount + shippingAmount;

  async function handleAddItem(e: React.FormEvent) {
    e.preventDefault();
    await addItem.mutateAsync({
      ...itemForm,
      qty: Number(itemForm.qty),
      unitPrice: Number(itemForm.unitPrice),
      discount: Number(itemForm.discount),
    });
    setItemForm({ description: "", sku: "", qty: "1", unitPrice: "0", discount: "0" });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}>
      <div className="op-section-card">
        <div className="op-section-card__header">
          <span className="op-section-card__title">Line Items</span>
        </div>
        <div className="op-section-card__body" style={{ padding: 0 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--op-text-sm)" }}>
            <thead>
              <tr style={{ background: "var(--op-gray-50)" }}>
                {["Description", "SKU", "Qty", "Unit Price", "Discount", "Total", ""].map(h => (
                  <th key={h} style={{ padding: "var(--op-space-2) var(--op-space-3)", textAlign: "left", borderBottom: "1px solid var(--op-border)" }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: "var(--op-space-8)", textAlign: "center", color: "var(--op-muted)", fontSize: "var(--op-text-sm)" }}>
                    No line items yet — add one below.
                  </td>
                </tr>
              ) : (
                items.map(item => {
                  const lineTotal = Number(item.qty ?? 1) * Number(item.unitPrice ?? 0) * (1 - Number(item.discount ?? 0) / 100);
                  const skuId = String(item.skuId ?? item.sku_id ?? "");
                  const skuLabel = String(item.sku ?? item.skuCode ?? "—");
                  return (
                    <tr key={String(item.id)} style={{ borderBottom: "1px solid var(--op-border)" }}>
                      <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{String(item.description ?? "—")}</td>
                      <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                        {skuId ? (
                          <CrossModuleLink module="sku" id={skuId} label={skuLabel} />
                        ) : (
                          skuLabel
                        )}
                      </td>
                      <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{String(item.qty ?? 1)}</td>
                      <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{formatAmt(Number(item.unitPrice ?? 0), currency)}</td>
                      <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{Number(item.discount ?? 0)}%</td>
                      <td style={{ padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 600 }}>{formatAmt(lineTotal, currency)}</td>
                      <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                        <button
                          className="op-btn op-btn--destructive"
                          style={{ fontSize: "0.75rem", padding: "0.25rem 0.5rem" }}
                          onClick={() => deleteItem.mutate(String(item.id))}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="op-section-card__footer" style={{ justifyContent: "flex-end", flexDirection: "column", alignItems: "flex-end", gap: "var(--op-space-2)" }}>
          <div style={{ display: "flex", gap: "var(--op-space-6)" }}>
            <span className="text-muted text-sm">Subtotal</span>
            <span style={{ fontWeight: 600, minWidth: "6rem", textAlign: "right" }}>{formatAmt(subtotal, currency)}</span>
          </div>
          <TaxShippingRows currency={currency} taxAmount={taxAmount} shippingAmount={shippingAmount} />
          <div style={{ display: "flex", gap: "var(--op-space-6)", fontSize: "var(--op-text-lg)", fontWeight: 700, borderTop: "1px solid var(--op-border)", paddingTop: "var(--op-space-2)", marginTop: "var(--op-space-1)" }}>
            <span>Total</span>
            <span style={{ minWidth: "6rem", textAlign: "right" }}>{formatAmt(total, currency)}</span>
          </div>
        </div>
      </div>

      {/* Add Line Item form — only for drafts */}
      {quotation.status === "draft" && (
        <div className="op-section-card">
          <div className="op-section-card__header">
            <span className="op-section-card__title">Add Line Item</span>
          </div>
          <div className="op-section-card__body">
            <form
              onSubmit={handleAddItem}
              className="op-grid op-grid--weighted"
              style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr 1fr auto", gap: "var(--op-space-3)", alignItems: "end" }}
            >
              <FormField label="Description">
                <input className="op-input" value={itemForm.description} onChange={e => setItemForm(p => ({ ...p, description: e.target.value }))} required />
              </FormField>
              <FormField label="SKU">
                <input className="op-input" value={itemForm.sku} onChange={e => setItemForm(p => ({ ...p, sku: e.target.value }))} />
              </FormField>
              <FormField label="Qty">
                <input className="op-input" type="number" min="1" value={itemForm.qty} onChange={e => setItemForm(p => ({ ...p, qty: e.target.value }))} />
              </FormField>
              <FormField label="Unit Price">
                <input className="op-input" type="number" min="0" value={itemForm.unitPrice} onChange={e => setItemForm(p => ({ ...p, unitPrice: e.target.value }))} />
              </FormField>
              <FormField label="Discount %">
                <input className="op-input" type="number" min="0" max="100" value={itemForm.discount} onChange={e => setItemForm(p => ({ ...p, discount: e.target.value }))} />
              </FormField>
              <div>
                <button type="submit" className="op-btn op-btn--primary" disabled={addItem.isPending}>Add</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Approvals Tab ─────────────────────────────────────────────────────────────

interface ApprovalHistoryEntry {
  id: string;
  approverName: string;
  decision: "approved" | "rejected" | "pending";
  comment?: string;
  timestamp: string;
  level?: number;
}

export function QuotationApprovalsTab() {
  const { id } = useParams<{ id: string }>();
  const { data, isLoading } = useQuery<{ approvalHistory?: ApprovalHistoryEntry[]; pendingApproval?: unknown }>({
    queryKey: ["quotations", id, "approvals"],
    queryFn: () => api.get(`/api/quotations/${id}`).then(r => r.data),
    enabled: !!id,
  });

  const history: ApprovalHistoryEntry[] = data?.approvalHistory ?? [];

  const DECISION_STYLES: Record<string, { color: string; bg: string; icon: string }> = {
    approved: { color: "var(--op-success)", bg: "var(--op-accent-lt)", icon: "A" },
    rejected: { color: "var(--op-danger)", bg: "var(--op-danger-bg)", icon: "R" },
    pending:  { color: "var(--op-warning)", bg: "var(--op-warning-bg)", icon: "…" },
  };

  if (isLoading) return <div className="op-spinner" style={{ margin: "4rem auto" }} />;

  return (
    <div className="op-section-card" style={{ padding: "var(--op-space-6)" }}>
      <h3 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "var(--op-space-4)" }}>Approval History</h3>
      {history.length === 0 ? (
        <p className="text-muted text-sm">No approval history yet.</p>
      ) : (
        <div style={{ position: "relative", paddingLeft: "var(--op-space-6)" }}>
          <div style={{ position: "absolute", left: "11px", top: "8px", bottom: "8px", width: "2px", background: "var(--op-border)" }} />
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}>
            {history.map((entry, idx) => {
              const style = DECISION_STYLES[entry.decision] ?? DECISION_STYLES.pending;
              return (
                <div key={entry.id ?? idx} style={{ position: "relative", display: "flex", gap: "var(--op-space-3)" }}>
                  <div style={{ position: "absolute", left: "-22px", top: "2px", width: "22px", height: "22px", borderRadius: "50%", background: style.bg, border: `2px solid ${style.color}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.65rem", flexShrink: 0 }}>
                    {style.icon}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", flexWrap: "wrap" }}>
                      <span style={{ fontWeight: 600, fontSize: "0.875rem" }}>{entry.approverName}</span>
                      <span style={{ fontSize: "0.75rem", fontWeight: 600, color: style.color, background: style.bg, padding: "0.1rem 0.5rem", borderRadius: "9999px" }}>
                        {entry.decision.charAt(0).toUpperCase() + entry.decision.slice(1)}
                      </span>
                      {entry.level !== undefined && (
                        <span className="text-muted" style={{ fontSize: "0.75rem" }}>Level {entry.level}</span>
                      )}
                      <span className="text-muted" style={{ fontSize: "0.75rem", marginLeft: "auto" }}>
                        {new Date(entry.timestamp).toLocaleString()}
                      </span>
                    </div>
                    {entry.comment && (
                      <p className="text-sm text-muted" style={{ marginTop: "var(--op-space-1)", padding: "var(--op-space-2) var(--op-space-3)", background: "var(--op-gray-50)", borderRadius: "var(--op-radius-lg)", borderLeft: `3px solid ${style.color}` }}>
                        &quot;{entry.comment}&quot;
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Versions Tab ──────────────────────────────────────────────────────────────

interface QuoteVersion {
  id: string;
  versionNumber: number;
  snapshot: QuoteSnapshot;
  createdById: string;
  createdAt: string;
}

export function QuotationVersionsTab() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();

  const { data: versions = [], isLoading } = useQuery<QuoteVersion[]>({
    queryKey: ["quotations", id, "versions"],
    queryFn: () => api.get(`/api/quotations/${id}/versions`).then(r => r.data),
    enabled: !!id,
  });

  const saveVersion = useMutation({
    mutationFn: () => api.post(`/api/quotations/${id}/versions`).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["quotations", id, "versions"] }); toast.success("Version saved"); },
    onError: () => toast.error("Failed to save version"),
  });

  const restoreVersion = useMutation({
    mutationFn: (versionId: string) => api.post(`/api/quotations/${id}/versions/${versionId}/restore`).then(r => r.data),
    onSuccess: (data: { restoredFromVersion?: number }) => {
      qc.invalidateQueries({ queryKey: ["quotations", id] });
      qc.invalidateQueries({ queryKey: ["quotations", id, "versions"] });
      toast.success(`Restored to version ${data.restoredFromVersion ?? ""}`);
    },
    onError: () => toast.error("Failed to restore version"),
  });

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<QuoteVersion | null>(null);
  const latestVersion = versions[0] ?? null;

  if (isLoading) return <div className="op-spinner" style={{ margin: "4rem auto" }} />;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h3 style={{ fontSize: "1rem", fontWeight: 700, margin: 0 }}>Version History</h3>
          <p className="text-muted text-sm" style={{ marginTop: "var(--op-space-1)" }}>
            {versions.length} saved version{versions.length !== 1 ? "s" : ""}
          </p>
        </div>
        <button className="op-btn op-btn--primary" onClick={() => saveVersion.mutate()} disabled={saveVersion.isPending}>
          {saveVersion.isPending ? "Saving…" : "Save Current Version"}
        </button>
      </div>

      {versions.length === 0 ? (
        <div className="op-section-card" style={{ textAlign: "center", padding: "var(--op-space-12)" }}>
          <p style={{ fontWeight: 600, marginBottom: "var(--op-space-1)" }}>No versions saved yet</p>
          <p className="text-muted text-sm">Save a version to track changes over time.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-3)" }}>
          {versions.map((v, idx) => {
            const isLatest = idx === 0;
            const isExpanded = expandedId === v.id;
            const canDiff = !isLatest && !!latestVersion;
            return (
              <div key={v.id} className="op-section-card" style={{ overflow: "hidden" }}>
                <div
                  style={{ display: "flex", alignItems: "center", gap: "var(--op-space-4)", padding: "var(--op-space-3) var(--op-space-4)", cursor: canDiff ? "pointer" : "default", background: isExpanded ? "var(--op-gray-50)" : undefined }}
                  onClick={() => canDiff && setExpandedId(prev => prev === v.id ? null : v.id)}
                >
                  <div style={{ width: "2.5rem", height: "2.5rem", borderRadius: "50%", background: isLatest ? "var(--op-badge-blue)" : "var(--op-gray-50)", border: isLatest ? "none" : "2px solid var(--op-border)", color: isLatest ? "#fff" : "var(--op-muted)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: "0.8rem", flexShrink: 0 }}>
                    v{v.versionNumber}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)" }}>
                      <span style={{ fontWeight: 600 }}>Version {v.versionNumber}</span>
                      {isLatest && <span className="op-badge op-badge--blue" style={{ fontSize: "0.65rem" }}>Latest</span>}
                    </div>
                    <div className="text-muted text-sm" style={{ marginTop: "2px" }}>{new Date(v.createdAt).toLocaleString()}</div>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>
                      {v.snapshot.quote.currency} {parseFloat(v.snapshot.quote.total).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-muted" style={{ fontSize: "0.75rem" }}>{v.snapshot.lineItems.length} line item{v.snapshot.lineItems.length !== 1 ? "s" : ""}</div>
                  </div>
                  <div style={{ display: "flex", gap: "var(--op-space-2)", flexShrink: 0 }} onClick={e => e.stopPropagation()}>
                    {canDiff && (
                      <button className="op-btn op-btn--secondary" style={{ fontSize: "0.8rem", padding: "0.25rem 0.75rem" }} onClick={() => setExpandedId(prev => prev === v.id ? null : v.id)}>
                        {isExpanded ? "Hide Diff" : "View Diff"}
                      </button>
                    )}
                    {!isLatest && (
                      <button className="op-btn op-btn--destructive" style={{ fontSize: "0.8rem", padding: "0.25rem 0.75rem" }} onClick={e => { e.stopPropagation(); setConfirmRestore(v); }} disabled={restoreVersion.isPending}>
                        ↩ Restore
                      </button>
                    )}
                  </div>
                </div>
                {isExpanded && canDiff && latestVersion && (
                  <div style={{ borderTop: "1px solid var(--op-border)", padding: "var(--op-space-4)" }}>
                    <p style={{ fontSize: "0.8rem", color: "var(--op-muted)", marginBottom: "var(--op-space-3)" }}>
                      Comparing v{v.versionNumber} (left) against v{latestVersion.versionNumber} — Latest (right)
                    </p>
                    <QuoteVersionDiff versionA={v} versionB={latestVersion} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {confirmRestore && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
          <div className="op-section-card" style={{ maxWidth: "420px", width: "90%", padding: "var(--op-space-6)" }}>
            <h2 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: "var(--op-space-3)" }}>Restore Version {confirmRestore.versionNumber}?</h2>
            <p className="text-muted text-sm" style={{ marginBottom: "var(--op-space-4)" }}>
              This will overwrite the current quote with the snapshot from <strong>Version {confirmRestore.versionNumber}</strong> (saved {new Date(confirmRestore.createdAt).toLocaleString()}).
            </p>
            <div style={{ display: "flex", gap: "var(--op-space-3)", justifyContent: "flex-end" }}>
              <button className="op-btn op-btn--secondary" onClick={() => setConfirmRestore(null)} disabled={restoreVersion.isPending}>Cancel</button>
              <button className="op-btn op-btn--destructive" onClick={() => restoreVersion.mutate(confirmRestore.id, { onSettled: () => setConfirmRestore(null) })} disabled={restoreVersion.isPending}>
                {restoreVersion.isPending ? "Restoring…" : "Yes, Restore"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Activity Tab ──────────────────────────────────────────────────────────────

export function QuotationActivityTab() {
  const { id } = useParams<{ id: string }>();
  const { data, isLoading } = useQuery({
    queryKey: ["quotations", id, "activity"],
    queryFn: () => api.get(`/api/quotations/${id}/activity`).then(r => r.data),
    enabled: !!id,
  });

  return (
    <div className="op-section-card" style={{ padding: "var(--op-space-6)" }}>
      <ActivityTimeline events={data ?? []} isLoading={isLoading} emptyMessage="No activity recorded yet." />
    </div>
  );
}

// ── Shell (parent route) ──────────────────────────────────────────────────────

export default function QuotationDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: quotation, isLoading } = useQuotation(id!);
  const duplicate = useDuplicateQuotation();

  if (isLoading) {
    return (
      <div className="op-page-container">
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {[40, 100, 48, 300].map((h, i) => (
            <div key={i} style={{ height: h, background: "var(--op-bg)", borderRadius: 8 }} />
          ))}
        </div>
      </div>
    );
  }

  if (!quotation) return <div className="op-alert op-alert--danger">Quotation not found</div>;

  const base = `/quotations/list/${id}`;
  const statusColor = STATUS_COLOR_MAP[String(quotation.status ?? "draft")] ?? "gray";

  const tabs = [
    { id: "overview",   label: t("common.overview", "Overview"),     href: `${base}/overview` },
    { id: "line-items", label: t("quotations.lineItems", "Line Items"), href: `${base}/line-items` },
    { id: "approvals",  label: t("quotations.approvals", "Approvals"), href: `${base}/approvals` },
    { id: "versions",   label: t("quotations.versions", "Versions"),   href: `${base}/versions` },
    { id: "activity",   label: t("common.activity", "Activity"),       href: `${base}/activity` },
  ];

  async function handleDuplicate() {
    const result = await duplicate.mutateAsync(id!) as { quotation?: { id?: string }; id?: string } | undefined;
    navigate(`/quotations/list/${result?.quotation?.id ?? result?.id ?? ""}`);
  }

  return (
    <RecordDetailShell
      breadcrumbs={[
        { label: t("nav.quotations", "Quotations"), href: "/quotations" },
        { label: t("quotations.list", "Quotes"), href: "/quotations/list" },
        { label: `Quote #${String(quotation.quoteNumber ?? id)}`, href: base },
      ]}
      title={`Quote #${String(quotation.quoteNumber ?? id)}`}
      subtitle={String(quotation.title ?? quotation.name ?? "")}
      status={{ label: String(quotation.status ?? "draft").replace(/_/g, " "), color: statusColor }}
      actions={[
        { label: "Duplicate", onClick: handleDuplicate, variant: "secondary" },
        { label: "Preview", onClick: () => navigate(`/quotations/${id}/preview`), variant: "secondary" },
        { label: "Build", onClick: () => navigate(`/quotations/${id}/build`), variant: "primary" },
      ]}
      tabs={tabs}
    >
      <Outlet />
    </RecordDetailShell>
  );
}
