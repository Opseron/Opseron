/**
 * WorkflowEditor — Unified n8n-style workflow builder
 * Merges shell /workflows/:id  +  marketing /automation
 * Uses @xyflow/react v12 with proper handle setup
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ReactFlow, ReactFlowProvider, Background, Controls, MiniMap,
  useNodesState, useEdgesState, useReactFlow, useUpdateNodeInternals,
  type Connection, type Edge, type Node, type NodeProps,
  type EdgeChange, Handle, Position, Panel, BackgroundVariant } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Zap, Mail, Bell, Edit3, CheckSquare, Ticket, Globe, MessageSquare,
  FileText, ShoppingCart, ArrowRight, FileBarChart, Clock, GitBranch,
  Timer, Repeat, Filter, SplitSquareHorizontal, Play, Save, Trash2,
  ChevronRight, Search, Settings2, History, Sparkles,
  ChevronDown, ChevronUp, AlertCircle, CheckCircle2, Circle,
  Users, Tag, TrendingUp, Megaphone, UserPlus, Star, RefreshCw, AlertTriangle,
  Copy, SkipForward } from "lucide-react";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { CopilotPanel } from "@shared/components/CopilotPanel";
import { useTranslation } from "react-i18next";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

type NodeCategory = "trigger" | "action" | "logic" | "marketing";

interface FieldDef {
  key: string;
  label: string;
  type: "text" | "textarea" | "select" | "number" | "email" | "boolean" | "json";
  placeholder?: string;
  options?: { value: string; label: string }[];
  required?: boolean;
  description?: string;
}

interface NodeDef {
  type: string;
  label: string;
  description: string;
  category: NodeCategory;
  color: string;
  bg: string;
  Icon: React.ComponentType<{ size?: number; strokeWidth?: number; color?: string }>;
  fields: FieldDef[];
  maxInputs?: number;   // 0 = trigger (no inputs)
  maxOutputs?: number;  // default 1; condition nodes = 2
}

interface WFNodeData extends Record<string, unknown> {
  nodeType: string;
  label: string;
  config: Record<string, unknown>;
  status?: "idle" | "running" | "success" | "error";
  errorMsg?: string;
}

interface WorkflowRow {
  id: string;
  name: string;
  status: string;
  graph: { nodes: Node[]; edges: Edge[] };
  triggerConfig?: Record<string, unknown>;
  conditions?: unknown[];
  actions?: unknown[];
  updatedAt: string;
  createdAt: string;
}

interface RunRow {
  id: string;
  status: string;
  isTest?: boolean;
  startedAt: string;
  finishedAt?: string;
  outputJson?: { message?: string; executionOrder?: string[]; warnings?: string[] };
  errorMessage?: string;
}
interface WorkflowStats {
  totalRuns: number;
  successRate: number;
  avgExecutionMs: number;
  lastRunAt: string | null;
}
interface AutomationActionPlugin {
  id: string;
  name: string;
  entryPoint?: string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Node Catalogue — all trigger / action / logic / marketing node types
// ─────────────────────────────────────────────────────────────────────────────

const NODE_CATALOGUE: NodeDef[] = [
  // ── Triggers ──────────────────────────────────────────────────────────────
  {
    type: "trigger_record_created",
    label: "Record Created",
    description: "Fires when a new record is created in any module",
    category: "trigger",
    color: "var(--op-badge-purple)",
    bg: "var(--op-accent-lt)",
    Icon: Zap,
    maxInputs: 0,
    fields: [
      { key: "resourceType", label: "Resource Type", type: "select", required: true,
        options: [
          { value: "lead", label: "Lead" },
          { value: "opportunity", label: "Opportunity" },
          { value: "ticket", label: "Ticket" },
          { value: "contact", label: "Contact" },
          { value: "order", label: "Order" },
          { value: "invoice", label: "Invoice" },
        ]
      },
    ] },
  {
    type: "trigger_record_updated",
    label: "Record Updated",
    description: "Fires when a record field changes",
    category: "trigger",
    color: "var(--op-badge-purple)",
    bg: "var(--op-accent-lt)",
    Icon: RefreshCw,
    maxInputs: 0,
    fields: [
      { key: "resourceType", label: "Resource Type", type: "select", required: true,
        options: [
          { value: "lead", label: "Lead" },
          { value: "opportunity", label: "Opportunity" },
          { value: "ticket", label: "Ticket" },
          { value: "contact", label: "Contact" },
        ]
      },
      { key: "watchField", label: "Watch Field", type: "text", placeholder: "e.g. status, stage" },
    ] },
  {
    type: "trigger_webhook",
    label: "Webhook",
    description: "Triggered by an incoming HTTP POST",
    category: "trigger",
    color: "var(--op-badge-purple)",
    bg: "var(--op-accent-lt)",
    Icon: Globe,
    maxInputs: 0,
    fields: [
      { key: "webhookSecret", label: "Webhook Secret", type: "text", placeholder: "Optional HMAC secret" },
    ] },
  {
    type: "trigger_schedule",
    label: "Schedule",
    description: "Run on a cron schedule",
    category: "trigger",
    color: "var(--op-badge-purple)",
    bg: "var(--op-accent-lt)",
    Icon: Clock,
    maxInputs: 0,
    fields: [
      { key: "cron", label: "Cron Expression", type: "text", placeholder: "0 9 * * 1 (Mon 9am)", required: true },
      { key: "timezone", label: "Timezone", type: "text", placeholder: "UTC" },
    ] },
  {
    type: "trigger_form_submitted",
    label: "Form Submitted",
    description: "Fires when a marketing form is submitted",
    category: "trigger",
    color: "var(--op-badge-purple)",
    bg: "var(--op-accent-lt)",
    Icon: FileText,
    maxInputs: 0,
    fields: [
      { key: "formId", label: "Form ID", type: "text", placeholder: "Leave blank for any form" },
    ] },
  {
    type: "trigger_lead_score",
    label: "Lead Score Threshold",
    description: "Fires when a lead score crosses a threshold",
    category: "trigger",
    color: "var(--op-badge-purple)",
    bg: "var(--op-accent-lt)",
    Icon: TrendingUp,
    maxInputs: 0,
    fields: [
      { key: "threshold", label: "Score Threshold", type: "number", placeholder: "50", required: true },
      { key: "modelId", label: "Scoring Model ID", type: "text", placeholder: "Optional" },
    ] },
  {
    type: "trigger_deal_stage",
    label: "Deal Stage Changed",
    description: "Fires when an opportunity moves to a new stage",
    category: "trigger",
    color: "var(--op-badge-purple)",
    bg: "var(--op-accent-lt)",
    Icon: ArrowRight,
    maxInputs: 0,
    fields: [
      { key: "toStage", label: "To Stage", type: "select",
        options: [
          { value: "", label: "Any stage" },
          { value: "qualification", label: "Qualification" },
          { value: "proposal", label: "Proposal" },
          { value: "negotiation", label: "Negotiation" },
          { value: "closed_won", label: "Closed Won" },
          { value: "closed_lost", label: "Closed Lost" },
        ]
      },
    ] },
  {
    type: "trigger_sla_breach",
    label: "SLA Breached",
    description: "Fires when a support ticket breaches its SLA deadline",
    category: "trigger",
    color: "var(--op-badge-purple)",
    bg: "var(--op-accent-lt)",
    Icon: AlertCircle,
    maxInputs: 0,
    fields: [] },
  {
    type: "trigger_status_changed",
    label: "Status Changed",
    description: "Fires when a record's status field transitions to a new value",
    category: "trigger",
    color: "var(--op-badge-purple)",
    bg: "var(--op-accent-lt)",
    Icon: RefreshCw,
    maxInputs: 0,
    fields: [
      { key: "resourceType", label: "Resource Type", type: "select", options: [{ value: "ticket", label: "Ticket" }, { value: "invoice", label: "Invoice" }, { value: "order", label: "Order" }] },
      { key: "toStatus", label: "To Status", type: "text", placeholder: "closed_won" },
    ] },
  {
    type: "trigger_invoice_overdue",
    label: "Invoice Overdue",
    description: "Fires when an invoice passes its due date without payment",
    category: "trigger",
    color: "var(--op-badge-purple)",
    bg: "var(--op-accent-lt)",
    Icon: FileText,
    maxInputs: 0,
    fields: [] },
  {
    type: "trigger_stock_low",
    label: "Stock Low",
    description: "Fires when a product's stock level drops below the reorder threshold",
    category: "trigger",
    color: "var(--op-badge-purple)",
    bg: "var(--op-accent-lt)",
    Icon: AlertTriangle,
    maxInputs: 0,
    fields: [] },
  {
    type: "trigger_payroll_processed",
    label: "Payroll Processed",
    description: "Fires when a payroll run is completed",
    category: "trigger",
    color: "var(--op-badge-purple)",
    bg: "var(--op-accent-lt)",
    Icon: FileBarChart,
    maxInputs: 0,
    fields: [] },
  {
    type: "trigger_campaign_engaged",
    label: "Campaign Engaged",
    description: "Contact opens or clicks a campaign email",
    category: "trigger",
    color: "var(--op-badge-purple)",
    bg: "var(--op-accent-lt)",
    Icon: Megaphone,
    maxInputs: 0,
    fields: [
      { key: "campaignId", label: "Campaign ID", type: "text", placeholder: "Leave blank for any" },
      { key: "engagementType", label: "Engagement Type", type: "select",
        options: [
          { value: "open", label: "Email Opened" },
          { value: "click", label: "Link Clicked" },
        ]
      },
    ] },

  // ── Logic ─────────────────────────────────────────────────────────────────
  {
    type: "logic_condition",
    label: "Condition",
    description: "Branch based on a field value (IF/ELSE)",
    category: "logic",
    color: "var(--op-badge-amber)",
    bg: "var(--op-warning-bg)",
    Icon: GitBranch,
    maxOutputs: 2,
    fields: [
      { key: "field", label: "Field", type: "text", placeholder: "e.g. status, score", required: true },
      { key: "operator", label: "Operator", type: "select", required: true,
        options: [
          { value: "eq", label: "equals" },
          { value: "neq", label: "not equals" },
          { value: "gt", label: "greater than" },
          { value: "lt", label: "less than" },
          { value: "contains", label: "contains" },
          { value: "not_contains", label: "does not contain" },
          { value: "is_empty", label: "is empty" },
          { value: "is_not_empty", label: "is not empty" },
        ]
      },
      { key: "value", label: "Value", type: "text", placeholder: "Compare value" },
    ] },
  {
    type: "logic_wait",
    label: "Wait / Delay",
    description: "Pause execution for a set duration",
    category: "logic",
    color: "var(--op-badge-amber)",
    bg: "var(--op-warning-bg)",
    Icon: Timer,
    fields: [
      { key: "duration", label: "Duration", type: "number", placeholder: "1", required: true },
      { key: "unit", label: "Unit", type: "select", required: true,
        options: [
          { value: "minutes", label: "Minutes" },
          { value: "hours", label: "Hours" },
          { value: "days", label: "Days" },
        ]
      },
    ] },
  {
    type: "logic_loop",
    label: "Loop",
    description: "Iterate over a list of items",
    category: "logic",
    color: "var(--op-badge-amber)",
    bg: "var(--op-warning-bg)",
    Icon: Repeat,
    fields: [
      { key: "listField", label: "List Field", type: "text", placeholder: "e.g. contacts", required: true },
    ] },
  {
    type: "logic_filter",
    label: "Filter",
    description: "Stop execution if condition is not met",
    category: "logic",
    color: "var(--op-badge-amber)",
    bg: "var(--op-warning-bg)",
    Icon: Filter,
    fields: [
      { key: "field", label: "Field", type: "text", required: true },
      { key: "operator", label: "Operator", type: "select", required: true,
        options: [
          { value: "eq", label: "equals" },
          { value: "neq", label: "not equals" },
          { value: "gt", label: "greater than" },
          { value: "lt", label: "less than" },
          { value: "contains", label: "contains" },
        ]
      },
      { key: "value", label: "Value", type: "text" },
    ] },
  {
    type: "logic_split",
    label: "Split",
    description: "Fan out to multiple parallel branches",
    category: "logic",
    color: "var(--op-badge-amber)",
    bg: "var(--op-warning-bg)",
    Icon: SplitSquareHorizontal,
    maxOutputs: 4,
    fields: [] },

  // ── Actions ───────────────────────────────────────────────────────────────
  {
    type: "action_send_email",
    label: "Send Email",
    description: "Send an email to one or more recipients",
    category: "action",
    color: "var(--op-accent)",
    bg: "var(--op-info-bg)",
    Icon: Mail,
    fields: [
      { key: "to", label: "To", type: "text", placeholder: "{{contact.email}} or fixed address", required: true },
      { key: "subject", label: "Subject", type: "text", required: true },
      { key: "body", label: "Body", type: "textarea", required: true },
      { key: "cc", label: "CC", type: "text", placeholder: "Optional" },
    ] },
  {
    type: "action_send_notification",
    label: "Send Notification",
    description: "Push an in-app or SMS notification",
    category: "action",
    color: "var(--op-accent)",
    bg: "var(--op-info-bg)",
    Icon: Bell,
    fields: [
      { key: "recipients", label: "Recipients (user IDs)", type: "text", placeholder: "{{owner.id}}", required: true },
      { key: "message", label: "Message", type: "textarea", required: true },
      { key: "channels", label: "Channels", type: "select",
        options: [
          { value: "in_app", label: "In-App" },
          { value: "email", label: "Email" },
          { value: "sms", label: "SMS" },
        ]
      },
    ] },
  {
    type: "action_update_field",
    label: "Update Field",
    description: "Set a field value on any record",
    category: "action",
    color: "var(--op-accent)",
    bg: "var(--op-info-bg)",
    Icon: Edit3,
    fields: [
      { key: "resourceType", label: "Resource Type", type: "text", placeholder: "leads, tickets…", required: true },
      { key: "resourceId", label: "Resource ID", type: "text", placeholder: "{{record.id}}", required: true },
      { key: "field", label: "Field", type: "text", required: true },
      { key: "value", label: "Value", type: "text", required: true },
    ] },
  {
    type: "action_create_task",
    label: "Create Task",
    description: "Create a task and assign it to a user",
    category: "action",
    color: "var(--op-accent)",
    bg: "var(--op-info-bg)",
    Icon: CheckSquare,
    fields: [
      { key: "title", label: "Title", type: "text", required: true },
      { key: "description", label: "Description", type: "textarea" },
      { key: "ownerId", label: "Assignee ID", type: "text", placeholder: "{{owner.id}}", required: true },
      { key: "dueDate", label: "Due Date", type: "text", placeholder: "ISO 8601 or {{date}}" },
      { key: "priority", label: "Priority", type: "select",
        options: [
          { value: "low", label: "Low" },
          { value: "medium", label: "Medium" },
          { value: "high", label: "High" },
        ]
      },
    ] },
  {
    type: "action_create_ticket",
    label: "Create Ticket",
    description: "Open a support ticket",
    category: "action",
    color: "var(--op-accent)",
    bg: "var(--op-info-bg)",
    Icon: Ticket,
    fields: [
      { key: "title", label: "Title", type: "text", required: true },
      { key: "description", label: "Description", type: "textarea" },
      { key: "priority", label: "Priority", type: "select",
        options: [
          { value: "low", label: "Low" },
          { value: "medium", label: "Medium" },
          { value: "high", label: "High" },
          { value: "urgent", label: "Urgent" },
        ]
      },
    ] },
  {
    type: "action_http_request",
    label: "HTTP Request",
    description: "Call an external API endpoint",
    category: "action",
    color: "var(--op-accent)",
    bg: "var(--op-info-bg)",
    Icon: Globe,
    fields: [
      { key: "url", label: "URL", type: "text", required: true },
      { key: "method", label: "Method", type: "select",
        options: [
          { value: "POST", label: "POST" },
          { value: "GET", label: "GET" },
          { value: "PUT", label: "PUT" },
          { value: "PATCH", label: "PATCH" },
          { value: "DELETE", label: "DELETE" },
        ]
      },
      { key: "headers", label: "Headers (JSON)", type: "json", placeholder: '{"Authorization":"Bearer ..."}' },
      { key: "payload", label: "Body (JSON)", type: "json", placeholder: '{"key":"value"}' },
    ] },
  {
    type: "action_slack_message",
    label: "Slack Message",
    description: "Post a message to a Slack channel",
    category: "action",
    color: "var(--op-accent)",
    bg: "var(--op-info-bg)",
    Icon: MessageSquare,
    fields: [
      { key: "channel", label: "Channel", type: "text", placeholder: "#general", required: true },
      { key: "message", label: "Message", type: "textarea", required: true },
    ] },
  {
    type: "action_create_invoice",
    label: "Create Invoice",
    description: "Generate an invoice for a customer",
    category: "action",
    color: "var(--op-accent)",
    bg: "var(--op-info-bg)",
    Icon: FileText,
    fields: [
      { key: "customerId", label: "Customer ID", type: "text", required: true },
      { key: "amount", label: "Amount", type: "number", required: true },
      { key: "currency", label: "Currency", type: "text", placeholder: "USD" },
      { key: "dueDate", label: "Due Date", type: "text" },
    ] },
  {
    type: "action_create_purchase_order",
    label: "Create Purchase Order",
    description: "Raise a PO with a vendor",
    category: "action",
    color: "var(--op-accent)",
    bg: "var(--op-info-bg)",
    Icon: ShoppingCart,
    fields: [
      { key: "vendorId", label: "Vendor ID", type: "text", required: true },
      { key: "items", label: "Items (JSON)", type: "json", required: true },
    ] },
  {
    type: "action_move_lead_stage",
    label: "Move Lead Stage",
    description: "Advance or change a lead's pipeline stage",
    category: "action",
    color: "var(--op-accent)",
    bg: "var(--op-info-bg)",
    Icon: ArrowRight,
    fields: [
      { key: "leadId", label: "Lead ID", type: "text", placeholder: "{{lead.id}}", required: true },
      { key: "stage", label: "New Stage", type: "select", required: true,
        options: [
          { value: "contacted", label: "Contacted" },
          { value: "qualified", label: "Qualified" },
          { value: "unqualified", label: "Unqualified" },
          { value: "converted", label: "Converted" },
        ]
      },
    ] },
  {
    type: "action_send_sms",
    label: "Send SMS",
    description: "Send an SMS to a phone number",
    category: "action",
    color: "var(--op-accent)",
    bg: "var(--op-info-bg)",
    Icon: MessageSquare,
    fields: [
      { key: "to", label: "Phone Number", type: "text", placeholder: "+1234567890", required: true },
      { key: "message", label: "Message", type: "textarea", required: true },
    ] },
  {
    type: "action_create_service_order",
    label: "Create Service Order",
    description: "Open a service/field order",
    category: "action",
    color: "var(--op-accent)",
    bg: "var(--op-info-bg)",
    Icon: FileBarChart,
    fields: [
      { key: "customerId", label: "Customer ID", type: "text", required: true },
      { key: "description", label: "Description", type: "textarea" },
      { key: "priority", label: "Priority", type: "select",
        options: [
          { value: "low", label: "Low" },
          { value: "medium", label: "Medium" },
          { value: "high", label: "High" },
        ]
      },
    ] },
  {
    type: "action_log_audit",
    label: "Log Audit Event",
    description: "Write a custom audit log entry",
    category: "action",
    color: "var(--op-accent)",
    bg: "var(--op-info-bg)",
    Icon: FileBarChart,
    fields: [
      { key: "event", label: "Event Name", type: "text", required: true },
      { key: "details", label: "Details (JSON)", type: "json" },
    ] },
  {
    type: "action_run_report",
    label: "Run & Email Report",
    description: "Generate a report and email it",
    category: "action",
    color: "var(--op-accent)",
    bg: "var(--op-info-bg)",
    Icon: FileBarChart,
    fields: [
      { key: "reportId", label: "Report ID", type: "text", required: true },
      { key: "recipients", label: "Email Recipients", type: "text", required: true },
    ] },

  // ── Marketing ─────────────────────────────────────────────────────────────
  {
    type: "marketing_add_to_campaign",
    label: "Add to Campaign",
    description: "Enroll a contact in a marketing campaign",
    category: "marketing",
    color: "var(--op-badge-green)",
    bg: "var(--op-success-bg)",
    Icon: Megaphone,
    fields: [
      { key: "campaignId", label: "Campaign ID", type: "text", required: true },
      { key: "memberId", label: "Contact/Lead ID", type: "text", placeholder: "{{contact.id}}", required: true },
      { key: "memberType", label: "Member Type", type: "select",
        options: [
          { value: "lead", label: "Lead" },
          { value: "contact", label: "Contact" },
        ]
      },
    ] },
  {
    type: "marketing_add_to_segment",
    label: "Add to Segment",
    description: "Add a contact to a marketing segment",
    category: "marketing",
    color: "var(--op-badge-green)",
    bg: "var(--op-success-bg)",
    Icon: Users,
    fields: [
      { key: "segmentId", label: "Segment ID", type: "text", required: true },
      { key: "memberId", label: "Contact/Lead ID", type: "text", placeholder: "{{contact.id}}", required: true },
    ] },
  {
    type: "marketing_remove_from_segment",
    label: "Remove from Segment",
    description: "Remove a contact from a marketing segment",
    category: "marketing",
    color: "var(--op-badge-green)",
    bg: "var(--op-success-bg)",
    Icon: Users,
    fields: [
      { key: "segmentId", label: "Segment ID", type: "text", required: true },
      { key: "memberId", label: "Contact/Lead ID", type: "text", placeholder: "{{contact.id}}", required: true },
    ] },
  {
    type: "marketing_update_lead_score",
    label: "Update Lead Score",
    description: "Adjust a lead's score by a number of points",
    category: "marketing",
    color: "var(--op-badge-green)",
    bg: "var(--op-success-bg)",
    Icon: Star,
    fields: [
      { key: "leadId", label: "Lead ID", type: "text", placeholder: "{{lead.id}}", required: true },
      { key: "modelId", label: "Scoring Model ID", type: "text", required: true },
      { key: "points", label: "Points (+/-)", type: "number", required: true },
      { key: "reason", label: "Reason", type: "text", required: true },
    ] },
  {
    type: "marketing_tag_contact",
    label: "Tag Contact",
    description: "Add a tag to a contact or lead",
    category: "marketing",
    color: "var(--op-badge-green)",
    bg: "var(--op-success-bg)",
    Icon: Tag,
    fields: [
      { key: "contactId", label: "Contact ID", type: "text", placeholder: "{{contact.id}}", required: true },
      { key: "tag", label: "Tag", type: "text", required: true },
    ] },
  {
    type: "marketing_enroll_sequence",
    label: "Enroll in Sequence",
    description: "Add a contact to a nurture sequence",
    category: "marketing",
    color: "var(--op-badge-green)",
    bg: "var(--op-success-bg)",
    Icon: UserPlus,
    fields: [
      { key: "sequenceId", label: "Sequence ID", type: "text", required: true },
      { key: "contactId", label: "Contact ID", type: "text", placeholder: "{{contact.id}}", required: true },
    ] },
];

export const CATALOGUE_MAP: Record<string, NodeDef> = Object.fromEntries(
  NODE_CATALOGUE.map(n => [n.type, n])
);

// (Custom edge removed — using React Flow's default bezier edge type.
//  Edge deletion is handled via keyboard Delete/Backspace and the built-in
//  edge selection + delete key.)

// ─────────────────────────────────────────────────────────────────────────────
// WorkflowNode — n8n-style card with proper handles
// ─────────────────────────────────────────────────────────────────────────────

const STATUS_RING: Record<string, string> = {
  running: "var(--op-warning)",
  success: "var(--op-success)",
  error:   "var(--op-danger)",
  idle:    "transparent" };

function WorkflowNode({ data, selected }: NodeProps) {
  const { t } = useTranslation();
  const d = (data ?? {}) as WFNodeData;
  const nodeType = d.nodeType ?? "trigger_record_created";
  const def = CATALOGUE_MAP[nodeType] as NodeDef | undefined;
  const color = def?.color ?? "var(--op-gray-500)";
  const bg    = def?.bg    ?? "var(--op-gray-50)";
  const label = d.label ?? t(`workflows.nodes.${nodeType}`, def?.label ?? "Node");
  const Icon  = def?.Icon;
  const isTrigger = def?.category === "trigger" || (def?.maxInputs ?? 1) === 0;
  const isCondition = def?.maxOutputs === 2;
  const statusColor = STATUS_RING[d.status ?? "idle"];
  const hasError = d.status === "error";
  const categoryLabel = def ? t(CATEGORY_LABELS[def.category] ?? "", def.category) : "";

  const nodeClasses = [
    "workflow-node",
    d.status === "running" ? "workflow-node--running" : "",
    d.status === "error"   ? "workflow-node--error"   : "",
  ].filter(Boolean).join(" ");

  return (
    <div
      className={nodeClasses}
      style={{
        position: "relative",
        background: "#fff",
        border: `1.5px solid ${selected ? color : "var(--op-gray-200)"}`,
        borderRadius: 12,
        width: 240,
        boxShadow: selected
          ? `0 0 0 3px ${color}18, 0 4px 20px rgba(0,0,0,0.1)`
          : "0 1px 4px rgba(0,0,0,0.04), 0 2px 8px rgba(0,0,0,0.04)",
        transition: "border-color .2s, box-shadow .2s, transform .15s",
        cursor: "default",
        userSelect: "none" }}
    >
      {/* Status ring */}
      {d.status && d.status !== "idle" && (
        <div className="workflow-status-ring" style={{
          position: "absolute", top: -5, right: -5,
          width: 11, height: 11, borderRadius: "50%",
          background: statusColor, border: "2px solid #fff",
          zIndex: 10 }} />
      )}

      {/* Trigger badge */}
      {isTrigger && (
        <div style={{
          position: "absolute", top: -10, left: 12,
          fontSize: 8.5, fontWeight: 700, letterSpacing: "0.1em",
          textTransform: "uppercase", color: "#fff",
          background: color, borderRadius: 5,
          padding: "2px 7px", zIndex: 10,
          lineHeight: 1.2 }}>
          {t("workflows.trigger", "Trigger")}
        </div>
      )}

      {/* Header */}
      <div style={{
        background: bg,
        borderBottom: `1px solid ${selected ? color + "22" : "var(--op-gray-100)"}`,
        borderRadius: "11px 11px 0 0",
        padding: "10px 12px 8px",
        display: "flex",
        alignItems: "center",
        gap: 10,
        pointerEvents: "none" }}>
        <div style={{
          width: 28, height: 28, borderRadius: 8, flexShrink: 0,
          background: `${color}14`,
          border: `1px solid ${color}28`,
          display: "flex", alignItems: "center", justifyContent: "center" }}>
          {Icon && <Icon size={14} strokeWidth={2} color={color} />}
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{
            fontSize: 9.5, fontWeight: 700, textTransform: "uppercase",
            letterSpacing: "0.08em", color: color, lineHeight: 1,
            opacity: 0.8 }}>
            {categoryLabel}
          </div>
          <div style={{
            fontSize: 12.5, fontWeight: 600, color: "var(--op-gray-800)",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            lineHeight: 1.3, marginTop: 2 }}>
            {label}
          </div>
        </div>
      </div>

      {/* Body */}
      <div style={{ padding: "8px 12px 10px", pointerEvents: "none", minHeight: 4 }}>
        {def?.fields.slice(0, 2).map(f => {
          const val = d.config?.[f.key];
          if (!val) return null;
          return (
            <div key={f.key} style={{ fontSize: 10.5, color: "var(--op-gray-500)", marginBottom: 3, display: "flex", gap: 4 }}>
              <span style={{ color: "var(--op-gray-400)", flexShrink: 0, fontWeight: 500 }}>{f.label}:</span>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--op-gray-700)" }}>
                {String(val)}
              </span>
            </div>
          );
        })}
        {hasError && d.errorMsg && (
          <div style={{ fontSize: 10, color: "var(--op-danger)", marginTop: 4, display: "flex", gap: 4, alignItems: "flex-start" }}>
            <AlertCircle size={10} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{d.errorMsg}</span>
          </div>
        )}
      </div>

      {/* Input handle — left side */}
      <Handle
        type="target"
        id="in"
        position={Position.Left}
        isConnectable={true}
        style={{ borderColor: color, pointerEvents: "auto" }}
      />

      {/* Output handle(s) — right side */}
      {isCondition ? (
        <>
          <Handle type="source" id="true" position={Position.Right} isConnectable={true}
            style={{ borderColor: "var(--op-success)", pointerEvents: "auto", top: "35%" }} />
          <Handle type="source" id="false" position={Position.Right} isConnectable={true}
            style={{ borderColor: "var(--op-danger)", pointerEvents: "auto", top: "65%" }} />
          <div style={{ position: "absolute", right: 14, top: "32%", fontSize: 8, fontWeight: 700, color: "var(--op-success)", pointerEvents: "none", letterSpacing: "0.04em" }}>TRUE</div>
          <div style={{ position: "absolute", right: 14, top: "62%", fontSize: 8, fontWeight: 700, color: "var(--op-danger)", pointerEvents: "none", letterSpacing: "0.04em" }}>FALSE</div>
        </>
      ) : (
        <Handle type="source" id="out" position={Position.Right} isConnectable={true}
          style={{ borderColor: color, pointerEvents: "auto" }} />
      )}
    </div>
  );
}

