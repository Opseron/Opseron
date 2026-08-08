import React, { useState, useEffect } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { format, formatDistanceToNow } from "date-fns";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Phone, Mail, Globe, Archive,
  RotateCcw, Sparkles, ArrowRight, PhoneCall,
} from "lucide-react";
import { useLead, useUpdateLead, useLeadScoreHistory, useLeadActivities, useLeadFiles, useArchiveLead, useRestoreLead, useEnrollLeadNurturing } from "../../hooks";
import { LeadScoreBadge } from "../../components/LeadScoreBadge";
import { LeadConversionDialog } from "../../components/LeadConversionDialog";
import LeadActivityFeed from "../../components/LeadActivityFeed";
import { TagInput } from "@shared/ui-kit";
import { customFetch } from "@workspace/api-client-react";

const STATUS_FLOW = ["new", "contacted", "qualified"];

const PIPELINE_STAGES = ["new", "contacted", "qualified", "converted"];

const LEAD_STATUSES = ["new", "contacted", "qualified", "unqualified", "converted", "draft", "nurturing", "archived"];

const LEAD_SOURCES = ["website", "referral", "partner", "event", "cold_call", "email", "social", "other"];

const STATUS_COLORS: Record<string, string> = {
  new: "var(--op-info)",
  contacted: "var(--op-warning)",
  qualified: "var(--op-success)",
  unqualified: "var(--op-danger)",
  converted: "var(--op-info)",
  draft: "var(--op-gray-400)",
  nurturing: "var(--op-warning)",
  archived: "var(--op-gray-400)",
};

function parseTags(leadRec: Record<string, unknown> | undefined): string[] {
  const raw = leadRec?.tags;
  if (Array.isArray(raw)) return raw.map(v => String(v)).filter(Boolean);
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(v => String(v)).filter(Boolean);
    } catch { /* not JSON — treat as single tag */ }
    return raw ? [raw] : [];
  }
  return [];
}

