import React, { useState, useRef } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";

const BASE_URL = (typeof import.meta !== "undefined" && (import.meta as unknown as { env?: Record<string, string> }).env)
  ? (import.meta as unknown as { env: Record<string, string> }).env["VITE_API_URL"] ?? ""
  : "";

interface PortalTicket {
  id: string;
  ticketNumber: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  type: string;
  createdAt: string;
  updatedAt: string;
  comments: Array<{ id: string; content: string; createdAt: string; isInternal?: boolean }>;
}

interface SubmitResult {
  ticketId: string;
  ticketNumber: string;
  portalToken: string;
}

const STATUS_LABELS: Record<string, string> = {
  open: "Open", in_progress: "In Progress", pending_customer: "Awaiting Your Response",
  pending_vendor: "Pending Vendor", resolved: "Resolved", closed: "Closed",
};
const STATUS_COLORS: Record<string, string> = {
  open: "var(--op-info)", in_progress: "var(--op-warning)", pending_customer: "var(--op-chart-3)",
  pending_vendor: "var(--op-muted)", resolved: "var(--op-success)", closed: "var(--op-muted)",
};
const PRIORITY_LABELS: Record<string, string> = { low: "Low", medium: "Medium", high: "High", critical: "Critical" };
const PRIORITY_COLORS: Record<string, string> = { low: "var(--op-muted)", medium: "var(--op-info)", high: "var(--op-warning)", critical: "var(--op-danger)" };

