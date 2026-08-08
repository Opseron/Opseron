import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus, Search, Trash2, Zap, Sparkles, Megaphone, AlertTriangle, Trophy, Webhook,
  FileText, Users, Calendar, Clock, Mail, Package, DollarSign, Shield, TrendingUp, Bell } from "lucide-react";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { CATALOGUE_MAP } from "./WorkflowEditor";
import { CopilotPanel } from "@shared/components/CopilotPanel";
import { useTranslation } from "react-i18next";
import { TierUpgradePrompt } from "../components/TierUpgradePrompt";
import { useAuth } from "@shared/contexts/AuthContext";

interface WorkflowRow {
  id: string; name: string; status: "draft" | "active" | "paused";
  graph: { nodes: { data?: { nodeType?: string } }[]; edges: unknown[] };
  updatedAt: string; createdAt: string;
}
interface WorkflowSummaryStats {
  activeCount: number;
  executions24h: number;
  successRate: number;
  failedCount: number;
  executionsByDay: Array<{ date: string; count: number }>;
  topAutomations: Array<{ id: string; name: string; executionCount: number; successRate: number; lastRunAt: string | null }>;
}
interface DlqEntry { id: string; failureReason?: string; failedAt?: string }

const STATUS_STYLE: Record<string, { bg: string; color: string }> = {
  active: { bg: "var(--op-success-bg)", color: "var(--op-badge-green)" },
  draft:  { bg: "var(--op-bg)", color: "var(--op-muted)" },
  paused: { bg: "var(--op-warning-bg)", color: "var(--op-warning)" } };

interface Template {
  key: string; name: string; description: string;
  Icon: React.FC<{ size?: number; strokeWidth?: number; color?: string }>;
  accentColor: string;
  graph: { nodes: unknown[]; edges: unknown[] };
}

