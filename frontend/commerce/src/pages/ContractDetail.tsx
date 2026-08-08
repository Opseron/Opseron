import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate, Outlet } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  customFetch,
  useCommerceContract,
  useUpdateCommerceContract,
  useCommerceContractBilling,
  useCommerceContractInvoices,
  commerceContractsKeys,
} from "@workspace/api-client-react";
import type { Contract, CommerceInvoice } from "@workspace/api-client-react";
import { RecordDetailShell } from "@shared/components/RecordDetailShell";
import { RelatedRecordList } from "@shared/components/RelatedRecordList";
import { ActivityTimeline } from "@shared/components/ActivityTimeline";
import type { TimelineEvent } from "@shared/components/ActivityTimeline";
import { ConflictResolutionModal } from "@shared/components/ConflictResolutionModal";
import { useOptimisticSave } from "@shared/hooks/useOptimisticSave";

// ─── Status helpers ───────────────────────────────────────────────────────────

const STATUS_COLOR_MAP: Record<string, "green" | "yellow" | "red" | "blue" | "gray"> = {
  draft:      "gray",
  active:     "green",
  expired:    "yellow",
  terminated: "red",
  renewed:    "blue",
};

function daysUntilExpiry(endDate: string): number {
  return Math.ceil((new Date(endDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

// ─── Tab: Overview ────────────────────────────────────────────────────────────

export function ContractOverviewTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();

  const [renewEndDate, setRenewEndDate] = useState("");
  const [showRenewForm, setShowRenewForm] = useState(false);

  const { data: contract, isLoading } = useCommerceContract(id ?? "") as {
    data: Contract | undefined;
    isLoading: boolean;
  };

  const updateContract = useUpdateCommerceContract({
    onSuccess: () => qc.invalidateQueries({ queryKey: commerceContractsKeys.detail(id ?? "") }),
  });

  const renewContract = useMutation({
    mutationFn: (newEndDate: string) =>
      customFetch<unknown>(`/api/commerce/contracts/${id}/renew`, {
        method: "POST",
        body: JSON.stringify({ newEndDate }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: commerceContractsKeys.detail(id ?? "") });
      qc.invalidateQueries({ queryKey: ["commerce-contract-renewals", id] });
    },
  });

  if (isLoading) return <div className="op-spinner" style={{ margin: "4rem auto" }} />;
  if (!contract) return null;

  const days = daysUntilExpiry(contract.endDate);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-6)" }}>
      {/* Renew form */}
      {showRenewForm && (
        <div className="op-section-card">
          <h3 style={{ marginBottom: "var(--op-space-3)", fontWeight: 600 }}>
            {t("commerce.renewContract", "Renew Contract")}
          </h3>
          <div className="op-form-grid op-grid--2" style={{ maxWidth: 400 }}>
            <div className="op-form-field">
              <label className="op-form-field__label">{t("commerce.newEndDate", "New End Date")}</label>
              <input
                className="op-input"
                type="date"
                value={renewEndDate}
                onChange={(e) => setRenewEndDate(e.target.value)}
                min={contract.endDate}
              />
            </div>
          </div>
          <div className="op-form-actions op-form-actions--right">
            <button
              className="op-btn op-btn--primary op-btn--sm"
              disabled={!renewEndDate || renewContract.isPending}
              onClick={() => renewContract.mutate(renewEndDate, {
                onSuccess: () => { setShowRenewForm(false); setRenewEndDate(""); },
              })}
            >
              {renewContract.isPending ? t("actions.saving", "Renewing…") : t("commerce.confirmRenewal", "Confirm Renewal")}
            </button>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowRenewForm(false)}>
              {t("actions.cancel", "Cancel")}
            </button>
          </div>
        </div>
      )}

      <div className="op-grid op-grid--2" style={{ gap: "var(--op-space-6)" }}>
        {/* Contract details */}
        <div className="op-section-card">
          <div className="op-section-card__header">
            <h3 className="op-section-card__title">{t("commerce.contractDetails", "Contract Details")}</h3>
            <div style={{ display: "flex", gap: "var(--op-space-2)" }}>
              {contract.status === "draft" && (
                <button
                  className="op-btn op-btn--primary op-btn--sm"
                  onClick={() => updateContract.mutate({ id: id ?? "", status: "active" })}
                  disabled={updateContract.isPending}
                >
                  {t("actions.activate", "Activate")}
                </button>
              )}
              {contract.status === "active" && (
                <>
                  <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => setShowRenewForm(true)}>
                    {t("commerce.renew", "Renew")}
                  </button>
                  <button
                    className="op-btn op-btn--destructive op-btn--sm"
                    onClick={() => {
                      if (confirm(t("commerce.confirmTerminate", "Terminate this contract?"))) {
                        updateContract.mutate({ id: id ?? "", status: "terminated" });
                      }
                    }}
                    disabled={updateContract.isPending}
                  >
                    {t("commerce.terminate", "Terminate")}
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="op-section-card__body">
            {[
              [t("common.company", "Customer"), contract.customerId],
              [t("common.startDate", "Start Date"), new Date(contract.startDate).toLocaleDateString()],
              [t("common.endDate", "End Date"), new Date(contract.endDate).toLocaleDateString()],
              [t("common.amount", "Value"), Number(contract.value).toLocaleString("en-US", { style: "currency", currency: "USD" })],
              [t("procurement.paymentTerms", "Payment Terms"), contract.paymentTerms ?? "—"],
              [t("common.status", "Status"), contract.status],
              [t("common.createdAt", "Created"), new Date(contract.createdAt).toLocaleString()],
            ].map(([label, value]) => (
              <div key={label} style={{
                display: "flex", justifyContent: "space-between",
                padding: "var(--op-space-2) 0", borderBottom: "1px solid var(--op-border)",
              }}>
                <span style={{ color: "var(--op-muted)", fontSize: "0.875rem" }}>{label}</span>
                <span style={{ fontWeight: 500 }}>{value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Expiry info */}
        <div className="op-section-card">
          <div className="op-section-card__header">
            <h3 className="op-section-card__title">{t("commerce.expiryInfo", "Expiry Info")}</h3>
          </div>
          <div className="op-section-card__body">
            <div style={{ textAlign: "center", padding: "var(--op-space-6) 0" }}>
              {contract.status === "active" ? (
                <>
                  <div style={{
                    fontSize: "3rem", fontWeight: 700,
                    color: days <= 0 ? "var(--op-danger)"
                      : days <= 7 ? "var(--op-danger)"
                      : days <= 30 ? "var(--op-warning)"
                      : "var(--op-success)",
                  }}>
                    {days <= 0 ? 0 : days}
                  </div>
                  <div style={{ color: "var(--op-muted)", marginTop: "var(--op-space-1)" }}>
                    {days <= 0 ? t("commerce.daysExpired", "days since expiry") : t("commerce.daysRemaining", "days remaining")}
                  </div>
                </>
              ) : (
                <span className={`op-badge op-badge--${STATUS_COLOR_MAP[contract.status] === "green" ? "success" : STATUS_COLOR_MAP[contract.status] === "red" ? "danger" : "neutral"}`}>
                  {contract.status}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Tab: Billing ─────────────────────────────────────────────────────────────

export function ContractBillingTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();

  const { data: schedules, isLoading } = useCommerceContractBilling(id ?? "") as {
    data: Array<Record<string, unknown>> | undefined;
    isLoading: boolean;
  };

  if (isLoading) return <div className="op-spinner" style={{ margin: "4rem auto" }} />;

  const rows = schedules ?? [];

  return (
    <div className="op-section-card">
      <div className="op-section-card__header">
        <h3 className="op-section-card__title">{t("commerce.billingSchedules", "Billing Schedules")}</h3>
      </div>
      <div className="op-section-card__body">
        {rows.length === 0 ? (
          <p style={{ color: "var(--op-muted)", fontSize: "0.875rem" }}>
            {t("commerce.noBillingSchedules", "No billing schedules configured.")}
          </p>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
            <thead>
              <tr style={{ borderBottom: "2px solid var(--op-border)" }}>
                {[
                  t("common.dueDate", "Due Date"),
                  t("common.amount", "Amount"),
                  t("common.status", "Status"),
                  t("commerce.invoiceNumber", "Invoice #"),
                ].map((h) => (
                  <th key={h} style={{ textAlign: "left", padding: "var(--op-space-2)", color: "var(--op-muted)", fontWeight: 500 }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => (
                <tr key={idx} style={{ borderBottom: "1px solid var(--op-border)" }}>
                  <td style={{ padding: "var(--op-space-2)" }}>
                    {row["dueDate"] ? new Date(String(row["dueDate"])).toLocaleDateString() : "—"}
                  </td>
                  <td style={{ padding: "var(--op-space-2)" }}>
                    {row["amount"]
                      ? Number(row["amount"]).toLocaleString("en-US", { style: "currency", currency: "USD" })
                      : "—"}
                  </td>
                  <td style={{ padding: "var(--op-space-2)" }}>
                    <span className={`op-badge ${row["status"] === "paid" ? "op-badge--success" : row["status"] === "overdue" ? "op-badge--danger" : "op-badge--neutral"}`}>
                      {String(row["status"] ?? "pending")}
                    </span>
                  </td>
                  <td style={{ padding: "var(--op-space-2)" }}>
                    <code style={{ fontSize: "0.75rem" }}>{String(row["invoiceNumber"] ?? "—")}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ─── Tab: Invoices ────────────────────────────────────────────────────────────

export function ContractInvoicesTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();

  const { data: invoices, isLoading } = useCommerceContractInvoices(id ?? "") as {
    data: CommerceInvoice[] | undefined;
    isLoading: boolean;
  };

  const records = (invoices ?? []).map((inv) => ({
    id: inv.id,
    title: `Invoice #${inv.invoiceNumber}`,
    subtitle: new Date(inv.dueDate).toLocaleDateString(),
    status: inv.status,
    href: `/finance/invoices/${inv.id}/overview`,
  }));

  return (
    <RelatedRecordList
      title={t("commerce.linkedInvoices", "Linked Invoices")}
      records={records}
      isLoading={isLoading}
      emptyMessage={t("commerce.noInvoices", "No invoices linked to this contract.")}
    />
  );
}

// ─── Tab: Activity ────────────────────────────────────────────────────────────

export function ContractActivityTab() {
  const { id } = useParams<{ id: string }>();

  const { data: events = [], isLoading } = useQuery<TimelineEvent[]>({
    queryKey: ["commerce-contract-activity", id],
    queryFn: () =>
      customFetch<TimelineEvent[]>(`/api/collab/activity?entityType=contract&entityId=${id}`),
    enabled: !!id,
  });

  if (isLoading) return <div className="op-spinner" style={{ margin: "4rem auto" }} />;

  return <ActivityTimeline events={events} />;
}

// ─── Shell ────────────────────────────────────────────────────────────────────

export default function ContractDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: contract, isLoading, refetch } = useCommerceContract(id ?? "") as {
    data: Contract | undefined;
    isLoading: boolean;
    refetch: () => void;
  };

  const {
    save: _saveContract,
    conflict: contractConflict,
    resolveConflict: resolveContractConflict,
    dismissConflict: dismissContractConflict,
  } = useOptimisticSave<Record<string, unknown>, Record<string, unknown>>({
    mutationFn: (variables) =>
      customFetch<Record<string, unknown>>(`/api/commerce/contracts/${id}`, {
        method: "PATCH",
        body: JSON.stringify(variables),
      }),
    onSuccess: () => void refetch(),
  });

  if (isLoading) {
    return (
      <div className="op-page">
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {[40, 100, 48, 300].map((h, i) => (
            <div key={i} style={{ height: h, background: "var(--op-bg)", borderRadius: 8 }} />
          ))}
        </div>
      </div>
    );
  }

  if (!contract) return <div className="op-alert op-alert--danger">{t("commerce.contractNotFound", "Contract not found.")}</div>;

  const base = `/commerce/contracts/${id}`;
  const days = daysUntilExpiry(contract.endDate);
  const isExpiringSoon = contract.status === "active" && days <= 30;
  const statusColor = STATUS_COLOR_MAP[contract.status] ?? "gray";

  const tabs = [
    { id: "overview",  label: t("common.overview", "Overview"),                href: `${base}/overview` },
    { id: "billing",   label: t("commerce.billing", "Billing"),                href: `${base}/billing` },
    { id: "invoices",  label: t("commerce.invoices", "Invoices"),              href: `${base}/invoices` },
    { id: "activity",  label: t("common.activity", "Activity"),                href: `${base}/activity` },
  ];

  const subtitle = isExpiringSoon
    ? days <= 0
      ? t("commerce.expired", "Expired")
      : t("commerce.expiresInDays", "{{n}}d left", { n: days })
    : contract.customerId ?? "";

  return (
    <>
      {contractConflict && (
        <ConflictResolutionModal
          isOpen={true}
          serverVersion={contractConflict.serverVersion}
          clientVersion={contractConflict.clientVersion}
          onResolve={(resolved) => void resolveContractConflict(resolved)}
          onClose={dismissContractConflict}
        />
      )}
      <RecordDetailShell
        breadcrumbs={[
          { label: t("nav.commerce", "Commerce"), href: "/commerce" },
          { label: t("commerce.contracts", "Contracts"), href: "/commerce/contracts" },
          { label: `Contract — ${contract.customerId ?? id}`, href: base },
        ]}
        title={t("commerce.contractWith", "Contract — {{customer}}", { customer: contract.customerId })}
        subtitle={subtitle}
        status={{ label: contract.status, color: statusColor }}
        actions={[
          { label: t("actions.back", "Back"), onClick: () => navigate("/commerce/contracts"), variant: "secondary" },
        ]}
        tabs={tabs}
      >
        <Outlet />
      </RecordDetailShell>
    </>
  );
}

