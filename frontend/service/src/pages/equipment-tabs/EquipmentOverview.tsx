import React, { useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { equipmentApi } from "../../api";
import { format } from "date-fns";
import { toast } from "sonner";
import { useCrmAccounts } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";

export default function EquipmentOverview() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const qc = useQueryClient();

  const isEditing = searchParams.get("edit") === "1";

  const { data: equipment, isLoading } = useQuery({
    queryKey: ["equipment", id],
    queryFn: () => equipmentApi.get(id!),
    enabled: !!id,
  });

  const { data: crmAccountsData } = useCrmAccounts();
  const crmAccounts: Record<string, unknown>[] = Array.isArray(crmAccountsData)
    ? crmAccountsData as Record<string, unknown>[]
    : ((crmAccountsData as { items?: Record<string, unknown>[] } | undefined)?.items ?? []);

  const eq = (equipment ?? {}) as Record<string, unknown>;

  // Edit form state — initialised from equipment data
  const [editForm, setEditForm] = useState<Record<string, string>>({});
  const [accountSearch, setAccountSearch] = useState("");

  // Initialise edit form when entering edit mode
  React.useEffect(() => {
    if (isEditing && equipment) {
      const e = equipment as Record<string, unknown>;
      setEditForm({
        name:           String(e["name"] ?? ""),
        serialNumber:   String(e["serialNumber"] ?? ""),
        model:          String(e["model"] ?? ""),
        manufacturer:   String(e["manufacturer"] ?? ""),
        category:       String(e["category"] ?? ""),
        location:       String(e["location"] ?? ""),
        status:         String(e["status"] ?? "active"),
        notes:          String(e["notes"] ?? ""),
        crmAccountId:   String(e["crmAccountId"] ?? ""),
      });
      setAccountSearch("");
    }
  }, [isEditing, equipment]);

  const updateMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => equipmentApi.update(id!, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["equipment", id] });
      toast.success("Equipment updated");
      setSearchParams({});
    },
    onError: () => toast.error("Failed to update equipment"),
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateMutation.mutate({
      ...editForm,
      crmAccountId: editForm["crmAccountId"] || null,
    });
  };

  const setField = (field: string) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) => setEditForm(f => ({ ...f, [field]: e.target.value }));

  const filteredAccounts = (Array.isArray(crmAccounts) ? crmAccounts : []).filter((acc) => {
    if (!accountSearch) return true;
    return String(acc["companyName"] ?? "").toLowerCase().includes(accountSearch.toLowerCase());
  });

  const selectedAccount = (Array.isArray(crmAccounts) ? crmAccounts : []).find(
    (acc) => String(acc["id"]) === editForm["crmAccountId"],
  );

  if (isLoading) return <div className="op-flex op-flex-col op-items-center op-justify-center" style={{ height: "12rem" }}><div className="op-spinner op-spinner--lg" /></div>;
  if (!equipment) return <div className="op-alert op-alert--danger">Equipment not found</div>;

  // ── Edit mode ──────────────────────────────────────────────────────────────
  if (isEditing) {
    return (
      <form onSubmit={handleSave} className="op-stack op-stack--gap-lg">
        <div className="op-grid op-grid--2 op-gap-md">
          <div className="op-form-field">
            <label className="op-form-field__label">Name <span className="op-form-field__req">*</span></label>
            <input className="op-input" value={editForm["name"] ?? ""} onChange={setField("name")} required />
          </div>
          <div className="op-form-field">
            <label className="op-form-field__label">Serial Number</label>
            <input className="op-input" value={editForm["serialNumber"] ?? ""} onChange={setField("serialNumber")} />
          </div>
          <div className="op-form-field">
            <label className="op-form-field__label">Manufacturer</label>
            <input className="op-input" value={editForm["manufacturer"] ?? ""} onChange={setField("manufacturer")} />
          </div>
          <div className="op-form-field">
            <label className="op-form-field__label">Model</label>
            <input className="op-input" value={editForm["model"] ?? ""} onChange={setField("model")} />
          </div>
          <div className="op-form-field">
            <label className="op-form-field__label">Category</label>
            <input className="op-input" value={editForm["category"] ?? ""} onChange={setField("category")} />
          </div>
          <div className="op-form-field">
            <label className="op-form-field__label">Location</label>
            <input className="op-input" value={editForm["location"] ?? ""} onChange={setField("location")} />
          </div>
          <div className="op-form-field">
            <label className="op-form-field__label">Status</label>
            <select className="op-input" value={editForm["status"] ?? "active"} onChange={setField("status")}>
              {["active", "inactive", "under_maintenance", "decommissioned"].map((s) => (
                <option key={s} value={s}>{s.replace(/_/g, " ")}</option>
              ))}
            </select>
          </div>
        </div>

        {/* CRM Account selector */}
        <div className="op-form-field">
          <label className="op-form-field__label">CRM Account</label>
          {selectedAccount ? (
            <div className="op-inline op-inline--align-center op-inline--gap-sm">
              <span className="op-badge op-badge--primary">
                {String(selectedAccount["companyName"])}
              </span>
              <button
                type="button"
                className="op-btn op-btn--ghost op-btn--xs"
                onClick={() => {
                  setEditForm(f => ({ ...f, crmAccountId: "" }));
                  setAccountSearch("");
                }}
              >
                Clear
              </button>
            </div>
          ) : (
            <div className="op-relative">
              <input
                className="op-input"
                value={accountSearch}
                onChange={(e) => setAccountSearch(e.target.value)}
                placeholder="Search CRM accounts…"
              />
              {accountSearch && filteredAccounts.length > 0 && (
                <div className="op-absolute op-left-0 op-right-0 op-z-50 op-mt-xs op-rounded-md op-border op-border-light op-bg-surface op-shadow-md op-max-h-60 op-overflow-y-auto">
                  {filteredAccounts.slice(0, 10).map((acc) => (
                    <button
                      key={String(acc["id"])}
                      type="button"
                      className="op-w-full op-text-left op-px-md op-py-sm op-text-sm op-hover-bg-accent-lt"
                      onClick={() => {
                        setEditForm(f => ({ ...f, crmAccountId: String(acc["id"]) }));
                        setAccountSearch("");
                      }}
                    >
                      <span className="op-font-medium">{String(acc["companyName"])}</span>
                      {acc["industry"] != null && (
                        <span className="op-text-muted op-ml-sm">{String(acc["industry"])}</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
              {accountSearch && filteredAccounts.length === 0 && (
                <div className="op-absolute op-left-0 op-right-0 op-z-50 op-mt-xs op-rounded-md op-border op-border-light op-bg-surface op-p-sm op-text-sm op-text-muted">
                  {t("service.noAccountsFound", "No accounts found")}
                </div>
              )}
            </div>
          )}
          <p className="op-form-field__help">{t("service.linkEquipmentToCrm", "Link this equipment to a CRM account to track service health scores")}</p>
        </div>

        <div className="op-form-field">
          <label className="op-form-field__label">Notes</label>
          <textarea className="op-input" rows={3} value={editForm["notes"] ?? ""} onChange={setField("notes")} />
        </div>

        <div className="op-inline op-inline--gap-sm op-inline--justify-end op-pt-md op-border-t op-border-light">
          <button type="button" className="op-btn op-btn--ghost" onClick={() => setSearchParams({})}>Cancel</button>
          <button type="submit" className="op-btn op-btn--primary" disabled={updateMutation.isPending}>
            {updateMutation.isPending ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </form>
    );
  }

  // ── Read mode ──────────────────────────────────────────────────────────────
  const fields: [string, string][] = [
    ["Serial Number",    String(eq["serialNumber"] ?? "—")],
    ["Category",         String(eq["category"] ?? "—")],
    ["Location",         String(eq["location"] ?? "—")],
    ["Status",           String(eq["status"] ?? "—").replace(/_/g, " ")],
    ["Purchase Date",    eq["purchaseDate"]      ? format(new Date(String(eq["purchaseDate"])),      "PPP") : "—"],
    ["Warranty Expires", eq["warrantyExpiresAt"] ? format(new Date(String(eq["warrantyExpiresAt"])), "PPP") : "—"],
    ["Last Serviced",    eq["lastServicedAt"]    ? format(new Date(String(eq["lastServicedAt"])),    "PPP") : "Never"],
  ];

  return (
    <div className="op-stack op-stack--gap-lg">
      <div className="op-grid op-grid--2 op-gap-lg">
        <div className="op-section-card">
          <div className="op-section-card__header"><h3 className="op-section-card__title">Equipment Info</h3></div>
          <div className="op-section-card__body">
            {fields.map(([label, value]) => (
              <div key={label} className="op-inline op-inline--justify-between op-py-sm op-border-b op-border-light">
                <span className="op-text-sm op-text-muted">{label}</span>
                <span className="op-text-sm op-font-medium">{value}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="op-section-card">
          <div className="op-section-card__header"><h3 className="op-section-card__title">Summary</h3></div>
          <div className="op-section-card__body op-stack op-stack--gap-sm">
            {[
              { label: "Manufacturer", value: String(eq["manufacturer"] ?? "—") },
              { label: "Model", value: String(eq["model"] ?? "—") },
              { label: "Status", value: String(eq["status"] ?? "—").replace(/_/g, " ") },
              { label: "Category", value: String(eq["category"] ?? "—") },
            ].map(({ label, value }) => (
              <div key={label}>
                <div className="op-text-xs op-text-muted op-uppercase op-tracking-wide">{label}</div>
                <div className="op-text-sm op-font-medium op-mt-xs">{value}</div>
              </div>
            ))}

            {/* CRM Account link */}
            {eq["crmAccountId"] != null && (
              <div>
                <div className="op-text-xs op-text-muted op-uppercase op-tracking-wide">CRM Account</div>
                <a
                  href={`/crm/accounts/${String(eq["crmAccountId"])}/overview`}
                  className="op-inline op-inline--align-center op-inline--gap-xs op-mt-xs op-px-sm op-py-xs op-rounded-full op-text-sm op-font-medium op-text-accent op-bg-accent-lt op-no-underline"
                >
                  View account
                </a>
              </div>
            )}
          </div>
        </div>
      </div>

      {Boolean(eq["notes"]) && (
        <div className="op-section-card">
          <div className="op-section-card__header"><h3 className="op-section-card__title">Notes</h3></div>
          <div className="op-section-card__body">
            <p className="op-whitespace-pre-wrap op-text-sm op-leading-relaxed">{String(eq["notes"])}</p>
          </div>
        </div>
      )}
    </div>
  );
}