const TEMPLATES: Template[] = [
  /* ── Existing 4 ─────────────────────────────────────────────────────────── */
  {
    key: "lead-notify", name: "New Lead → Notify Owner", accentColor: "var(--op-accent)", Icon: Zap,
    description: "When a lead is created, send an in-app notification to the assigned user.",
    graph: {
      nodes: [
        { id: "t1", type: "workflowNode", position: { x: 80,  y: 160 }, data: { nodeType: "trigger_record_created",  label: "Lead Created",  config: { module: "lead" } } },
        { id: "a1", type: "workflowNode", position: { x: 380, y: 160 }, data: { nodeType: "action_send_notification", label: "Notify Owner",  config: { userId: "{{record.assignedTo}}", message: "New lead: {{record.companyName}}" } } },
      ],
      edges: [{ id: "e1", source: "t1", target: "a1", animated: true }] } },
  {
    key: "sla-escalate", name: "SLA Breach → Escalate", accentColor: "var(--op-danger)", Icon: AlertTriangle,
    description: "When a ticket breaches SLA, set priority to critical and email the manager.",
    graph: {
      nodes: [
        { id: "t1", type: "workflowNode", position: { x: 80,  y: 160 }, data: { nodeType: "trigger_sla_breach",   label: "SLA Breached",  config: {} } },
        { id: "a1", type: "workflowNode", position: { x: 380, y: 100 }, data: { nodeType: "action_update_field",  label: "Set Critical",  config: { field: "priority", value: "critical" } } },
        { id: "a2", type: "workflowNode", position: { x: 380, y: 240 }, data: { nodeType: "action_send_email",    label: "Email Manager", config: { to: "{{tenant.managerEmail}}", subject: "SLA Breach: {{record.ticketNumber}}", body: "Ticket {{record.title}} has breached its SLA." } } },
      ],
      edges: [{ id: "e1", source: "t1", target: "a1", animated: true }, { id: "e2", source: "t1", target: "a2", animated: true }] } },
  {
    key: "deal-won", name: "Deal Won → Create Task", accentColor: "var(--op-badge-green)", Icon: Trophy,
    description: "When an opportunity closes won, auto-create a project kickoff task.",
    graph: {
      nodes: [
        { id: "t1", type: "workflowNode", position: { x: 80,  y: 160 }, data: { nodeType: "trigger_status_changed", label: "Deal Won",      config: { module: "opportunity", from: "negotiation", to: "closed_won" } } },
        { id: "c1", type: "workflowNode", position: { x: 340, y: 160 }, data: { nodeType: "logic_condition",        label: "Value > 10K?", config: { field: "record.estimatedValue", operator: "greater_than", value: "10000" } } },
        { id: "a1", type: "workflowNode", position: { x: 600, y: 160 }, data: { nodeType: "action_create_task",     label: "Kickoff Task", config: { title: "Kickoff: {{record.companyName}}", dueInDays: "3" } } },
      ],
      edges: [{ id: "e1", source: "t1", target: "c1", animated: true }, { id: "e2", source: "c1", target: "a1", animated: true }] } },
  {
    key: "webhook-forward", name: "Inbound Webhook → HTTP", accentColor: "var(--op-badge-purple)", Icon: Webhook,
    description: "Receive an external event via webhook and forward it to another system.",
    graph: {
      nodes: [
        { id: "t1", type: "workflowNode", position: { x: 80,  y: 160 }, data: { nodeType: "trigger_webhook",    label: "Inbound Webhook", config: { secret: "" } } },
        { id: "a1", type: "workflowNode", position: { x: 380, y: 160 }, data: { nodeType: "action_webhook_call", label: "Forward Event",   config: { url: "https://hooks.slack.com/services/...", method: "POST", body: '{"text":"{{record.message}}"}' } } },
      ],
      edges: [{ id: "e1", source: "t1", target: "a1", animated: true }] } },

  /* ── Finance ─────────────────────────────────────────────────────────────── */
  {
    key: "invoice-overdue-dunning", name: "Invoice Overdue → Dunning Email", accentColor: "var(--op-danger)", Icon: FileText,
    description: "When an invoice passes its due date without payment, send a dunning email to the customer.",
    graph: {
      nodes: [
        { id: "t1", type: "workflowNode", position: { x: 80,  y: 160 }, data: { nodeType: "trigger_invoice_overdue", label: "Invoice Overdue", config: {} } },
        { id: "a1", type: "workflowNode", position: { x: 380, y: 160 }, data: { nodeType: "action_send_email",       label: "Dunning Email",   config: { to: "{{record.customerEmail}}", subject: "Payment overdue: Invoice {{record.invoiceNumber}}", body: "Your invoice {{record.invoiceNumber}} for {{record.total}} is overdue. Please arrange payment." } } },
      ],
      edges: [{ id: "e1", source: "t1", target: "a1", animated: true }] } },
  {
    key: "expense-report-approval", name: "Expense Report → Approval Request", accentColor: "var(--op-warning)", Icon: DollarSign,
    description: "When an expense report is submitted, create an approval request for the manager.",
    graph: {
      nodes: [
        { id: "t1", type: "workflowNode", position: { x: 80,  y: 160 }, data: { nodeType: "trigger_record_created", label: "Expense Submitted", config: { module: "expense_report" } } },
        { id: "a1", type: "workflowNode", position: { x: 380, y: 160 }, data: { nodeType: "action_create_task",     label: "Approval Task",    config: { title: "Approve expense: {{record.title}}", assignTo: "{{record.managerId}}", dueInDays: "2" } } },
        { id: "a2", type: "workflowNode", position: { x: 380, y: 300 }, data: { nodeType: "action_send_notification", label: "Notify Manager", config: { userId: "{{record.managerId}}", message: "Expense report pending approval: {{record.title}}" } } },
      ],
      edges: [{ id: "e1", source: "t1", target: "a1", animated: true }, { id: "e2", source: "t1", target: "a2", animated: true }] } },

  /* ── HR ──────────────────────────────────────────────────────────────────── */
  {
    key: "employee-onboarding-tasks", name: "Employee Onboarding → Task Sequence", accentColor: "var(--op-info)", Icon: Users,
    description: "When a new employee is hired, automatically create a sequence of onboarding tasks.",
    graph: {
      nodes: [
        { id: "t1", type: "workflowNode", position: { x: 80,  y: 160 }, data: { nodeType: "trigger_record_created", label: "Employee Hired",    config: { module: "employee" } } },
        { id: "a1", type: "workflowNode", position: { x: 380, y: 80  }, data: { nodeType: "action_create_task",     label: "IT Setup Task",    config: { title: "Set up workstation for {{record.firstName}}", dueInDays: "1" } } },
        { id: "a2", type: "workflowNode", position: { x: 380, y: 200 }, data: { nodeType: "action_create_task",     label: "HR Orientation",   config: { title: "HR orientation for {{record.firstName}}", dueInDays: "3" } } },
        { id: "a3", type: "workflowNode", position: { x: 380, y: 320 }, data: { nodeType: "action_send_email",      label: "Welcome Email",    config: { to: "{{record.email}}", subject: "Welcome to the team, {{record.firstName}}!", body: "We're excited to have you on board." } } },
      ],
      edges: [
        { id: "e1", source: "t1", target: "a1", animated: true },
        { id: "e2", source: "t1", target: "a2", animated: true },
        { id: "e3", source: "t1", target: "a3", animated: true },
      ] } },
  {
    key: "leave-request-approval", name: "Leave Request → Approval Workflow", accentColor: "var(--op-chart-3)", Icon: Calendar,
    description: "When a leave request is submitted, route it through the manager approval workflow.",
    graph: {
      nodes: [
        { id: "t1", type: "workflowNode", position: { x: 80,  y: 160 }, data: { nodeType: "trigger_record_created",  label: "Leave Requested", config: { module: "leave_request" } } },
        { id: "a1", type: "workflowNode", position: { x: 380, y: 160 }, data: { nodeType: "action_create_task",      label: "Approval Task",   config: { title: "Approve leave: {{record.employeeName}} ({{record.startDate}} – {{record.endDate}})", assignTo: "{{record.managerId}}", dueInDays: "1" } } },
        { id: "a2", type: "workflowNode", position: { x: 380, y: 300 }, data: { nodeType: "action_send_notification", label: "Notify Manager", config: { userId: "{{record.managerId}}", message: "Leave request pending: {{record.employeeName}}" } } },
      ],
      edges: [{ id: "e1", source: "t1", target: "a1", animated: true }, { id: "e2", source: "t1", target: "a2", animated: true }] } },

  /* ── Support ─────────────────────────────────────────────────────────────── */
  {
    key: "ticket-created-sla-timer", name: "Ticket Created → SLA Timer Start", accentColor: "var(--op-accent)", Icon: Clock,
    description: "When a support ticket is created, start the SLA countdown and notify the assigned agent.",
    graph: {
      nodes: [
        { id: "t1", type: "workflowNode", position: { x: 80,  y: 160 }, data: { nodeType: "trigger_record_created",  label: "Ticket Created",  config: { module: "ticket" } } },
        { id: "a1", type: "workflowNode", position: { x: 380, y: 100 }, data: { nodeType: "action_update_field",     label: "Set SLA Start",   config: { field: "slaStartedAt", value: "{{now}}" } } },
        { id: "a2", type: "workflowNode", position: { x: 380, y: 240 }, data: { nodeType: "action_send_notification", label: "Notify Agent",   config: { userId: "{{record.assignedTo}}", message: "New ticket assigned: {{record.subject}}" } } },
      ],
      edges: [{ id: "e1", source: "t1", target: "a1", animated: true }, { id: "e2", source: "t1", target: "a2", animated: true }] } },
  {
    key: "ticket-escalated-manager", name: "Ticket Escalated → Manager Notification", accentColor: "var(--op-chart-2)", Icon: Bell,
    description: "When a ticket is escalated, immediately notify the support manager.",
    graph: {
      nodes: [
        { id: "t1", type: "workflowNode", position: { x: 80,  y: 160 }, data: { nodeType: "trigger_status_changed",  label: "Ticket Escalated", config: { module: "ticket", toStatus: "escalated" } } },
        { id: "a1", type: "workflowNode", position: { x: 380, y: 100 }, data: { nodeType: "action_send_notification", label: "Notify Manager",   config: { userId: "{{tenant.supportManagerId}}", message: "Ticket escalated: {{record.subject}} (Priority: {{record.priority}})" } } },
        { id: "a2", type: "workflowNode", position: { x: 380, y: 240 }, data: { nodeType: "action_update_field",      label: "Set Priority",     config: { field: "priority", value: "critical" } } },
      ],
      edges: [{ id: "e1", source: "t1", target: "a1", animated: true }, { id: "e2", source: "t1", target: "a2", animated: true }] } },

  /* ── Sales ───────────────────────────────────────────────────────────────── */
  {
    key: "quote-expiring-reminder", name: "Quote Expiring → Reminder Email", accentColor: "var(--op-warning)", Icon: Mail,
    description: "When a quote is about to expire, send a reminder email to the prospect.",
    graph: {
      nodes: [
        { id: "t1", type: "workflowNode", position: { x: 80,  y: 160 }, data: { nodeType: "trigger_invoice_overdue", label: "Quote Expiring",  config: { module: "quote" } } },
        { id: "a1", type: "workflowNode", position: { x: 380, y: 160 }, data: { nodeType: "action_send_email",       label: "Reminder Email",  config: { to: "{{record.contactEmail}}", subject: "Your quote expires soon — {{record.quoteNumber}}", body: "Your quote {{record.quoteNumber}} expires on {{record.expiryDate}}. Reply to extend or accept." } } },
      ],
      edges: [{ id: "e1", source: "t1", target: "a1", animated: true }] } },

  /* ── Operations ──────────────────────────────────────────────────────────── */
  {
    key: "stock-low-purchase-order", name: "Stock Low → Purchase Order", accentColor: "var(--op-success)", Icon: Package,
    description: "When a product's stock drops below the reorder threshold, create a purchase order automatically.",
    graph: {
      nodes: [
        { id: "t1", type: "workflowNode", position: { x: 80,  y: 160 }, data: { nodeType: "trigger_stock_low",      label: "Stock Low",       config: {} } },
        { id: "a1", type: "workflowNode", position: { x: 380, y: 160 }, data: { nodeType: "action_create_purchase_order", label: "Create PO",  config: { productId: "{{record.productId}}", quantity: "{{record.reorderQty}}", vendorId: "{{record.preferredVendorId}}" } } },
        { id: "a2", type: "workflowNode", position: { x: 380, y: 300 }, data: { nodeType: "action_send_notification", label: "Notify Buyer",  config: { userId: "{{tenant.procurementManagerId}}", message: "Auto PO created for {{record.productName}} — stock at {{record.currentStock}}" } } },
      ],
      edges: [{ id: "e1", source: "t1", target: "a1", animated: true }, { id: "e2", source: "t1", target: "a2", animated: true }] } },
  {
    key: "payroll-processed-notification", name: "Payroll Processed → Notification", accentColor: "var(--op-chart-1)", Icon: DollarSign,
    description: "When a payroll run is completed, notify all employees that payment is on its way.",
    graph: {
      nodes: [
        { id: "t1", type: "workflowNode", position: { x: 80,  y: 160 }, data: { nodeType: "trigger_payroll_processed", label: "Payroll Processed", config: {} } },
        { id: "a1", type: "workflowNode", position: { x: 380, y: 160 }, data: { nodeType: "action_send_notification",  label: "Notify Employees",  config: { userId: "all", message: "Payroll for {{record.period}} has been processed. Payment arrives within 1–2 business days." } } },
      ],
      edges: [{ id: "e1", source: "t1", target: "a1", animated: true }] } },

  /* ── Compliance ──────────────────────────────────────────────────────────── */
  {
    key: "audit-event-log-notify", name: "Audit Event → Log and Notify", accentColor: "var(--op-badge-red)", Icon: Shield,
    description: "When a critical audit event occurs, log it and notify the compliance team.",
    graph: {
      nodes: [
        { id: "t1", type: "workflowNode", position: { x: 80,  y: 160 }, data: { nodeType: "trigger_record_created",  label: "Audit Event",       config: { module: "audit_log" } } },
        { id: "a1", type: "workflowNode", position: { x: 380, y: 100 }, data: { nodeType: "action_update_field",     label: "Flag as Reviewed",  config: { field: "reviewStatus", value: "pending_review" } } },
        { id: "a2", type: "workflowNode", position: { x: 380, y: 240 }, data: { nodeType: "action_send_notification", label: "Notify Compliance", config: { userId: "{{tenant.complianceOfficerId}}", message: "Audit event requires review: {{record.action}} by {{record.userId}}" } } },
      ],
      edges: [{ id: "e1", source: "t1", target: "a1", animated: true }, { id: "e2", source: "t1", target: "a2", animated: true }] } },

  /* ── Marketing ───────────────────────────────────────────────────────────── */
  {
    key: "campaign-engaged-lead-score", name: "Campaign Engaged → Lead Score Update", accentColor: "var(--op-chart-6)", Icon: TrendingUp,
    description: "When a lead engages with a campaign (open or click), automatically update their lead score.",
    graph: {
      nodes: [
        { id: "t1", type: "workflowNode", position: { x: 80,  y: 160 }, data: { nodeType: "trigger_status_changed",  label: "Campaign Engaged", config: { module: "campaign_event", toStatus: "clicked" } } },
        { id: "c1", type: "workflowNode", position: { x: 340, y: 160 }, data: { nodeType: "logic_condition",         label: "Score < 80?",      config: { field: "record.leadScore", operator: "less_than", value: "80" } } },
        { id: "a1", type: "workflowNode", position: { x: 600, y: 160 }, data: { nodeType: "action_update_field",     label: "Increment Score",  config: { field: "leadScore", operator: "increment", value: "10" } } },
      ],
      edges: [{ id: "e1", source: "t1", target: "c1", animated: true }, { id: "e2", source: "c1", target: "a1", animated: true }] } },
];

