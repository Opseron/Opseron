import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { serviceOrdersApi, equipmentApi } from "../api";
import { toast } from "sonner";
import { useCrmAccounts } from "@workspace/api-client-react";
import { X } from "lucide-react";

export default function CreateServiceOrder() {
  const { t: _t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [form, setForm] = useState({
    title: "", description: "", type: "repair", priority: "medium",
    equipmentId: "", customerName: "", scheduledAt: "", estimatedDurationMinutes: "",
    crmAccountId: "",
  });

  const [accountSearch, setAccountSearch] = useState("");

  const { data: equipment = [] } = useQuery({
    queryKey: ["equipment"],
    queryFn: () => equipmentApi.list(),
  });

  const { data: crmAccountsData } = useCrmAccounts();
  const crmAccounts = Array.isArray(crmAccountsData) ? crmAccountsData as Record<string, unknown>[] : [];

const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => serviceOrdersApi.create(data),
    onSuccess: (order) => {
      qc.invalidateQueries({ queryKey: ["service-orders"] });
      toast.success("Service order created");
      navigate(`/service/${(order as Record<string, unknown>)["id"]}`);
    },
    onError: () => toast.error("Failed to create service order"),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) { toast.error("Title is required"); return; }
    createMutation.mutate({
      ...form,
      estimatedDurationMinutes: form.estimatedDurationMinutes ? parseInt(form.estimatedDurationMinutes) : undefined,
      scheduledAt: form.scheduledAt || undefined,
      equipmentId: form.equipmentId || undefined,
      crmAccountId: form.crmAccountId || undefined,
    });
  };

  const set = (field: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm(f => ({ ...f, [field]: e.target.value }));

  const filteredAccounts = (Array.isArray(crmAccounts) ? crmAccounts : []).filter((acc) => {
    if (!accountSearch) return true;
    return String(acc["companyName"] ?? "").toLowerCase().includes(accountSearch.toLowerCase());
  });

  const selectedAccount = (Array.isArray(crmAccounts) ? crmAccounts : []).find(
    (acc) => String(acc["id"]) === form.crmAccountId,
  );

  return (
    <div className="op-page op-max-w-4xl">
      <div className="op-page-header">
        <div>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate("/service")}>← Back</button>
          <h1 className="op-page-title">New Service Order</h1>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="op-section-card">
        <div className="op-section-card__body op-stack op-stack--gap-md">
          <div className="op-form-field">
            <label className="op-form-field__label">Title <span className="op-form-field__req">*</span></label>
            <input className="op-input" value={form.title} onChange={set("title")} placeholder="e.g. HVAC unit repair" required />
          </div>

          <div className="op-grid op-grid--2 op-gap-md">
            <div className="op-form-field">
              <label className="op-form-field__label">Type</label>
              <select className="op-input" value={form.type} onChange={set("type")}>
                {["installation","repair","maintenance","inspection","warranty","other"].map(t =>
                  <option key={t} value={t}>{t.replace(/_/g," ")}</option>)}
              </select>
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">Priority</label>
              <select className="op-input" value={form.priority} onChange={set("priority")}>
                {["low","medium","high","critical"].map(p => <option key={p} value={p}>{p}</option>)}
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
                  onClick={() => { setForm(f => ({ ...f, crmAccountId: "" })); setAccountSearch(""); }}
                >
                  <X size={14} /> Clear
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
                          setForm(f => ({ ...f, crmAccountId: String(acc["id"]) }));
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
                    {_t("service.noAccountsFound", "No accounts found")}
                  </div>
                )}
              </div>
            )}
            <p className="op-form-field__help">{_t("service.linkToCrmAccount", "Link this order to a CRM account to track service health scores")}</p>
          </div>

          <div className="op-grid op-grid--2 op-gap-md">
            <div className="op-form-field">
              <label className="op-form-field__label">{_t("service.equipment", "Equipment")}</label>
              <select className="op-input" value={form.equipmentId} onChange={set("equipmentId")}>
                <option value="">{_t("service.none", "— None —")}</option>
                {(Array.isArray(equipment) ? equipment : []).map((eq: Record<string, unknown>) =>
                  <option key={String(eq["id"])} value={String(eq["id"])}>{String(eq["name"])}</option>)}
              </select>
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{_t("service.customerName", "Customer Name")}</label>
              <input className="op-input" value={form.customerName} onChange={set("customerName")} placeholder={_t("service.customerOrSiteName", "Customer or site name")} />
            </div>
          </div>

          <div className="op-grid op-grid--2 op-gap-md">
            <div className="op-form-field">
              <label className="op-form-field__label">{_t("service.scheduledAt", "Scheduled At")}</label>
              <input className="op-input" type="datetime-local" value={form.scheduledAt} onChange={set("scheduledAt")} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{_t("service.estimatedDuration", "Estimated Duration (min)")}</label>
              <input className="op-input" type="number" min="1" value={form.estimatedDurationMinutes} onChange={set("estimatedDurationMinutes")} placeholder="60" />
            </div>
          </div>

          <div className="op-form-field">
            <label className="op-form-field__label">{_t("service.description", "Description")}</label>
            <textarea className="op-input" rows={4} value={form.description} onChange={set("description")} placeholder={_t("service.describeIssue", "Describe the issue or work to be done…")} />
          </div>

          <div className="op-inline op-inline--gap-sm op-inline--justify-end op-pt-md op-border-t op-border-light">
            <button type="button" className="op-btn op-btn--ghost" onClick={() => navigate("/service")}>{_t("actions.cancel", "Cancel")}</button>
            <button type="submit" className="op-btn op-btn--primary" disabled={createMutation.isPending}>
              {createMutation.isPending ? _t("service.creating", "Creating…") : _t("service.createOrder", "Create Order")}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}