import React, { useEffect, useState, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { format, formatDistanceToNow } from "date-fns";
import {
  X, Building2, Mail, Phone, Globe, Calendar, DollarSign,
  User, Briefcase, MapPin, TrendingUp, ExternalLink, Activity,
  Phone as PhoneIcon, Send, CalendarPlus, StickyNote, CheckSquare,
  MessageSquare, Paperclip, Edit2, Sparkles,
  Linkedin, Twitter, Copy, Star, ArrowRightLeft, Check,
} from "lucide-react";
import { toast } from "sonner";
import {
  useLead, useLeadActivities, useLeadScoreHistory, useLeadFiles,
  useUpdateLead, useEntityComments, useAddComment, useCreateLeadActivity,
} from "../hooks";

interface LeadSidePanelProps {
  leadId: string | null;
  onClose: () => void;
}

type TabKey = "overview" | "activity" | "notes" | "emails" | "tasks" | "files";

const STATUS_COLORS: Record<string, { bg: string; fg: string }> = {
  new:         { bg: "var(--op-info-bg)",     fg: "var(--op-badge-blue)" },
  contacted:   { bg: "var(--op-warning-bg)",  fg: "var(--op-badge-amber)" },
  qualified:   { bg: "var(--op-success-bg)",  fg: "var(--op-badge-green)" },
  unqualified: { bg: "var(--op-danger-bg)",   fg: "var(--op-badge-red)" },
  converted:   { bg: "var(--op-purple-bg)",   fg: "var(--op-badge-purple)" },
};

// ── Helpers ─────────────────────────────────────────────────────────────────
function getDomain(input?: string): string | null {
  if (!input) return null;
  try {
    const url = input.startsWith("http") ? input : `https://${input}`;
    const host = new URL(url).hostname.replace(/^www\./, "");
    return host || null;
  } catch { return null; }
}

function CompanyLogo({ website, company, size = 44 }: { website?: string; company: string; size?: number }) {
  const domain = getDomain(website) ?? (company.includes(".") ? getDomain(company) : null);
  const [errored, setErrored] = useState(false);
  if (domain && !errored) {
    return (
      <img
        src={`https://logo.clearbit.com/${domain}`}
        alt={company}
        onError={() => setErrored(true)}
        className="op-company-logo"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div className="op-company-logo-fallback" style={{ width: size, height: size }}>
      {company.slice(0, 2).toUpperCase()}
    </div>
  );
}

function ScoreRing({ score, size = 44 }: { score: number; size?: number }) {
  const clamped = Math.max(0, Math.min(100, score));
  const color = clamped >= 70 ? "var(--op-badge-green)"
    : clamped >= 40 ? "var(--op-badge-amber)"
    : "var(--op-badge-red)";
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  const dash = c * (clamped / 100);
  return (
    <div className="op-score-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="var(--op-border-light)" strokeWidth="3.5" />
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth="3.5"
          strokeDasharray={`${dash} ${c}`} strokeLinecap="round" transform={`rotate(-90 ${size/2} ${size/2})`} />
      </svg>
      <div className="op-score-ring__value">{clamped}</div>
    </div>
  );
}

function QuickAction({ icon: Icon, label, onClick, color = "var(--op-accent)" }: {
  icon: React.ComponentType<{ size?: number }>; label: string; onClick: () => void; color?: string;
}) {
  return (
    <button
      onClick={onClick}
      title={label}
      className="op-quick-action"
      style={{ "--op-quick-action-color": color } as React.CSSProperties}
    >
      <span><Icon size={16} /></span>
      <span>{label}</span>
    </button>
  );
}

function InlineField({
  icon: Icon, label, value, link, editable, onSave,
}: {
  icon: React.ComponentType<{ size?: number }>;
  label: string;
  value?: React.ReactNode;
  link?: string;
  editable?: { type: "text" | "email" | "tel" | "url"; initial: string };
  onSave?: (next: string) => void;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(editable?.initial ?? "");
  const committed = useRef(false);
  const isEmpty = value === undefined || value === null || value === "" || value === "—";
  const showValue = !isEmpty;
  const copyable = link?.startsWith("mailto:") || link?.startsWith("tel:");

  return (
    <div
      className="op-inline-field"
      onMouseEnter={(e) => { e.currentTarget.style.background = "var(--op-bg)"; }}
      onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
    >
      <div className="op-inline-field__icon">
        <Icon size={14} />
      </div>
      <div className="op-inline-field__content">
        <div className="op-inline-field__label">{label}</div>
        {editing && editable ? (
          <div className="op-inline-field__edit">
            <input
              autoFocus
              type={editable.type}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
               onKeyDown={(e) => {
                 if (e.key === "Enter") { committed.current = true; onSave?.(draft); setEditing(false); }
                 if (e.key === "Escape") { committed.current = true; setEditing(false); }
               }}
               onBlur={() => { if (!committed.current) onSave?.(draft); setEditing(false); }}
              className="op-input op-input--inline"
            />
            <span className="op-inline-field__actions">
              <button
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { committed.current = true; onSave?.(draft); setEditing(false); }}
                title={t("common.save", "Save")}
                className="op-btn-edit"
                aria-label={t("common.save", "Save")}
              >
                <Check size={12} />
              </button>
              <button
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { committed.current = true; setEditing(false); }}
                title={t("common.cancel", "Cancel")}
                className="op-btn-edit"
                aria-label={t("common.cancel", "Cancel")}
              >
                <X size={12} />
              </button>
            </span>
          </div>
        ) : (
          <div className="op-inline-field__value">
            {showValue ? (
              <>
                {link ? <a href={link} className="op-link">{value}</a> : value}
                {copyable && (
                  <button
                    onClick={() => { navigator.clipboard.writeText(String(editable?.initial ?? value)); toast.success(t("common.copied", "Copied")); }}
                    title={t("common.copy", "Copy")}
                    className="op-btn-copy"
                  >
                    <Copy size={11} />
                  </button>
                )}
              </>
            ) : (
              <span className="op-inline-field__empty">—</span>
            )}
            {editable && onSave && (
              <button
                onClick={() => { committed.current = false; setDraft(editable.initial); setEditing(true); }}
                title={t("common.edit", "Edit")}
                className="op-btn-edit"
              >
                <Edit2 size={11} />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="op-section-card__title">
      <span>{children}</span>
      {action}
    </div>
  );
}

function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return null;
  const w = 460, h = 48, pad = 4;
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const range = max - min || 1;
  const step = (w - pad * 2) / (points.length - 1);
  const d = points.map((p, i) => {
    const x = pad + i * step;
    const y = pad + (h - pad * 2) * (1 - (p - min) / range);
    return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="op-sparkline">
      <path d={d} fill="none" stroke="var(--op-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ── Main Component ──────────────────────────────────────────────────────────
export function LeadSidePanel({ leadId, onClose }: LeadSidePanelProps) {
  const { t } = useTranslation();
  const open = Boolean(leadId);
  const [tab, setTab] = useState<TabKey>("overview");
  const { data: lead, isLoading } = useLead(leadId ?? "");
  const { data: activities } = useLeadActivities(leadId ?? "");
  const { data: scoreHistory } = useLeadScoreHistory(leadId ?? "");
  const { data: files } = useLeadFiles(leadId ?? "");
  const { data: comments } = useEntityComments("lead", leadId ?? "");
  const addComment = useAddComment("lead", leadId ?? "");
  const createActivity = useCreateLeadActivity(leadId ?? "");
  const updateLead = useUpdateLead();
  const [noteDraft, setNoteDraft] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => { setTab("overview"); /* eslint-disable-line react-hooks/set-state-in-effect */ }, [leadId]);

  const l = (lead ?? {}) as Record<string, unknown>;
  const status = String(l.status ?? "new");
  const sc = STATUS_COLORS[status] ?? STATUS_COLORS.new!;
  const companyName = String(l.companyName ?? l.company ?? "Lead");
  const contactName = String(l.contactName ?? "");
  const score = Number(l.leadScore ?? l.score ?? 0);
  const website = (l.website as string) ?? "";
  const domain = getDomain(website);
  const email = (l.contactEmail as string) ?? (l.email as string) ?? "";
  const phone = (l.contactPhone as string) ?? (l.phone as string) ?? "";

  const activityList = useMemo(() => {
    const raw = Array.isArray(activities) ? activities : (activities as { items?: unknown[]; data?: unknown[] } | undefined)?.items ?? (activities as { data?: unknown[] } | undefined)?.data ?? [];
    return raw as Record<string, unknown>[];
  }, [activities]);

  const filesList = useMemo(() => {
    const raw = Array.isArray(files) ? files : (files as { items?: unknown[]; data?: unknown[] } | undefined)?.items ?? (files as { data?: unknown[] } | undefined)?.data ?? [];
    return raw as Record<string, unknown>[];
  }, [files]);

  const commentsList = useMemo(() => {
    const raw = Array.isArray(comments) ? comments : (comments as { items?: unknown[]; data?: unknown[] } | undefined)?.items ?? (comments as { data?: unknown[] } | undefined)?.data ?? [];
    return raw as Record<string, unknown>[];
  }, [comments]);

  if (!open) return null;

  // Quick action handlers
  const logActivity = (type: string, description: string) => {
    if (!leadId) return;
    createActivity.mutate({ type, description });
  };
  const onCall = () => {
    if (!phone) { toast.error(t("leads.noPhoneNumber", "No phone number")); return; }
    logActivity("call", t("leads.callInitiated", "Call initiated for {{name}}", { name: contactName || companyName }));
    window.location.href = `tel:${phone}`;
  };
  const onEmail = () => {
    if (!email) { toast.error(t("leads.noEmail", "No email")); return; }
    logActivity("email", t("leads.emailInitiated", "Email initiated to {{email}}", { email }));
    window.location.href = `mailto:${email}`;
  };
  const onMeeting = () => {
    logActivity("meeting", t("leads.meetingFollowup", "Meeting follow-up requested for {{name}}", { name: companyName }));
    setTab("activity");
    toast.success(t("leads.meetingLogged", "Meeting activity logged"));
  };
  const onNote = () => { setTab("notes"); setTimeout(() => document.getElementById("lead-note-input")?.focus(), 50); };
  const onTask = () => {
    logActivity("task", t("leads.taskCreated", "Follow-up task created for {{name}}", { name: companyName }));
    setTab("tasks");
    toast.success(t("leads.taskLogged", "Task logged"));
  };

  const submitNote = () => {
    if (!noteDraft.trim() || !leadId) return;
    addComment.mutate(noteDraft.trim(), {
      onSuccess: () => { setNoteDraft(""); toast.success(t("leads.noteAdded", "Note added")); },
    });
  };

  const saveField = (field: string) => (value: string) => {
    if (!leadId) return;
    updateLead.mutate({ id: leadId, [field]: value } as never, {
      onSuccess: () => toast.success(t("common.saved", "Saved")),
      onError: () => toast.error(t("common.failedToSave", "Failed to save")),
    });
  };

  const tabs: { key: TabKey; label: string; icon: React.ComponentType<{ size?: number }>; badge?: number }[] = [
    { key: "overview", label: t("common.overview", "Overview"), icon: User },
    { key: "activity", label: t("common.activity", "Activity"), icon: Activity, badge: activityList.length || undefined },
    { key: "notes", label: t("common.notes", "Notes"), icon: StickyNote, badge: commentsList.length || undefined },
    { key: "emails", label: t("common.emails", "Emails"), icon: Mail },
    { key: "tasks", label: t("common.tasks", "Tasks"), icon: CheckSquare },
    { key: "files", label: t("common.files", "Files"), icon: Paperclip, badge: filesList.length || undefined },
  ];

  return (
    <>
      <div
        onClick={onClose}
        className="op-backdrop"
      />
      <aside
        role="dialog"
        aria-label={t("leads.leadDetails", "Lead details")}
        className="op-side-panel"
      >
        {/* ── Header ───────────────────────────────────────────────────── */}
        <div className="op-side-panel__header">
          <div className="op-flex-between op-mb-3">
            <div className="op-flex-gap-3 op-flex-1 op-min-w-0">
              <CompanyLogo website={website} company={companyName} size={48} />
              <div className="op-flex-1 op-min-w-0">
                <div className="op-flex-gap-2">
                  <div className="op-text-truncate op-font-bold" style={{ fontSize: 16 }}>{companyName}</div>
                  <span className="op-badge" style={{ background: sc.bg, color: sc.fg }}>{status}</span>
                </div>
                <div className="op-flex-gap-2 op-mt-1" style={{ fontSize: 13, color: "var(--op-muted)" }}>
                  {contactName && <span>{contactName}</span>}
                  {domain && (
                    <>
                      {contactName && <span style={{ opacity: 0.4 }}>•</span>}
                      <a href={`https://${domain}`} target="_blank" rel="noreferrer" className="op-flex-gap-1" style={{ color: "var(--op-muted)", textDecoration: "none" }}>
                        <Globe size={11} /> {domain}
                      </a>
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="op-flex-gap-1">
              <ScoreRing score={score} size={40} />
              {leadId && (
                <Link to={`/leads/list/${leadId}/overview`} onClick={onClose}
                  title={t("leads.openFullRecord", "Open full record")}
                  className="op-btn--icon op-btn--ghost"
                >
                  <ExternalLink size={15} />
                </Link>
              )}
              <button onClick={onClose} aria-label={t("common.close", "Close")} className="op-btn--icon op-btn--ghost">
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Quick actions */}
          <div className="op-flex-gap-2">
            <QuickAction icon={PhoneIcon} label={t("leads.call", "Call")} onClick={onCall} color="var(--op-badge-green)" />
            <QuickAction icon={Send} label={t("leads.email", "Email")} onClick={onEmail} color="var(--op-accent)" />
            <QuickAction icon={CalendarPlus} label={t("leads.meet", "Meet")} onClick={onMeeting} color="var(--op-badge-purple)" />
            <QuickAction icon={StickyNote} label={t("leads.note", "Note")} onClick={onNote} color="var(--op-badge-amber)" />
            <QuickAction icon={CheckSquare} label={t("leads.task", "Task")} onClick={onTask} color="var(--op-badge-blue)" />
          </div>
        </div>

        {/* ── Tabs ─────────────────────────────────────────────────────── */}
        <div className="op-side-panel__tabs" role="tablist">
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                role="tab"
                aria-selected={active}
                className="op-tab"
                style={{ borderBottomColor: active ? "var(--op-accent)" : "transparent" }}
              >
                <t.icon size={13} />
                {t.label}
                {t.badge !== undefined && (
                  <span className="op-tab__badge" style={{
                    background: active ? "var(--op-accent-lt)" : "var(--op-bg)",
                    color: active ? "var(--op-accent)" : "var(--op-muted)",
                  }}>{t.badge}</span>
                )}
              </button>
            );
          })}
        </div>

        {/* ── Body ─────────────────────────────────────────────────────── */}
        <div className="op-side-panel__body">
          {isLoading ? (
            <div className="op-skeleton-stack">
              {[...Array(8)].map((_, i) => (
                <div key={i} className="op-skeleton-bar op-skeleton-bar--h4" />
              ))}
            </div>
          ) : tab === "overview" ? (
            <>
              {/* Estimated value card */}
              {Boolean(l.estimatedValue) && (
                <div className="op-value-card" style={{ marginBottom: 14 }}>
                  <div className="op-flex-gap-3">
                    <div className="op-value-card__icon">
                      <DollarSign size={18} />
                    </div>
                    <div>
                      <div className="op-value-card__label">{t("leads.estimatedValue", "Estimated value")}</div>
                      <div className="op-value-card__value">${Number(l.estimatedValue).toLocaleString()}</div>
                    </div>
                  </div>
                  {Boolean(l.expectedCloseDate) && (
                    <div className="op-value-card__meta">
                      <div className="op-value-card__meta-label">{t("leads.expectedClose", "Expected close")}</div>
                      <div className="op-value-card__meta-value">{format(new Date(String(l.expectedCloseDate)), "MMM d, yyyy")}</div>
                    </div>
                  )}
                </div>
              )}

              {/* Lead source card */}
              <div className="grid-2" style={{ marginBottom: 14 }}>
                <div className="op-info-card">
                  <div className="op-info-card__label">{t("common.source", "Source")}</div>
                  <div className="op-info-card__value" style={{ textTransform: "capitalize" }}>{String(l.source ?? t("leads.direct", "Direct"))}</div>
                  {Boolean(l.campaignName) && (
                    <div className="op-info-card__meta">via {String(l.campaignName)}</div>
                  )}
                </div>
                <div className="op-info-card">
                  <div className="op-info-card__label">{t("common.owner", "Owner")}</div>
                  <div className="op-info-card__value">{String(l.ownerName ?? l.assignedToName ?? t("common.unassigned", "Unassigned"))}</div>
                  {Boolean(l.assignedAt ?? l.createdAt) && (
                    <div className="op-info-card__meta">{formatDistanceToNow(new Date(String(l.assignedAt ?? l.createdAt)), { addSuffix: true })}</div>
                  )}
                </div>
              </div>

              {/* Contact */}
              <SectionTitle>{t("common.contact", "Contact")}</SectionTitle>
              <InlineField icon={User} label={t("common.name", "Name")} value={contactName || "—"}
                editable={{ type: "text", initial: contactName }} onSave={saveField("contactName")} />
              <InlineField icon={Briefcase} label={t("common.title", "Title")} value={l.jobTitle as string}
                editable={{ type: "text", initial: String(l.jobTitle ?? "") }} onSave={saveField("jobTitle")} />
              <InlineField icon={Mail} label={t("common.email", "Email")} value={email}
                link={email ? `mailto:${email}` : undefined}
                editable={{ type: "email", initial: email }} onSave={saveField("contactEmail")} />
              <InlineField icon={Phone} label={t("common.phone", "Phone")} value={phone}
                link={phone ? `tel:${phone}` : undefined}
                editable={{ type: "tel", initial: phone }} onSave={saveField("contactPhone")} />
              {Boolean(l.linkedinUrl) && (
                <InlineField icon={Linkedin} label={t("common.linkedin", "LinkedIn")} value={String(l.linkedinUrl)} link={String(l.linkedinUrl)} />
              )}
              {Boolean(l.twitterUrl) && (
                <InlineField icon={Twitter} label={t("common.twitter", "Twitter")} value={String(l.twitterUrl)} link={String(l.twitterUrl)} />
              )}

              {/* Company */}
              <SectionTitle>{t("common.company", "Company")}</SectionTitle>
              <InlineField icon={Building2} label={t("common.companyName", "Company")} value={companyName}
                editable={{ type: "text", initial: companyName }} onSave={saveField("companyName")} />
              <InlineField icon={Globe} label={t("common.website", "Website")} value={website}
                link={website ? (website.startsWith("http") ? website : `https://${website}`) : undefined}
                editable={{ type: "url", initial: website }} onSave={saveField("website")} />
              <InlineField icon={TrendingUp} label={t("common.industry", "Industry")} value={l.industry as string}
                editable={{ type: "text", initial: String(l.industry ?? "") }} onSave={saveField("industry")} />
              <InlineField icon={MapPin} label={t("common.location", "Location")}
                value={[l.city, l.country].filter(Boolean).join(", ") || "—"} />
              {Boolean(l.companySize ?? l.employeeCount) && (
                <InlineField icon={User} label={t("common.companySize", "Company size")} value={`${l.companySize ?? l.employeeCount} ${t("common.employees", "employees")}`} />
              )}
              {Boolean(l.annualRevenue) && (
                <InlineField icon={DollarSign} label={t("common.annualRevenue", "Annual revenue")}
                  value={`$${Number(l.annualRevenue).toLocaleString()}`} />
              )}

              {/* Lead info */}
              <SectionTitle>{t("leads.leadInfo", "Lead info")}</SectionTitle>
              <InlineField icon={Calendar} label={t("common.created", "Created")}
                value={l.createdAt ? format(new Date(String(l.createdAt)), "PPP") : "—"} />
              <InlineField icon={Calendar} label={t("leads.lastActivity", "Last activity")}
                value={l.lastActivityAt ? format(new Date(String(l.lastActivityAt)), "PPP") : "—"} />
              <InlineField icon={ArrowRightLeft} label={t("common.stage", "Stage")} value={String(l.stage ?? status)} />
              {Boolean(l.priority) && (
                <InlineField icon={Star} label={t("common.priority", "Priority")} value={String(l.priority)} />
              )}

              {/* Score trend */}
              {Array.isArray(scoreHistory) && scoreHistory.length > 1 && (
                <>
                  <SectionTitle action={<Sparkles size={11} style={{ color: "var(--op-accent)" }} />}>{t("leads.scoreTrend", "Score trend")}</SectionTitle>
                  <Sparkline points={(scoreHistory as Array<Record<string, unknown>>).map(p => Number(p.score ?? 0))} />
                </>
              )}
            </>
          ) : tab === "activity" ? (
            <div>
              {activityList.length === 0 ? (
                <EmptyState icon={Activity} title={t("leads.noActivityYet", "No activity yet")}
                  hint={t("leads.noActivityHint", "Calls, emails, and meetings will appear here.")} />
              ) : (
                <div className="op-activity-timeline">
                  {activityList.map((a, i) => {
                    const type = String(a.type ?? "activity").toLowerCase();
                    const color = type.includes("call") ? "var(--op-badge-green)"
                      : type.includes("email") ? "var(--op-accent)"
                      : type.includes("meeting") ? "var(--op-badge-purple)"
                      : "var(--op-muted)";
                    return (
                      <div key={i} className="op-activity-item">
                        <div className="op-activity-item__dot" style={{ background: "var(--op-surface)", borderColor: color }} />
                        <div className="op-activity-item__content">
                          <div className="op-activity-item__title">{String(a.title ?? a.subject ?? a.type ?? t("common.activity", "Activity"))}</div>
                          {Boolean(a.description ?? a.notes) && (
                            <div className="op-activity-item__desc">{String(a.description ?? a.notes)}</div>
                          )}
                          <div className="op-activity-item__meta">
                            <span style={{ textTransform: "capitalize" }}>{type}</span>
                            {Boolean(a.createdAt) && <><span style={{ opacity: 0.4 }}>•</span><span>{formatDistanceToNow(new Date(String(a.createdAt)), { addSuffix: true })}</span></>}
                            {Boolean(a.userName) && <><span style={{ opacity: 0.4 }}>•</span><span>{String(a.userName)}</span></>}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : tab === "notes" ? (
            <div>
              <div className="op-mb-3">
                <textarea
                  id="lead-note-input"
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder={t("leads.notePlaceholder", "Add a note… (Cmd+Enter to save)")}
                  onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") submitNote(); }}
                  rows={3}
                  className="op-textarea"
                />
                <div className="op-flex-between op-mt-2" style={{ justifyContent: "flex-end" }}>
                  <button
                    onClick={submitNote}
                    disabled={!noteDraft.trim() || addComment.isPending}
                    className="op-btn op-btn--primary op-btn--sm"
                  >
                    {addComment.isPending ? t("common.saving", "Saving…") : t("leads.addNote", "Add note")}
                  </button>
                </div>
              </div>
              {commentsList.length === 0 ? (
                <EmptyState icon={MessageSquare} title={t("leads.noNotesYet", "No notes yet")} hint={t("leads.noNotesHint", "Capture insights and context here.")} />
              ) : (
                <div className="op-comments-list">
                  {commentsList.map((c, i) => (
                    <div key={i} className="op-comment-card">
                      <div className="op-flex-between op-mb-1">
                        <span className="op-font-semibold" style={{ fontSize: 12 }}>{String(c.authorName ?? c.userName ?? t("common.you", "You"))}</span>
                        <span style={{ fontSize: 11, color: "var(--op-muted)" }}>
                          {c.createdAt ? formatDistanceToNow(new Date(String(c.createdAt)), { addSuffix: true }) : ""}
                        </span>
                      </div>
                      <div style={{ fontSize: 13, whiteSpace: "pre-wrap" }}>{String(c.content ?? c.text ?? "")}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : tab === "emails" ? (
            <EmptyState icon={Mail} title={t("leads.emailIntegration", "Email integration")}
              hint={t("leads.emailIntegrationHint", "Connect Gmail or Outlook in Settings → Integrations to sync conversations.")} />
          ) : tab === "tasks" ? (
            <EmptyState icon={CheckSquare} title={t("leads.noOpenTasks", "No open tasks")}
              hint={t("leads.noOpenTasksHint", "Create tasks to follow up on this lead.")} />
          ) : (
            <div>
              {filesList.length === 0 ? (
                <EmptyState icon={Paperclip} title={t("common.noFilesAttached", "No files attached")} hint={t("leads.noFilesHint", "Drop a file or click upload to add.")} />
              ) : (
                <div className="op-files-list">
                  {filesList.map((f, i) => (
                    <div key={i} className="op-file-card">
                      <Paperclip size={14} style={{ color: "var(--op-muted)" }} />
                      <div className="op-flex-1 op-min-w-0">
                        <div className="op-text-truncate op-font-medium" style={{ fontSize: 13 }}>{String(f.fileName ?? f.name ?? t("common.file", "File"))}</div>
                        <div style={{ fontSize: 11, color: "var(--op-muted)" }}>
                          {f.createdAt ? formatDistanceToNow(new Date(String(f.createdAt)), { addSuffix: true }) : ""}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Footer ───────────────────────────────────────────────────── */}
        <div className="op-side-panel__footer">
          <div style={{ fontSize: 11, color: "var(--op-muted)" }}>
            {Boolean(l.createdAt) && <>{t("common.created", "Created")} {formatDistanceToNow(new Date(String(l.createdAt)), { addSuffix: true })}</>}
          </div>
          <div className="op-flex-gap-2">
            <button onClick={onClose} className="op-btn op-btn--ghost op-btn--sm">{t("common.close", "Close")}</button>
            {leadId && (
              <Link to={`/leads/list/${leadId}/overview`} onClick={onClose} className="op-btn op-btn--primary op-btn--sm">
                {t("leads.openFullRecord", "Open full record")}
              </Link>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}

function EmptyState({ icon: Icon, title, hint }: {
  icon: React.ComponentType<{ size?: number }>; title: string; hint: string;
}) {
  return (
    <div className="op-empty-state">
      <div className="op-empty-state__icon">
        <Icon size={20} />
      </div>
      <div className="op-empty-state__title">{title}</div>
      <div className="op-empty-state__hint">{hint}</div>
    </div>
  );
}
