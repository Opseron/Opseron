import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useVendors, useCreateVendor } from "../hooks";
import { FormField } from "@shared/components/forms/FormField";
import { useTranslation } from "react-i18next";
import { Package } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";

function VendorIcon({ size = 20, color = "var(--op-accent)" }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M20 6h-2.18c.07-.44.18-.88.18-1.35C18 2.53 15.47 0 12.35 0c-1.7 0-3.21.78-4.22 2l-1.13 1.35L5.87 2C4.86.78 3.35 0 1.65 0H0v2h1.65c1.07 0 2.04.5 2.68 1.35L6.5 5.5 4.33 8.15C3.69 8.99 2.72 9.5 1.65 9.5H0v2h1.65c1.7 0 3.21-.78 4.22-2l1.13-1.35 1.13 1.35c1.01 1.22 2.52 2 4.22 2 3.12 0 5.65-2.53 5.65-5.65 0-.47-.11-.91-.18-1.35H20V6z" fill={color}/>
    </svg>
  );
}

export default function VendorsList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: "", category: "", tier: "authorized", website: "" });

  const params: Record<string, string> = {};
  if (search) params.search = search;

  const { data, isLoading } = useVendors(params);
  const createVendor = useCreateVendor();
  const dataAny = data as
    | Record<string, unknown>[]
    | { items?: Record<string, unknown>[]; vendors?: Record<string, unknown>[] }
    | undefined;
  const vendors: Record<string, unknown>[] = Array.isArray(dataAny)
    ? dataAny
    : (dataAny?.items ?? dataAny?.vendors ?? []);

  const set = (field: string) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm(p => ({ ...p, [field]: e.target.value }));

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const result = await createVendor.mutateAsync(form);
    const resultAny = result as { vendor?: { id?: string | number }; id?: string | number } | undefined;
    setShowCreate(false);
    navigate(`/vendors/${String(resultAny?.vendor?.id ?? resultAny?.id ?? "")}`);
  }

  const activeCount = vendors.filter(v => String(v.status ?? "active") === "active").length;
  const platinumCount = vendors.filter(v => v.tier === "platinum").length;
  const goldCount = vendors.filter(v => v.tier === "gold").length;

  return (
    <>
      <ListPageLayout
        title={t("vendors.title", "Vendors")}
        subtitle={t("vendors.manageVendors", "Manage technology vendors and partner relationships")}
        icon={Package}
        onCreateNew={() => setShowCreate(true)}
        createButtonLabel={t("vendors.addVendor", "Add Vendor")}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t("actions.search", "Search vendors…")}
        isLoading={isLoading}
        showEmptyState={vendors.length === 0}
        emptyState={{
          icon: Package,
          title: t("vendors.noVendors", "No vendors yet"),
          description: t("vendors.noVendorsDesc", "Add your first technology vendor to get started."),
          actions: (
            <button
              className="op-btn op-btn--primary op-btn--sm"
              onClick={() => setShowCreate(true)}
            >
              + {t("vendors.addVendor", "Add vendor")}
            </button>
          ),
        }}
      >
        {/* Stats */}
        <div className="op-grid--4 op-gap-md op-mb-md">
          <div className="op-kpi">
            <div className="op-kpi__label">{t("vendors.totalVendors", "Total Vendors")}</div>
            <div className="op-kpi__value">{vendors.length}</div>
          </div>
          <div className="op-kpi">
            <div className="op-kpi__label">{t("status.active", "Active")}</div>
            <div className="op-kpi__value">{activeCount}</div>
          </div>
          <div className="op-kpi">
            <div className="op-kpi__label">{t("vendors.platinum", "Platinum")}</div>
            <div className="op-kpi__value">{platinumCount}</div>
          </div>
          <div className="op-kpi">
            <div className="op-kpi__label">{t("vendors.gold", "Gold")}</div>
            <div className="op-kpi__value">{goldCount}</div>
          </div>
        </div>

        {/* Table */}
        <div className="op-table-wrapper">
          <table className="op-table">
            <thead>
              <tr>
                {[
                  { key: "vendorName", label: t("common.tableHeaders.vendorName", "Vendor Name") },
                  { key: "category", label: t("common.tableHeaders.category", "Category") },
                  { key: "tier", label: t("common.tableHeaders.tier", "Tier") },
                  { key: "website", label: t("common.tableHeaders.website", "Website") },
                  { key: "status", label: t("common.tableHeaders.status", "Status") },
                ].map(h => (
                  <th key={h.key} className="op-table-th--sortable">
                    {h.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {vendors.map((vendor) => {
                const tier = String(vendor.tier ?? "authorized");
                const isActive = String(vendor.status ?? "active") === "active";
                const tierBadgeClass = tier === "platinum" ? "op-badge--purple" : tier === "gold" ? "op-badge--warning" : tier === "silver" ? "op-badge--neutral" : "op-badge--primary";
                return (
                  <tr
                    key={String(vendor.id)}
                    onClick={() => navigate(`/vendors/${String(vendor.id)}`)}
                    className="op-table-tr--clickable"
                  >
                    <td className="op-table-td--metric">
                      <div className="op-inline op-inline--align-center" style={{ gap: "var(--op-space-2)" }}>
                        <div style={{ width: 32, height: 32, borderRadius: "var(--op-radius-lg)", background: "var(--op-accent-lt)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          <VendorIcon size={16} color="var(--op-accent)" />
                        </div>
                        <span style={{ fontWeight: 600, color: "var(--op-accent)", fontSize: "var(--op-text-sm)" }}>{String(vendor.name)}</span>
                      </div>
                    </td>
                    <td className="op-text-secondary op-text-sm">{String(vendor.category ?? "—")}</td>
                    <td>
                      <span className={`op-badge ${tierBadgeClass}`}>
                        {tier}
                      </span>
                    </td>
                    <td className="op-text-muted op-text-sm op-truncate" style={{ maxWidth: 200 }}>
                      {vendor.website ? String(vendor.website) : "—"}
                    </td>
                    <td>
                      <span className={`op-inline op-inline--align-center op-badge ${isActive ? "op-badge--success" : "op-badge--gray"}`} style={{ gap: "var(--op-space-1)" }}>
                        <span style={{ width: 6, height: 6, borderRadius: "50%", background: isActive ? "var(--op-success)" : "var(--op-muted)", flexShrink: 0 }} />
                        {isActive ? t("status.active", "Active") : t("status.inactive", "Inactive")}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </ListPageLayout>

      {/* Create modal */}
      {showCreate && (
        <div className="op-overlay" onClick={() => setShowCreate(false)}>
          <div className="op-overlay__content op-card op-card--pad-none" style={{ maxWidth: 480, width: "100%" }} onClick={e => e.stopPropagation()}>
            <div className="op-section__header" style={{ padding: "var(--op-space-4) var(--op-space-5)", borderBottom: "1px solid var(--op-border)" }}>
              <h2 className="op-section__title" style={{ margin: 0 }}>{t("vendors.addVendor", "Add Vendor")}</h2>
              <button className="op-btn op-btn--icon" aria-label="Close" onClick={() => setShowCreate(false)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" fill="currentColor"/>
                </svg>
              </button>
            </div>
            <form onSubmit={handleCreate} className="op-stack op-stack--gap-md op-p-md">
              <FormField label={t("vendors.vendorName", "Vendor name")} required>
                <input className="op-input" value={form.name} onChange={set("name")} placeholder="Cisco, HPE, Dell…" required />
              </FormField>
              <FormField label={t("common.category", "Category")}>
                <input className="op-input" value={form.category} onChange={set("category")} placeholder="Networking, Storage…" />
              </FormField>
              <FormField label={t("vendors.partnerTier", "Partner tier")}>
                <select className="op-input" value={form.tier} onChange={set("tier")}>
                  <option value="authorized">{t("vendors.tiers.authorized", "Authorized")}</option>
                  <option value="silver">{t("vendors.tiers.silver", "Silver")}</option>
                  <option value="gold">{t("vendors.tiers.gold", "Gold")}</option>
                  <option value="platinum">{t("vendors.tiers.platinum", "Platinum")}</option>
                </select>
              </FormField>
              <FormField label={t("common.website", "Website")}>
                <input className="op-input" type="url" value={form.website} onChange={set("website")} placeholder="https://vendor.com" />
              </FormField>
              <div className="op-inline op-inline--justify-end op-inline--gap-sm">
                <button type="button" className="op-btn op-btn--secondary" onClick={() => setShowCreate(false)}>{t("actions.cancel", "Cancel")}</button>
                <button type="submit" className="op-btn op-btn--primary" disabled={createVendor.isPending}>
                  {createVendor.isPending ? t("actions.saving", "Creating…") : t("vendors.addVendor", "Add vendor")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
