import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

interface ProcurementConfig {
  poPrefix: string;
  defaultPaymentTermsDays: number;
  requireApprovalAbove: number;
  threeWayMatchEnabled: boolean;
  autoCreatePOFromRequisition: boolean;
  lowStockAlertThreshold: number;
  defaultLeadTimeDays: number;
  vendorScoreWeightDelivery: number;
  vendorScoreWeightQuality: number;
  vendorScoreWeightPrice: number;
}

const card: React.CSSProperties = {
  background: "#fff", border: "1px solid var(--op-border)", borderRadius: 12,
  overflow: "hidden", boxShadow: "0 1px 4px rgba(0,0,0,0.06)", marginBottom: "1.25rem" };
const cardHeader: React.CSSProperties = { padding: "1rem 1.25rem", borderBottom: "1px solid var(--op-border)" };
const cardBody: React.CSSProperties = { padding: "1.25rem" };
const lbl: React.CSSProperties = { display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--op-gray-700)", marginBottom: 4 };
const inp: React.CSSProperties = { width: "100%", padding: "0.375rem 0.625rem", border: "1px solid var(--op-border-strong)", borderRadius: 6, fontSize: "0.8125rem", fontFamily: "inherit", boxSizing: "border-box" };

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", cursor: "pointer", fontSize: "0.8125rem", marginBottom: "0.75rem" }}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export default function SettingsProcurement() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: config, isLoading } = useQuery<ProcurementConfig>({
    queryKey: ["config-settings", "procurement"],
    queryFn: () => api.get("/api/config/settings/procurement").then(r => r.data.value ?? {}) });

  
  const [form, setForm] = useState<ProcurementConfig>({
    poPrefix: "PO-",
    defaultPaymentTermsDays: 30,
    requireApprovalAbove: 5000,
    threeWayMatchEnabled: true,
    autoCreatePOFromRequisition: false,
    lowStockAlertThreshold: 10,
    defaultLeadTimeDays: 7,
    vendorScoreWeightDelivery: 40,
    vendorScoreWeightQuality: 40,
    vendorScoreWeightPrice: 20 });

  React.useEffect(() => { if (config) setForm(config); }, [config]);

  const save = useMutation({
    mutationFn: () => api.put("/api/config/settings/procurement", { value: form }).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["config-settings", "procurement"] }); toast.success("Procurement settings saved"); },
    onError: () => toast.error("Failed to save procurement settings") });

  const totalWeight = form.vendorScoreWeightDelivery + form.vendorScoreWeightQuality + form.vendorScoreWeightPrice;

  if (isLoading) return <div style={{ padding: "2rem", textAlign: "center", color: "var(--op-muted)" }}>Loading…</div>;

  return (
    <div>
      <div style={card}>
        <div style={cardHeader}>
          <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>Purchase Orders</h3>
          <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>PO numbering, approval thresholds, and matching</p>
        </div>
        <div style={cardBody}>
          <div className="grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
            <div>
              <label style={lbl}>PO number prefix</label>
              <input style={inp} value={form.poPrefix} onChange={e => setForm(f => ({ ...f, poPrefix: e.target.value }))} placeholder="PO-" />
            </div>
            <div>
              <label style={lbl}>Default payment terms (days)</label>
              <input style={inp} type="number" min={0} value={form.defaultPaymentTermsDays}
                onChange={e => setForm(f => ({ ...f, defaultPaymentTermsDays: parseInt(e.target.value) || 0 }))} />
            </div>
            <div>
              <label style={lbl}>Require approval above ($)</label>
              <input style={inp} type="number" min={0} value={form.requireApprovalAbove}
                onChange={e => setForm(f => ({ ...f, requireApprovalAbove: parseFloat(e.target.value) || 0 }))} />
            </div>
          </div>
          <Toggle checked={form.threeWayMatchEnabled} onChange={v => setForm(f => ({ ...f, threeWayMatchEnabled: v }))} label="Enable 3-way matching (PO → receipt → invoice)" />
          <Toggle checked={form.autoCreatePOFromRequisition} onChange={v => setForm(f => ({ ...f, autoCreatePOFromRequisition: v }))} label="Auto-create PO from approved purchase requisitions" />
        </div>
      </div>

      <div style={card}>
        <div style={cardHeader}>
          <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>Inventory</h3>
          <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>Stock alert thresholds and lead times</p>
        </div>
        <div style={cardBody}>
          <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
            <div>
              <label style={lbl}>Low stock alert threshold (units)</label>
              <input style={inp} type="number" min={0} value={form.lowStockAlertThreshold}
                onChange={e => setForm(f => ({ ...f, lowStockAlertThreshold: parseInt(e.target.value) || 0 }))} />
            </div>
            <div>
              <label style={lbl}>Default supplier lead time (days)</label>
              <input style={inp} type="number" min={0} value={form.defaultLeadTimeDays}
                onChange={e => setForm(f => ({ ...f, defaultLeadTimeDays: parseInt(e.target.value) || 0 }))} />
            </div>
          </div>
        </div>
      </div>

      <div style={card}>
        <div style={cardHeader}>
          <h3 style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--op-text)" }}>Vendor Scoring</h3>
          <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--op-muted)" }}>
            Weight distribution for vendor performance score
            {totalWeight !== 100 && <span style={{ color: "var(--op-badge-red)", marginLeft: "0.5rem" }}>(weights must sum to 100, currently {totalWeight})</span>}
          </p>
        </div>
        <div style={cardBody}>
          <div className="grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1rem" }}>
            <div>
              <label style={lbl}>Delivery reliability (%)</label>
              <input style={inp} type="number" min={0} max={100} value={form.vendorScoreWeightDelivery}
                onChange={e => setForm(f => ({ ...f, vendorScoreWeightDelivery: parseInt(e.target.value) || 0 }))} />
            </div>
            <div>
              <label style={lbl}>Quality (%)</label>
              <input style={inp} type="number" min={0} max={100} value={form.vendorScoreWeightQuality}
                onChange={e => setForm(f => ({ ...f, vendorScoreWeightQuality: parseInt(e.target.value) || 0 }))} />
            </div>
            <div>
              <label style={lbl}>Price competitiveness (%)</label>
              <input style={inp} type="number" min={0} max={100} value={form.vendorScoreWeightPrice}
                onChange={e => setForm(f => ({ ...f, vendorScoreWeightPrice: parseInt(e.target.value) || 0 }))} />
            </div>
          </div>
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button onClick={() => save.mutate()} disabled={save.isPending || totalWeight !== 100}
          title={totalWeight !== 100 ? "Vendor score weights must sum to 100" : undefined}
          style={{ padding: "0.5rem 1.25rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: 6, fontSize: "0.875rem", fontWeight: 600, cursor: "pointer", fontFamily: "inherit", opacity: totalWeight !== 100 ? 0.6 : 1 }}>
          {save.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save changes")}
        </button>
      </div>
    </div>
  );
}


