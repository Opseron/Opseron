import React from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { formatDistanceToNow, format } from "date-fns";
import { useTickets, useTicketSlaPolicies } from "@workspace/api-client-react";

interface Ticket {
  id: string;
  ticketNumber?: string;
  title: string;
  status: string;
  priority: string;
  slaDeadline?: string;
  slaBreached?: boolean;
  assignedToName?: string;
  createdAt?: string;
}

interface SlaPolicy {
  id: string;
  name: string;
  priority: string;
  lowResponseHours: number;
  mediumResponseHours: number;
  highResponseHours: number;
  criticalResponseHours: number;
  isActive: boolean;
}

const PRIORITY_COLORS: Record<string, string> = {
  low: "gray", medium: "blue", high: "yellow", critical: "red",
};

export default function SlaPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const { data: rawTickets, isLoading: ticketsLoading } = useTickets();
  const tickets: Ticket[] = Array.isArray(rawTickets)
    ? (rawTickets as Ticket[])
    : ((rawTickets as { items?: Ticket[] } | undefined)?.items ?? []);

  const { data: rawPolicies, isLoading: policiesLoading } = useTicketSlaPolicies();
  const policies: SlaPolicy[] = Array.isArray(rawPolicies)
    ? (rawPolicies as SlaPolicy[])
    : ((rawPolicies as { policies?: SlaPolicy[] } | undefined)?.policies ?? []);

  const now = new Date();
  const openTickets = tickets.filter(t => !["resolved", "closed"].includes(t.status));
  const breached = openTickets.filter(t => t.slaBreached || (t.slaDeadline && new Date(t.slaDeadline) < now));
  const atRisk = openTickets.filter(t => {
    if (t.slaBreached) return false;
    if (!t.slaDeadline) return false;
    const deadline = new Date(t.slaDeadline);
    return deadline > now && (deadline.getTime() - now.getTime()) < 2 * 3600 * 1000;
  });
  const compliant = openTickets.filter(t => {
    if (t.slaBreached) return false;
    if (!t.slaDeadline) return true;
    return new Date(t.slaDeadline) > now;
  });
  const complianceRate = openTickets.length > 0
    ? Math.round((compliant.length / openTickets.length) * 100)
    : 100;

  const isLoading = ticketsLoading || policiesLoading;

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("tickets.sla.management", "SLA Management")}</h1>
          <p className="op-page-subtitle">
            {t("tickets.sla.header", "{{open}} open tickets · {{breached}} breached · {{rate}}% compliance", { open: openTickets.length, breached: breached.length, rate: complianceRate })}
          </p>
        </div>
      </div>

      {/* Stats */}
      <div className="op-stats-grid">
        <div className="op-stat-card">
          <div className="op-stat-card__label">{t("tickets.sla.complianceRate", "Compliance Rate")}</div>
          <div className="op-stat-card__value" style={{ color: complianceRate >= 80 ? "var(--op-success)" : "var(--op-warning)" }}>{complianceRate}%</div>
          <div className="op-text-sm op-text-muted" style={{ marginTop: "var(--op-space-1)" }}>{t("tickets.sla.onTrack", "{{count}} of {{total}} on track", { count: compliant.length, total: openTickets.length })}</div>
        </div>
        <div className="op-stat-card">
          <div className="op-stat-card__label">{t("tickets.sla.slaBreached", "SLA Breached")}</div>
          <div className="op-stat-card__value" style={{ color: breached.length > 0 ? "var(--op-danger)" : "var(--op-success)" }}>{breached.length}</div>
          <div className="op-text-sm op-text-muted" style={{ marginTop: "var(--op-space-1)" }}>{t("tickets.sla.requireImmediateAction", "Require immediate action")}</div>
        </div>
        <div className="op-stat-card">
          <div className="op-stat-card__label">{t("tickets.sla.atRisk", "At Risk")}</div>
          <div className="op-stat-card__value" style={{ color: atRisk.length > 0 ? "var(--op-warning)" : "var(--op-success)" }}>{atRisk.length}</div>
          <div className="op-text-sm op-text-muted" style={{ marginTop: "var(--op-space-1)" }}>{t("tickets.sla.breachingWithin", "Breaching within 2 hours")}</div>
        </div>
        <div className="op-stat-card">
          <div className="op-stat-card__label">{t("tickets.sla.openTickets", "Open Tickets")}</div>
          <div className="op-stat-card__value">{openTickets.length}</div>
          <div className="op-text-sm op-text-muted" style={{ marginTop: "var(--op-space-1)" }}>{t("tickets.sla.acrossPriorities", "Across all priorities")}</div>
        </div>
      </div>

      {isLoading ? (
        <div className="op-spinner op-spinner--lg" style={{ margin: "4rem auto" }} />
      ) : (
        <>
          {/* Breached tickets */}
          {breached.length > 0 && (
            <div>
              <div className="op-inline op-inline--align-center" style={{ marginBottom: "var(--op-space-3)", gap: "var(--op-space-3)" }}>
                <h2 className="op-text-base op-font-semibold" style={{ color: "var(--op-danger)", margin: 0 }}>{t("tickets.sla.slaBreachedCount", "SLA Breached ({{count}})", { count: breached.length })}</h2>
              </div>
              <div className="op-table-wrapper">
                <table className="op-table">
                  <thead>
                    <tr>
                      <th>{t("common.ticketNumber", "#")}</th>
                      <th>{t("common.subject", "Subject")}</th>
                      <th>{t("common.priority", "Priority")}</th>
                      <th>{t("common.assignee", "Assignee")}</th>
                      <th>{t("common.deadline", "Deadline")}</th>
                      <th>{t("tickets.sla.overdueBy", "Overdue by")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {breached.map(ticket => (
                      <tr key={ticket.id} onClick={() => navigate(`/tickets/${ticket.id}`)}>
                        <td><span style={{ fontFamily: "var(--op-font-mono, monospace)", fontSize: "0.6875rem", color: "var(--op-muted)" }}>{ticket.ticketNumber ?? "—"}</span></td>
                        <td><span style={{ color: "var(--op-accent)", cursor: "pointer", fontWeight: 500 }}>{ticket.title}</span></td>
                        <td><span className={`op-badge op-badge--${PRIORITY_COLORS[ticket.priority] ?? "gray"}`}>{ticket.priority}</span></td>
                        <td style={{ color: "var(--op-secondary)", fontSize: "0.8125rem" }}>{ticket.assignedToName ?? t("common.unassigned", "Unassigned")}</td>
                        <td style={{ fontSize: "0.6875rem", color: "var(--op-danger)" }}>
                          {ticket.slaDeadline ? format(new Date(ticket.slaDeadline), "MMM d, HH:mm") : "—"}
                        </td>
                        <td>
                          <span style={{ fontSize: "0.6875rem", fontWeight: 600, color: "var(--op-danger)" }}>
                            {ticket.slaDeadline ? formatDistanceToNow(new Date(ticket.slaDeadline), { addSuffix: false }) : "—"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* At-risk tickets */}
          {atRisk.length > 0 && (
            <div>
              <div className="op-inline op-inline--align-center" style={{ marginBottom: "var(--op-space-3)", gap: "var(--op-space-3)" }}>
                <h2 className="op-text-base op-font-semibold" style={{ color: "var(--op-warning)", margin: 0 }}>{t("tickets.sla.atRiskCount", "At Risk — Breaching Soon ({{count}})", { count: atRisk.length })}</h2>
              </div>
              <div className="op-table-wrapper">
                <table className="op-table">
                  <thead>
                    <tr>
                      <th>{t("common.ticketNumber", "#")}</th>
                      <th>{t("common.subject", "Subject")}</th>
                      <th>{t("common.priority", "Priority")}</th>
                      <th>{t("common.assignee", "Assignee")}</th>
                      <th>{t("common.deadline", "Deadline")}</th>
                      <th>{t("tickets.sla.timeRemaining", "Time remaining")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {atRisk.map(ticket => (
                      <tr key={ticket.id} onClick={() => navigate(`/tickets/${ticket.id}`)}>
                        <td><span style={{ fontFamily: "var(--op-font-mono, monospace)", fontSize: "0.6875rem", color: "var(--op-muted)" }}>{ticket.ticketNumber ?? "—"}</span></td>
                        <td><span style={{ color: "var(--op-accent)", cursor: "pointer", fontWeight: 500 }}>{ticket.title}</span></td>
                        <td><span className={`op-badge op-badge--${PRIORITY_COLORS[ticket.priority] ?? "gray"}`}>{ticket.priority}</span></td>
                        <td style={{ color: "var(--op-secondary)", fontSize: "0.8125rem" }}>{ticket.assignedToName ?? t("common.unassigned", "Unassigned")}</td>
                        <td style={{ fontSize: "0.6875rem", color: "var(--op-warning)" }}>
                          {ticket.slaDeadline ? format(new Date(ticket.slaDeadline), "MMM d, HH:mm") : "—"}
                        </td>
                        <td>
                          <span style={{ fontSize: "0.6875rem", fontWeight: 600, color: "var(--op-warning)" }}>
                            {ticket.slaDeadline ? formatDistanceToNow(new Date(ticket.slaDeadline), { addSuffix: true }) : "—"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SLA Policies */}
          <div>
            <div className="op-inline op-inline--justify-between op-inline--align-center" style={{ marginBottom: "var(--op-space-3)" }}>
              <h2 className="op-text-base op-font-semibold" style={{ margin: 0 }}>{t("tickets.sla.slaPolicies", "SLA Policies")}</h2>
              <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => navigate("/tickets/sla-configuration")}>
                {t("tickets.sla.managePolicies", "Manage Policies")}
              </button>
            </div>
            {policies.length === 0 ? (
              <div className="op-section-card">
                <div className="op-section-card__body" style={{ textAlign: "center" }}>
                  <p style={{ color: "var(--op-muted)" }}>{t("tickets.sla.noPolicies", "No SLA policies configured. Default response times apply.")}</p>
                  <div className="op-inline op-inline--wrap" style={{ marginTop: "var(--op-space-4)", gap: "var(--op-space-2)", justifyContent: "center" }}>
                    {[
                      { label: t("common.low", "Low"), hours: 72 },
                      { label: t("common.medium", "Medium"), hours: 24 },
                      { label: t("common.high", "High"), hours: 8 },
                      { label: t("common.critical", "Critical"), hours: 2 },
                    ].map(p => (
                      <div key={p.label} className="op-section-card" style={{ padding: "0.75rem 1.25rem", textAlign: "center", minWidth: "8rem" }}>
                        <div className={`op-badge op-badge--${PRIORITY_COLORS[p.label.toLowerCase()] ?? "gray"}`} style={{ marginBottom: "0.5rem" }}>{p.label}</div>
                        <div style={{ fontSize: "1.25rem", fontWeight: 700 }}>{p.hours}h</div>
                        <div style={{ color: "var(--op-muted)", fontSize: "0.6875rem" }}>{t("tickets.sla.responseTime", "response time")}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="op-table-wrapper">
                <table className="op-table">
                  <thead>
                    <tr>
                      <th>{t("tickets.sla.policyName", "Policy Name")}</th>
                      <th>{t("common.low", "Low")}</th>
                      <th>{t("common.medium", "Medium")}</th>
                      <th>{t("common.high", "High")}</th>
                      <th>{t("common.critical", "Critical")}</th>
                      <th>{t("common.status", "Status")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {policies.map(policy => (
                      <tr key={policy.id}>
                        <td style={{ fontWeight: 600 }}>{policy.name}</td>
                        <td>{policy.lowResponseHours}h</td>
                        <td>{policy.mediumResponseHours}h</td>
                        <td>{policy.highResponseHours}h</td>
                        <td>{policy.criticalResponseHours}h</td>
                        <td>
                          <span className={`op-badge op-badge--${policy.isActive ? "green" : "gray"}`}>
                            {policy.isActive ? t("common.active", "Active") : t("common.inactive", "Inactive")}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* All open tickets with SLA */}
          {openTickets.length > 0 && breached.length === 0 && atRisk.length === 0 && (
            <div className="op-section-card">
              <div className="op-section-card__body op-flex-col op-gap-2" style={{ textAlign: "center", alignItems: "center" }}>
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" fill="var(--op-success)"/>
                </svg>
                <h3 style={{ color: "var(--op-success)", margin: 0 }}>{t("tickets.sla.allOnTrack", "All SLAs on track")}</h3>
                <p className="op-text-muted" style={{ margin: 0 }}>{t("tickets.sla.noneBreached", "No tickets are breached or at risk right now.")}</p>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
