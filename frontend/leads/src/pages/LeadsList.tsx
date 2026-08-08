import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useLeads, useDeleteLead, useArchiveLead, useRestoreLead, useBulkTagLeads } from "../hooks";
import { format } from "date-fns";
import { Users, Tags } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { LeadSidePanel } from "../components/LeadSidePanel";
import { LeadScoreBadge } from "../components/LeadScoreBadge";
import { TagInput } from "@shared/ui-kit";

const STATUS_COLORS: Record<string, string> = {
  new: "blue", contacted: "yellow", qualified: "green",
  unqualified: "red", converted: "teal", draft: "neutral",
  nurturing: "purple", archived: "neutral",
};
const SOURCE_LABELS: Record<string, string> = {
  website: "Website", referral: "Referral", partner: "Partner",
  event: "Event", cold_call: "Cold Call", email: "Email", social: "Social", other: "Other",
};

const LEAD_TAG_KEY = "__lead_tags";

function extractTags(lead: Record<string, unknown>): string[] {
  const raw = lead.tags ?? lead[LEAD_TAG_KEY];
  if (Array.isArray(raw)) return raw.map(v => String(v)).filter(Boolean);
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(v => String(v)).filter(Boolean);
    } catch { /* not JSON — plain string */ }
    return raw ? [raw] : [];
  }
  return [];
}