const NODE_TYPES = { workflowNode: WorkflowNode };

function makeNode(def: NodeDef, pos: { x: number; y: number }): Node {
  return {
    id: `${def.type}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: "workflowNode",
    position: pos,
    data: { nodeType: def.type, label: def.label, config: {}, status: "idle" } as WFNodeData };
}

// ─────────────────────────────────────────────────────────────────────────────
// Node Config Panel — rich right-side inspector
// ─────────────────────────────────────────────────────────────────────────────

function FieldInput({ field, value, onChange }: {
  field: FieldDef;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const base: React.CSSProperties = {
    width: "100%", boxSizing: "border-box",
    border: "1px solid var(--op-gray-200)", borderRadius: 6,
    fontSize: 12.5, fontFamily: "inherit", color: "var(--op-brand-lt)",
    background: "#fff", outline: "none",
    transition: "border-color .12s" };

  if (field.type === "select") {
    return (
      <select
        value={String(value ?? "")}
        onChange={e => onChange(e.target.value)}
        style={{ ...base, height: 32, padding: "0 8px" }}
      >
        {!field.required && <option value="">— select —</option>}
        {(Array.isArray(field.options) ? field.options : []).map(o => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    );
  }
  if (field.type === "textarea" || field.type === "json") {
    return (
      <textarea
        value={String(value ?? "")}
        onChange={e => onChange(e.target.value)}
        placeholder={field.placeholder}
        rows={field.type === "json" ? 3 : 4}
        style={{ ...base, padding: "6px 8px", resize: "vertical", lineHeight: 1.5, fontFamily: field.type === "json" ? "monospace" : "inherit" }}
        onFocus={e => (e.target.style.borderColor = "var(--op-badge-purple)")}
        onBlur={e => (e.target.style.borderColor = "var(--op-gray-200)")}
      />
    );
  }
  if (field.type === "boolean") {
    return (
      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={e => onChange(e.target.checked)}
          style={{ width: 16, height: 16, cursor: "pointer" }}
        />
        <span style={{ fontSize: 12.5, color: "var(--op-gray-600)" }}>{field.label}</span>
      </label>
    );
  }
  return (
    <input
      type={field.type === "number" ? "number" : field.type === "email" ? "email" : "text"}
      value={String(value ?? "")}
      onChange={e => onChange(field.type === "number" ? Number(e.target.value) : e.target.value)}
      placeholder={field.placeholder}
      style={{ ...base, height: 32, padding: "0 8px" }}
      onFocus={e => (e.target.style.borderColor = "var(--op-badge-purple)")}
      onBlur={e => (e.target.style.borderColor = "var(--op-gray-200)")}
    />
  );
}

function NodeConfigPanel({ node, onUpdate, onDelete, onDuplicate }: {
  node: Node;
  onUpdate: (id: string, data: WFNodeData) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
}) {
  const { t } = useTranslation();
  const d = node.data as WFNodeData;
  const def = CATALOGUE_MAP[d.nodeType] as NodeDef | undefined;
  const color = def?.color ?? "var(--op-gray-500)";
  const Icon = def?.Icon;
  const categoryLabel = def ? t(CATEGORY_LABELS[def.category] ?? "", def.category) : "";
  const nodeDesc  = t(`workflows.nodeDesc.${d.nodeType}`, def?.description ?? "");

  const [label, setLabel] = useState(d.label ?? def?.label ?? "");
  const [config, setConfig] = useState<Record<string, unknown>>(d.config ?? {});

  // Sync local state when the selected node changes (id OR data from external update)
  const prevNodeIdRef = useRef<string | null>(null);
  useEffect(() => {
    // Only sync when the node ID changes — avoids cascading renders on every keystroke.
    // setState inside an effect is intentional here: we're syncing from an external
    // prop change (new node selected), not from internal state.
    if (prevNodeIdRef.current !== node.id) {
      prevNodeIdRef.current = node.id;
      // Sync local editor fields when the user selects a different node (by id).
      // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional external selection sync
      setLabel(d.label ?? def?.label ?? "");
      setConfig(d.config ?? {});
    }
  }, [node.id, d.label, d.config, def?.label]);

  // Use a ref for onUpdate so commit never captures a stale callback
  const onUpdateRef = useRef(onUpdate);
  useEffect(() => { onUpdateRef.current = onUpdate; }, [onUpdate]);

  const commit = useCallback((newLabel: string, newConfig: Record<string, unknown>) => {
    onUpdateRef.current(node.id, { ...d, label: newLabel, config: newConfig });
  }, [node.id, d]); // d is needed to spread the rest of the node data

  const setField = useCallback((key: string, val: unknown) => {
    setConfig(prev => {
      const next = { ...prev, [key]: val };
      // Commit with the latest label from state — use functional form to avoid stale closure
      setLabel(lbl => { commit(lbl, next); return lbl; });
      return next;
    });
  }, [commit]);

  const setLabelAndCommit = useCallback((v: string) => {
    setLabel(v);
    setConfig(cfg => { commit(v, cfg); return cfg; });
  }, [commit]);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
      {/* Header */}
      <div style={{
        padding: "12px 14px",
        borderBottom: "1px solid var(--op-gray-100)",
        background: `${color}08`,
        flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <div style={{
            width: 32, height: 32, borderRadius: 8,
            background: `${color}18`, border: `1px solid ${color}33`,
            display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            {Icon && <Icon size={16} strokeWidth={2} color={color} />}
          </div>
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em", color: color }}>
              {categoryLabel}
            </div>
            <div style={{ fontSize: 12, color: "var(--op-muted)" }}>{nodeDesc}</div>
          </div>
        </div>

        {/* Node label */}
        <input
          value={label}
          onChange={e => setLabelAndCommit(e.target.value)}
          placeholder={t("workflows.nodeLabel", "Node label")}
          style={{
            width: "100%", boxSizing: "border-box",
            height: 30, border: "1px solid var(--op-gray-200)", borderRadius: 6,
            fontSize: 13, fontWeight: 600, color: "var(--op-brand)",
            padding: "0 8px", fontFamily: "inherit", background: "#fff", outline: "none" }}
          onFocus={e => (e.target.style.borderColor = color)}
          onBlur={e => (e.target.style.borderColor = "var(--op-gray-200)")}
        />
      </div>

      {/* Fields */}
      <div style={{ flex: 1, overflowY: "auto", padding: "12px 14px" }}>
        {def?.fields.length === 0 && (
          <div style={{ fontSize: 12, color: "var(--op-gray-400)", textAlign: "center", padding: "24px 0" }}>
            {t("workflows.noActions", "No configuration needed for this node.")}
          </div>
        )}

        {/* Required fields */}
        {def?.fields.some(f => f.required) && (
          <div style={{ marginBottom: 12 }}>
            <div style={{
              fontSize: 10, fontWeight: 700, textTransform: "uppercase",
              letterSpacing: "0.06em", color: "var(--op-gray-400)", marginBottom: 8 }}>
              {t("workflows.requiredFields", "Required")}
            </div>
            {def.fields.filter(f => f.required).map(field => (
              <div key={field.key} style={{ marginBottom: 10 }}>
                <label style={{
                  display: "block", fontSize: 11.5, fontWeight: 600,
                  color: "var(--op-gray-600)", marginBottom: 4 }}>
                  {t(`workflows.fields.${field.key}`, field.label)}
                  <span style={{ color: "var(--op-danger)", marginLeft: 2 }}>*</span>
                </label>
                {field.description && (
                  <div style={{ fontSize: 11, color: "var(--op-gray-400)", marginBottom: 4 }}>{field.description}</div>
                )}
                <FieldInput field={field} value={config[field.key]} onChange={v => setField(field.key, v)} />
              </div>
            ))}
          </div>
        )}

        {/* Optional fields */}
        {def?.fields.some(f => !f.required) && (
          <div>
            <div style={{
              fontSize: 10, fontWeight: 700, textTransform: "uppercase",
              letterSpacing: "0.06em", color: "var(--op-gray-400)", marginBottom: 8,
              marginTop: def.fields.some(f => f.required) ? 4 : 0 }}>
              {t("workflows.optionalFields", "Optional")}
            </div>
            {def.fields.filter(f => !f.required).map(field => (
              <div key={field.key} style={{ marginBottom: 10 }}>
                <label style={{
                  display: "block", fontSize: 11.5, fontWeight: 600,
                  color: "var(--op-gray-600)", marginBottom: 4 }}>
                  {t(`workflows.fields.${field.key}`, field.label)}
                </label>
                {field.description && (
                  <div style={{ fontSize: 11, color: "var(--op-gray-400)", marginBottom: 4 }}>{field.description}</div>
                )}
                <FieldInput field={field} value={config[field.key]} onChange={v => setField(field.key, v)} />
              </div>
            ))}
          </div>
        )}

        {/* Node ID */}
        <div style={{ marginTop: 16, paddingTop: 12, borderTop: "1px solid var(--op-gray-100)" }}>
          <div style={{ fontSize: 10.5, color: "var(--op-gray-400)", marginBottom: 2 }}>{t("workflows.nodeId", "Node ID")}</div>
          <div style={{ fontSize: 11, color: "var(--op-muted)", fontFamily: "monospace", wordBreak: "break-all" }}>
            {node.id}
          </div>
        </div>
      </div>

      {/* Footer actions */}
      <div style={{
        padding: "10px 14px",
        borderTop: "1px solid var(--op-gray-100)",
        display: "flex", gap: 6, flexShrink: 0 }}>
        <button
          onClick={() => onDuplicate(node.id)}
          style={{
            flex: 1, height: 30, border: "1px solid var(--op-gray-200)", borderRadius: 6,
            fontSize: 11.5, background: "#fff", color: "var(--op-gray-600)", cursor: "pointer",
            fontFamily: "inherit", display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}
        >
          <Copy size={11} strokeWidth={2} /> {t("actions.duplicate", "Duplicate")}
        </button>
        <button
          onClick={() => { if (confirm(t("workflows.removeNode", "Delete this node?"))) onDelete(node.id); }}
          style={{
            flex: 1, height: 30, border: "1px solid var(--op-danger-bg)", borderRadius: 6,
            fontSize: 11.5, background: "var(--op-danger-bg)", color: "var(--op-danger)", cursor: "pointer",
            fontFamily: "inherit", display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}
        >
          <Trash2 size={11} strokeWidth={2} /> {t("actions.delete", "Delete")}
        </button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Left Palette
// ─────────────────────────────────────────────────────────────────────────────

const CATEGORY_LABELS: Record<NodeCategory, string> = {
  trigger:   "workflows.nodeCategory.trigger",
  logic:     "workflows.nodeCategory.logic",
  action:    "workflows.nodeCategory.action",
  marketing: "workflows.nodeCategory.marketing" };

const CATEGORY_ORDER: NodeCategory[] = ["trigger", "logic", "action", "marketing"];

function PaletteItem({ def }: { def: NodeDef }) {
  const { t } = useTranslation();
  const Icon = def.Icon;
  const label = t(`workflows.nodes.${def.type}`, def.label);
  const description = t(`workflows.nodeDesc.${def.type}`, def.description);
  return (
    <div
      draggable
      onDragStart={e => {
        e.dataTransfer.setData("application/workflow-node", def.type);
        e.dataTransfer.effectAllowed = "copy";
      }}
      style={{
        display: "flex", alignItems: "center", gap: 8,
        padding: "7px 12px", cursor: "grab", borderRadius: 6,
        transition: "background .1s",
        userSelect: "none" }}
      onMouseEnter={e => (e.currentTarget.style.background = "var(--op-gray-50)")}
      onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
      title={description}
    >
      <div style={{
        width: 26, height: 26, borderRadius: 6, flexShrink: 0,
        background: def.bg, border: `1px solid ${def.color}22`,
        display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Icon size={13} strokeWidth={2} color={def.color} />
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 12.5, fontWeight: 500, color: "var(--op-brand-lt)", lineHeight: 1.2 }}>{label}</div>
        <div style={{ fontSize: 10.5, color: "var(--op-gray-400)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {description}
        </div>
      </div>
    </div>
  );
}

function NodePalette({ search, onSearch }: { search: string; onSearch: (v: string) => void }) {
  const { t } = useTranslation();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const filtered = NODE_CATALOGUE.filter(n =>
    !search ||
    t(`workflows.nodes.${n.type}`, n.label).toLowerCase().includes(search.toLowerCase()) ||
    t(`workflows.nodeDesc.${n.type}`, n.description).toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
      {/* Search */}
      <div style={{ padding: "8px 10px", borderBottom: "1px solid var(--op-gray-100)", flexShrink: 0 }}>
        <div style={{ position: "relative" }}>
          <Search size={12} style={{ position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)",  pointerEvents: "none" } as React.CSSProperties} />
          <input
            value={search}
            onChange={e => onSearch(e.target.value)}
            placeholder={t("workflows.searchNodes", "Search nodes…")}
            style={{
              width: "100%", boxSizing: "border-box",
              height: 30, border: "1px solid var(--op-gray-200)", borderRadius: 6,
              paddingLeft: 26, paddingRight: 8, fontSize: 12, fontFamily: "inherit",
              outline: "none", color: "var(--op-gray-700)" }}
            onFocus={e => (e.target.style.borderColor = "var(--op-badge-purple)")}
            onBlur={e => (e.target.style.borderColor = "var(--op-gray-200)")}
          />
        </div>
      </div>

      {/* Groups */}
      <div style={{ flex: 1, overflowY: "auto", paddingBottom: 8 }}>
        {CATEGORY_ORDER.map(cat => {
          const items = filtered.filter(n => n.category === cat);
          if (items.length === 0) return null;
          const isOpen = !collapsed[cat];
          const catLabel = t(CATEGORY_LABELS[cat]);
          return (
            <div key={cat}>
              <button
                onClick={() => setCollapsed(c => ({ ...c, [cat]: !c[cat] }))}
                style={{
                  width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between",
                  padding: "8px 12px 4px", border: "none", background: "transparent",
                  cursor: "pointer", fontFamily: "inherit" }}
              >
                <span style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--op-gray-400)" }}>
                  {catLabel} ({items.length})
                </span>
                {isOpen ? <ChevronUp size={11} color="var(--op-gray-400)" /> : <ChevronDown size={11} color="var(--op-gray-400)" />}
              </button>
              {isOpen && items.map(def => <PaletteItem key={def.type} def={def} />)}
            </div>
          );
        })}
      </div>

      {/* Drag hint */}
      <div style={{ padding: "6px 12px", borderTop: "1px solid var(--op-gray-100)", fontSize: 10, color: "var(--op-gray-300)", textAlign: "center", flexShrink: 0 }}>
        {t("workflows.dragHint", "Drag nodes onto the canvas to add them")}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Runs Panel
// ─────────────────────────────────────────────────────────────────────────────

const RUN_COLOR: Record<string, { bg: string; fg: string; Icon: React.ComponentType<{ size?: number; color?: string }> }> = {
  completed: { bg: "var(--op-success-bg)", fg: "var(--op-badge-green)", Icon: CheckCircle2 },
  success:   { bg: "var(--op-success-bg)", fg: "var(--op-badge-green)", Icon: CheckCircle2 },
  running:   { bg: "var(--op-warning-bg)", fg: "var(--op-warning)", Icon: RefreshCw },
  failed:    { bg: "var(--op-danger-bg)", fg: "var(--op-badge-red)", Icon: AlertCircle },
  error:     { bg: "var(--op-danger-bg)", fg: "var(--op-badge-red)", Icon: AlertCircle },
  skipped:   { bg: "var(--op-gray-50)", fg: "var(--op-muted)", Icon: SkipForward } };

function RunsPanel({ runs, workflowId }: { runs: RunRow[]; workflowId: string }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState<string | null>(null);

  if (runs.length === 0) {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "2rem 1rem", textAlign: "center", flex: 1 }}>
        <div style={{ width: 40, height: 40, borderRadius: 10, background: "var(--op-gray-50)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 10 }}>
          <History size={18} strokeWidth={1.5} color="var(--op-gray-300)" />
        </div>
        <div style={{ fontWeight: 600, color: "var(--op-gray-700)", fontSize: 13, marginBottom: 4 }}>{t("workflows.noRuns", "No runs yet")}</div>
        <div style={{ fontSize: 11.5, color: "var(--op-gray-400)" }}>{t("workflows.testRunHint", "Click \"Test Run\" to execute this workflow.")}</div>
      </div>
    );
  }

  return (
    <div style={{ flex: 1, overflowY: "auto" }}>
      {runs.map(r => {
        const rc = RUN_COLOR[r.status] ?? RUN_COLOR.skipped;
        const RunIcon = rc.Icon;
        const isExp = expanded === r.id;
        const out = r.outputJson;
        return (
          <div key={r.id} style={{ borderBottom: "1px solid var(--op-gray-100)" }}>
            <button
              onClick={() => setExpanded(isExp ? null : r.id)}
              style={{
                width: "100%", display: "flex", alignItems: "center", gap: 8,
                padding: "10px 14px", border: "none", background: "transparent",
                cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}
            >
              <RunIcon size={14} color={rc.fg} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ fontSize: 11, fontWeight: 600, padding: "1px 6px", borderRadius: 10, background: rc.bg, color: rc.fg, textTransform: "capitalize" }}>
                    {t(`status.${r.status}`, r.status)}
                  </span>
                  {r.isTest && <span style={{ fontSize: 10, fontWeight: 700, color: "var(--op-badge-purple)" }}>{t("workflows.runHistoryTestBadge", "TEST")}</span>}
                  <span style={{ fontSize: 11, color: "var(--op-gray-400)" }}>
                    {new Date(r.startedAt).toLocaleString()}
                  </span>
                </div>
                {r.errorMessage && (
                  <div style={{ fontSize: 11, color: "var(--op-danger)", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {r.errorMessage}
                  </div>
                )}
              </div>
              {isExp ? <ChevronUp size={12} color="var(--op-gray-400)" /> : <ChevronDown size={12} color="var(--op-gray-400)" />}
            </button>

            {isExp && (
              <div style={{ padding: "0 14px 12px", background: "var(--op-bg)" }}>
                {out?.message && (
                  <div style={{ fontSize: 11.5, color: "var(--op-gray-600)", marginBottom: 6, lineHeight: 1.5 }}>{out.message}</div>
                )}
                {out?.executionOrder && out.executionOrder.length > 0 && (
                  <div style={{ marginBottom: 6 }}>
                    <div style={{ fontSize: 10.5, fontWeight: 600, color: "var(--op-gray-400)", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                      {t("workflows.executionOrder", "Execution Order")}
                    </div>
                    {out.executionOrder.map((nodeId, i) => (
                      <div key={nodeId} style={{ fontSize: 11, color: "var(--op-gray-600)", display: "flex", gap: 6, alignItems: "center", marginBottom: 2 }}>
                        <span style={{ width: 16, height: 16, borderRadius: "50%", background: "var(--op-gray-200)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 9, fontWeight: 700, color: "var(--op-muted)", flexShrink: 0 }}>{i + 1}</span>
                        <span style={{ fontFamily: "monospace", fontSize: 10.5 }}>{nodeId}</span>
                      </div>
                    ))}
                  </div>
                )}
                {out?.warnings && out.warnings.length > 0 && (
                  <div style={{ background: "var(--op-warning-bg)", border: "1px solid var(--op-warning-bg)", borderRadius: 6, padding: "6px 8px" }}>
                    {out.warnings.map((w, i) => (
                      <div key={i} style={{ fontSize: 11, color: "var(--op-warning)", display: "flex", gap: 4 }}>
                        <AlertCircle size={11} style={{ flexShrink: 0, marginTop: 1 }} />
                        {w}
                      </div>
                    ))}
                  </div>
                )}
                <Link
                  to={`/workflows/${workflowId}/runs`}
                  style={{ fontSize: 11, color: "var(--op-badge-purple)", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 3, marginTop: 6 }}
                >
                  {t("workflows.fullRunHistory", "Full run history")} <ChevronRight size={10} />
                </Link>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// EditorInner — main canvas + panels
// ─────────────────────────────────────────────────────────────────────────────

const STATUS_COLOR: Record<string, { bg: string; fg: string }> = {
  draft:  { bg: "var(--op-gray-50)", fg: "var(--op-muted)" },
  active: { bg: "var(--op-success-bg)", fg: "var(--op-badge-green)" },
  paused: { bg: "var(--op-warning-bg)", fg: "var(--op-warning)" } };

function EditorInner() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { screenToFlowPosition } = useReactFlow();

  const [name, setName]                 = useState("");
  const [status, setStatus]             = useState<"draft" | "active" | "paused">("draft");
  const [selectedNode, setSelectedNode] = useState<Node | null>(null);
  const [rightTab, setRightTab]         = useState<"config" | "runs">("config");
  const [paletteSearch, setPaletteSearch] = useState("");
  const [copilotOpen, setCopilotOpen]   = useState(false);
  const [isDirty, setIsDirty]           = useState(false);
  const [, setPluginPaletteVersion]     = useState(0);
  const graphHydratedRef                = useRef<string | null>(null);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  // ── Fetch workflow ──────────────────────────────────────────────────────────
  const { data: wf, isLoading } = useQuery({
    queryKey: ["workflow", id],
    queryFn: () => api.get(`/api/workflows/${id}`).then(r => r.data as WorkflowRow),
    enabled: !!id });
  useEffect(() => {
    let cancelled = false;
    const loadPluginPalette = async () => {
      try {
        const response = await api.get("/api/developer/plugins?type=automation_action&status=installed");
        const raw = response.data;
        // Normalize to array
        let plugins: AutomationActionPlugin[] = [];
        if (Array.isArray(raw)) {
          plugins = raw as AutomationActionPlugin[];
        } else if (raw && typeof raw === 'object') {
          if (Array.isArray(raw.data)) plugins = raw.data as AutomationActionPlugin[];
          else if (Array.isArray(raw.plugins)) plugins = raw.plugins as AutomationActionPlugin[];
        }
        let changed = false;
        for (const plugin of plugins) {
          if (!plugin.entryPoint) continue;
          const type = `plugin_action_${plugin.id}`;
          if (CATALOGUE_MAP[type]) continue;
          const node: NodeDef = {
            type,
            label: plugin.name,
            description: `Automation plugin action: ${plugin.name}`,
            category: "action",
            color: "var(--op-accent)",
            bg: "var(--op-info-bg)",
            Icon: Zap,
            fields: [
              { key: "actionHandlerUrl", label: "Action Handler URL", type: "text", required: true, placeholder: plugin.entryPoint },
            ] };
          NODE_CATALOGUE.push(node);
          CATALOGUE_MAP[type] = node;
          changed = true;
        }
        if (changed && !cancelled) setPluginPaletteVersion((v) => v + 1);
      } catch {
        // Keep built-in palette even if plugin lookup fails.
      }
    };
    void loadPluginPalette();
    return () => {
      cancelled = true;
    };
  }, []);

  // ── Fetch runs ──────────────────────────────────────────────────────────────
  const { data: runs = [] } = useQuery({
    queryKey: ["workflow-runs", id],
    queryFn: () => api.get(`/api/workflows/${id}/runs`).then(r => {
      const raw = r.data;
      // Normalize to array
      if (Array.isArray(raw)) return raw as RunRow[];
      if (raw && typeof raw === 'object') {
        if (Array.isArray(raw.data)) return raw.data as RunRow[];
        if (Array.isArray(raw.runs)) return raw.runs as RunRow[];
      }
      return [] as RunRow[];
    }),
    enabled: !!id,
    refetchInterval: rightTab === "runs" ? 5000 : false });
  const { data: wfStats } = useQuery({
    queryKey: ["workflow-stats", id],
    queryFn: () => api.get(`/api/workflows/${id}/stats`).then(r => r.data as WorkflowStats),
    enabled: !!id });

  // ── Hydrate graph ───────────────────────────────────────────────────────────
  const updateNodeInternals = useUpdateNodeInternals();
  useEffect(() => { graphHydratedRef.current = null; }, [id]);
  useEffect(() => {
    if (!wf || wf.id !== id) return;
    if (graphHydratedRef.current === id) return;
    graphHydratedRef.current = id;

    setName(wf.name);
    setStatus(wf.status as "draft" | "active" | "paused");

    const migrated = (Array.isArray(wf.graph?.nodes) ? wf.graph.nodes : []).map((n: Node) => ({
      ...n,
      type: "workflowNode",
      data: {
        nodeType: (n.data as Record<string, unknown>).nodeType ?? "trigger_record_created",
        label:    (n.data as Record<string, unknown>).label ?? "Node",
        config:   (n.data as Record<string, unknown>).config ?? {},
        status:   "idle" } as WFNodeData }));

    setNodes(migrated.length ? migrated : [makeNode(NODE_CATALOGUE[0], { x: 200, y: 200 })]);

    setEdges((Array.isArray(wf.graph?.edges) ? wf.graph.edges : []).map((e: Record<string, unknown>) => ({
      id: String(e.id ?? ""),
      source: String(e.source ?? ""),
      target: String(e.target ?? ""),
      sourceHandle: e.sourceHandle != null ? String(e.sourceHandle) : "out",
      targetHandle: e.targetHandle != null ? String(e.targetHandle) : "in",
      type: "smoothstep",
      animated: "animated" in e ? Boolean(e.animated) : false,
    } as Edge)));

    // Refresh handle bounds after setting nodes — React Flow may have stale
    // handle coordinates from before hydration, causing empty edge paths.
    requestAnimationFrame(() => {
      migrated.forEach(n => updateNodeInternals(n.id));
    });
  }, [wf, id, setNodes, setEdges, updateNodeInternals]);

  // ── onConnect — handles edge creation when user completes a connection ──────
  const pendingAutoSave = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onConnect = useCallback((params: Connection) => {
    if (!params.source || !params.target) { toast.error("onConnect: missing source/target"); return; }
    const sourceHandle = params.sourceHandle ?? "out";
    const targetHandle = params.targetHandle ?? "in";
    const edgeId = `e-${params.source}-${sourceHandle}-${params.target}-${targetHandle}-${Date.now().toString(36)}`;
    setEdges(eds => [...eds, {
      id: edgeId, source: params.source, target: params.target,
      sourceHandle, targetHandle,
    }]);
    setIsDirty(true);
    if (pendingAutoSave.current) clearTimeout(pendingAutoSave.current);
    pendingAutoSave.current = setTimeout(() => {
      saveMutationRef.current?.();
    }, 400);
  }, [setEdges]);

  // ── Node interactions ───────────────────────────────────────────────────────
  const onNodeClick = useCallback((_: React.MouseEvent, node: Node) => {
    setSelectedNode(node);
    setRightTab("config");
  }, []);

  const onPaneClick = useCallback(() => setSelectedNode(null), []);

  const updateNodeData = useCallback((nodeId: string, data: WFNodeData) => {
    setNodes(nds => nds.map(n => n.id === nodeId ? { ...n, data } : n));
    setSelectedNode(prev => prev?.id === nodeId ? { ...prev, data } : prev);
    setIsDirty(true);
    // Auto-save after node config changes — debounced so rapid field edits
    // don't fire a request on every keystroke
    if (pendingAutoSave.current) clearTimeout(pendingAutoSave.current);
    pendingAutoSave.current = setTimeout(() => {
      saveMutationRef.current?.();
    }, 800);
  }, [setNodes]);

  const deleteNode = useCallback((nodeId: string) => {
    setNodes(nds => nds.filter(n => n.id !== nodeId));
    setEdges(eds => eds.filter(e => e.source !== nodeId && e.target !== nodeId));
    setSelectedNode(null);
    // Auto-save after deletion
    if (pendingAutoSave.current) clearTimeout(pendingAutoSave.current);
    pendingAutoSave.current = setTimeout(() => { saveMutationRef.current?.(); }, 400);
  }, [setNodes, setEdges]);

  const duplicateNode = useCallback((nodeId: string) => {
    const node = nodes.find(n => n.id === nodeId);
    if (!node) return;
    const def = CATALOGUE_MAP[(node.data as WFNodeData).nodeType];
    if (!def) return;
    const newNode = makeNode(def, { x: node.position.x + 40, y: node.position.y + 40 });
    newNode.data = { ...(node.data as WFNodeData) };
    setNodes(nds => [...nds, newNode]);
    // Auto-save after duplication
    if (pendingAutoSave.current) clearTimeout(pendingAutoSave.current);
    pendingAutoSave.current = setTimeout(() => { saveMutationRef.current?.(); }, 400);
  }, [nodes, setNodes]);

  // ── onNodesChange — auto-save on position changes (drag) ───────────────────
  const handleNodesChange = useCallback((changes: Parameters<typeof onNodesChange>[0]) => {
    onNodesChange(changes);
    // Only schedule a save when a drag ends (position change type = "position" with dragging=false)
    const hasDragEnd = changes.some(
      c => c.type === "position" && (c as { dragging?: boolean }).dragging === false
    );
    if (hasDragEnd) {
      if (pendingAutoSave.current) clearTimeout(pendingAutoSave.current);
      pendingAutoSave.current = setTimeout(() => { saveMutationRef.current?.(); }, 600);
    }
  }, [onNodesChange]);

  // ── handleEdgesChange — delegates to React Flow's built-in useEdgesState ──
  const handleEdgesChange = useCallback((changes: EdgeChange[]) => {
    onEdgesChange(changes);
    const hasRemove = changes.some(c => c.type === "remove");
    if (hasRemove) {
      setIsDirty(true);
      if (pendingAutoSave.current) clearTimeout(pendingAutoSave.current);
      pendingAutoSave.current = setTimeout(() => {
        saveMutationRef.current?.();
      }, 400);
    }
  }, [onEdgesChange]);

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  }, []);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const nodeType = e.dataTransfer.getData("application/workflow-node");
    if (!nodeType) return;
    const def = CATALOGUE_MAP[nodeType];
    if (!def) return;
    const position = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    setNodes(nds => [...nds, makeNode(def, position)]);
    // Auto-save after dropping a new node from the palette
    if (pendingAutoSave.current) clearTimeout(pendingAutoSave.current);
    pendingAutoSave.current = setTimeout(() => { saveMutationRef.current?.(); }, 600);
  }, [screenToFlowPosition, setNodes]);

  // ── Build save payload ──────────────────────────────────────────────────────
  const buildPayload = useCallback(() => ({
    name: name || t("workflows.unnamedWorkflow", "Untitled Workflow"),
    status,
    graph: {
      nodes: nodes.map(n => ({ id: n.id, type: n.type ?? "workflowNode", position: n.position, data: n.data })),
      edges: edges.map(e => ({
        id: e.id, source: e.source, target: e.target,
        sourceHandle: e.sourceHandle, targetHandle: e.targetHandle,
        type: e.type ?? "default",
        animated: "animated" in e ? e.animated : false,
      })) } }), [name, status, nodes, edges, t]);

  // Always-current ref so callbacks that fire asynchronously (debounce, etc.)
  // always call the latest buildPayload — never a stale closure.
  const buildPayloadRef = useRef(buildPayload);
  useEffect(() => { buildPayloadRef.current = buildPayload; }, [buildPayload]);

  // ── Mutations ───────────────────────────────────────────────────────────────
  const saveMutation = useMutation({
    mutationFn: () => api.patch(`/api/workflows/${id}`, buildPayloadRef.current()),
    onSuccess: () => {
      setIsDirty(false);
      // Do NOT invalidate/re-fetch — we already have the latest state in memory.
      // Re-fetching would overwrite the current graph with whatever the server
      // just saved, which can race with rapid edits and wipe new connections.
      toast.success(t("workflows.saved", "Saved"));
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(msg ?? "Save failed");
    } });

  // Ref so onConnect (declared before saveMutation) can call mutate
  const saveMutationRef = useRef<(() => void) | null>(null);
  saveMutationRef.current = () => saveMutation.mutate(); // eslint-disable-line react-hooks/immutability

  const runMutation = useMutation({
    mutationFn: async (mockPayload: Record<string, unknown>) => {
      await api.patch(`/api/workflows/${id}`, buildPayloadRef.current());
      return api.post(`/api/workflows/${id}/test`, { mockPayload });
    },
    onSuccess: () => {
      toast.success(t("workflows.testRunTriggered", "Test run triggered"));
      qc.invalidateQueries({ queryKey: ["workflow-runs", id] });
      setRightTab("runs");
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(msg ?? t("workflows.runFailed", "Run failed"));
    } });

  const deleteMutation = useMutation({
    mutationFn: () => api.delete(`/api/workflows/${id}`),
    onSuccess: () => { toast.success(t("workflows.deleted", "Deleted")); navigate("/workflows"); },
    onError: () => toast.error(t("workflows.deleteFailed", "Delete failed")) });

  // ── Warn on unsaved changes before navigating away ─────────────────────────
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  if (!id) return null;
  if (isLoading) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
      <div className="op-spinner" />
    </div>
  );

  const sc = STATUS_COLOR[status] ?? STATUS_COLOR.draft;

  const btnBase: React.CSSProperties = {
    height: 30, border: "1px solid var(--op-gray-200)", borderRadius: 6,
    fontSize: 12, padding: "0 10px", background: "#fff", color: "var(--op-gray-600)",
    cursor: "pointer", fontFamily: "inherit",
    display: "flex", alignItems: "center", gap: 4, fontWeight: 500,
    transition: "background .1s" };

  const kbdStyle: React.CSSProperties = {
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    padding: "1px 5px", fontSize: 9.5, fontWeight: 700, fontFamily: "monospace",
    background: "var(--op-gray-100)", color: "var(--op-gray-600)",
    borderRadius: 4, border: "1px solid var(--op-gray-200)",
    minWidth: 18, lineHeight: "16px", marginRight: 4 };

  const tabStyle = (active: boolean): React.CSSProperties => ({
    flex: 1, height: 36, border: "none", background: "transparent",
    borderBottom: active ? "2px solid var(--op-badge-purple)" : "2px solid transparent",
    color: active ? "var(--op-badge-purple)" : "var(--op-gray-400)",
    fontSize: 11, fontWeight: active ? 700 : 400,
    cursor: "pointer", fontFamily: "inherit",
    display: "flex", alignItems: "center", justifyContent: "center", gap: 4,
    transition: "color .12s" });

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100dvh", background: "var(--op-gray-50)", overflow: "hidden" }}>

      {/* ── Topbar ── */}
      <div style={{
        background: "#fff", borderBottom: "1px solid var(--op-gray-200)",
        padding: "0 14px", height: 48,
        display: "flex", alignItems: "center", gap: 8, flexShrink: 0, zIndex: 10 }}>
        <Link to="/workflows" style={{ fontSize: 11.5, color: "var(--op-gray-400)", textDecoration: "none", display: "flex", alignItems: "center", gap: 2, flexShrink: 0 }}>
          {t("nav.workflows", "Workflows")} <ChevronRight size={11} strokeWidth={2} />
        </Link>

        <input
          value={name}
          onChange={e => { setName(e.target.value); setIsDirty(true); }}
          placeholder={t("workflows.unnamedWorkflow", "Untitled Workflow")}
          style={{
            fontSize: 13.5, fontWeight: 600, color: "var(--op-brand)",
            border: "none", background: "transparent", outline: "none",
            minWidth: 100, maxWidth: 280, fontFamily: "inherit" }}
          onFocus={e => (e.target.style.color = "var(--op-badge-purple)")}
          onBlur={e => (e.target.style.color = "var(--op-brand)")}
        />

        <span style={{ fontSize: 10.5, fontWeight: 600, padding: "2px 8px", borderRadius: 20, background: sc.bg, color: sc.fg, flexShrink: 0 }}>
          {t(`status.${status}`, status)}
        </span>

        <div style={{ marginLeft: "auto", display: "flex", gap: 5, alignItems: "center" }}>
          <select
            value={status}
            onChange={e => { setStatus(e.target.value as typeof status); setIsDirty(true); }}
            style={{ ...btnBase, fontSize: 11.5, padding: "0 8px" }}
          >
            <option value="draft">{t("status.draft", "Draft")}</option>
            <option value="active">{t("status.active", "Active")}</option>
            <option value="paused">{t("actions.pause", "Paused")}</option>
          </select>

          <button
            onClick={() => {
              const raw = window.prompt("{\"sample\":\"value\"}", "{\"sample\":\"value\"}") ?? "{}";
              try {
                const mockPayload = JSON.parse(raw) as Record<string, unknown>;
                runMutation.mutate(mockPayload);
              } catch {
                toast.error(t("errors.invalidJson", "Invalid JSON"));
              }
            }}
            disabled={runMutation.isPending}
            style={btnBase}
          >
            <Play size={11} strokeWidth={2.5} />
            {runMutation.isPending ? t("workflows.running", "Running…") : t("workflows.editorTestRun", "Test Run")}
          </button>

          <button
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
            style={{ ...btnBase, background: isDirty ? "var(--op-badge-purple)" : "var(--op-muted)", color: "#fff", border: "none", position: "relative" }}
          >
            <Save size={11} strokeWidth={2.5} />
            {saveMutation.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
            {isDirty && !saveMutation.isPending && (
              <span style={{
                position: "absolute", top: -3, right: -3,
                width: 8, height: 8, borderRadius: "50%",
                background: "var(--op-warning)", border: "2px solid #fff" }} />
            )}
          </button>

          <button
            onClick={() => { if (confirm(t("workflows.confirmDelete", "Delete \"{{name}}\"?", { name }))) deleteMutation.mutate(); }}
            style={{ ...btnBase, padding: "0 8px", color: "var(--op-gray-400)" }}
          >
            <Trash2 size={12} strokeWidth={1.8} />
          </button>

          <button
            onClick={() => setCopilotOpen(o => !o)}
            style={{ ...btnBase, padding: "0 10px", background: copilotOpen ? "var(--op-accent-lt)" : "#fff", color: copilotOpen ? "var(--op-badge-purple)" : "var(--op-muted)", borderColor: copilotOpen ? "var(--op-accent-lt)" : "var(--op-gray-200)" }}
          >
            <Sparkles size={12} strokeWidth={2} /> AI
          </button>
        </div>
      </div>

      {/* ── Body ── */}
      <div style={{ display: "flex", flex: 1, overflow: "hidden", minHeight: 0 }}>

        {/* LEFT — palette */}
        <div style={{ width: 240, flexShrink: 0, background: "#fff", borderRight: "1px solid var(--op-gray-200)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
          <NodePalette search={paletteSearch} onSearch={setPaletteSearch} />
        </div>

        {/* CENTER — canvas */}
        <div style={{ flex: 1, position: "relative", minWidth: 0, minHeight: 0 }}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={onConnect}
            onNodeClick={onNodeClick}
            onPaneClick={onPaneClick}
            nodeTypes={NODE_TYPES}
            onDragOver={onDragOver}
            onDrop={onDrop}
            fitView
            fitViewOptions={{ padding: 0.5, minZoom: 0.3, maxZoom: 2 }}
            defaultEdgeOptions={{ type: "smoothstep", animated: false, style: { strokeWidth: 2 } }}
            proOptions={{ hideAttribution: true }}
            deleteKeyCode={["Backspace", "Delete"]}
            snapToGrid={true}
            snapGrid={[16, 16]}
            style={{ width: "100%", height: "100%" }}
          >
            <Background variant={BackgroundVariant.Dots} gap={24} size={0.5} color="var(--op-gray-300)" />
            <Controls
              showInteractive={false}
              style={{ bottom: 12, left: 12, boxShadow: "0 1px 4px rgba(0,0,0,0.08)", borderRadius: 8, border: "1px solid var(--op-gray-200)" }}
            />
            <MiniMap
              nodeColor={n => {
                const nodeType = (n?.data as WFNodeData | undefined)?.nodeType;
                if (!nodeType) return "var(--op-gray-400)";
                const def = CATALOGUE_MAP[nodeType];
                return def?.color ?? "var(--op-gray-400)";
              }}
              style={{ bottom: 12, right: 12, borderRadius: 8, border: "1px solid var(--op-gray-200)" }}
              pannable
              zoomable
            />
            <Panel position="top-center">
              <div style={{
                background: "rgba(255,255,255,0.92)", backdropFilter: "blur(6px)",
                border: "1px solid var(--op-gray-200)", borderRadius: 20,
                padding: "3px 12px", fontSize: 11, color: "var(--op-gray-400)",
                display: "flex", gap: 8, alignItems: "center" }}>
                <Circle size={8} fill="var(--op-badge-purple)" color="var(--op-badge-purple)" />
                {t("workflows.nodesCount", "{{count}} nodes", { count: nodes.length })} · {t("workflows.connectionsCount", "{{count}} connections", { count: edges.length })}
                {nodes.filter(n => (n.data as WFNodeData).status === "error").length > 0 && (
                  <span style={{ color: "var(--op-danger)", fontWeight: 600 }}>
                    · {t("workflows.errorsCount", "{{count}} error(s)", { count: nodes.filter(n => (n.data as WFNodeData).status === "error").length })}
                  </span>
                )}
              </div>
            </Panel>

            {/* Empty canvas drag hint */}
            {nodes.length === 0 && (
              <Panel position="top-center" style={{ marginTop: "20vh" }}>
                <div style={{
                  background: "rgba(255,255,255,0.95)", backdropFilter: "blur(8px)",
                  border: "2px dashed var(--op-badge-purple)", borderRadius: 16,
                  padding: "32px 40px", textAlign: "center",
                  boxShadow: "0 8px 32px rgba(139,92,246,0.1)" }}>
                  <div style={{
                    width: 56, height: 56, borderRadius: 14,
                    background: "var(--op-accent-lt)", border: "1px solid var(--op-badge-purple)22",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    margin: "0 auto 14px" }}>
                    <GitBranch size={24} strokeWidth={1.5} color="var(--op-badge-purple)" />
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 15, color: "var(--op-brand)", marginBottom: 6 }}>
                    {t("workflows.emptyTitle", "Build your workflow")}
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--op-gray-400)", lineHeight: 1.5, maxWidth: 260 }}>
                    {t("workflows.emptyHint", "Drag nodes from the left panel onto this canvas to start building your automation.")}
                  </div>
                </div>
              </Panel>
            )}
          </ReactFlow>
        </div>

        {/* RIGHT — inspector */}
        <div style={{ width: 300, flexShrink: 0, background: "#fff", borderLeft: "1px solid var(--op-gray-200)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {/* Tabs */}
          <div style={{ display: "flex", borderBottom: "1px solid var(--op-gray-100)", flexShrink: 0 }}>
            <button onClick={() => setRightTab("config")} style={tabStyle(rightTab === "config")}>
              <Settings2 size={11} strokeWidth={2} /> {t("workflows.props", "Properties")}
            </button>
            <button onClick={() => setRightTab("runs")} style={tabStyle(rightTab === "runs")}>
              <History size={11} strokeWidth={2} /> {t("workflows.runs", "Runs")} ({runs.length})
            </button>
          </div>

          {rightTab === "config" && (
            selectedNode ? (
              <NodeConfigPanel
                node={selectedNode}
                onUpdate={updateNodeData}
                onDelete={deleteNode}
                onDuplicate={duplicateNode}
              />
            ) : (
              <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "2rem 1rem", textAlign: "center" }}>
                <div style={{ width: 44, height: 44, borderRadius: 10, background: "var(--op-gray-50)", border: "1px solid var(--op-gray-200)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 10 }}>
                  <Settings2 size={20} strokeWidth={1.5} color="var(--op-gray-300)" />
                </div>
                <div style={{ fontWeight: 600, color: "var(--op-gray-700)", fontSize: 13, marginBottom: 4 }}>{t("workflows.noNodeSelected", "No node selected")}</div>
                <div style={{ fontSize: 11.5, color: "var(--op-gray-400)", lineHeight: 1.5 }}>
                  {t("workflows.clickNodeHint", "Click a node to configure it, or drag one from the left panel.")}
                </div>
                <div style={{ marginTop: 16, padding: "10px 12px", background: "var(--op-gray-50)", borderRadius: 8, border: "1px solid var(--op-gray-200)", width: "100%", boxSizing: "border-box" }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: "var(--op-gray-400)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>{t("workflows.quickTips", "Quick Tips")}</div>
                  <div style={{ fontSize: 11, color: "var(--op-muted)", lineHeight: 1.6 }}>
                    • {t("workflows.tipDrag", "Drag nodes from the left panel")}<br />
                    • {t("workflows.tipConnect", "Connect nodes by dragging from the colored dot on the right edge")}<br />
                    • {t("workflows.tipDeleteEdge", "Click a connection to delete it")}<br />
                    • {t("workflows.tipDeleteNode", "Delete/Backspace removes selected nodes")}<br />
                    • {t("workflows.tipCondition", "Condition nodes have True/False outputs")}
                  </div>
                </div>
                <div style={{ marginTop: 10, padding: "8px 10px", background: "var(--op-warning-bg)", borderRadius: 6, width: "100%", boxSizing: "border-box" }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: "var(--op-warning)", marginBottom: 4 }}>{t("workflows.shortcuts", "Keyboard Shortcuts")}</div>
                  <div style={{ fontSize: 10.5, color: "var(--op-gray-500)", lineHeight: 1.8, textAlign: "left" }}>
                    <kbd style={kbdStyle}>Del</kbd> {t("workflows.shortcut.delete", "Delete selected node")}<br />
                    <kbd style={kbdStyle}>Ctrl+C/V</kbd> {t("workflows.shortcut.copyPaste", "Copy/Paste nodes")}<br />
                    <kbd style={kbdStyle}>Ctrl+A</kbd> {t("workflows.shortcut.selectAll", "Select all nodes")}<br />
                    <kbd style={kbdStyle}>Ctrl+Z</kbd> {t("workflows.shortcut.undo", "Undo")}
                  </div>
                </div>
              </div>
            )
          )}

          {rightTab === "runs" && (
            <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
              <div style={{ padding: "0.5rem 0.75rem", borderBottom: "1px solid #eee", fontSize: "0.75rem", color: "var(--op-gray-700)" }}>
                {t("workflows.stats.totalRuns", "Total Runs")}: {wfStats?.totalRuns ?? 0} · {t("workflows.stats.successRate", "Success Rate")}: {wfStats?.successRate ?? 0}% · {t("workflows.stats.avgExecutionMs", "Avg Execution (ms)")}: {wfStats?.avgExecutionMs ?? 0}
              </div>
              <RunsPanel runs={runs} workflowId={id ?? ""} />
            </div>
          )}
        </div>
      </div>

      <CopilotPanel
        isOpen={copilotOpen}
        onClose={() => setCopilotOpen(false)}
        entityType="workflow"
        entityId={id}
        entityLabel={name || "Workflow"}
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Export — wrapped in ReactFlowProvider
// ─────────────────────────────────────────────────────────────────────────────

export default function WorkflowEditor() {
  return (
    <ReactFlowProvider>
      <EditorInner />
    </ReactFlowProvider>
  );
}
