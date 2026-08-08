import React from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { CrossModuleLink } from "@shared/components";
import { serviceOrdersApi } from "../../api";
import { format, formatDistanceToNow } from "date-fns";
import { toast } from "sonner";

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="op-inline op-inline--justify-between op-inline--align-start op-py-sm op-border-b op-border-light">
      <span className="op-text-sm op-text-muted op-flex-shrink-0 op-min-w-[9rem]">{label}</span>
      <span className="op-text-sm op-font-medium op-text-right">{value}</span>
    </div>
  );
}

export default function ServiceOrderOverview() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();

  const [editingCosts, setEditingCosts] = React.useState(false);
  const [costs, setCosts] = React.useState({ laborCost: "", partsCost: "" });

  const { data: order, isLoading } = useQuery({
    queryKey: ["service-order", id],
    queryFn: () => serviceOrdersApi.get(id!),
    enabled: !!id,
  });

  React.useEffect(() => {
    if (order) {
      const o = order as Record<string, unknown>;
      setCosts({
        laborCost: String(o["laborCost"] ?? ""),
        partsCost: String(o["partsCost"] ?? ""),
      });
    }
  }, [order]);

  const updateMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => serviceOrdersApi.update(id!, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["service-order", id] });
      toast.success("Order updated");
      setEditingCosts(false);
    },
    onError: () => toast.error("Failed to update order"),
  });

  const [nowMs] = React.useState(() => Date.now());
  if (isLoading) return <div className="op-spinner op-spinner--lg op-mx-auto op-my-xl" />;
  if (!order) return <div className="op-alert op-alert--danger">Order not found</div>;
  const o = order as Record<string, unknown>;
  const status = String(o["status"] ?? "draft");
  const isActive = !["completed", "cancelled"].includes(status);

  const slaDue = o["slaDeadlineAt"] ? new Date(String(o["slaDeadlineAt"])) : null;
  const slaBreached = slaDue && slaDue < new Date() && isActive;
  const slaWarning = slaDue && !slaBreached && (slaDue.getTime() - nowMs < 2 * 3600 * 1000);

  const laborCostNum = parseFloat(String(o["laborCost"] ?? 0)) || 0;
  const partsCostNum = parseFloat(String(o["partsCost"] ?? 0)) || 0;
  const totalCost = laborCostNum + partsCostNum;
  const currency = String(o["currency"] ?? "USD");

  const crmAccountId = String(o["crmAccountId"] ?? "");
  const crmAccountName = String(o["crmAccountName"] ?? o["customerName"] ?? "");
  const equipmentId = String(o["equipmentId"] ?? "");
  const equipmentName = String(o["equipmentName"] ?? "");

  return (
    <div className="op-stack op-stack--gap-lg">
      {/* SLA banner */}
      {slaDue && isActive && (
        <div className="op-rounded-md op-p-md op-inline op-inline--align-center op-inline--gap-sm" style={{
          background: slaBreached ? "var(--op-danger-bg)" : slaWarning ? "var(--op-warning-bg)" : "var(--op-success-bg)",
          border: `1px solid ${slaBreached ? "var(--op-border)" : slaWarning ? "var(--op-border)" : "var(--op-border)"}`,
        }}>
          <span className="op-text-sm op-font-semibold" style={{ color: slaBreached ? "var(--op-danger)" : slaWarning ? "var(--op-warning)" : "var(--op-success)" }}>
            SLA Deadline: {format(slaDue, "MMM d, yyyy HH:mm")}
          </span>
          <span className="op-text-sm op-text-muted">
            {slaBreached ? `Overdue by ${formatDistanceToNow(slaDue)}` : `${formatDistanceToNow(slaDue, { addSuffix: true })}`}
          </span>
        </div>
      )}

      {/* Cross-module links */}
      {(crmAccountId || equipmentId) && (
        <div className="op-inline op-inline--gap-sm op-inline--wrap">
          {crmAccountId && crmAccountName && (
            <CrossModuleLink module="account" id={crmAccountId} label={crmAccountName} />
          )}
          {equipmentId && equipmentName && (
            <CrossModuleLink module="service-order" id={equipmentId} label={equipmentName} />
          )}
        </div>
      )}

      <div className="op-grid op-grid--2 op-gap-lg">
        {/* Order Information */}
        <div className="op-section-card">
          <div className="op-section-card__header"><h3 className="op-section-card__title">{t("service.orderInformation", "Order Information")}</h3></div>
          <div className="op-section-card__body">
            <DetailRow label={t("service.type", "Type")} value={String(o["type"] ?? "—").replace(/_/g, " ")} />
            <DetailRow label={t("service.customer", "Customer")} value={String(o["customerName"] ?? "—")} />
            <DetailRow label={t("service.technician", "Technician")} value={String(o["assignedTechnicianId"] ?? t("service.unassigned", "Unassigned"))} />
            <DetailRow label={t("service.scheduled", "Scheduled")} value={o["scheduledAt"] ? format(new Date(String(o["scheduledAt"])), "PPp") : "—"} />
            <DetailRow label={t("service.started", "Started")} value={o["startedAt"] ? format(new Date(String(o["startedAt"])), "PPp") : "—"} />
            <DetailRow label={t("service.completed", "Completed")} value={o["completedAt"] ? format(new Date(String(o["completedAt"])), "PPp") : "—"} />
            <DetailRow label={t("service.estDuration", "Est. Duration")} value={o["estimatedDurationMinutes"] ? `${o["estimatedDurationMinutes"]} min` : "—"} />
            <DetailRow label={t("service.actualDuration", "Actual Duration")} value={o["actualDurationMinutes"] ? `${o["actualDurationMinutes"]} min` : "—"} />
            <DetailRow label={t("service.created", "Created")} value={o["createdAt"] ? format(new Date(String(o["createdAt"])), "PPp") : "—"} />
          </div>
        </div>

        {/* Cost Summary */}
        <div className="op-section-card">
          <div className="op-section-card__header op-inline op-inline--justify-between op-inline--align-center">
            <h3 className="op-section-card__title">{t("service.costSummary", "Cost Summary")}</h3>
            {!editingCosts && (
              <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => setEditingCosts(true)}>{t("common.edit", "Edit")}</button>
            )}
          </div>
          <div className="op-section-card__body op-stack op-stack--gap-md">
            {editingCosts ? (
              <>
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("service.laborCost", "Labor Cost")} ({currency})</label>
                  <input type="number" className="op-input" min="0" step="0.01"
                    value={costs.laborCost} onChange={e => setCosts(c => ({ ...c, laborCost: e.target.value }))} />
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("service.partsCost", "Parts Cost")} ({currency})</label>
                  <input type="number" className="op-input" min="0" step="0.01"
                    value={costs.partsCost} onChange={e => setCosts(c => ({ ...c, partsCost: e.target.value }))} />
                </div>
                <div className="op-inline op-inline--gap-sm">
                  <button className="op-btn op-btn--primary" disabled={updateMutation.isPending}
                    onClick={() => updateMutation.mutate({ laborCost: costs.laborCost || null, partsCost: costs.partsCost || null })}>
                    {updateMutation.isPending ? t("service.saving", "Saving…") : t("service.saveCosts", "Save Costs")}
                  </button>
                  <button className="op-btn op-btn--ghost" onClick={() => setEditingCosts(false)}>{t("actions.cancel", "Cancel")}</button>
                </div>
              </>
            ) : (
              <>
                <DetailRow label={t("service.laborCost", "Labor Cost")} value={laborCostNum > 0 ? `${currency} ${laborCostNum.toFixed(2)}` : "—"} />
                <DetailRow label={t("service.partsCost", "Parts Cost")} value={partsCostNum > 0 ? `${currency} ${partsCostNum.toFixed(2)}` : "—"} />
                <div className="op-inline op-inline--justify-between op-py-md op-font-bold op-text-base">
                  <span>{t("service.totalCost", "Total")}</span>
                  <span>{totalCost > 0 ? `${currency} ${totalCost.toFixed(2)}` : "—"}</span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Description */}
      {Boolean(o["description"]) && (
        <div className="op-section-card">
          <div className="op-section-card__header"><h3 className="op-section-card__title">Description</h3></div>
          <div className="op-section-card__body">
            <p className="op-whitespace-pre-wrap op-text-sm op-leading-relaxed">{String(o["description"])}</p>
          </div>
        </div>
      )}
    </div>
  );
}