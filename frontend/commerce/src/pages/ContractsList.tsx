import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListContracts,
  getListContractsQueryKey,
  useCreateContract,
  useUpdateContract,
} from "@workspace/api-client-react";
import type { Contract } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";

const STATUS_BADGE: Record<string, string> = {
  draft:      "op-badge--neutral",
  active:     "op-badge--success",
  expired:    "op-badge--warning",
  terminated: "op-badge--danger",
  renewed:    "op-badge--info",
};

const EMPTY_FORM = {
  customerId: "",
  startDate: "",
  endDate: "",
  value: "",
  paymentTerms: "net_30",
};

export default function ContractsList() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: contracts, isLoading } = useListContracts();
  const createContract = useCreateContract({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListContractsQueryKey() }) },
  });
  const updateContract = useUpdateContract({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListContractsQueryKey() }) },
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const columns: Column<Contract>[] = [
    {
      key: "customerId",
      header: t("common.company", "Customer"),
      render: (v, row) => (
        <button className="op-btn op-btn--ghost op-btn--sm" style={{ fontWeight: 600 }} onClick={() => navigate(`/commerce/contracts/${row.id}`)}>
          {v as string}
        </button>
      ),
    },
    { key: "startDate",  header: t("common.startDate", "Start"), width: "110px", render: (v) => v ? new Date(v as string).toLocaleDateString() : "—" },
    { key: "endDate",    header: t("common.endDate", "End"),   width: "110px", render: (v) => v ? new Date(v as string).toLocaleDateString() : "—" },
    { key: "value",      header: t("common.amount", "Value"),  width: "120px", render: (v) => v ? Number(v).toLocaleString("en-US", { style: "currency", currency: "USD" }) : "—" },
    { key: "paymentTerms", header: t("procurement.paymentTerms", "Terms"), width: "100px" },
    {
      key: "status",
      header: t("common.status", "Status"),
      width: "110px",
      render: (v) => {
        const s = v as string;
        return <span className={`op-badge ${STATUS_BADGE[s] ?? "op-badge--neutral"}`}>{s}</span>;
      },
    },
    {
      key: "id",
      header: t("table.actions", "Actions"),
      width: "140px",
      render: (_, row) => (
        <div className="op-header-actions">
          {row.status === "draft" && (
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => updateContract.mutate({ id: row.id, data: { status: "active" } })}>
              {t("actions.activate", "Activate")}
            </button>
          )}
          {row.status === "active" && (
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => updateContract.mutate({ id: row.id, data: { status: "terminated" } })}>
              {t("commerce.terminate", "Terminate")}
            </button>
          )}
        </div>
      ),
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createContract.mutate(
      { data: { ...form, value: form.value || "0", lineItems: [] } },
      { onSuccess: () => { setShowForm(false); setForm(EMPTY_FORM); } },
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("commerce.contracts", "Contracts")}</h1>
          <p className="op-page-subtitle">{t("commerce.contractsSubtitle", "Manage service contracts, subscriptions, and renewal automation")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>+ {t("commerce.newContract", "New Contract")}</button>
        </div>
      </div>

      <div className="op-section__header">
        <h2 className="op-section__title">{t("commerce.allContracts", "All Contracts")}</h2>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={handleSubmit}>
          <div className="op-form-grid op-grid--5">
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.company", "Customer")}</label>
              <input className="op-input" value={form.customerId} onChange={e => setForm(f => ({ ...f, customerId: e.target.value }))} required placeholder={t("crm.searchAccounts", "Customer name or ID")} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.startDate", "Start Date")}</label>
              <input className="op-input" type="date" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.endDate", "End Date")}</label>
              <input className="op-input" type="date" value={form.endDate} onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))} required />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("common.amount", "Value")}</label>
              <input className="op-input" type="number" step="0.01" value={form.value} onChange={e => setForm(f => ({ ...f, value: e.target.value }))} />
            </div>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("procurement.paymentTerms", "Payment Terms")}</label>
              <select className="op-select" value={form.paymentTerms} onChange={e => setForm(f => ({ ...f, paymentTerms: e.target.value }))}>
                <option value="net_15">Net 15</option>
                <option value="net_30">Net 30</option>
                <option value="net_60">Net 60</option>
                <option value="due_on_receipt">{t("procurement.dueOnReceipt", "Due on Receipt")}</option>
              </select>
            </div>
          </div>
          <div className="op-form-actions op-form-actions--right">
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createContract.isPending}>
              {createContract.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
            </button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>{t("actions.cancel", "Cancel")}</button>
          </div>
        </form>
      )}

      <DataTable<Contract>
        columns={columns}
        data={Array.isArray(contracts) ? contracts as Contract[] : (contracts as unknown as { items?: Contract[] })?.items ?? []}
        loading={isLoading}
        emptyMessage="No contracts found. Create your first contract above."
      />
    </div>
  );
}