function StatusBadge({ status }: { status: string }) {
  return (
    <span className="op-badge" style={{ background: `${(STATUS_COLORS[status] ?? "var(--op-muted)")}20`, color: STATUS_COLORS[status] ?? "var(--op-muted)" }}>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

function PriorityDot({ priority }: { priority: string }) {
  return (
    <span className="op-inline op-inline--align-center op-inline--gap-xs">
      <span className="op-w-xs op-h-xs op-rounded-full" style={{ width: 8, height: 8, background: PRIORITY_COLORS[priority] ?? "var(--op-muted)" }} />
      {PRIORITY_LABELS[priority] ?? priority}
    </span>
  );
}

function TicketCard({ ticket, onClick }: { ticket: PortalTicket; onClick: () => void }) {
  return (
    <div className="op-card op-card--pad-md op-card--hover" onClick={onClick}>
      <div className="op-inline op-inline--justify-between op-inline--align-start op-inline--gap-sm">
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="op-text-xs op-text-muted mb-xs">#{ticket.ticketNumber}</div>
          <div className="op-text-sm op-font-semibold mb-sm op-truncate">{ticket.title}</div>
          <div className="op-inline op-inline--wrap op-inline--gap-sm op-inline--align-center">
            <StatusBadge status={ticket.status} />
            <PriorityDot priority={ticket.priority} />
            <span className="op-text-xs op-text-muted">{new Date(ticket.createdAt).toLocaleDateString()}</span>
          </div>
        </div>
        <span className="op-text-xl op-text-muted op-flex-shrink-0">›</span>
      </div>
    </div>
  );
}

function TicketDetailView({ ticket, onBack, tenantSlug, refetch }: { ticket: PortalTicket; onBack: () => void; tenantSlug: string; refetch: () => void }) {
  const { t } = useTranslation();
  const [reply, setReply] = useState("");
  const replyMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`${BASE_URL}/api/tickets/${ticket.id}/portal-reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantSlug },
        body: JSON.stringify({ content: reply, authorId: "customer" }),
      });
      if (!res.ok) throw new Error("Failed to send reply");
      return res.json();
    },
    onSuccess: () => { setReply(""); refetch(); },
  });

  const publicComments = ticket.comments.filter(c => !c.isInternal);

  return (
    <div>
      <button onClick={onBack} className="op-btn op-btn--link op-btn--sm mb-md">
        ← {t("actions.back", "Back")}
      </button>
      <div className="op-card op-card--pad-lg mb-md">
        <div className="op-inline op-inline--justify-between op-inline--align-start op-inline--wrap op-inline--gap-sm mb-md">
          <div>
            <div className="op-text-xs op-text-muted">#{ticket.ticketNumber}</div>
            <h2 className="op-text-base op-font-semibold mb-xs">{ticket.title}</h2>
          </div>
          <StatusBadge status={ticket.status} />
        </div>
        <div className="op-inline op-inline--wrap op-inline--gap-md mb-md">
          <div><span className="op-text-xs op-text-muted">{t("common.priority", "Priority")}: </span><PriorityDot priority={ticket.priority} /></div>
          <div><span className="op-text-xs op-text-muted">{t("common.type", "Type")}: </span><span className="op-text-xs">{ticket.type}</span></div>
          <div><span className="op-text-xs op-text-muted">{t("common.createdAt", "Created")}: </span><span className="op-text-xs">{new Date(ticket.createdAt).toLocaleString()}</span></div>
          <div><span className="op-text-xs op-text-muted">{t("common.updatedAt", "Updated")}: </span><span className="op-text-xs">{new Date(ticket.updatedAt).toLocaleString()}</span></div>
        </div>
        <div className="op-bg op-rounded-md p-md op-text-sm op-leading-relaxed op-whitespace-pre-wrap">
          {ticket.description}
        </div>
      </div>

      {/* Conversation */}
      <div className="op-card op-card--pad-lg mb-md">
        <h3 className="op-text-sm op-font-semibold mb-md">{t("tickets.feedTab", "Conversation")}</h3>
        {publicComments.length === 0 ? (
          <p className="op-text-sm op-text-muted op-text-center p-md">{t("tickets.noReplies", "No replies yet")}</p>
        ) : (
          <div className="op-stack op-stack--gap-sm mb-md">
            {publicComments.map(c => (
              <div key={c.id} className="op-p-md op-rounded-md op-border-l-3" style={{ background: "var(--op-accent-lt)", borderLeftColor: "var(--op-info)" }}>
                <p className="op-m-0 op-text-sm op-leading-relaxed">{c.content}</p>
                <span className="op-text-xs op-text-muted op-block mt-xs">{new Date(c.createdAt).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
        {!["resolved", "closed"].includes(ticket.status) && (
          <div>
            <textarea
              className="op-input mb-sm"
              value={reply} onChange={e => setReply(e.target.value)}
              placeholder={t("customerPortal.replyPlaceholder", "Write a reply...")}
              rows={3}
            />
            <button
              className="op-btn op-btn--primary"
              onClick={() => replyMutation.mutate()}
              disabled={!reply.trim() || replyMutation.isPending}
            >
              {replyMutation.isPending ? t("actions.loading", "Sending...") : t("customerPortal.sendReply", "Send Reply")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

interface KbArticle {
  id: string;
  title: string;
  summary?: string;
}

function KbDeflection({ subject, onDismiss }: { subject: string; onDismiss: () => void }) {
  const { data, isLoading } = useQuery<KbArticle[]>({
    queryKey: ["kb-deflection", subject],
    queryFn: async () => {
      const res = await fetch(`${BASE_URL}/api/knowledge/articles/public?search=${encodeURIComponent(subject)}&limit=3`);
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : (data?.items ?? data?.articles ?? []);
    },
    enabled: subject.trim().length >= 3,
  });

  const articles = data ?? [];
  if (isLoading || articles.length === 0) return null;

  return (
    <div className="op-card op-card--pad-md mb-md" style={{ background: "var(--op-accent-lt)", borderColor: "var(--op-info-bg)" }}>
      <div className="op-inline op-inline--justify-between op-inline--align-start mb-sm">
        <p className="op-m-0 op-text-sm op-font-semibold op-text-accent">
          Before you submit — did these articles help?
        </p>
        <button
          onClick={onDismiss}
          className="op-btn op-btn--ghost op-btn--icon"
          aria-label="Dismiss suggestions"
        >
          <X size={14} />
        </button>
      </div>
      <div className="op-stack op-stack--gap-xs">
        {articles.map(a => (
          <a
            key={a.id}
            href={`/knowledge/articles/${a.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="op-text-sm op-link"
          >
            {a.title}
          </a>
        ))}
      </div>
    </div>
  );
}