export default function LeadsList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(() => searchParams.get("status") ?? "");
  const [source, setSource] = useState(() => searchParams.get("source") ?? "");
  const [tagFilter, setTagFilter] = useState(() => searchParams.get("tag") ?? "");
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showBulkTag, setShowBulkTag] = useState(false);
  const [bulkTags, setBulkTags] = useState<string[]>([]);

  // Sync filter state when URL params change without triggering cascading renders
  const latestStatus = searchParams.get("status") ?? "";
  const latestSource = searchParams.get("source") ?? "";
  const latestTag = searchParams.get("tag") ?? "";
  if (status !== latestStatus) setStatus(latestStatus);
  if (source !== latestSource) setSource(latestSource);
  if (tagFilter !== latestTag) setTagFilter(latestTag);

  const params: Record<string, string> = {};
  if (search) params.search = search;
  if (status) params.status = status;
  if (source) params.source = source;
  if (tagFilter) params.tag = tagFilter;
  if (status === "archived") params.archived = "1";

  const { data, isLoading } = useLeads(params);
  const deleteLead = useDeleteLead();
  const archiveLead = useArchiveLead();
  const restoreLead = useRestoreLead();

  const resp = data as Record<string, unknown> | undefined;
  const allLeads: Record<string, unknown>[] = Array.isArray(data)
    ? (data as Record<string, unknown>[])
    : (resp?.items as Record<string, unknown>[] | undefined)
      ?? (resp?.leads as Record<string, unknown>[] | undefined)
      ?? (resp?.data as Record<string, unknown>[] | undefined)
      ?? [];

  const isArchivedView = status === "archived";
  const leads = isArchivedView
    ? allLeads.filter(l => String(l.status ?? "") === "archived")
    : allLeads.filter(l => String(l.status ?? "") !== "archived");

  const newCount = leads.filter(l => l.status === "new").length;
  const qualifiedCount = leads.filter(l => l.status === "qualified").length;
  const convertedCount = leads.filter(l => l.status === "converted").length;

  const allTags = Array.from(new Set(allLeads.flatMap(extractTags))).slice(0, 12);

  return (
    <ListPageLayout
      title={t("leads.list", "Leads")}
      subtitle={t("leads.manageLeads", "Manage inbound leads and track their progress")}
      icon={Users}
      onCreateNew={() => navigate("/leads/new")}
      createButtonLabel={t("leads.createLead", "New Lead")}
      additionalActions={
        <button
          onClick={() => navigate("/leads/opportunities")}
          style={{
            height: "2rem",
            background: "var(--op-white)",
            color: "var(--op-text)",
            border: "1px solid var(--op-border)",
            borderRadius: "4px",
            fontSize: "0.8125rem",
            padding: "0 1rem",
            cursor: "pointer",
            fontWeight: 600,
            fontFamily: "inherit",
          }}
        >
          {t("leads.pipelineView", "Pipeline View")}
        </button>
      }
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder={t("leads.searchPlaceholder", "Search by company, contact, email…")}
      isLoading={isLoading}
      showEmptyState={leads.length === 0}
      emptyState={{
        icon: Users,
        title: t("table.noResults", "No leads found"),
        description: search || status || source || tagFilter ? t("table.adjustFilters", "Try adjusting your filters") : t("leads.addFirstLead", "Start by adding your first lead"),
        actions: !search && !status && !source && !tagFilter ? (
          <button
            className="op-btn op-btn--primary op-btn--sm"
            onClick={() => navigate("/leads/new")}
          >
            + {t("leads.addFirstLead", "Add first lead")}
          </button>
        ) : undefined,
      }}
    >
      {/* Stats */}
      <div>
        <div className="op-stats-grid">
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("leads.totalLeads", "Total Leads")}</div><div className="op-stat-card__value">{leads.length}</div></div></div>
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("status.new", "New")}</div><div className="op-stat-card__value">{newCount}</div></div></div>
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("status.qualified", "Qualified")}</div><div className="op-stat-card__value">{qualifiedCount}</div></div></div>
          <div className="op-stat-card"><div><div className="op-stat-card__label">{t("leads.converted", "Converted")}</div><div className="op-stat-card__value">{convertedCount}</div></div></div>
        </div>
      </div>

      {/* Filters */}
      <div className="op-filter-bar" style={{ padding: "0.75rem 1rem", borderBottom: "1px solid var(--op-border)" }}>
        <select
          className="op-input"
          style={{ width: "10rem", height: "1.75rem", fontSize: "0.75rem" }}
          value={status}
          onChange={e => setStatus(e.target.value)}
        >
          <option value="">{t("common.all", "All")} {t("common.status", "Statuses")}</option>
          <option value="new">{t("status.new", "New")}</option>
          <option value="draft">{t("status.draft", "Draft")}</option>
          <option value="nurturing">{t("status.nurturing", "Nurturing")}</option>
          <option value="contacted">{t("leads.contacted", "Contacted")}</option>
          <option value="qualified">{t("status.qualified", "Qualified")}</option>
          <option value="unqualified">{t("status.unqualified", "Unqualified")}</option>
          <option value="converted">{t("leads.converted", "Converted")}</option>
          <option value="archived">{t("status.archived", "Archived")}</option>
        </select>
        {allTags.length > 0 && (
          <select
            className="op-input"
            style={{ width: "10rem", height: "1.75rem", fontSize: "0.75rem" }}
            value={tagFilter}
            onChange={e => setTagFilter(e.target.value)}
          >
            <option value="">{t("common.all", "All")} {t("common.tags", "Tags")}</option>
            {allTags.map(tag => <option key={tag} value={tag}>{tag}</option>)}
          </select>
        )}
        <select
          className="op-input"
          style={{ width: "10rem", height: "1.75rem", fontSize: "0.75rem" }}
          value={source}
          onChange={e => setSource(e.target.value)}
        >
          <option value="">{t("common.all", "All")} {t("leads.sources", "Sources")}</option>
          {Object.entries(SOURCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {(search || status || source || tagFilter) && (
          <button
            className="op-btn op-btn--secondary op-btn--sm"
            onClick={() => { setSearch(""); setStatus(""); setSource(""); setTagFilter(""); }}
          >
            {t("actions.clear", "Clear filters")}
          </button>
        )}
      </div>

      {/* Table */}
      <div className="op-table-wrapper">
        <table className="op-table">
          <thead>
            <tr>
              <th>{t("common.company", "Company")}</th>
              <th>{t("crm.contacts", "Contact")}</th>
              <th>{t("common.email", "Email")}</th>
              <th>{t("common.status", "Status")}</th>
              <th>{t("leads.source", "Source")}</th>
              <th style={{ textAlign: "right" }}>{t("common.amount", "Est. Value")}</th>
              <th style={{ textAlign: "center" }}>{t("leads.aiScore", "AI Score")}</th>
              <th>{t("common.createdAt", "Created")}</th>
              <th>{t("common.tags", "Tags")}</th>
              <th style={{ width: "3rem" }}></th>
            </tr>
          </thead>
          <tbody>
            {leads.map(lead => {
              const leadTags = extractTags(lead);
              const isArchived = String(lead.status ?? "") === "archived";
              return (
              <tr key={String(lead.id)} onClick={() => setSelectedLeadId(String(lead.id))} style={{ cursor: "pointer" }}>
                <td>
                  <div style={{ fontWeight: 600, color: "var(--op-accent)" }}>
                    {String(lead.companyName ?? lead.company ?? "—")}
                  </div>
                </td>
                <td>
                  <div style={{ fontWeight: 500 }}>{String(lead.contactName ?? "—")}</div>
                  {Boolean(lead.jobTitle) && <div style={{ fontSize: "0.75rem", color: "var(--op-muted)" }}>{String(lead.jobTitle)}</div>}
                </td>
                <td style={{ color: "var(--op-muted)" }}>{String(lead.contactEmail ?? lead.email ?? "—")}</td>
                <td>
                  <span className={`op-badge op-badge--${STATUS_COLORS[String(lead.status)] ?? "neutral"}`}>
                    {String(lead.status ?? "—")}
                  </span>
                </td>
                <td style={{ color: "var(--op-muted)", fontSize: "0.75rem" }}>
                  {SOURCE_LABELS[String(lead.source ?? "")] ?? String(lead.source ?? "—")}
                </td>
                <td style={{ textAlign: "right", fontWeight: 500 }}>
                  {lead.estimatedValue ? `${Number(lead.estimatedValue).toLocaleString()}` : "—"}
                </td>
                <td style={{ textAlign: "center" }}>
                  <LeadScoreBadge score={lead.score != null ? Number(lead.score) : undefined} size="sm" />
                </td>
                <td style={{ color: "var(--op-muted)", fontSize: "0.75rem" }}>
                  {lead.createdAt ? format(new Date(String(lead.createdAt)), "MMM d, yyyy") : "—"}
                </td>
                <td>
                  {leadTags.length > 0 ? (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4, maxWidth: 160 }}>
                      {leadTags.slice(0, 3).map(tag => (
                        <span key={tag} className="op-badge op-badge--neutral" style={{ fontSize: "0.6875rem", fontWeight: 500 }}>
                          {tag}
                        </span>
                      ))}
                      {leadTags.length > 3 && <span className="op-badge op-badge--neutral" style={{ fontSize: "0.6875rem" }}>+{leadTags.length - 3}</span>}
                    </div>
                  ) : (
                    <span style={{ color: "var(--op-muted)", fontSize: "0.75rem" }}>—</span>
                  )}
                </td>
                <td onClick={e => e.stopPropagation()}>
                  <div style={{ display: "flex", gap: 2, justifyContent: "flex-end" }}>
                    {isArchived ? (
                      <button
                        className="op-btn op-btn--ghost op-btn--sm op-btn--icon"
                        title={t("common.restore", "Restore")}
                        onClick={() => restoreLead.mutate(String(lead.id))}
                      >
                        {t("common.restore", "Restore")}
                      </button>
                    ) : (
                      <button
                        className="op-btn op-btn--ghost op-btn--sm op-btn--icon"
                        title={t("common.archive", "Archive")}
                        onClick={() => archiveLead.mutate(String(lead.id))}
                      >
                        {t("common.archive", "Archive")}
                      </button>
                    )}
                    <button
                      className="op-btn op-btn--ghost op-btn--sm op-btn--icon"
                      title="Delete"
                      onClick={() => { if (confirm("Delete this lead?")) deleteLead.mutate(String(lead.id)); }}
                    >
                      {t("actions.delete", "Delete")}
                    </button>
                  </div>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <LeadSidePanel leadId={selectedLeadId} onClose={() => setSelectedLeadId(null)} />
    </ListPageLayout>
  );
}
