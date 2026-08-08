import React, { useState } from "react";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useTicket, useUpdateTicket } from "../../hooks";

interface TicketRecord {
  id?: string;
  ticketNumber?: string;
  status?: string;
  priority?: string;
  type?: string;
  category?: string;
  source?: string;
  tags?: string[];
  description?: string;
  body?: string;
  reporterName?: string;
  reporterId?: string;
  assignedToId?: string;
  assignedToName?: string;
  slaDeadline?: string;
  resolution?: string;
  suggestedArticles?: Array<{ id: string; title: string; category?: string | null; excerpt?: string | null }>;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
}

function SlaCountdown({ deadline, nowMs }: { deadline: string; nowMs: number }) {
  const { t } = useTranslation();
  const end = new Date(deadline).getTime();
  const diffMs = end - nowMs;
  const isBreached = diffMs < 0;
  const abs = Math.abs(diffMs);
  const hours = Math.floor(abs / 3600000);
  const minutes = Math.floor((abs % 3600000) / 60000);

  return (
    <div className="op-section-card" style={{ padding: "1rem 1.25rem", borderLeft: `4px solid ${isBreached ? "var(--op-danger)" : hours < 4 ? "var(--op-warning)" : "var(--op-success)"}`, marginBottom: 16 }}>
      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>{t("tickets.slaDeadline", "SLA Deadline")}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color: isBreached ? "var(--op-danger)" : hours < 4 ? "var(--op-warning)" : "var(--op-success)" }}>
        {isBreached ? t("tickets.slaBreachedLabel", "BREACHED") : `${hours}h ${minutes}m ${t("tickets.slaRemaining", "remaining")}`}
      </div>
      <div style={{ fontSize: 12, color: "var(--op-muted)", marginTop: 4 }}>
        {t("tickets.slaDue", "Due")}: {new Date(deadline).toLocaleString()}
      </div>
    </div>
  );
}

export default function TicketOverviewTab() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const { data: ticketRaw } = useTicket(id ?? "");
  const ticket = ticketRaw as TicketRecord | undefined;
  const updateTicket = useUpdateTicket();

  const [tagInput, setTagInput] = useState("");
  const [resolution, setResolution] = useState("");
  const [nowMs] = useState(() => Date.now());

  if (!ticket) return <div className="op-spinner" style={{ margin: "2rem auto" }} />;

  const status = String(ticket.status ?? "open");
  const isOpen = !["resolved", "closed"].includes(status);
  const showResolution = ["resolved", "closed"].includes(status);
  const ticketTags: string[] = Array.isArray(ticket.tags) ? (ticket.tags as string[]) : [];
  const suggestedArticles = Array.isArray(ticket.suggestedArticles) ? ticket.suggestedArticles : [];

  const handleAddTag = () => {
    const trimmed = tagInput.trim();
    if (!trimmed || ticketTags.includes(trimmed)) return;
    updateTicket.mutate({ id: id!, tags: [...ticketTags, trimmed] });
    setTagInput("");
  };

  const handleRemoveTag = (tag: string) => {
    updateTicket.mutate({ id: id!, tags: ticketTags.filter((t) => t !== tag) });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {ticket.slaDeadline && isOpen && <SlaCountdown deadline={String(ticket.slaDeadline)} nowMs={nowMs} />}

        <div className="op-section-card">
          <div className="op-section-card__header">
            <span className="op-section-card__title">{t("common.summary", "Summary")}</span>
            {ticket.ticketNumber && (
              <span className="op-badge op-badge--info" style={{ fontSize: 11 }}>#{String(ticket.ticketNumber)}</span>
            )}
          </div>
          <div className="op-section-card__body" style={{ padding: "1rem 1.25rem" }}>
            <p style={{ fontSize: 14, color: "var(--op-secondary)", lineHeight: 1.6, margin: 0 }}>
              {String(ticket.description ?? ticket.body ?? "—")}
            </p>
            <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: 12, color: "var(--op-muted)" }}>
                <strong>{t("common.reporter", "Reporter")}:</strong> {String(ticket.reporterName ?? ticket.reporterId ?? "Unknown")}
              </div>
              <div style={{ fontSize: 12, color: "var(--op-muted)" }}>
                <strong>{t("common.created", "Created")}:</strong> {ticket.createdAt ? new Date(String(ticket.createdAt)).toLocaleString() : "—"}
              </div>
              <div style={{ fontSize: 12, color: "var(--op-muted)" }}>
                <strong>{t("common.updated", "Updated")}:</strong> {ticket.updatedAt ? new Date(String(ticket.updatedAt)).toLocaleString() : "—"}
              </div>
            </div>
          </div>
        </div>

        <div className="op-section-card">
          <div className="op-section-card__header">
            <span className="op-section-card__title">{t("common.tags", "Tags")}</span>
          </div>
          <div className="op-section-card__body" style={{ padding: "1rem 1.25rem" }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
              {ticketTags.map((tag) => (
                <span key={tag} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 9999, background: "var(--op-accent-lt)", color: "var(--op-badge-blue)", fontSize: 12, fontWeight: 600 }}>
                  {tag}
                  <button type="button" onClick={() => handleRemoveTag(tag)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--op-muted)", padding: 0, lineHeight: 1 }}>×</button>
                </span>
              ))}
              {ticketTags.length === 0 && <span style={{ fontSize: 12, color: "var(--op-muted)" }}>No tags</span>}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <input className="op-input op-input--sm" placeholder="Add tag..." value={tagInput} onChange={(e) => setTagInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddTag(); } }} style={{ flex: 1 }} />
              <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={handleAddTag}>Add</button>
            </div>
          </div>
        </div>

        {suggestedArticles.length > 0 && (
          <div className="op-section-card">
            <div className="op-section-card__header">
              <span className="op-section-card__title">{t("tickets.suggestedArticles", "Suggested Articles")}</span>
              <span className="op-badge op-badge--info" style={{ fontSize: 11 }}>{suggestedArticles.length}</span>
            </div>
            <div className="op-section-card__body" style={{ padding: "1rem 1.25rem", display: "flex", flexDirection: "column", gap: 8 }}>
              {suggestedArticles.map((a) => (
                <div key={a.id} style={{ border: "1px solid var(--op-border)", borderRadius: 8, padding: "10px 12px" }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{a.title}</div>
                  {a.category && <div style={{ fontSize: 11, color: "var(--op-muted)", marginTop: 2 }}>{a.category}</div>}
                  {a.excerpt && <div style={{ fontSize: 12, color: "var(--op-muted)", marginTop: 4, lineHeight: 1.5 }}>{a.excerpt}</div>}
                </div>
              ))}
            </div>
          </div>
        )}

        {showResolution && (
          <div className="op-section-card">
            <div className="op-section-card__header">
              <span className="op-section-card__title">{t("tickets.resolution", "Resolution")}</span>
            </div>
            <div className="op-section-card__body" style={{ padding: "1rem 1.25rem" }}>
              <textarea className="op-input" rows={4} placeholder="Describe how this ticket was resolved..." value={resolution || String(ticket.resolution ?? "")} onChange={(e) => setResolution(e.target.value)} onBlur={() => { if (resolution) updateTicket.mutate({ id: id!, resolution }); }} />
            </div>
          </div>
        )}
    </div>
  );
}
