import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Wrench } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { equipmentApi } from "../api";
import { format } from "date-fns";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

const STATUS_BADGE_VARIANTS: Record<string, string> = {
  active: "green", inactive: "gray", under_maintenance: "yellow", decommissioned: "red",
};

export default function EquipmentList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: "", serialNumber: "", model: "", manufacturer: "", category: "", location: "", customerName: "" });

  const { data = [], isLoading } = useQuery({
    queryKey: ["equipment", { status }],
    queryFn: () => equipmentApi.list(status ? { status } : undefined),
  });

  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => equipmentApi.create(data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["equipment"] }); toast.success(t("service.equipmentAdded", "Equipment added")); setShowForm(false); setForm({ name: "", serialNumber: "", model: "", manufacturer: "", category: "", location: "", customerName: "" }); },
    onError: () => toast.error(t("service.failedToAddEquipment", "Failed to add equipment")),
  });

  let items: Record<string, unknown>[] = Array.isArray(data) ? data : (data as { items?: Record<string, unknown>[] } | undefined)?.items ?? [];
  if (search) {
    const q = search.toLowerCase();
    items = items.filter(e => String(e["name"] ?? "").toLowerCase().includes(q) || String(e["serialNumber"] ?? "").toLowerCase().includes(q));
  }

  const set = (field: string) => (e: React.ChangeEvent<HTMLInputElement>) => setForm(f => ({ ...f, [field]: e.target.value }));

  const activeCount = items.filter(e => e["status"] === "active").length;
  const maintenanceCount = items.filter(e => e["status"] === "under_maintenance").length;

  return (
    <ListPageLayout
      title={t("service.equipment", "Equipment")}
      subtitle={t("service.equipmentSubtitle", "Manage service equipment and maintenance schedules")}
      icon={Wrench}
      onCreateNew={() => setShowForm(true)}
      createButtonLabel={t("service.addEquipment", "Add Equipment")}
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder={t("actions.searchEquipment", "Search equipment…")}
      isLoading={isLoading}
      showEmptyState={items.length === 0 && !showForm}
      emptyState={{
        icon: Wrench,
        title: t("service.noEquipmentFound", "No equipment found"),
        description: search || status ? t("service.tryAdjustingFilters", "Try adjusting your filters") : t("service.addFirstEquipment", "Add your first equipment to get started"),
        actions: !search && !status ? (
          <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowForm(true)}>
            + {t("service.addFirstEquipment", "Add first equipment")}
          </button>
        ) : undefined,
      }}
    >
      <div className="op-stats-grid op-mb-lg">
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("service.totalEquipment", "Total Equipment")}</div><div className="op-stat-card__value">{items.length}</div></div></div>
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("status.active", "Active")}</div><div className="op-stat-card__value">{activeCount}</div></div></div>
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("service.underMaintenance", "Under Maintenance")}</div><div className="op-stat-card__value">{maintenanceCount}</div></div></div>
      </div>

      <div className="op-filter-bar op-border-b op-border-light">
        <select className="op-input op-select--sm" value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          {["active","inactive","under_maintenance","decommissioned"].map(s => <option key={s} value={s}>{s.replace(/_/g," ")}</option>)}
        </select>
        {(search || status) && (
          <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => { setSearch(""); setStatus(""); }}>
            Clear filters
          </button>
        )}
      </div>

      {showForm && (
        <form onSubmit={(e) => { e.preventDefault(); createMutation.mutate({ ...form, serialNumber: form.serialNumber || undefined, model: form.model || undefined, manufacturer: form.manufacturer || undefined, category: form.category || undefined, location: form.location || undefined }); }} className="op-section-card op-mb-md">
          <div className="op-section-card__body op-stack op-stack--gap-md">
            <div className="op-grid op-grid--3 op-gap-md">
              <div className="op-form-field"><label className="op-form-field__label"><span className="op-form-field__req">*</span> {t("common.name", "Name")}</label><input className="op-input" value={form.name} onChange={set("name")} required /></div>
              <div className="op-form-field"><label className="op-form-field__label">Serial Number</label><input className="op-input" value={form.serialNumber} onChange={set("serialNumber")} /></div>
              <div className="op-form-field"><label className="op-form-field__label">Model</label><input className="op-input" value={form.model} onChange={set("model")} /></div>
              <div className="op-form-field"><label className="op-form-field__label">Manufacturer</label><input className="op-input" value={form.manufacturer} onChange={set("manufacturer")} /></div>
              <div className="op-form-field"><label className="op-form-field__label">Category</label><input className="op-input" value={form.category} onChange={set("category")} /></div>
              <div className="op-form-field"><label className="op-form-field__label">Location</label><input className="op-input" value={form.location} onChange={set("location")} /></div>
            </div>
            <div className="op-inline op-inline--gap-sm op-pt-sm op-border-t op-border-light">
              <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createMutation.isPending || !form.name.trim()}>
                {createMutation.isPending ? "Adding…" : "Add Equipment"}
              </button>
              <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={() => setShowForm(false)}>
                Cancel
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="op-table-wrapper">
        <table className="op-table">
          <thead><tr><th>Name</th><th>Serial</th><th>Model</th><th>Location</th><th>Status</th><th>Last Serviced</th></tr></thead>
          <tbody>
            {items.map(eq => (
              <tr key={String(eq["id"])} onClick={() => navigate(`/service/equipment/${eq["id"]}`)} className="op-table-tr--clickable">
                <td><div className="op-font-semibold op-text-accent">{String(eq["name"] ?? "—")}</div>
                  {Boolean(eq["manufacturer"]) && <div className="op-text-xs op-text-muted">{String(eq["manufacturer"])}</div>}
                </td>
                <td className="op-font-mono op-text-xs op-text-muted">{String(eq["serialNumber"] ?? "—")}</td>
                <td className="op-text-sm op-text-muted">{String(eq["model"] ?? "—")}</td>
                <td className="op-text-sm op-text-muted">{String(eq["location"] ?? "—")}</td>
                <td><span className={`op-badge op-badge--${STATUS_BADGE_VARIANTS[String(eq["status"])] ?? "gray"}`}>{String(eq["status"] ?? "—").replace(/_/g," ")}</span></td>
                <td className="op-text-xs op-text-muted">
                  {eq["lastServicedAt"] ? format(new Date(String(eq["lastServicedAt"])), "MMM d, yyyy") : "Never"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ListPageLayout>
  );
}