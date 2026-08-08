import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate } from "react-router-dom";
import { usePresale, useSubmitPresale, useApprovePresale, useBOM, useAddBOMItem, useDeleteBOMItem } from "../hooks";
import type { PresaleRecord } from "../hooks";
import { useAuth } from "@shared/contexts/AuthContext";
import { FormField } from "@shared/components/forms/FormField";
import { ActivityFeed } from "@shared/components/ActivityFeed";
import { X } from "lucide-react";

const STATUS_COLORS: Record<string, string> = {
  draft: "gray", submitted: "blue", in_review: "yellow", approved: "green", rejected: "red",
};

type Tab = "Overview" | "Bill of Materials" | "Activity";
const TABS: Tab[] = ["Overview", "Bill of Materials", "Activity"];

export default function PresalesDetail() {
  const { t: _t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<Tab>("Overview");
  const [newItem, setNewItem] = useState({ description: "", vendor: "", partNumber: "", qty: "1", unitPrice: "0" });

  const { data: presaleRaw, isLoading } = usePresale(id!);
  const presale = presaleRaw as PresaleRecord | undefined;
  const { data: bom } = useBOM(id!);
  const submitPresale = useSubmitPresale();
  const approvePresale = useApprovePresale();
  const addItem = useAddBOMItem(id!);
  const deleteItem = useDeleteBOMItem(id!);

  if (isLoading) return <div className="op-spinner" style={{ margin: "4rem auto" }} />;
  if (!presale) return <div className="op-alert op-alert--danger">Request not found</div>;

  const bomItems: Record<string, unknown>[] = Array.isArray(bom)
    ? bom as Record<string, unknown>[]
    : ((bom as { items?: Record<string, unknown>[] } | undefined)?.items ?? []);
  const bomTotal = bomItems.reduce((s, i) => s + Number(i.qty ?? 1) * Number(i.unitPrice ?? 0), 0);

  const isAdmin = user?.role === "admin" || user?.role === "manager";

  async function handleAddItem(e: React.FormEvent) {
    e.preventDefault();
    await addItem.mutateAsync({ ...newItem, qty: Number(newItem.qty), unitPrice: Number(newItem.unitPrice) });
    setNewItem({ description: "", vendor: "", partNumber: "", qty: "1", unitPrice: "0" });
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{String(presale.title ?? `Request #${id}`)}</h1>
          <span className={`op-badge op-badge--${STATUS_COLORS[String(presale.status)] ?? "gray"}`}>{String(presale.status)}</span>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--secondary" onClick={() => navigate("/presales")}>Back</button>
          {presale.status === "draft" && (
            <button className="op-btn op-btn--primary" disabled={submitPresale.isPending} onClick={() => submitPresale.mutate(id!)}>
              Submit for Review
            </button>
          )}
          {isAdmin && (presale.status === "submitted" || presale.status === "in_review") && (
            <button className="op-btn op-btn--primary" disabled={approvePresale.isPending} onClick={() => approvePresale.mutate(id!)}>
              Approve
            </button>
          )}
        </div>
      </div>

      <div className="op-tabs" style={{ marginBottom: "var(--op-space-4)" }}>
        {TABS.map(t => (
          <button key={t} className={`op-tab ${activeTab === t ? "op-tab--active" : ""}`} onClick={() => setActiveTab(t)}>{t}</button>
        ))}
      </div>

      {activeTab === "Overview" && (
        <div className="op-section-card">
            <div className="op-section-card__body">
              <div className="op-detail-grid">
                {[
                  ["Customer",     presale.customerName],
                  ["Status",       presale.status],
                  ["Assigned SE",  presale.assignedTo],
                  ["Close Date",   presale.expectedCloseDate],
                  ["Description",  presale.description],
                ].map(([label, value]) => (
                  <div key={String(label)} className="detail-item">
                    <span className="op-detail-grid__label">{label}</span>
                    <span className="op-detail-grid__value">{value ?? "—"}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
      )}

      {activeTab === "Bill of Materials" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}>
          <div className="op-section-card">
            <div className="op-section-card__header">
              <span className="op-section-card__title">BOM Items</span>
              <span style={{ fontWeight: 600 }}>Total: ${bomTotal.toLocaleString()}</span>
            </div>
            <div className="op-section-card__body" style={{ padding: 0, overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--op-text-sm)" }}>
                <thead>
                  <tr style={{ background: "var(--op-bg)" }}>
                    {["Vendor","Part #","Description","Qty","Unit Price","Total",""].map(h => (
                      <th key={h} style={{ padding: "var(--op-space-2) var(--op-space-3)", textAlign: "left", fontWeight: 600, borderBottom: "1px solid var(--op-border)" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bomItems.map((item) => (
                    <tr key={String(item.id)} style={{ borderBottom: "1px solid var(--op-border)" }}>
                      <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{String(item.vendor ?? "—")}</td>
                      <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{String(item.partNumber ?? "—")}</td>
                      <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{String(item.description ?? "—")}</td>
                      <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>{String(item.qty ?? 1)}</td>
                      <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>${Number(item.unitPrice ?? 0).toLocaleString()}</td>
                      <td style={{ padding: "var(--op-space-2) var(--op-space-3)", fontWeight: 600 }}>${(Number(item.qty ?? 1) * Number(item.unitPrice ?? 0)).toLocaleString()}</td>
                      <td style={{ padding: "var(--op-space-2) var(--op-space-3)" }}>
                        <button className="op-btn op-btn--destructive" style={{ fontSize: "0.75rem", padding: "0.25rem 0.5rem" }} onClick={() => deleteItem.mutate(String(item.id))}><X size={14} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="op-section-card">
            <div className="op-section-card__header"><span className="op-section-card__title">Add Item</span></div>
            <div className="op-section-card__body">
              <form onSubmit={handleAddItem} className="grid-weighted" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto auto auto", gap: "var(--op-space-3)", alignItems: "end" }}>
                <FormField label="Description">
                  <input className="op-input" value={newItem.description} onChange={e => setNewItem(p => ({ ...p, description: e.target.value }))} required />
                </FormField>
                <FormField label="Vendor">
                  <input className="op-input" value={newItem.vendor} onChange={e => setNewItem(p => ({ ...p, vendor: e.target.value }))} />
                </FormField>
                <FormField label="Part #">
                  <input className="op-input" value={newItem.partNumber} onChange={e => setNewItem(p => ({ ...p, partNumber: e.target.value }))} />
                </FormField>
                <FormField label="Qty">
                  <input className="op-input" type="number" min="1" style={{ width: "5rem" }} value={newItem.qty} onChange={e => setNewItem(p => ({ ...p, qty: e.target.value }))} />
                </FormField>
                <FormField label="Unit Price">
                  <input className="op-input" type="number" min="0" style={{ width: "8rem" }} value={newItem.unitPrice} onChange={e => setNewItem(p => ({ ...p, unitPrice: e.target.value }))} />
                </FormField>
                <div>
                  <button type="submit" className="op-btn op-btn--primary" disabled={addItem.isPending}>Add</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {activeTab === "Activity" && (
          <div className="op-section-card">
            <div className="op-section-card__header"><span className="op-section-card__title">Activity</span></div>
            <div className="op-section-card__body">
            <ActivityFeed resourceType="presales_request" resourceId={id!} />
          </div>
        </div>
      )}
    </div>
  );
}