export default function Workflows() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const categoryFilter = searchParams.get("category"); // "marketing" or null
  const [tab, setTab] = useState<"list" | "templates" | "dashboard">("list");
  const [search, setSearch] = useState("");
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [showDlqPanel, setShowDlqPanel] = useState(false);
  const [showUpgradePrompt, setShowUpgradePrompt] = useState(false);

  const { user } = useAuth();
  const tier = ((user as { tier?: "free" | "paid" } | null)?.tier ?? "paid");

  const { data: tierConfig } = useQuery<{ maxAutomations: number | null }>({
    queryKey: ["tier-config"],
    queryFn: () => api.get("/api/config/tier").then(r => r.data),
    staleTime: 60_000 });

  const { data: workflows = [], isLoading } = useQuery({
    queryKey: ["workflows"],
    queryFn: () => api.get("/api/workflows").then(r => {
      const raw = r.data;
      // Normalize to array - API might return {data: [...]}, {workflows: [...]}, or direct array
      if (Array.isArray(raw)) return raw as WorkflowRow[];
      if (raw && typeof raw === 'object') {
        if (Array.isArray(raw.data)) return raw.data as WorkflowRow[];
        if (Array.isArray(raw.workflows)) return raw.workflows as WorkflowRow[];
      }
      return [] as WorkflowRow[];
    }) });
  const { data: summary, isLoading: summaryLoading, refetch: refetchSummary } = useQuery({
    queryKey: ["workflow-stats-summary"],
    queryFn: () => api.get("/api/workflows/stats/summary").then(r => r.data as WorkflowSummaryStats),
    enabled: tab === "dashboard" });
  const { data: dlq } = useQuery({
    queryKey: ["workflow-dlq"],
    queryFn: () => api.get("/api/workflows/internal/events/dlq").then(r => r.data as { data: DlqEntry[] }),
    enabled: tab === "dashboard" });
  const retryDlq = useMutation({
    mutationFn: (id: string) => api.post(`/api/workflows/internal/events/dlq/${id}/retry`),
    onSuccess: () => { toast.success(t("workflows.dashboard.retrySuccess", "Retry queued")); refetchSummary(); qc.invalidateQueries({ queryKey: ["workflow-dlq"] }); } });

  const createWf = useMutation({
    mutationFn: (body: { name: string; graph?: unknown; status?: string }) =>
      api.post("/api/workflows", body).then(r => r.data as WorkflowRow),
    onSuccess: row => { qc.invalidateQueries({ queryKey: ["workflows"] }); navigate(`/workflows/${row.id}`); },
    onError: () => toast.error(t("errors.saveFailed", "Could not create workflow — is workflow-service running?")) });

  const deleteWf = useMutation({
    mutationFn: (id: string) => api.delete(`/api/workflows/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["workflows"] }); toast.success(t("workflows.deleted", "Deleted")); },
    onError: () => toast.error(t("workflows.deleteFailed", "Delete failed")) });

  const filtered = workflows.filter(w => !search || w.name.toLowerCase().includes(search.toLowerCase()));

  const nodeSummary = (wf: WorkflowRow) => {
    const types = (Array.isArray(wf.graph?.nodes) ? wf.graph.nodes.map(n => n.data?.nodeType ?? "").filter(Boolean) : []);
    const trigCount = types.filter(x => CATALOGUE_MAP[x]?.category === "trigger").length;
    const actCount  = types.filter(x => CATALOGUE_MAP[x]?.category === "action").length;
    return `${trigCount} ${t("workflows.trigger", "trigger")}${trigCount !== 1 ? "s" : ""} · ${actCount} ${t("workflows.action", "action")}${actCount !== 1 ? "s" : ""}`;
  };

  const card: React.CSSProperties = { background: "#fff", border: "1px solid var(--op-border)", borderRadius: "4px", boxShadow: "0 2px 2px 0 rgba(0,0,0,0.06)" };

  return (
    <div className="op-page">
      <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>

      {/* Header */}
      <div style={{ ...card, padding: "1rem 1.25rem", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {categoryFilter === "marketing" && <Megaphone size={18} color="var(--op-badge-green)" />}
            <h1 style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--op-text)", margin: 0 }}>
              {categoryFilter === "marketing" ? t("workflows.marketingTitle", "Marketing Automation") : t("workflows.title", "Workflow Automation")}
            </h1>
          </div>
          <p style={{ fontSize: "0.8125rem", color: "var(--op-muted)", margin: "0.125rem 0 0" }}>
            {categoryFilter === "marketing"
              ? t("workflows.marketingSubtitle", "Trigger-based sequences to nurture leads, send emails, and update records")
              : t("workflows.subtitle", "Build visual automation flows with triggers, conditions, and actions")}
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
          <button
            onClick={() => setCopilotOpen(o => !o)}
            title="Ask AI to create or manage workflows"
            style={{ height: "2rem", border: "1px solid var(--op-accent-lt)", borderRadius: "4px", fontSize: "0.8125rem", padding: "0 0.875rem", background: copilotOpen ? "var(--op-accent-lt)" : "#fff", color: "var(--op-badge-purple)", cursor: "pointer", fontWeight: 600, fontFamily: "inherit", display: "flex", alignItems: "center", gap: "0.375rem" }}
          >
            <Sparkles size={13} strokeWidth={2} /> {t("copilot.title", "Ask AI")}
          </button>
          <button
            onClick={() => {
              // Req 2 AC 11 / Req 8 AC 14: block free-tier users at max_automations
              const activeCount = workflows.filter(w => w.status === "active").length;
              const maxAutomations = tierConfig?.maxAutomations ?? null;
              if (tier === "free" && maxAutomations !== null && activeCount >= maxAutomations) {
                setShowUpgradePrompt(true);
                return;
              }
              createWf.mutate({ name: t("workflows.newWorkflow", "New Workflow") + ` ${new Date().toLocaleDateString()}` });
            }}
            disabled={createWf.isPending}
            style={{ height: "2rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: "4px", fontSize: "0.8125rem", padding: "0 1rem", cursor: "pointer", fontWeight: 600, fontFamily: "inherit", display: "flex", alignItems: "center", gap: "0.375rem" }}
          >
            <Plus size={14} strokeWidth={2.5} /> {t("workflows.newWorkflow", "New Workflow")}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", borderBottom: "1px solid var(--op-border)" }}>
        {(["list", "templates", "dashboard"] as const).map(tabKey => (
          <button key={tabKey} onClick={() => setTab(tabKey)}
            style={{ padding: "0.5rem 1rem", border: "none", background: "transparent", borderBottom: tab === tabKey ? "2px solid var(--op-accent-dk)" : "2px solid transparent", color: tab === tabKey ? "var(--op-accent)" : "var(--op-muted)", fontSize: "0.8125rem", fontWeight: tab === tabKey ? 600 : 400, cursor: "pointer", fontFamily: "inherit" }}>
            {tabKey === "list"
              ? `${t("workflows.myWorkflows", "My Workflows")} (${workflows.length})`
              : tabKey === "templates"
                ? t("workflows.templates", "Templates")
                : t("workflows.tab_dashboard", "Dashboard")}
          </button>
        ))}
      </div>

      {tab === "dashboard" && (
        <div style={{ display: "grid", gap: "0.75rem" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0,1fr))", gap: "0.75rem" }}>
            {[
              { k: "activeCount", label: t("workflows.dashboard.activeCount", "Active Automations"), value: summary?.activeCount ?? 0 },
              { k: "executions24h", label: t("workflows.dashboard.executions24h", "Executions (24h)"), value: summary?.executions24h ?? 0 },
              { k: "successRate", label: t("workflows.dashboard.successRate", "Success Rate"), value: `${summary?.successRate ?? 0}%` },
              { k: "failedCount", label: t("workflows.dashboard.failedCount", "Failed Executions"), value: summary?.failedCount ?? 0 },
            ].map((kpi) => (
              <div key={kpi.k} style={{ ...card, padding: "0.875rem" }}>
                <div style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>{kpi.label}</div>
                <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--op-text)", marginTop: 4 }}>
                  {summaryLoading ? "..." : kpi.value}
                </div>
              </div>
            ))}
          </div>
          <div style={{ ...card, padding: "0.875rem" }}>
            <div style={{ fontWeight: 600, marginBottom: "0.5rem" }}>{t("workflows.dashboard.chartTitle", "Executions by Day")}</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(7,minmax(0,1fr))", gap: "0.5rem", alignItems: "end", minHeight: 120 }}>
              {(Array.isArray(summary?.executionsByDay) ? summary.executionsByDay : []).map((p) => (
                <div key={p.date} style={{ textAlign: "center" }}>
                  <div style={{ height: `${Math.max(8, p.count * 8)}px`, background: "var(--op-accent)", borderRadius: 4 }} />
                  <div style={{ fontSize: "0.65rem", color: "var(--op-muted)", marginTop: 4 }}>{new Date(p.date).toLocaleDateString()}</div>
                </div>
              ))}
            </div>
          </div>
          <div style={{ ...card, padding: "0.875rem" }}>
            <div style={{ fontWeight: 600, marginBottom: "0.5rem" }}>{t("workflows.dashboard.topAutomations", "Top Automations")}</div>
            <table style={{ width: "100%", fontSize: "0.8rem" }}>
              <thead><tr><th>Name</th><th>Runs</th><th>Success</th><th>Last Run</th></tr></thead>
              <tbody>
                {(Array.isArray(summary?.topAutomations) ? summary.topAutomations : []).map((r) => (
                  <tr key={r.id} onClick={() => navigate(`/workflows/${r.id}`)} style={{ cursor: "pointer" }}>
                    <td>{r.name}</td><td>{r.executionCount}</td><td>{r.successRate}%</td><td>{r.lastRunAt ? new Date(r.lastRunAt).toLocaleString() : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ ...card, padding: "0.875rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div style={{ fontWeight: 600 }}>{t("workflows.dashboard.dlqTitle", "Dead Letter Queue")}</div>
              <div style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>{(dlq?.data ?? []).length} messages</div>
            </div>
            {(dlq?.data?.length ?? 0) > 0 && (
              <button style={{ height: "1.75rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: "4px", fontSize: "0.75rem", padding: "0 0.75rem", cursor: "pointer", fontWeight: 600, fontFamily: "inherit" }} onClick={() => setShowDlqPanel(true)}>{t("workflows.dashboard.viewDlq", "View DLQ")}</button>
            )}
          </div>
        </div>
      )}

      {/* List */}
      {tab === "list" && (
        <div style={card}>
          <div style={{ background: "var(--op-bg)", borderBottom: "1px solid var(--op-border)", padding: "0.625rem 1rem", display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--op-text)" }}>{t("workflows.list", "Workflows")}</span>
            <div style={{ marginLeft: "auto", position: "relative" }}>
              <Search size={13} strokeWidth={2} style={{ position: "absolute", left: "0.5rem", top: "50%", transform: "translateY(-50%)", color: "var(--op-muted)", pointerEvents: "none" } as React.CSSProperties} />
              <input placeholder={t("actions.search", "Search…")} value={search} onChange={e => setSearch(e.target.value)}
                style={{ height: "1.75rem", border: "1px solid var(--op-border)", borderRadius: "4px", paddingLeft: "1.75rem", paddingRight: "0.5rem", fontSize: "0.75rem", fontFamily: "inherit", width: "14rem", outline: "none" }}
                onFocus={e => (e.target.style.borderColor = "var(--op-accent)")} onBlur={e => (e.target.style.borderColor = "var(--op-border)")} />
            </div>
          </div>

          {isLoading ? (
            <div style={{ padding: "3rem", textAlign: "center" }}><div className="op-spinner" style={{ margin: "0 auto" }} /></div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: "3.5rem 2rem", textAlign: "center" }}>
              <div style={{ width: 56, height: 56, borderRadius: "14px", background: "var(--op-accent-lt)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 1rem" }}>
                <Zap size={26} strokeWidth={1.5} color="var(--op-accent)" />
              </div>
              <div style={{ fontWeight: 700, color: "var(--op-text)", fontSize: "1rem", marginBottom: "0.375rem" }}>{t("workflows.noWorkflowsYet", "No workflows yet")}</div>
              <div style={{ fontSize: "0.8125rem", color: "var(--op-muted)", marginBottom: "1.25rem" }}>{t("workflows.noWorkflowsDesc", "Start from a template or build from scratch")}</div>
              <div style={{ display: "flex", gap: "0.5rem", justifyContent: "center" }}>
                <button onClick={() => setTab("templates")} style={{ height: "2rem", border: "1px solid var(--op-border)", borderRadius: "4px", fontSize: "0.75rem", padding: "0 0.875rem", background: "#fff", color: "var(--op-text)", cursor: "pointer", fontFamily: "inherit", fontWeight: 500 }}>{t("workflows.browseTemplates", "Browse templates")}</button>
                <button onClick={() => createWf.mutate({ name: t("workflows.unnamedWorkflow", "My First Workflow") })} style={{ height: "2rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: "4px", fontSize: "0.75rem", padding: "0 0.875rem", cursor: "pointer", fontWeight: 600, fontFamily: "inherit" }}>{t("workflows.buildFromScratch", "Build from scratch")}</button>
              </div>
            </div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
              <thead>
                <tr style={{ background: "var(--op-bg)", borderBottom: "2px solid var(--op-border)" }}>
                  {[
                    t("common.name", "Name"),
                    t("common.status", "Status"),
                    t("workflows.composition", "Composition"),
                    t("common.updatedAt", "Last updated"),
                    "",
                  ].map(h => (
                    <th key={h} style={{ padding: "0.5rem 0.875rem", textAlign: h === "" ? "right" : "left", fontSize: "0.6875rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", color: "#444" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map(w => {
                  const ss = STATUS_STYLE[w.status] ?? STATUS_STYLE.draft;
                  const nodeTypes = (Array.isArray(w.graph?.nodes) ? w.graph.nodes.map(n => n.data?.nodeType ?? "").filter(Boolean) : []);
                  return (
                    <tr key={w.id} style={{ borderBottom: "1px solid var(--op-border)", cursor: "pointer" }}
                      onMouseEnter={e => (e.currentTarget.style.background = "var(--op-bg)")}
                      onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
                      onClick={() => navigate(`/workflows/${w.id}`)}
                    >
                      <td style={{ padding: "0.875rem 0.875rem" }}>
                        <div style={{ fontWeight: 600, color: "var(--op-text)" }}>{w.name}</div>
                        <div style={{ fontSize: "0.6875rem", color: "var(--op-muted)", marginTop: "0.125rem" }}>{nodeSummary(w)}</div>
                      </td>
                      <td style={{ padding: "0.875rem 0.875rem" }}>
                        <span style={{ fontSize: "0.65rem", fontWeight: 700, padding: "2px 8px", borderRadius: "10px", background: ss.bg, color: ss.color, textTransform: "capitalize" }}>{t(`status.${w.status}`, w.status)}</span>
                      </td>
                      <td style={{ padding: "0.875rem 0.875rem" }}>
                        <div style={{ display: "flex", gap: "0.25rem", flexWrap: "wrap" }}>
                          {nodeTypes.slice(0, 4).map((nt, i) => {
                            const def = CATALOGUE_MAP[nt];
                            if (!def) return null;
                            const IconComp = def.Icon;
                            return (
                              <div key={i} title={t(`workflows.nodes.${def.type}`, def.label)} style={{ width: 22, height: 22, borderRadius: "5px", background: def.bg, border: `1px solid ${def.color}22`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                                <IconComp size={11} strokeWidth={2.5} color={def.color} />
                              </div>
                            );
                          })}
                          {nodeTypes.length > 4 && <div style={{ width: 22, height: 22, borderRadius: "5px", background: "var(--op-bg)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.6rem", fontWeight: 700, color: "var(--op-muted)" }}>+{nodeTypes.length - 4}</div>}
                        </div>
                      </td>
                      <td style={{ padding: "0.875rem 0.875rem", color: "var(--op-muted)", fontSize: "0.8125rem" }}>{new Date(w.updatedAt).toLocaleString()}</td>
                      <td style={{ padding: "0.875rem 0.875rem", textAlign: "right" }} onClick={e => e.stopPropagation()}>
                        <div style={{ display: "flex", gap: "0.375rem", justifyContent: "flex-end" }}>
                          <button onClick={() => navigate(`/workflows/${w.id}`)}
                            style={{ height: "1.75rem", border: "1px solid var(--op-border)", borderRadius: "4px", fontSize: "0.75rem", padding: "0 0.625rem", background: "#fff", color: "var(--op-accent)", cursor: "pointer", fontWeight: 500, fontFamily: "inherit" }}>
                            {t("workflows.open", "Open")}
                          </button>
                          <button onClick={() => { if (confirm(t("workflows.confirmDelete", "Delete \"{{name}}\"?", { name: w.name }))) deleteWf.mutate(w.id); }}
                            style={{ height: "1.75rem", width: "1.75rem", border: "1px solid var(--op-danger-bg)", borderRadius: "4px", background: "var(--op-danger-bg)", color: "var(--op-danger)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <Trash2 size={12} strokeWidth={2} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Templates */}
      {tab === "templates" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(22rem, 1fr))", gap: "1rem" }}>
          {TEMPLATES.map(tpl => {
            const TplIcon = tpl.Icon;
            const tplNodes = (tpl.graph.nodes as { data?: { nodeType?: string } }[]);
            return (
              <div key={tpl.key} style={{ ...card, padding: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
                {/* accent top bar */}
                <div style={{ height: "3px", background: tpl.accentColor }} />
                <div style={{ padding: "1.125rem 1.25rem", flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: "0.875rem", marginBottom: "0.875rem" }}>
                    <div style={{ width: 40, height: 40, borderRadius: "10px", background: `${tpl.accentColor}15`, border: `1px solid ${tpl.accentColor}30`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <TplIcon size={20} strokeWidth={1.75} color={tpl.accentColor} />
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, color: "var(--op-text)", fontSize: "0.9375rem", lineHeight: 1.3 }}>{tpl.name}</div>
                      <div style={{ fontSize: "0.8125rem", color: "var(--op-muted)", marginTop: "0.25rem", lineHeight: 1.4 }}>{tpl.description}</div>
                    </div>
                  </div>

                  {/* node chips */}
                  <div style={{ display: "flex", gap: "0.375rem", flexWrap: "wrap" }}>
                    {tplNodes.map((n, i) => {
                      const def = CATALOGUE_MAP[n.data?.nodeType ?? ""];
                      if (!def) return null;
                      const IconComp = def.Icon;
                      return (
                        <div key={i} style={{ display: "flex", alignItems: "center", gap: "0.3rem", padding: "3px 8px", borderRadius: "10px", background: def.bg, border: `1px solid ${def.color}20` }}>
                          <IconComp size={10} strokeWidth={2.5} color={def.color} />
                          <span style={{ fontSize: "0.6rem", fontWeight: 700, color: def.color, textTransform: "uppercase", letterSpacing: "0.04em" }}>{def.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div style={{ padding: "0.875rem 1.25rem", borderTop: "1px solid var(--op-border)", background: "var(--op-bg)" }}>
                  <button
                    onClick={() => createWf.mutate({ name: tpl.name, graph: tpl.graph, status: "draft" })}
                    disabled={createWf.isPending}
                    style={{ width: "100%", height: "2rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: "4px", fontSize: "0.8125rem", cursor: "pointer", fontWeight: 600, fontFamily: "inherit" }}>
                    {t("workflows.useTemplate", "Use this template")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      </div>

      {showDlqPanel && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)", zIndex: 1100, display: "flex", justifyContent: "flex-end" }}>
          <div style={{ width: 720, background: "#fff", height: "100%", padding: "1rem", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.75rem" }}>
              <h3>{t("workflows.dashboard.dlqTitle", "Dead Letter Queue")}</h3>
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowDlqPanel(false)}>Close</button>
            </div>
            {(Array.isArray(dlq?.data) ? dlq.data : []).map((row) => (
              <div key={row.id} style={{ border: "1px solid #ddd", borderRadius: 6, padding: "0.75rem", marginBottom: "0.5rem", display: "flex", justifyContent: "space-between" }}>
                <div>
                  <div style={{ fontSize: "0.75rem" }}>{row.failureReason ?? "Failed message"}</div>
                  <div style={{ fontSize: "0.7rem", color: "var(--op-muted)" }}>{row.failedAt ? new Date(row.failedAt).toLocaleString() : ""}</div>
                </div>
                <button style={{ height: "1.75rem", background: "var(--op-accent)", color: "#fff", border: "none", borderRadius: "4px", fontSize: "0.75rem", padding: "0 0.75rem", cursor: "pointer", fontWeight: 600, fontFamily: "inherit" }} onClick={() => retryDlq.mutate(row.id)}>{t("workflows.dashboard.retryEvent", "Retry")}</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* AI Copilot panel — lets users create/manage workflows via natural language */}
      <CopilotPanel
        isOpen={copilotOpen}
        onClose={() => setCopilotOpen(false)}
        entityLabel={t("workflows.title", "Workflow Automation")}
      />

      {/* Tier upgrade prompt — shown when free-tier user hits automation limit */}
      {showUpgradePrompt && (
        <TierUpgradePrompt
          feature={t("tier.feature.automations", "Workflow Automations")}
          onClose={() => setShowUpgradePrompt(false)}
        />
      )}
    </div>
  );
}