function fmtMoney(v: unknown): string {
  if (v == null || v === "") return "—";
  const n = Number(v);
  if (Number.isNaN(n)) return "—";
  return `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

function humanize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");
}

function toHttpUrl(raw: string): string {
  const trimmed = raw.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

interface QualificationResult {
  totalScore: number;
  grade: "A" | "B" | "C" | "D";
  isQualified: boolean;
  scoreBreakdown: Array<{
    category: string;
    score: number;
    maxScore: number;
    factors: Array<{ factor: string; points: number; reason: string }>;
  }>;
  recommendation: string;
  suggestedAction: string;
  reasoning: string;
}

export default function LeadOverview() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const idSafe = id ?? "";

  const { data: lead, isLoading } = useLead(idSafe);
  const updateLead = useUpdateLead();
  const { data: scoreHistoryRaw = [] } = useLeadScoreHistory(idSafe);
  const { data: activitiesRaw = [] } = useLeadActivities(idSafe);
  const { data: filesRaw = [] } = useLeadFiles(idSafe);
  const archiveLead = useArchiveLead();
  const restoreLead = useRestoreLead();
  const enrollNurturing = useEnrollLeadNurturing();
  const qc = useQueryClient();

  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState<Record<string, string>>({});
  const [editTags, setEditTags] = useState<string[]>([]);
  const [showConvertDialog, setShowConvertDialog] = useState(false);

  const { data: users } = useQuery({
    queryKey: ["users", "profiles"],
    queryFn: () => customFetch<Array<Record<string, unknown>>>(`/api/users?limit=500`),
    staleTime: 5 * 60 * 1000,
  });
  const userList = Array.isArray(users) ? users : [];
  const userLabel = (u: Record<string, unknown>) =>
    [String(u.firstName ?? ""), String(u.lastName ?? "")].filter(Boolean).join(" ") || String(u.email ?? u.userId ?? "—");

  const editRequested = searchParams.get("edit") === "1";
  useEffect(() => {
    if (editRequested && !editing && lead) startEdit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editRequested, lead]);

  const closeEditMode = () => {
    setEditing(false);
    if (searchParams.get("edit")) setSearchParams({}, { replace: true });
  };

  const scoreHistory = Array.isArray(scoreHistoryRaw) ? scoreHistoryRaw : [];
  const latestScore = scoreHistory[0] as { score?: number; breakdown?: Array<{ rule: string; points: number }> } | undefined;
  const scoreBreakdown = latestScore?.breakdown ?? [];
  const leadRec = lead as Record<string, unknown> | undefined;
  const leadScore = leadRec?.leadScore as number | undefined;
  const activities = Array.isArray(activitiesRaw) ? activitiesRaw : [];
  const files = Array.isArray(filesRaw) ? filesRaw : [];
  const createdAtMs = leadRec?.createdAt ? new Date(String(leadRec?.createdAt)).getTime() : null;
  const leadAgeDays = createdAtMs ? Math.max(0, Math.floor((Date.now() - createdAtMs) / 86_400_000)) : null;

  const qualifyMutation = useMutation({
    mutationFn: () =>
      customFetch<{ success: boolean; result: QualificationResult }>(`/api/copilot/crm/qualify`, {
        method: "POST",
        body: JSON.stringify({ leadId: idSafe }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["lead-qualification-sidebar", idSafe] });
    },
  });

  const { data: qualification } = useQuery({
    queryKey: ["lead-qualification-sidebar", idSafe],
    queryFn: () => customFetch<{ success: boolean; result: QualificationResult }>(`/api/copilot/crm/qualify`, {
      method: "POST",
      body: JSON.stringify({ leadId: idSafe }),
    }),
    enabled: false,
    staleTime: 5 * 60 * 1000,
  });

  const qualResult = qualification?.result;

  if (isLoading) {
    return (
      <div className="op-flex-center op-h-32">
        <div className="op-spinner op-spinner--md" />
      </div>
    );
  }

  if (!lead) return <div className="op-alert op-alert--danger">Lead not found</div>;

  const status = String((leadRec as Record<string, unknown> | undefined)?.status ?? "new");
  const companyName = String(leadRec?.companyName ?? leadRec?.company ?? "Untitled Lead");
  const contactName = String(leadRec?.contactName ?? "");
  const contactEmail = String(leadRec?.contactEmail ?? leadRec?.email ?? "");
  const contactPhone = String(leadRec?.contactPhone ?? leadRec?.phone ?? "");
  const jobTitle = String(leadRec?.jobTitle ?? "");
  const website = String(leadRec?.website ?? "");
  const ownerName = String(leadRec?.ownerName ?? "");
  const ownerId = String(leadRec?.ownerId ?? "");
  const lastActivityAt = activities.length > 0 ? new Date(String((activities[0] as Record<string, unknown>).createdAt ?? "")) : null;
  const tags = parseTags(leadRec);

  const currentStepIdx = PIPELINE_STAGES.indexOf(status);
  const isTerminal = status === "converted" || status === "unqualified" || status === "archived";

  function startEdit() {
    const lr = (leadRec ?? {}) as Record<string, unknown>;
    setEditForm({
      companyName: String(lr.companyName ?? lr.company ?? ""),
      contactName: String(lr.contactName ?? ""),
      contactEmail: String(lr.contactEmail ?? lr.email ?? ""),
      contactPhone: String(lr.contactPhone ?? lr.phone ?? ""),
      jobTitle: String(lr.jobTitle ?? ""),
      status: String(lr.status ?? "new"),
      ownerId: String(lr.ownerId ?? ""),
      estimatedValue: lr.estimatedValue != null ? String(lr.estimatedValue) : "",
      website: String(lr.website ?? ""),
      industry: String(lr.industry ?? ""),
      source: String(lr.source ?? ""),
      notes: String(lr.notes ?? ""),
    });
    setEditTags(parseTags(lr));
    setEditing(true);
  }

  async function handleSave() {
    const payload: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(editForm)) {
      if (k === "status" || k === "notes" || k === "tags") continue;
      if (v !== "") payload[k] = v;
    }
    payload.status = editForm.status ?? "new";
    payload.tags = editTags;
    await updateLead.mutateAsync({ id: idSafe, ...payload });
    closeEditMode();
  }

  const highlightFields: Array<{ label: string; value: React.ReactNode; minWidth?: string }> = [
    {
      label: "Status",
      value: (
        <>
          <span className="op-dot" style={{ background: STATUS_COLORS[status] ?? "var(--op-gray-400)" }} />
          {humanize(status)}
        </>
      ),
    },
    {
      label: "Owner",
      value: ownerName || ownerId || "—",
    },
    {
      label: "Source",
      value: leadRec?.source ? humanize(String(leadRec?.source)) : "—",
    },
    {
      label: "Est. Value",
      value: fmtMoney(leadRec?.estimatedValue),
    },
    {
      label: "Score",
      value: leadScore != null ? `${leadScore}/100` : "—",
    },
    {
      label: "Created",
      value: leadRec?.createdAt ? format(new Date(String(leadRec?.createdAt)), "MMM d, yyyy") : "—",
    },
  ];

  return (
    <div className="op-grid--2 op-gap-5">
      {/* Main column */}
      <div className="op-flex-col op-gap-4">
        {/* ── Highlight panel ── */}
        <div className="op-highlight">
          <h2 className="op-highlight__name">{companyName}</h2>
          <div className="op-highlight__sub">
            {contactName && <span style={{ fontWeight: 600 }}>{contactName}</span>}
            {jobTitle && <span>{jobTitle}</span>}
            {contactName && jobTitle && <span style={{ color: "var(--op-muted)" }}>·</span>}
            {lastActivityAt && (
              <span style={{ color: "var(--op-muted)" }}>
                Last activity {formatDistanceToNow(lastActivityAt, { addSuffix: true })}
              </span>
            )}
          </div>
          <div className="op-highlight__actions">
            <a className="op-btn op-btn--secondary op-btn--sm" style={{ textDecoration: "none" }}
              href={contactPhone ? `tel:${contactPhone.replace(/[^\d+]/g, "")}` : undefined}
              aria-disabled={!contactPhone}
              onClick={!contactPhone ? (e) => e.preventDefault() : undefined}>
              <PhoneCall size={13} /> Call
            </a>
            <a className="op-btn op-btn--secondary op-btn--sm" style={{ textDecoration: "none" }}
              href={contactEmail ? `mailto:${contactEmail}` : undefined}
              aria-disabled={!contactEmail}
              onClick={!contactEmail ? (e) => e.preventDefault() : undefined}>
              <Mail size={13} /> Email
            </a>
            <a className="op-btn op-btn--secondary op-btn--sm" style={{ textDecoration: "none" }}
              href={website ? toHttpUrl(website) : undefined}
              target="_blank" rel="noreferrer"
              aria-disabled={!website}
              onClick={!website ? (e) => e.preventDefault() : undefined}>
              <Globe size={13} /> Website
            </a>
            {status !== "converted" && (
              <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowConvertDialog(true)}>
                <ArrowRight size={13} /> Convert
              </button>
            )}
            {!["new", "contacted", "qualified", "unqualified", "draft"].includes(status) && (
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => enrollNurturing.mutate(idSafe)}>
                <Sparkles size={13} /> Nurturing
              </button>
            )}
            {status === "archived" ? (
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => restoreLead.mutate(idSafe)}>
                <RotateCcw size={13} /> Restore
              </button>
            ) : (
              <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => archiveLead.mutate(idSafe)}>
                <Archive size={13} /> Archive
              </button>
            )}
          </div>
          <div className="op-highlight__fields">
            {highlightFields.map(f => (
              <div className="op-field" key={f.label} style={f.minWidth ? { minWidth: f.minWidth } : undefined}>
                <span className="op-field__label">{f.label}</span>
                <span className="op-field__value">{f.value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* ── Pipeline path ── */}
        {!isTerminal && currentStepIdx >= 0 && (
          <div className="op-section">
            <h3 className="op-section__title">Pipeline</h3>
            <div className="op-path">
              {PIPELINE_STAGES.map((s, i) => {
                const isCompleted = i < currentStepIdx;
                const isCurrent = i === currentStepIdx;
                const isClickable = i > currentStepIdx && i < PIPELINE_STAGES.length - 1;
                return (
                  <React.Fragment key={s}>
                    <div
                      className={`op-path__step ${isCompleted ? "op-path__step--done" : ""} ${isCurrent ? "op-path__step--current" : ""} ${isClickable ? "op-path__step--clickable" : ""}`}
                      onClick={isClickable ? () => updateLead.mutate({ id: idSafe, status: s }) : undefined}
                      title={isClickable ? `Move to ${humanize(s)}` : undefined}
                    >
                      <div className="op-path__node">
                        {isCompleted ? (
                          <svg width="9" height="9" viewBox="0 0 10 10" fill="none" style={{ display: "block" }}>
                            <path d="M2 5l2 2 4-4" stroke="var(--op-white)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        ) : isCurrent ? (
                          <div className="op-path__node-inner" />
                        ) : null}
                      </div>
                      <span className="op-path__label">{humanize(s)}</span>
                    </div>
                    {i < PIPELINE_STAGES.length - 1 && (
                      <div className={`op-path__line ${i < currentStepIdx ? "op-path__line--done" : ""}`} />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Lead information ── */}
        <div className="op-section">
          <h3 className="op-section__title">
            Lead Information
            {!editing && <button className="op-btn op-btn--ghost op-btn--sm" onClick={startEdit}>Edit</button>}
          </h3>
          {editing ? (
            <div className="op-form-grid--2">
              {[
                { key: "companyName", label: "Company Name" },
                { key: "contactName", label: "Contact Name" },
                { key: "contactEmail", label: "Email", type: "email" },
                { key: "contactPhone", label: "Phone", type: "tel" },
                { key: "jobTitle", label: "Job Title" },
              ].map(f => (
                <div key={f.key} className="op-form-group">
                  <label className="op-form-label">{f.label}</label>
                  <input className="op-input" type={f.type ?? "text"}
                    value={editForm[f.key] ?? ""}
                    onChange={e => setEditForm(p => ({ ...p, [f.key]: e.target.value }))} />
                </div>
              ))}
              <div className="op-form-group">
                <label className="op-form-label">Status</label>
                <select className="op-input" value={editForm.status ?? "new"}
                  onChange={e => setEditForm(p => ({ ...p, status: e.target.value }))}>
                  {LEAD_STATUSES.map(s => (
                    <option key={s} value={s}>{humanize(s)}</option>
                  ))}
                </select>
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Owner</label>
                <select className="op-input" value={editForm.ownerId ?? ""}
                  onChange={e => setEditForm(p => ({ ...p, ownerId: e.target.value }))}>
                  <option value="">— Unchanged —</option>
                  {(() => {
                    const currentOwnerId = editForm.ownerId ?? "";
                    const inList = userList.some(u => String(u.userId ?? "") === currentOwnerId);
                    if (currentOwnerId && !inList) {
                      return (
                        <option key={currentOwnerId} value={currentOwnerId}>
                          {String(leadRec?.ownerName ?? currentOwnerId.slice(0, 8))}
                        </option>
                      );
                    }
                    return null;
                  })()}
                  {userList.map(u => (
                    <option key={String(u.userId ?? u.id)} value={String(u.userId ?? u.id)}>{userLabel(u)}</option>
                  ))}
                </select>
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Source</label>
                <select className="op-input" value={editForm.source ?? ""}
                  onChange={e => setEditForm(p => ({ ...p, source: e.target.value }))}>
                  <option value="">—</option>
                  {LEAD_SOURCES.map(s => (
                    <option key={s} value={s}>{humanize(s)}</option>
                  ))}
                </select>
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Website</label>
                <input className="op-input" type="url"
                  value={editForm.website ?? ""}
                  onChange={e => setEditForm(p => ({ ...p, website: e.target.value }))} />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Industry</label>
                <input className="op-input" type="text"
                  value={editForm.industry ?? ""}
                  onChange={e => setEditForm(p => ({ ...p, industry: e.target.value }))} />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Estimated Value ($)</label>
                <input className="op-input" type="number" min={0}
                  value={editForm.estimatedValue ?? ""}
                  onChange={e => setEditForm(p => ({ ...p, estimatedValue: e.target.value }))} />
              </div>
              <div className="op-form-group" style={{ gridColumn: "1 / -1" }}>
                <label className="op-form-label">Notes</label>
                <textarea className="op-input" rows={3}
                  value={editForm.notes ?? ""}
                  onChange={e => setEditForm(p => ({ ...p, notes: e.target.value }))} />
              </div>
              <div className="op-form-group" style={{ gridColumn: "1 / -1" }}>
                <label className="op-form-label">Tags</label>
                <TagInput value={editTags} onChange={setEditTags} />
              </div>
              <div style={{ gridColumn: "1 / -1", display: "flex", gap: "var(--op-space-3)", justifyContent: "flex-end" }}>
                <button className="op-btn op-btn--ghost" onClick={closeEditMode}>Cancel</button>
                <button className="op-btn op-btn--primary" onClick={handleSave} disabled={updateLead.isPending}>
                  {updateLead.isPending ? "Saving…" : "Save Changes"}
                </button>
              </div>
            </div>
          ) : (
            <div className="op-field-grid">
              {(
                [
                  ["Company", companyName, null],
                  ["Contact Name", contactName, null],
                  ["Job Title", jobTitle, null],
                  ["Email", contactEmail, "mail"],
                  ["Phone", contactPhone, "tel"],
                  ["Website", website, "web"],
                  ["Source", leadRec?.source ? humanize(String(leadRec?.source)) : null, null],
                  ["Estimated Value", fmtMoney(leadRec?.estimatedValue), null],
                  ["Currency", leadRec?.currency ? String(leadRec?.currency) : null, null],
                  ["Lead Score", leadScore != null ? String(leadScore) : null, null],
                  ["Created", leadRec?.createdAt ? format(new Date(String(leadRec?.createdAt)), "PPP") : null, null],
                  ["Last Updated", leadRec?.updatedAt ? format(new Date(String(leadRec?.updatedAt)), "PPP") : null, null],
                ] as Array<[string, unknown, "mail" | "tel" | "web" | null]>
              ).map(([label, value, linkType]) => (
                <div className="op-field" key={String(label)}>
                  <span className="op-field__label">{label}</span>
                  {linkType && value ? (
                    linkType === "mail" ? (
                      <a className="op-field__value op-link" href={`mailto:${String(value)}`}>{String(value)}</a>
                    ) : linkType === "tel" ? (
                      <a className="op-field__value op-link" href={`tel:${String(value).replace(/[^\d+]/g, "")}`}>{String(value)}</a>
                    ) : (
                      <a className="op-field__value op-link" href={toHttpUrl(String(value))} target="_blank" rel="noreferrer">{String(value)}</a>
                    )
                  ) : (
                    <span className={`op-field__value ${!value ? "op-text-tertiary" : ""}`}>
                      {value ? String(value) : "—"}
                    </span>
                  )}
                </div>
              ))}
              {Boolean(leadRec?.notes) && (
                <div className="op-field" style={{ gridColumn: "1 / -1" }}>
                  <span className="op-field__label">Notes</span>
                  <span className="op-field__value" style={{ whiteSpace: "pre-wrap", fontWeight: 400 }}>{String(leadRec?.notes)}</span>
                </div>
              )}
              {tags.length > 0 && (
                <div className="op-field" style={{ gridColumn: "1 / -1" }}>
                  <span className="op-field__label">Tags</span>
                  <span className="op-field__value" style={{ flexWrap: "wrap" }}>
                    {tags.map(tag => (
                      <span key={tag} className="op-badge op-badge--neutral" style={{ fontSize: "0.6875rem", fontWeight: 500 }}>{tag}</span>
                    ))}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Activity log ── */}
        <div className="op-section">
          <h3 className="op-section__title">
            Activity Log
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate(`/leads/list/${idSafe}/activities`)}>
              View all <ArrowRight size={12} />
            </button>
          </h3>
          <LeadActivityFeed leadId={idSafe} showContext={false} limit={6} />
        </div>

        {/* ── Score history ── */}
        {scoreHistory.length > 0 && (
          <div className="op-section">
            <h3 className="op-section__title">Score History</h3>
            <div className="op-flex-col" style={{ gap: "var(--op-space-2)" }}>
              {scoreHistory.slice(0, 8).map((entry: Record<string, unknown>, i: number) => (
                <div key={i} className="op-flex-between op-items-center" style={{ fontSize: "var(--op-text-sm)" }}>
                  <span className="op-text-tertiary">
                    {entry.computedAt ? format(new Date(String(entry.computedAt)), "MMM d, yyyy") : "—"}
                  </span>
                  <LeadScoreBadge score={entry.score as number} size="sm" />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Sidebar */}
      <div className="op-sidebar-col op-flex-col op-gap-4">
        {/* Deal metrics */}
        <div className="op-sidebar-section">
          <h3 className="op-section__title">Deal Metrics</h3>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: "0.75rem", rowGap: "1rem" }}>
            <div>
              <div className="op-stat-label">Est. Value</div>
              <div style={{ marginTop: 2, fontSize: "1.375rem", fontWeight: 700, letterSpacing: "-0.01em", lineHeight: 1.2 }}>
                {fmtMoney(leadRec?.estimatedValue)}
              </div>
            </div>
            <div>
              <div className="op-stat-label">Lead Score</div>
              <div className="op-flex-gap-2 op-items-center" style={{ marginTop: 2 }}>
                <LeadScoreBadge score={leadScore} breakdown={scoreBreakdown} />
                {leadScore == null && <span className="op-text-2xs op-text-tertiary">Not scored</span>}
              </div>
            </div>
            <div>
              <div className="op-stat-label">Age</div>
              <div style={{ marginTop: 2, fontSize: "0.9375rem", fontWeight: 600 }}>
                {leadAgeDays != null ? `${leadAgeDays} day${leadAgeDays === 1 ? "" : "s"}` : "—"}
              </div>
            </div>
            <div>
              <div className="op-stat-label">Last Touch</div>
              <div style={{ marginTop: 2, fontSize: "0.9375rem", fontWeight: 600 }}>
                {lastActivityAt ? formatDistanceToNow(lastActivityAt) : "No activity"}
              </div>
            </div>
            <div>
              <div className="op-stat-label">Activities</div>
              <div style={{ marginTop: 2, fontSize: "0.9375rem", fontWeight: 600 }}>{activities.length}</div>
            </div>
            <div>
              <div className="op-stat-label">Files</div>
              <div style={{ marginTop: 2, fontSize: "0.9375rem", fontWeight: 600 }}>{files.length}</div>
            </div>
          </div>
          {leadScore != null && (
            <div className="op-progress-bar" style={{ marginTop: "0.875rem" }}>
              <div className="op-progress-bar__fill" style={{ width: `${Math.max(0, Math.min(100, leadScore))}%`, background: "var(--op-accent)" }} />
            </div>
          )}
        </div>

        {/* AI Qualification */}
        <div className="op-sidebar-section">
          <h3 className="op-section__title">
            AI Qualification
            <button
              className="op-btn op-btn--primary op-btn--sm"
              style={{ fontSize: "0.7rem", padding: "2px 10px" }}
              onClick={() => qualifyMutation.mutate()}
              disabled={qualifyMutation.isPending}
            >
              {qualifyMutation.isPending ? "…" : "Qualify"}
            </button>
          </h3>
          <div>
            {qualResult ? (
              <div className="op-flex-col" style={{ gap: "0.625rem" }}>
                <div className="op-flex-between op-items-center">
                  <div style={{
                    width: 36, height: 36, borderRadius: "50%",
                    background: qualResult.grade === "A" ? "var(--op-success)" : qualResult.grade === "B" ? "var(--op-info)" : qualResult.grade === "C" ? "var(--op-warning)" : "var(--op-danger)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontWeight: 800, color: "var(--op-white)", fontSize: "0.9375rem",
                  }}>
                    {qualResult.grade}
                  </div>
                  <div className="op-flex-1" style={{ marginLeft: "0.625rem" }}>
                    <div className="op-font-semibold" style={{ fontSize: "0.8125rem" }}>Grade {qualResult.grade}</div>
                    <div className="op-text-2xs op-text-tertiary">{qualResult.recommendation}</div>
                  </div>
                  <span className="op-badge" style={{
                    fontSize: "0.65rem",
                    fontWeight: 600,
                    padding: "2px 8px",
                    borderRadius: "var(--op-radius-full)",
                    background: qualResult.isQualified ? "var(--op-success-bg)" : "var(--op-danger-bg)",
                    color: qualResult.isQualified ? "var(--op-success)" : "var(--op-danger)",
                  }}>
                    {qualResult.isQualified ? "Qualified" : "Not Qualified"}
                  </span>
                </div>
                {qualResult.reasoning && (
                  <div className="op-p-2 op-rounded-sm op-text-2xs op-text-tertiary op-leading-relaxed"
                    style={{ background: "var(--op-bg)", borderRadius: "var(--op-radius-sm)" }}>
                    {qualResult.reasoning.slice(0, 120)}{qualResult.reasoning.length > 120 ? "…" : ""}
                  </div>
                )}
                <button
                  className="op-btn op-btn--ghost op-btn--sm"
                  style={{ fontSize: "0.7rem" }}
                  onClick={() => navigate(`/leads/list/${idSafe}/ai`)}
                >
                  Full AI Analysis →
                </button>
              </div>
            ) : (
              <div className="op-text-center op-py-2 op-text-tertiary op-text-xs">
                Click &quot;Qualify&quot; to run AI BANT analysis
              </div>
            )}
          </div>
        </div>

        {/* Quick actions */}
        <div className="op-sidebar-section">
          <h3 className="op-section__title">Quick Actions</h3>
          <div className="op-flex-col" style={{ gap: "var(--op-space-2)" }}>
            {STATUS_FLOW.filter(s => s !== status).map(s => (
              <button key={s} className="op-btn op-btn--secondary op-w-full" style={{ justifyContent: "flex-start" }}
                onClick={() => updateLead.mutate({ id: idSafe, status: s })}
                disabled={updateLead.isPending}>
                Mark as {humanize(s)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {showConvertDialog && (
        <LeadConversionDialog
          leadId={idSafe}
          companyName={companyName}
          estimatedValue={leadRec?.estimatedValue as number | undefined}
          onClose={() => setShowConvertDialog(false)}
          onConverted={() => {
            setShowConvertDialog(false);
            navigate("/leads/opportunities");
          }}
        />
      )}
    </div>
  );
}
