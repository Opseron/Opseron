import React from "react";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useTicket } from "../../hooks";
import { Clock } from "lucide-react";

function getSlaStatus(deadline: string): { label: string; color: string } {
  const now = new Date().getTime();
  const end = new Date(deadline).getTime();
  const diffMs = end - now;
  if (diffMs < 0) return { label: "Breached", color: "var(--op-danger)" };
  if (diffMs < 4 * 3600 * 1000) return { label: "Warning", color: "var(--op-warning)" };
  return { label: "On Track", color: "var(--op-success)" };
}

function formatDuration(ms: number): string {
  const abs = Math.abs(ms);
  const hours = Math.floor(abs / 3600000);
  const minutes = Math.floor((abs % 3600000) / 60000);
  return `${hours}h ${minutes}m`;
}

interface TimelineStep {
  label: string;
  target?: string | null;
  actual?: string | null;
  icon: string;
}

function SlaTimelineStep({ step, isLast }: { step: TimelineStep; isLast: boolean }) {
  const { t } = useTranslation();
  const hasActual = !!step.actual;
  return (
    <div style={{ display: "flex", gap: 12, paddingBottom: isLast ? 0 : 24 }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 0 }}>
        <div style={{
          width: 32, height: 32, borderRadius: "50%",
          background: hasActual ? "var(--op-accent-lt)" : "var(--op-bg)",
          border: `2px solid ${hasActual ? "var(--op-success)" : "var(--op-border-strong)"}`,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 14,
        }}>
          {step.icon}
        </div>
        {!isLast && (
          <div style={{ flex: 1, width: 2, background: "var(--op-border)", marginTop: 4 }} />
        )}
      </div>
      <div style={{ flex: 1, paddingBottom: 4 }}>
        <div style={{ fontWeight: 600, fontSize: 13, color: "var(--op-text)" }}>{step.label}</div>
        {step.actual && (
          <div style={{ fontSize: 12, color: "var(--op-success)", marginTop: 2 }}>
            Done: {new Date(step.actual).toLocaleString()}
          </div>
        )}
        {step.target && (
          <div style={{ fontSize: 12, color: "var(--op-muted)", marginTop: 2 }}>
            Target: {new Date(step.target).toLocaleString()}
          </div>
        )}
        {!step.actual && !step.target && (
          <div style={{ fontSize: 12, color: "var(--op-muted)", marginTop: 2 }}>{t("common.pending", "Pending")}</div>
        )}
      </div>
    </div>
  );
}

export default function TicketSLATab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const { data: ticket, isLoading } = useTicket(id ?? "");
  const [nowMs] = React.useState(() => Date.now());

  if (isLoading) return <div className="op-spinner" style={{ margin: "2rem auto" }} />;
  if (!ticket) return null;

  const deadline = ticket.slaDeadline ? String(ticket.slaDeadline) : null;
  const slaStatus = deadline ? getSlaStatus(deadline) : null;
  const diffMs = deadline ? new Date(deadline).getTime() - nowMs : null;

  const steps: TimelineStep[] = [
    {
      label: t("tickets.slaTimelineCreated", "Ticket Created"),
      icon: "1",
      actual: ticket.createdAt ? String(ticket.createdAt) : null,
    },
    {
      label: t("tickets.slaTimelineResponse", "First Response"),
      icon: "2",
      target: ticket.slaFirstResponseTarget ? String(ticket.slaFirstResponseTarget) : null,
      actual: ticket.firstResponseAt ? String(ticket.firstResponseAt) : null,
    },
    {
      label: t("tickets.slaTimelineResolved", "Resolved"),
      icon: "3",
      target: deadline,
      actual: ticket.resolvedAt ? String(ticket.resolvedAt) : null,
    },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* SLA Status card */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <span className="op-section-card__title">{t("tickets.sla", "SLA Status")}</span>
        </div>
        <div className="op-section-card__body" style={{ padding: "1rem 1.25rem" }}>
          {!deadline ? (
            <div style={{ textAlign: "center", color: "var(--op-muted)", fontSize: 13, padding: "1rem" }}>
              <div style={{ marginBottom: 8 }}><Clock size={28} /></div>
              {t("tickets.slaNoDeadline", "No SLA deadline configured for this ticket.")}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {/* Status badge */}
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span className="op-badge" style={{
                  background: slaStatus!.color + "18",
                  color: slaStatus!.color,
                  border: `1px solid ${slaStatus!.color}40`,
                }}>
                  {slaStatus!.label}
                </span>
                {diffMs !== null && (
                  <span style={{ fontSize: 13, color: "var(--op-muted)" }}>
                    {diffMs < 0
                      ? `Breached by ${formatDuration(diffMs)}`
                      : `${formatDuration(diffMs)} remaining`}
                  </span>
                )}
              </div>

              {/* Deadline */}
              <div style={{ fontSize: 13, color: "var(--op-secondary)" }}>
                <strong>{t("tickets.slaDeadline", "Deadline")}:</strong> {new Date(deadline).toLocaleString()}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* SLA Timeline */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <span className="op-section-card__title">{t("tickets.slaTimeline", "SLA Timeline")}</span>
        </div>
        <div className="op-section-card__body" style={{ padding: "1rem 1.25rem" }}>
          {steps.map((step, i) => (
            <React.Fragment key={step.label}>
              <SlaTimelineStep step={step} isLast={i === steps.length - 1} />
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}
