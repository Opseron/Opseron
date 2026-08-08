import React from "react";
import { formatDistanceToNow } from "date-fns";

// ─── Types ────────────────────────────────────────────────────────────────────

export type TimelineEventType =
  | "record_created"
  | "record_updated"
  | "comment_added"
  | "status_changed"
  | "relationship_linked"
  | "file_attached"
  | "workflow_triggered"
  | "approval_action";

export interface FieldDiff {
  field: string;
  oldValue: unknown;
  newValue: unknown;
}

export interface TimelineEvent {
  id: string;
  eventType: TimelineEventType | string;
  entityType?: string;
  entityId?: string;
  actorId?: string;
  actorName?: string;
  summary: string;
  /** For record_updated: array of field diffs */
  payload?: {
    diffs?: FieldDiff[];
    changes?: Record<string, { old: unknown; new: unknown }>;
    fileName?: string;
    workflowName?: string;
    approvalAction?: string;
    fromStatus?: string;
    toStatus?: string;
    linkedType?: string;
    linkedId?: string;
    [key: string]: unknown;
  } | null;
  occurredAt: string;
  source?: "audit_log" | "activity_feed" | string;
}

export interface ActivityTimelineProps {
  events: TimelineEvent[];
  isLoading?: boolean;
  emptyMessage?: string;
}

// ─── Event icons ──────────────────────────────────────────────────────────────

const EVENT_ICONS: Record<string, string> = {
  record_created:      "New",
  record_updated:      "Upd",
  comment_added:       "Cmt",
  status_changed:      "St",
  relationship_linked: "Link",
  file_attached:       "File",
  workflow_triggered:  "Flow",
  approval_action:     "Ok" };

const EVENT_COLORS: Record<string, string> = {
  record_created:      "var(--op-badge-green)",
  record_updated:      "var(--op-accent)",
  comment_added:       "var(--op-badge-purple)",
  status_changed:      "var(--op-warning)",
  relationship_linked: "var(--op-accent-dk)",
  file_attached:       "var(--op-muted)",
  workflow_triggered:  "var(--op-badge-red)",
  approval_action:     "var(--op-badge-green)" };

// ─── Field Diff renderer ──────────────────────────────────────────────────────