export default function CustomerPortal() {
  const { t } = useTranslation();
  const { tenantSlug } = useParams<{ tenantSlug: string }>();
  const _qc = useQueryClient();
  const [view, setView] = useState<"home" | "submit" | "track" | "detail">("home");
  const [trackToken, setTrackToken] = useState("");
  const [activeToken, setActiveToken] = useState("");
  const [selectedTicket, setSelectedTicket] = useState<PortalTicket | null>(null);
  const [submittedInfo, setSubmittedInfo] = useState<SubmitResult | null>(null);

  const [form, setForm] = useState({
    name: "", customerEmail: "", title: "", description: "", priority: "medium", type: "incident",
  });

  const [deflectionDismissed, setDeflectionDismissed] = useState(false);
  const [debouncedSubject, setDebouncedSubject] = useState("");
  const deflectionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function handleTitleChange(value: string) {
    setForm(f => ({ ...f, title: value }));
    setDeflectionDismissed(false);
    if (deflectionTimerRef.current) clearTimeout(deflectionTimerRef.current);
    deflectionTimerRef.current = setTimeout(() => setDebouncedSubject(value), 500);
  }

  const submitMutation = useMutation({
    mutationFn: async (data: typeof form) => {
      const res = await fetch(`${BASE_URL}/api/tickets/portal/${tenantSlug}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json() as Promise<SubmitResult>;
    },
    onSuccess: (result) => {
      setSubmittedInfo(result);
      setActiveToken(result.portalToken);
      setView("track");
    },
  });

  const { data: trackedTicket, isLoading: trackLoading, refetch: refetchTracked } = useQuery<PortalTicket>({
    queryKey: ["portal-ticket", activeToken],
    queryFn: async () => {
      const res = await fetch(`${BASE_URL}/api/tickets/portal/${tenantSlug}/${activeToken}`);
      if (!res.ok) throw new Error("Ticket not found");
      return res.json();
    },
    enabled: activeToken.length > 10,
    retry: false,
  });

  return (
    <div className="op-min-h-screen" style={{ background: "var(--op-bg)", fontFamily: "system-ui, -apple-system, sans-serif" }}>
      {/* Header */}
      <div style={{ background: "linear-gradient(135deg, var(--op-accent) 0%, var(--op-info) 100%)", color: "#fff", padding: "2rem 1.5rem", textAlign: "center" }}>
        <h1 className="op-text-2xl op-font-bold op-m-0">{t("customerPortal.title", "Support Portal")}</h1>
        <p className="op-mt-xs op-opacity-85">{t("customerPortal.subtitle", "How can we help you today?")}</p>
      </div>

      {/* Nav */}
      <div className="op-bg-white op-border-b" style={{ borderColor: "var(--op-border)" }}>
        <div className="op-inline op-inline--justify-center">
          {(["home","submit","track"] as const).map(v => (
            <button key={v} onClick={() => setView(v)} className="op-btn op-btn--ghost op-btn--sm" style={{
              borderBottom: `2px solid ${view === v ? "var(--op-info)" : "transparent"}`,
              fontWeight: view === v ? 600 : 400,
              color: view === v ? "var(--op-info)" : "var(--op-muted)",
            }}>
              {v === "home" ? t("customerPortal.home", "Home") : v === "submit" ? t("customerPortal.newRequest", "New Request") : t("customerPortal.trackTicket", "Track Ticket")}
            </button>
          ))}
        </div>
      </div>

      <div className="op-max-w-2xl op-mx-auto op-px-md op-py-lg">
        {/* Home */}
        {view === "home" && (
          <div>
            <div className="op-grid op-grid--2 op-gap-md mb-xl">
              <div className="op-card op-card--pad-lg op-card--hover op-text-center op-cursor-pointer op-border-2" style={{ borderColor: "transparent", transition: "border-color 0.15s" }}
                onClick={() => setView("submit")}
                onMouseEnter={e => (e.currentTarget.style.borderColor = "var(--op-info)")}
                onMouseLeave={e => (e.currentTarget.style.borderColor = "transparent")}>
                <div className="op-inline op-inline--justify-center mb-sm">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6z" fill="var(--op-accent-lt)" stroke="var(--op-accent)" strokeWidth="1.5"/>
                    <path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" stroke="var(--op-accent)" strokeWidth="1.5" strokeLinecap="round"/>
                  </svg>
                </div>
                <div className="op-font-semibold mb-xs">{t("customerPortal.submitRequest", "Submit a Request")}</div>
                <div className="op-text-xs op-text-muted">{t("customerPortal.submitRequestDesc", "Open a new support ticket and we will get back to you")}</div>
              </div>
              <div className="op-card op-card--pad-lg op-card--hover op-text-center op-cursor-pointer op-border-2" style={{ borderColor: "transparent", transition: "border-color 0.15s" }}
                onClick={() => setView("track")}
                onMouseEnter={e => (e.currentTarget.style.borderColor = "var(--op-info)")}
                onMouseLeave={e => (e.currentTarget.style.borderColor = "transparent")}>
                <div className="op-inline op-inline--justify-center mb-sm">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" fill="var(--op-accent)"/>
                  </svg>
                </div>
                <div className="op-font-semibold mb-xs">{t("customerPortal.trackMyTicket", "Track My Ticket")}</div>
                <div className="op-text-xs op-text-muted">{t("customerPortal.trackMyTicketDesc", "Check the status of an existing request using your ticket token")}</div>
              </div>
            </div>
            <div className="op-card op-card--pad-lg">
              <h3 className="op-text-sm op-font-semibold mb-sm">{t("customerPortal.needHelp", "Need Help?")}</h3>
              <p className="op-m-0 op-text-sm op-text-muted op-leading-relaxed">
                {t("customerPortal.needHelpDesc", "Browse our knowledge base for answers or submit a ticket and our team will assist you.")}
              </p>
            </div>
          </div>
        )}

        {/* Submit */}
        {view === "submit" && (
          <div className="op-card op-card--pad-lg">
            {submittedInfo ? (
              <div className="op-text-center op-py-lg">
                <div className="op-inline op-inline--justify-center mb-md">
                  <svg width="48" height="48" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle cx="12" cy="12" r="10" fill="var(--op-success-bg)"/>
                    <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" fill="var(--op-success)"/>
                  </svg>
                </div>
                <h2 className="op-font-semibold mb-sm">{t("customerPortal.requestSubmitted", "Request Submitted")}</h2>
                <p className="op-text-muted mb-md">{t("customerPortal.requestSubmittedDesc", "Your ticket has been created. Save your ticket token to track progress.")}</p>
                <div className="op-p-md mb-md" style={{ background: "var(--op-accent-lt)", border: "1px solid var(--op-success-bg)", borderRadius: 8 }}>
                  <div className="op-text-xs op-font-semibold op-text-success mb-xs">{t("customerPortal.yourTicketToken", "Your Ticket Token")}</div>
                  <div className="op-font-mono op-text-lg op-font-bold op-text-success op-tracking-wide">{submittedInfo.portalToken}</div>
                  <div className="op-text-xs op-text-muted mt-xs">Ticket #{submittedInfo.ticketNumber}</div>
                </div>
                <div className="op-inline op-inline--justify-center op-inline--gap-sm">
                  <button className="op-btn op-btn--primary" onClick={() => { setActiveToken(submittedInfo.portalToken); setView("track"); }}>
                    {t("customerPortal.trackMyTicket", "Track My Ticket")}
                  </button>
                  <button className="op-btn op-btn--secondary" onClick={() => { setSubmittedInfo(null); setForm({ name: "", customerEmail: "", title: "", description: "", priority: "medium", type: "incident" }); }}>
                    {t("customerPortal.submitAnother", "Submit Another")}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <h2 className="op-text-lg op-font-semibold mb-lg">{t("customerPortal.newSupportRequest", "New Support Request")}</h2>
                <div className="op-grid op-grid--2 op-gap-md mb-md">
                  <div>
                    <label className="op-block op-font-medium op-text-sm mb-xs">{t("customerPortal.yourName", "Your Name")}</label>
                    <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder={t("customerPortal.yourNamePlaceholder", "Enter your full name")} />
                  </div>
                  <div>
                    <label className="op-block op-font-medium op-text-sm mb-xs">{t("customerPortal.emailAddress", "Email Address")}</label>
                    <input type="email" className="op-input" value={form.customerEmail} onChange={e => setForm(f => ({ ...f, customerEmail: e.target.value }))} placeholder={t("customerPortal.emailPlaceholder", "your@email.com")} />
                  </div>
                </div>
                <div className="mb-md">
                  <label className="op-block op-font-medium op-text-sm mb-xs">{t("customerPortal.subject", "Subject")}</label>
                  <input className="op-input" value={form.title} onChange={e => handleTitleChange(e.target.value)} placeholder={t("customerPortal.subjectPlaceholder", "Brief description of the issue")} />
                </div>
                {!deflectionDismissed && debouncedSubject.length >= 3 && (
                  <KbDeflection subject={debouncedSubject} onDismiss={() => setDeflectionDismissed(true)} />
                )}
                <div className="mb-md">
                  <label className="op-block op-font-medium op-text-sm mb-xs">{t("customerPortal.description", "Description")}</label>
                  <textarea className="op-input" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder={t("customerPortal.descriptionPlaceholder", "Detailed description of the issue")} rows={5} />
                </div>
                <div className="op-grid op-grid--2 op-gap-md mb-xl">
                  <div>
                    <label className="op-block op-font-medium op-text-sm mb-xs">{t("common.priority", "Priority")}</label>
                    <select className="op-input" value={form.priority} onChange={e => setForm(f => ({ ...f, priority: e.target.value }))}>
                      <option value="low">{t("customerPortal.priorityLow", "Low")}</option>
                      <option value="medium">{t("customerPortal.priorityMedium", "Medium")}</option>
                      <option value="high">{t("customerPortal.priorityHigh", "High")}</option>
                      <option value="critical">{t("customerPortal.priorityCritical", "Critical")}</option>
                    </select>
                  </div>
                  <div>
                    <label className="op-block op-font-medium op-text-sm mb-xs">{t("customerPortal.requestType", "Request Type")}</label>
                    <select className="op-input" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
                      <option value="incident">{t("customerPortal.typeIncident", "Incident")}</option>
                      <option value="request">{t("customerPortal.typeRequest", "Request")}</option>
                      <option value="question">{t("customerPortal.typeQuestion", "Question")}</option>
                      <option value="problem">{t("customerPortal.typeProblem", "Problem")}</option>
                    </select>
                  </div>
                </div>
                {submitMutation.isError && (
                  <p className="op-text-sm op-text-danger mb-md">{t("customerPortal.submitFailed", "Failed to submit your request. Please try again.")}</p>
                )}
                <button
                  className="op-btn op-btn--primary op-w-full op-py-md"
                  onClick={() => submitMutation.mutate(form)}
                  disabled={!form.customerEmail || !form.title || !form.description || submitMutation.isPending}
                >
                  {submitMutation.isPending ? t("customerPortal.submitting", "Submitting...") : t("customerPortal.submitBtn", "Submit Request")}
                </button>
              </>
            )}
          </div>
        )}

        {/* Track */}
        {view === "track" && !selectedTicket && (
          <div>
            <div className="op-card op-card--pad-lg mb-md">
              <h2 className="op-text-lg op-font-semibold mb-md">{t("customerPortal.trackYourTicket", "Track Your Ticket")}</h2>
              <div className="op-inline op-inline--gap-sm">
                <input
                  className="op-input op-flex-1"
                  value={trackToken} onChange={e => setTrackToken(e.target.value)}
                  placeholder={t("customerPortal.enterToken", "Enter your ticket token")}
                  onKeyDown={e => e.key === "Enter" && trackToken.length > 10 && setActiveToken(trackToken)}
                />
                <button
                  className="op-btn op-btn--primary"
                  onClick={() => setActiveToken(trackToken)} disabled={trackToken.length < 10}>
                  {t("actions.search", "Search")}
                </button>
              </div>
            </div>

            {trackLoading && <div className="op-text-center op-py-xl op-text-muted">{t("actions.loading", "Loading...")}</div>}

            {trackedTicket && (
              <TicketCard ticket={trackedTicket} onClick={() => setSelectedTicket(trackedTicket)} />
            )}

            {!trackLoading && !trackedTicket && activeToken.length > 10 && (
              <p className="op-text-center op-text-sm op-text-danger">{t("errors.notFound", "Ticket not found")}</p>
            )}
          </div>
        )}

        {/* Ticket Detail */}
        {view === "track" && selectedTicket && (
          <TicketDetailView
            ticket={selectedTicket}
            onBack={() => setSelectedTicket(null)}
            tenantSlug={tenantSlug ?? ""}
            refetch={() => refetchTracked().then(r => { if (r.data) setSelectedTicket(r.data); })}
          />
        )}
      </div>
    </div>
  );
}