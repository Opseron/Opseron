import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@shared/contexts/AuthContext";
import { useListApprovalWorkflows, useListPendingApprovals } from "@workspace/api-client-react";
import api from "@shared/lib/apiClient";
import { useTranslation } from "react-i18next";

// ── Types ─────────────────────────────────────────────────────────────────────

interface ApprovalStep {
  order: number;
  approverRole: string;
  label: string;
  required: boolean;
  timeoutHours: number;
}

interface ApprovalWorkflow {
  id: string;
  name: string;
  entityType: string;
  steps: ApprovalStep[];
  escalationTimeoutHours: number;
}

interface ApprovalInstance {
  id: string;
  workflowId: string;
  entityType: string;
  entityId: string;
  requestedByUserId: string;
  currentStepOrder: number;
  status: string;
  currentStepDeadline: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

interface StepAction {
  id: string;
  stepOrder: number;
  actorUserId: string;
  action: string;
  comment?: string;
  actedAt: string;
}

interface InstanceDetail extends ApprovalInstance {
  actions: StepAction[];
}

const STATUS_COLORS: Record<string, { bg: string; color: string }> = {
  pending:   { bg: "var(--op-warning-bg)", color: "var(--op-warning)" },
  approved:  { bg: "var(--op-success-bg)", color: "var(--op-badge-green)" },
  rejected:  { bg: "var(--op-badge-red-bg)", color: "var(--op-danger)" },
  escalated: { bg: "var(--op-accent-lt)", color: "var(--op-badge-purple)" },
  cancelled: { bg: "var(--op-bg)", color: "var(--op-muted)" } };

// ── Action modal ──────────────────────────────────────────────────────────────

function ActionModal({
  instance,
  workflow,
  onClose }: {
  instance: ApprovalInstance;
  workflow: ApprovalWorkflow | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [comment, setComment] = useState("");
  const [action, setAction] = useState<"approve" | "reject" | null>(null);

  const { data: detail } = useQuery<InstanceDetail>({
    queryKey: ["approval-instance", instance.id],
    queryFn: () =>
      api.get(`/api/config/approval-workflows/instances/${instance.id}`).then((r) => r.data) });

  const actionMutation = useMutation({
    mutationFn: ({ act, cmt }: { act: string; cmt: string }) =>
      api
        .post(`/api/config/approval-workflows/instances/${instance.id}/${act}`, { comment: cmt })
        .then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["approval-instances"] });
      qc.invalidateQueries({ queryKey: ["approval-instance", instance.id] });
      onClose();
    } });

  const currentStep = workflow?.steps?.find((s) => s.order === instance.currentStepOrder);
  const deadline = instance.currentStepDeadline ? new Date(instance.currentStepDeadline) : null;
  const isOverdue = deadline && deadline < new Date();

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.45)",
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "1rem" }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="op-section-card"
        style={{ width: "100%", maxWidth: "560px", padding: "1.5rem", maxHeight: "90vh", overflowY: "auto" }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "1rem" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700 }}>
              {workflow?.name ?? t("approvals.approvalRequest", "Approval Request")}
            </h2>
            <p style={{ margin: "0.25rem 0 0", fontSize: "0.8rem", color: "var(--op-muted)" }}>
              {instance.entityType.replace(/_/g, " ")} · ID: {instance.entityId.slice(0, 8)}…
            </p>
          </div>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose} style={{ padding: "0.2rem 0.5rem" }}>
            Close
          </button>
        </div>

        {/* Step progress */}
        {workflow && (
          <div style={{ marginBottom: "1rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
              {workflow.steps.map((step, idx) => {
                const done = step.order < instance.currentStepOrder;
                const active = step.order === instance.currentStepOrder;
                return (
                  <React.Fragment key={idx}>
                    <div
                      style={{
                        background: done ? "var(--op-badge-green)" : active ? "var(--op-accent)" : "var(--op-border)",
                        color: done || active ? "#fff" : "var(--op-muted)",
                        borderRadius: "4px",
                        padding: "0.2rem 0.6rem",
                        fontSize: "0.75rem",
                        fontWeight: 600 }}
                    >
                      {done ? "Done: " : ""}{step.label || step.approverRole}
                    </div>
                    {idx < workflow.steps.length - 1 && (
                      <svg width="12" height="8" viewBox="0 0 12 8" fill="none">
                        <path d="M0 4h8M5 1l3 3-3 3" stroke="var(--op-border)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
            {currentStep && (
              <p style={{ margin: "0.5rem 0 0", fontSize: "0.8rem", color: "var(--op-muted)" }}>
                Current step: <strong>{currentStep.label || currentStep.approverRole}</strong>
                {deadline && (
                  <span style={{ marginLeft: "0.5rem", color: isOverdue ? "var(--op-danger)" : "var(--op-muted)" }}>
                    · Deadline: {deadline.toLocaleString()}{isOverdue ? " (overdue)" : ""}
                  </span>
                )}
              </p>
            )}
          </div>
        )}

        {/* Metadata */}
        {instance.metadata && Object.keys(instance.metadata).length > 0 && (
          <div className="op-section-card" style={{ padding: "0.75rem", marginBottom: "1rem", background: "var(--op-bg)" }}>
            <p style={{ margin: "0 0 0.4rem", fontSize: "0.75rem", fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase" }}>
              {t("approvals.context", "Context")}
            </p>
            {Object.entries(instance.metadata).map(([k, v]) => (
              <div key={k} style={{ display: "flex", gap: "0.5rem", fontSize: "0.8rem" }}>
                <span style={{ color: "var(--op-muted)", minWidth: "120px" }}>{k}:</span>
                <span>{String(v)}</span>
              </div>
            ))}
          </div>
        )}

        {/* Action history */}
        {detail?.actions && detail.actions.length > 0 && (
          <div style={{ marginBottom: "1rem" }}>
            <p style={{ margin: "0 0 0.5rem", fontSize: "0.75rem", fontWeight: 700, color: "var(--op-muted)", textTransform: "uppercase" }}>
              {t("approvals.history", "History")}
            </p>
            {detail.actions.map((a) => (
              <div
                key={a.id}
                style={{
                  display: "flex",
                  gap: "0.75rem",
                  padding: "0.4rem 0",
                  borderBottom: "1px solid var(--op-bg)",
                  fontSize: "0.8rem" }}
              >
                <span style={{ color: "var(--op-muted)", minWidth: "80px" }}>{t("approvals.step", "Step")} {a.stepOrder}</span>
                <span
                  style={{
                    fontWeight: 600,
                    color: a.action === "approved" ? "var(--op-badge-green)" : a.action === "rejected" ? "var(--op-danger)" : "var(--op-badge-purple)" }}
                >
                  {a.action}
                </span>
                {a.comment && <span style={{ color: "var(--op-muted)" }}>— {a.comment}</span>}
                <span style={{ marginLeft: "auto", color: "var(--op-muted)" }}>
                  {new Date(a.actedAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Action form — only for pending instances */}
        {instance.status === "pending" && (
          <div style={{ borderTop: "1px solid var(--op-border)", paddingTop: "1rem" }}>
            <div style={{ marginBottom: "0.75rem" }}>
              <label className="op-form-label">{t("approvals.commentOptional", "Comment (optional)")}</label>
              <textarea
                className="op-input"
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Add a note…"
                style={{ resize: "vertical" }}
              />
            </div>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button
                className="op-btn op-btn--primary op-btn--sm"
                style={{ background: "var(--op-badge-green)", borderColor: "var(--op-badge-green)" }}
                disabled={actionMutation.isPending}
                onClick={() => {
                  setAction("approve");
                  actionMutation.mutate({ act: "approve", cmt: comment });
                }}
              >
                {actionMutation.isPending && action === "approve" ? t("approvals.approving", "Approving…") : t("actions.approve", "Approve")}
              </button>
              <button
                className="op-btn op-btn--sm"
                style={{ background: "var(--op-danger)", borderColor: "var(--op-danger)", color: "#fff" }}
                disabled={actionMutation.isPending}
                onClick={() => {
                  setAction("reject");
                  actionMutation.mutate({ act: "reject", cmt: comment });
                }}
              >
                {actionMutation.isPending && action === "reject" ? t("approvals.rejecting", "Rejecting…") : t("actions.reject", "Reject")}
              </button>
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>
                {t("actions.cancel", "Cancel")}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function ApprovalsInbox() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [selectedInstance, setSelectedInstance] = useState<ApprovalInstance | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("pending");

  const { data: instances = [], isLoading: loadingInstances } = useListPendingApprovals(
    undefined,
    { queryKey: ["approval-instances"], refetchInterval: 30_000 },
  ) as { data: ApprovalInstance[]; isLoading: boolean };

  const { data: workflows = [] } = useListApprovalWorkflows() as { data: ApprovalWorkflow[] };

  const workflowMap = Object.fromEntries((workflows as ApprovalWorkflow[]).map((w) => [w.id, w]));

  // Filter: show instances where the current user's role matches the current step's approverRole
  const myInstances = (instances as ApprovalInstance[]).filter((inst) => {
    if (statusFilter !== "all" && inst.status !== statusFilter) return false;
    const wf = workflowMap[inst.workflowId];
    if (!wf) return true; // show if workflow not loaded yet
    const step = wf.steps?.find((s: ApprovalStep) => s.order === inst.currentStepOrder);
    if (!step) return false;
    return step.approverRole === user?.role || user?.role === "admin";
  });

  const pendingCount = (instances as ApprovalInstance[]).filter((i) => {
    const wf = workflowMap[i.workflowId];
    if (!wf || i.status !== "pending") return false;
    const step = wf.steps?.find((s: ApprovalStep) => s.order === i.currentStepOrder);
    return step && (step.approverRole === user?.role || user?.role === "admin");
  }).length;

  return (
    <div className="op-page">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "1rem 1.25rem", background: "#fff", border: "1px solid var(--op-border)", borderRadius: "4px", boxShadow: "0 1px 2px rgba(0,0,0,0.05)", marginBottom: "1rem" }}>
        <div>
          <h1 style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            {t("approvals.title", "Approvals Inbox")}
            {pendingCount > 0 && (
              <span style={{ background: "var(--op-danger)", color: "#fff", borderRadius: "12px", padding: "0.1rem 0.5rem", fontSize: "0.75rem", fontWeight: 700 }}>
                {pendingCount}
              </span>
            )}
          </h1>
          <p style={{ fontSize: "0.8125rem", color: "var(--op-muted)", margin: "0.125rem 0 0" }}>{t("approvals.subtitle", "Review and act on approval requests assigned to your role")}</p>
        </div>
      </div>

      {/* Status filter tabs */}
      <div style={{ display: "flex", gap: "0.25rem", marginBottom: "1.25rem", borderBottom: "1px solid var(--op-border)" }}>
        {["pending", "approved", "rejected", "escalated", "all"].map((s) => (
          <button key={s} type="button" onClick={() => setStatusFilter(s)}
            style={{ padding: "0.5rem 1rem", background: "none", border: "none", borderBottom: statusFilter === s ? "2px solid var(--op-accent)" : "2px solid transparent", color: statusFilter === s ? "var(--op-accent)" : "var(--op-muted)", fontWeight: statusFilter === s ? 700 : 400, fontSize: "0.85rem", cursor: "pointer", textTransform: "capitalize" }}>
            {s === "pending" ? t("approvals.pending", "Pending") : s === "approved" ? t("approvals.approved", "Approved") : s === "rejected" ? t("approvals.rejected", "Rejected") : s === "all" ? t("common.all", "All") : s}
          </button>
        ))}
      </div>

      {loadingInstances ? (
        <div className="op-spinner" style={{ margin: "4rem auto" }} />
      ) : myInstances.length === 0 ? (
        <div className="op-empty-state">
          <p>
            {statusFilter === "pending"
              ? t("approvals.allCaughtUp", "No pending approvals — you're all caught up.")
              : t("approvals.noneFound", `No {{status}} approvals found.`, { status: statusFilter })}
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {myInstances.map((inst: ApprovalInstance) => {
            const wf = workflowMap[inst.workflowId];
            const currentStep = wf?.steps?.find((s: ApprovalStep) => s.order === inst.currentStepOrder);
            const deadline = inst.currentStepDeadline ? new Date(inst.currentStepDeadline) : null;
            const isOverdue = deadline && deadline < new Date() && inst.status === "pending";
            const statusStyle = STATUS_COLORS[inst.status] ?? STATUS_COLORS["pending"]!;

            return (
              <div
                key={inst.id}
                className="op-section-card"
                style={{
                  padding: "1rem 1.25rem",
                  cursor: "pointer",
                  borderLeft: isOverdue ? "3px solid var(--op-badge-red)" : "3px solid transparent",
                  transition: "box-shadow 0.15s" }}
                onClick={() => setSelectedInstance(inst)}
                onMouseEnter={(e) => (e.currentTarget.style.boxShadow = "0 2px 8px rgba(0,0,0,0.12)")}
                onMouseLeave={(e) => (e.currentTarget.style.boxShadow = "")}
              >
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "1rem" }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.25rem" }}>
                      <span style={{ fontWeight: 700, fontSize: "0.9rem" }}>
                        {wf?.name ?? t("approvals.approvalRequest", "Approval Request")}
                      </span>
                      <span
                        className="op-badge"
                        style={{
                          background: statusStyle.bg,
                          color: statusStyle.color,
                          fontSize: "0.7rem",
                          fontWeight: 600,
                          padding: "0.15rem 0.5rem",
                          borderRadius: "4px" }}
                      >
                        {inst.status}
                      </span>
                      {isOverdue && (
                        <span className="op-badge" style={{ background: "var(--op-badge-red-bg)", color: "var(--op-danger)", fontSize: "0.7rem", fontWeight: 600 }}>
                          {t("status.overdue", "Overdue")}
                        </span>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: "1rem", fontSize: "0.8rem", color: "var(--op-muted)" }}>
                      <span>
                        {inst.entityType.replace(/_/g, " ")} · {inst.entityId.slice(0, 8)}…
                      </span>
                      {currentStep && inst.status === "pending" && (
                        <span>
                          {t("approvals.waitingOn", "Waiting on")}: <strong>{currentStep.label || currentStep.approverRole}</strong>
                        </span>
                      )}
                      {deadline && (
                        <span style={{ color: isOverdue ? "var(--op-danger)" : "var(--op-muted)" }}>
                          Due: {deadline.toLocaleDateString()}
                        </span>
                      )}
                    </div>

                    {/* Step progress mini */}
                    {wf && (
                      <div style={{ display: "flex", alignItems: "center", gap: "0.3rem", marginTop: "0.5rem", flexWrap: "wrap" }}>
                        {wf.steps.map((step: ApprovalStep, idx: number) => {
                          const done = step.order < inst.currentStepOrder || inst.status === "approved";
                          const active = step.order === inst.currentStepOrder && inst.status === "pending";
                          return (
                            <React.Fragment key={idx}>
                              <div
                                style={{
                                  width: "8px",
                                  height: "8px",
                                  borderRadius: "50%",
                                  background: done ? "var(--op-badge-green)" : active ? "var(--op-accent)" : "var(--op-border)",
                                  flexShrink: 0 }}
                                title={step.label || step.approverRole}
                              />
                              {idx < wf.steps.length - 1 && (
                                <div style={{ width: "16px", height: "1px", background: done ? "var(--op-badge-green)" : "var(--op-border)" }} />
                              )}
                            </React.Fragment>
                          );
                        })}
                        <span style={{ fontSize: "0.7rem", color: "var(--op-muted)", marginLeft: "0.25rem" }}>
                          {t("approvals.stepOf", "Step {{current}} of {{total}}", { current: inst.currentStepOrder, total: wf.steps.length })}
                        </span>
                      </div>
                    )}
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.25rem", flexShrink: 0 }}>
                    <span style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>
                      {new Date(inst.createdAt).toLocaleDateString()}
                    </span>
                    {inst.status === "pending" && (
                      <button className="op-btn op-btn--primary op-btn--sm" onClick={(e) => { e.stopPropagation(); setSelectedInstance(inst); }} style={{ fontSize: "0.75rem" }}>
                        {t("actions.viewDetails", "Review")}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Action modal */}
      {selectedInstance && (
        <ActionModal
          instance={selectedInstance}
          workflow={workflowMap[selectedInstance.workflowId]}
          onClose={() => setSelectedInstance(null)}
        />
      )}
    </div>
  );
}