function FieldDiffView({ diffs }: { diffs: FieldDiff[] }) {
  if (!diffs.length) return null;
  return (
    <div style={{ marginTop: "0.5rem", display: "flex", flexDirection: "column", gap: "0.25rem" }}>
      {diffs.map((diff) => (
        <div
          key={diff.field}
          style={{
            display: "flex", alignItems: "center", gap: "0.5rem",
            fontSize: "0.75rem", background: "var(--op-bg-muted, var(--op-gray-50))",
            borderRadius: "4px", padding: "0.25rem 0.5rem" }}
        >
          <span style={{ fontWeight: 600, color: "var(--op-text-muted, var(--op-muted))", minWidth: 80 }}>
            {diff.field}
          </span>
          <span style={{
            color: "var(--op-danger-600, var(--op-badge-red))",
            textDecoration: "line-through",
            maxWidth: 120, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {diff.oldValue != null ? String(diff.oldValue) : "—"}
          </span>
          <span style={{ color: "var(--op-text-muted, var(--op-gray-400))" }}>→</span>
          <span style={{
            color: "var(--op-success-600, var(--op-badge-green))",
            maxWidth: 120, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {diff.newValue != null ? String(diff.newValue) : "—"}
          </span>
        </div>
      ))}
    </div>
  );
}

// ─── Single event entry ───────────────────────────────────────────────────────

function TimelineEntry({ event }: { event: TimelineEvent }) {
  const icon = EVENT_ICONS[event.eventType] ?? "•";
  const color = EVENT_COLORS[event.eventType] ?? "var(--op-muted)";
  const ts = event.occurredAt ? new Date(event.occurredAt) : null;

  // Normalize diffs from either payload.diffs or payload.changes
  const diffs: FieldDiff[] = [];
  if (event.payload?.diffs) {
    diffs.push(...event.payload.diffs);
  } else if (event.payload?.changes) {
    for (const [field, change] of Object.entries(event.payload.changes)) {
      diffs.push({ field, oldValue: change.old, newValue: change.new });
    }
  }

  return (
    <div style={{ display: "flex", gap: "0.75rem", paddingBottom: "1rem" }}>
      {/* Icon bubble */}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 0 }}>
        <div style={{
          width: 32, height: 32, borderRadius: "50%",
          background: color + "18",
          border: `2px solid ${color}40`,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: "0.625rem", fontWeight: 700, letterSpacing: "0.02em", flexShrink: 0 }}>
          {icon}
        </div>
        <div style={{ flex: 1, width: 2, background: "var(--op-border, var(--op-gray-200))", marginTop: 4 }} />
      </div>

      {/* Content */}
      <div style={{ flex: 1, minWidth: 0, paddingBottom: "0.5rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.125rem" }}>
          {event.actorName && (
            <span style={{ fontWeight: 600, fontSize: "0.8125rem", color: "var(--op-text, var(--op-text))" }}>
              {event.actorName}
            </span>
          )}
          <span style={{ fontSize: "0.8125rem", color: "var(--op-text-muted, var(--op-muted))" }}>
            {event.summary}
          </span>
          {ts && (
            <span style={{ fontSize: "0.6875rem", color: "var(--op-text-muted, var(--op-gray-400))", marginLeft: "auto", whiteSpace: "nowrap" }}>
              {formatDistanceToNow(ts, { addSuffix: true })}
            </span>
          )}
        </div>

        {/* Field diffs for record_updated */}
        {event.eventType === "record_updated" && diffs.length > 0 && (
          <FieldDiffView diffs={diffs} />
        )}

        {/* Status change pill */}
        {event.eventType === "status_changed" && event.payload?.fromStatus && event.payload?.toStatus && (
          <div style={{ display: "flex", alignItems: "center", gap: "0.375rem", marginTop: "0.25rem" }}>
            <span style={{
              padding: "1px 8px", borderRadius: 9999, fontSize: "0.7rem", fontWeight: 600,
              background: "var(--op-gray-100)", color: "var(--op-muted)" }}>
              {String(event.payload.fromStatus)}
            </span>
            <span style={{ fontSize: "0.7rem", color: "var(--op-gray-400)" }}>→</span>
            <span style={{
              padding: "1px 8px", borderRadius: 9999, fontSize: "0.7rem", fontWeight: 600,
              background: "var(--op-badge-green-bg)", color: "var(--op-badge-green)" }}>
              {String(event.payload.toStatus)}
            </span>
          </div>
        )}

        {/* File attachment */}
        {event.eventType === "file_attached" && event.payload?.fileName && (
          <div style={{ marginTop: "0.25rem", fontSize: "0.75rem", color: "var(--op-text-muted, var(--op-muted))" }}>
            File: {String(event.payload.fileName)}
          </div>
        )}

        {/* Workflow name */}
        {event.eventType === "workflow_triggered" && event.payload?.workflowName && (
          <div style={{ marginTop: "0.25rem", fontSize: "0.75rem", color: "var(--op-text-muted, var(--op-muted))" }}>
            Workflow: {String(event.payload.workflowName)}
          </div>
        )}

        {/* Approval action */}
        {event.eventType === "approval_action" && event.payload?.approvalAction && (
          <div style={{
            marginTop: "0.25rem", display: "inline-flex", alignItems: "center",
            padding: "1px 8px", borderRadius: 9999, fontSize: "0.7rem", fontWeight: 600,
            background: event.payload.approvalAction === "approved" ? "var(--op-badge-green-bg)" : "var(--op-badge-red-bg)",
            color: event.payload.approvalAction === "approved" ? "var(--op-badge-green)" : "var(--op-badge-red)" }}>
            {String(event.payload.approvalAction).toUpperCase()}
          </div>
        )}

        {/* Relationship linked */}
        {event.eventType === "relationship_linked" && event.payload?.linkedType && (
          <div style={{ marginTop: "0.25rem", fontSize: "0.75rem", color: "var(--op-text-muted, var(--op-muted))" }}>
            Linked to {String(event.payload.linkedType)} {event.payload.linkedId ? `#${String(event.payload.linkedId).slice(0, 8)}` : ""}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── ActivityTimeline ─────────────────────────────────────────────────────────

/**
 * Renders a chronological activity timeline for any domain record.
 * Events are displayed in reverse chronological order (newest first).
 *
 * Supports event types: record_created, record_updated (with field diffs),
 * comment_added, status_changed, relationship_linked, file_attached,
 * workflow_triggered, approval_action.
 */
export function ActivityTimeline({
  events,
  isLoading = false,
  emptyMessage = "No activity yet" }: ActivityTimelineProps) {
  if (isLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", padding: "0.5rem 0" }}>
        {[1, 2, 3].map((i) => (
          <div key={i} style={{ display: "flex", gap: "0.75rem" }}>
            <div style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--op-neutral-100, var(--op-gray-100))", flexShrink: 0 }} />
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "0.375rem" }}>
              <div style={{ height: 14, width: "60%", background: "var(--op-neutral-100, var(--op-gray-100))", borderRadius: 4 }} />
              <div style={{ height: 12, width: "40%", background: "var(--op-neutral-100, var(--op-gray-100))", borderRadius: 4 }} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (!events.length) {
    return (
      <div style={{
        textAlign: "center", padding: "2rem 1rem",
        color: "var(--op-text-muted, var(--op-muted))", fontSize: "0.875rem" }}>
        {emptyMessage}
      </div>
    );
  }

  return (
    <div style={{ padding: "0.5rem 0" }}>
      {events.map((event, idx) => (
        <div key={event.id || idx} style={{ position: "relative" }}>
          <TimelineEntry event={event} />
        </div>
      ))}
    </div>
  );
}

export default ActivityTimeline;