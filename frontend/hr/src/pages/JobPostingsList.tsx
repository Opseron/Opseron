import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Briefcase, FileText, X } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { format } from "date-fns";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";

interface JobPosting {
  id: string;
  title: string;
  department: string | null;
  departmentId: string | null;
  location: string | null;
  employmentType: string;
  description: string | null;
  requirements: string | null;
  minSalary: string | null;
  maxSalary: string | null;
  salaryCurrency: string;
  requiredSkills: string[] | null;
  requiredCertifications: string[] | null;
  hiringManagerId: string | null;
  status: string;
  approvalStatus: string;
  createdAt: string;
}

interface JobTemplate {
  id: string;
  name: string;
  title: string | null;
  description: string | null;
  employmentType: string;
  minSalary: string | null;
  maxSalary: string | null;
  salaryCurrency: string;
  requirements: string | null;
  requiredSkills: string[] | null;
  requiredCertifications: string[] | null;
  isActive: boolean;
  createdAt: string;
}

const STATUS_BADGE: Record<string, string> = {
  draft: "op-badge--neutral",
  open: "op-badge--success",
  closed: "op-badge--danger",
  filled: "op-badge--info",
};

const APPROVAL_BADGE: Record<string, string> = {
  pending: "op-badge--warning",
  approved: "op-badge--success",
  rejected: "op-badge--danger",
};

const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  full_time: "Full-Time",
  part_time: "Part-Time",
  contractor: "Contractor",
  intern: "Intern",
  freelance: "Freelance",
};

const EMPTY_FORM = {
  title: "",
  department: "",
  location: "",
  employmentType: "full_time",
  description: "",
  requirements: "",
  status: "draft",
  minSalary: "",
  maxSalary: "",
  salaryCurrency: "USD",
  requiredSkills: "",
  requiredCertifications: "",
};

const EMPTY_TEMPLATE = {
  name: "",
  title: "",
  description: "",
  employmentType: "full_time",
  requirements: "",
  minSalary: "",
  maxSalary: "",
  salaryCurrency: "USD",
  requiredSkills: "",
  requiredCertifications: "",
};

function toArray(csv: string): string[] {
  return csv.split(",").map(s => s.trim()).filter(Boolean);
}

function salaryRange(jp: Pick<JobPosting, "minSalary" | "maxSalary" | "salaryCurrency">): string {
  if (!jp.minSalary && !jp.maxSalary) return "—";
  const cur = jp.salaryCurrency ?? "USD";
  const min = jp.minSalary ? `${cur} ${Number(jp.minSalary).toLocaleString()}` : "";
  const max = jp.maxSalary ? `${cur} ${Number(jp.maxSalary).toLocaleString()}` : "";
  if (min && max) return `${min} – ${max}`;
  return min || max;
}

export default function JobPostingsList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [templateForm, setTemplateForm] = useState(EMPTY_TEMPLATE);

  const { data, isLoading } = useQuery<JobPosting[]>({
    queryKey: ["hr-job-postings"],
    queryFn: () => api.get("/api/hr/job-postings").then(r => Array.isArray(r.data) ? r.data : r.data?.items ?? r.data?.jobPostings ?? []),
  });

  const { data: templates = [] } = useQuery<JobTemplate[]>({
    queryKey: ["hr-job-templates"],
    queryFn: () => api.get("/api/hr/job-templates").then(r => Array.isArray(r.data) ? r.data : r.data?.items ?? r.data?.templates ?? []),
  });

  const createJobPosting = useMutation({
    mutationFn: (data: typeof form) => api.post("/api/hr/job-postings", {
      ...data,
      requiredSkills: toArray(data.requiredSkills),
      requiredCertifications: toArray(data.requiredCertifications),
      minSalary: data.minSalary || undefined,
      maxSalary: data.maxSalary || undefined,
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hr-job-postings"] });
      toast.success(t("hr.jobPostingCreated", "Job posting created successfully"));
      setShowForm(false);
      setForm(EMPTY_FORM);
    },
    onError: () => toast.error(t("hr.jobPostingCreateError", "Failed to create job posting")),
  });

  const createTemplate = useMutation({
    mutationFn: (data: typeof EMPTY_TEMPLATE) => api.post("/api/hr/job-templates", {
      ...data,
      requiredSkills: toArray(data.requiredSkills),
      requiredCertifications: toArray(data.requiredCertifications),
      minSalary: data.minSalary || undefined,
      maxSalary: data.maxSalary || undefined,
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hr-job-templates"] });
      toast.success(t("hr.templateCreated", "Job template created"));
      setTemplateForm(EMPTY_TEMPLATE);
    },
    onError: () => toast.error(t("hr.templateCreateError", "Failed to create job template")),
  });

  function applyTemplate(tmpl: JobTemplate) {
    setForm({
      title: tmpl.title ?? tmpl.name,
      department: "",
      location: "",
      employmentType: tmpl.employmentType,
      description: tmpl.description ?? "",
      requirements: tmpl.requirements ?? "",
      status: "draft",
      minSalary: tmpl.minSalary ?? "",
      maxSalary: tmpl.maxSalary ?? "",
      salaryCurrency: tmpl.salaryCurrency ?? "USD",
      requiredSkills: (tmpl.requiredSkills ?? []).join(", "),
      requiredCertifications: (tmpl.requiredCertifications ?? []).join(", "),
    });
    setShowTemplates(false);
    setShowForm(true);
    toast.info(t("hr.templatePrefilled", "Posting form prefilled from template"));
  }

  const jobPostings = data || [];
  const filtered = jobPostings.filter(jp => {
    if (statusFilter && jp.status !== statusFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        jp.title.toLowerCase().includes(q) ||
        (jp.department && jp.department.toLowerCase().includes(q)) ||
        (jp.location && jp.location.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const openCount = jobPostings.filter(jp => jp.status === "open").length;
  const draftCount = jobPostings.filter(jp => jp.status === "draft").length;
  const filledCount = jobPostings.filter(jp => jp.status === "filled").length;

  return (
    <>
      <ListPageLayout
        title={t("hr.jobPostings", "Job Postings")}
        subtitle={t("hr.jobPostingsSubtitle", "Manage open positions and recruitment pipeline")}
        icon={Briefcase}
        onCreateNew={() => setShowForm(true)}
        createButtonLabel={t("hr.newJobPosting", "New Job Posting")}
        additionalActions={
          <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => setShowTemplates(true)}>
            <FileText size={14} />
            <span>{t("hr.jobTemplates", "Templates")}</span>
          </button>
        }
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t("hr.searchJobPostings", "Search by title, department, or location…")}
        isLoading={isLoading}
        showEmptyState={filtered.length === 0 && !showForm}
        emptyState={{
          icon: Briefcase,
          title: t("hr.noJobPostings", "No job postings found"),
          description: search || statusFilter ? t("table.adjustFilters", "Try adjusting your filters") : t("hr.createFirstJobPosting", "Create your first job posting to start recruiting"),
          actions: !search && !statusFilter ? (
            <button
              className="op-btn op-btn--primary op-btn--sm"
              onClick={() => setShowForm(true)}
            >
              + {t("hr.createFirstJobPosting", "Create first job posting")}
            </button>
          ) : undefined,
        }}
      >
        {/* Stats */}
        <div className="op-stats-grid">
          <div className="op-stat-card">
            <div className="op-stat-card__label">{t("hr.totalPostings", "Total Postings")}</div>
            <div className="op-stat-card__value">{jobPostings.length}</div>
          </div>
          <div className="op-stat-card">
            <div className="op-stat-card__label">{t("hr.openPositions", "Open")}</div>
            <div className="op-stat-card__value">{openCount}</div>
          </div>
          <div className="op-stat-card">
            <div className="op-stat-card__label">{t("status.draft", "Drafts")}</div>
            <div className="op-stat-card__value">{draftCount}</div>
          </div>
          <div className="op-stat-card">
            <div className="op-stat-card__label">{t("hr.filled", "Filled")}</div>
            <div className="op-stat-card__value">{filledCount}</div>
          </div>
        </div>

        {/* Filters */}
        <div className="op-filter-bar">
          <select
            className="op-select"
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
          >
            <option value="">{t("common.all", "All")} {t("common.status", "Statuses")}</option>
            <option value="draft">{t("status.draft", "Draft")}</option>
            <option value="open">{t("hr.open", "Open")}</option>
            <option value="closed">{t("hr.closed", "Closed")}</option>
            <option value="filled">{t("hr.filled", "Filled")}</option>
          </select>
          {(search || statusFilter) && (
            <button
              className="op-btn op-btn--secondary op-btn--sm"
              onClick={() => { setSearch(""); setStatusFilter(""); }}
            >
              {t("actions.clear", "Clear filters")}
            </button>
          )}
        </div>

        {/* Create Form */}
        {showForm && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createJobPosting.mutate(form);
            }}
            className="op-section-card"
            style={{ marginBottom: "var(--op-space-6)" }}
          >
            <div className="op-form-grid op-form-grid--2">
              <div className="op-form-field">
                <label className="op-form-field__label">{t("hr.jobTitle", "Job Title")} <span className="op-form-field__req">*</span></label>
                <input className="op-input" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} required />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("common.department", "Department")}</label>
                <input className="op-input" value={form.department} onChange={e => setForm(f => ({ ...f, department: e.target.value }))} />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("common.location", "Location")}</label>
                <input className="op-input" value={form.location} onChange={e => setForm(f => ({ ...f, location: e.target.value }))} />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("hr.employmentType", "Employment Type")}</label>
                <select className="op-select" value={form.employmentType} onChange={e => setForm(f => ({ ...f, employmentType: e.target.value }))}>
                  {Object.entries(EMPLOYMENT_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("hr.minSalary", "Min Salary")}</label>
                <input type="number" className="op-input" value={form.minSalary} onChange={e => setForm(f => ({ ...f, minSalary: e.target.value }))} />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("hr.maxSalary", "Max Salary")}</label>
                <input type="number" className="op-input" value={form.maxSalary} onChange={e => setForm(f => ({ ...f, maxSalary: e.target.value }))} />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("hr.salaryCurrency", "Currency")}</label>
                <select className="op-select" value={form.salaryCurrency} onChange={e => setForm(f => ({ ...f, salaryCurrency: e.target.value }))}>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                  <option value="MAD">MAD</option>
                </select>
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("hr.status", "Status")}</label>
                <select className="op-select" value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))}>
                  <option value="draft">{t("status.draft", "Draft")}</option>
                  <option value="open">{t("hr.open", "Open")}</option>
                  <option value="closed">{t("hr.closed", "Closed")}</option>
                  <option value="filled">{t("hr.filled", "Filled")}</option>
                </select>
              </div>
              <div className="op-form-field" style={{ gridColumn: "1 / -1" }}>
                <label className="op-form-field__label">{t("common.description", "Description")}</label>
                <textarea className="op-input" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
              </div>
              <div className="op-form-field" style={{ gridColumn: "1 / -1" }}>
                <label className="op-form-field__label">{t("hr.requirements", "Requirements")}</label>
                <textarea className="op-input" value={form.requirements} onChange={e => setForm(f => ({ ...f, requirements: e.target.value }))} />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("hr.requiredSkills", "Required Skills (comma-separated)")}</label>
                <input className="op-input" value={form.requiredSkills} onChange={e => setForm(f => ({ ...f, requiredSkills: e.target.value }))} />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">{t("hr.requiredCertifications", "Required Certifications (comma-separated)")}</label>
                <input className="op-input" value={form.requiredCertifications} onChange={e => setForm(f => ({ ...f, requiredCertifications: e.target.value }))} />
              </div>
            </div>
            <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
              <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createJobPosting.isPending}>
                {createJobPosting.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
              </button>
              <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={() => setShowForm(false)}>
                {t("actions.cancel", "Cancel")}
              </button>
            </div>
          </form>
        )}

        {/* Table */}
        <div className="op-table-wrapper">
          <table className="op-table">
            <thead>
              <tr>
                <th>{t("hr.jobTitle", "Job Title")}</th>
                <th>{t("common.department", "Department")}</th>
                <th>{t("common.location", "Location")}</th>
                <th>{t("hr.salary", "Salary")}</th>
                <th>{t("hr.employmentType", "Type")}</th>
                <th>{t("common.status", "Status")}</th>
                <th>{t("hr.approvalStatus", "Approval")}</th>
                <th>{t("common.createdAt", "Created")}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(jobPosting => (
                <tr key={jobPosting.id} onClick={() => navigate(`/hr/job-postings/${jobPosting.id}`)} style={{ cursor: "pointer" }}>
                  <td>
                    <span style={{ fontWeight: 600, color: "var(--op-accent)" }}>
                      {jobPosting.title}
                    </span>
                  </td>
                  <td style={{ color: "var(--op-muted)" }}>{jobPosting.department || "—"}</td>
                  <td style={{ color: "var(--op-muted)" }}>{jobPosting.location || "—"}</td>
                  <td style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                    {salaryRange(jobPosting)}
                  </td>
                  <td>
                    <span style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                      {EMPLOYMENT_TYPE_LABELS[jobPosting.employmentType] || jobPosting.employmentType}
                    </span>
                  </td>
                  <td>
                    <span className={`op-badge ${STATUS_BADGE[jobPosting.status] || "op-badge--neutral"}`}>
                      {jobPosting.status}
                    </span>
                  </td>
                  <td>
                    <span className={`op-badge ${APPROVAL_BADGE[jobPosting.approvalStatus] || "op-badge--neutral"}`}>
                      {jobPosting.approvalStatus ?? "pending"}
                    </span>
                  </td>
                  <td style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                    {format(new Date(jobPosting.createdAt), "MMM d, yyyy")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ListPageLayout>

      {/* Templates Modal */}
      {showTemplates && (
        <div className="op-overlay" onClick={() => setShowTemplates(false)}>
          <div
            className="op-card"
            style={{ maxWidth: "44rem", width: "100%", maxHeight: "90vh", overflowY: "auto", margin: "2rem auto" }}
            onClick={e => e.stopPropagation()}
          >
            <div className="op-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "var(--op-space-4)" }}>
              <h2 className="op-page-title">{t("hr.jobTemplates", "Job Templates")}</h2>
              <button className="op-btn op-btn--ghost op-btn--icon" onClick={() => setShowTemplates(false)} aria-label="Close"><X size={14} /></button>
            </div>
            <div className="op-card__body" style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-5)", padding: "0 var(--op-space-4) var(--op-space-4)" }}>
              <form
                onSubmit={(e) => { e.preventDefault(); createTemplate.mutate(templateForm); }}
                className="op-section-card"
              >
                <div className="op-section-card__title" style={{ marginBottom: "var(--op-space-3)" }}>
                  {t("hr.newTemplate", "New Template")}
                </div>
                <div className="op-form-grid op-form-grid--2">
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.templateName", "Template Name")} <span className="op-form-field__req">*</span></label>
                    <input className="op-input" value={templateForm.name} onChange={e => setTemplateForm(f => ({ ...f, name: e.target.value }))} required />
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.jobTitle", "Default Title")}</label>
                    <input className="op-input" value={templateForm.title} onChange={e => setTemplateForm(f => ({ ...f, title: e.target.value }))} />
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.employmentType", "Employment Type")}</label>
                    <select className="op-select" value={templateForm.employmentType} onChange={e => setTemplateForm(f => ({ ...f, employmentType: e.target.value }))}>
                      {Object.entries(EMPLOYMENT_TYPE_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="op-form-grid op-form-grid--3">
                    <div className="op-form-field">
                      <label className="op-form-field__label">{t("hr.minSalary", "Min")}</label>
                      <input type="number" className="op-input" value={templateForm.minSalary} onChange={e => setTemplateForm(f => ({ ...f, minSalary: e.target.value }))} />
                    </div>
                    <div className="op-form-field">
                      <label className="op-form-field__label">{t("hr.maxSalary", "Max")}</label>
                      <input type="number" className="op-input" value={templateForm.maxSalary} onChange={e => setTemplateForm(f => ({ ...f, maxSalary: e.target.value }))} />
                    </div>
                    <div className="op-form-field">
                      <label className="op-form-field__label">{t("hr.salaryCurrency", "Currency")}</label>
                      <select className="op-select" value={templateForm.salaryCurrency} onChange={e => setTemplateForm(f => ({ ...f, salaryCurrency: e.target.value }))}>
                        <option value="USD">USD</option>
                        <option value="EUR">EUR</option>
                        <option value="GBP">GBP</option>
                        <option value="MAD">MAD</option>
                      </select>
                    </div>
                  </div>
                  <div className="op-form-field" style={{ gridColumn: "1 / -1" }}>
                    <label className="op-form-field__label">{t("common.description", "Description")}</label>
                    <textarea className="op-input" value={templateForm.description} onChange={e => setTemplateForm(f => ({ ...f, description: e.target.value }))} />
                  </div>
                  <div className="op-form-field" style={{ gridColumn: "1 / -1" }}>
                    <label className="op-form-field__label">{t("hr.requirements", "Requirements")}</label>
                    <textarea className="op-input" value={templateForm.requirements} onChange={e => setTemplateForm(f => ({ ...f, requirements: e.target.value }))} />
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.requiredSkills", "Required Skills (comma-separated)")}</label>
                    <input className="op-input" value={templateForm.requiredSkills} onChange={e => setTemplateForm(f => ({ ...f, requiredSkills: e.target.value }))} />
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.requiredCertifications", "Required Certifications (comma-separated)")}</label>
                    <input className="op-input" value={templateForm.requiredCertifications} onChange={e => setTemplateForm(f => ({ ...f, requiredCertifications: e.target.value }))} />
                  </div>
                </div>
                <div className="op-form-actions">
                  <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createTemplate.isPending}>
                    {createTemplate.isPending ? t("actions.saving", "Saving…") : t("hr.saveTemplate", "Save Template")}
                  </button>
                </div>
              </form>

              <div className="op-section-card__title">{t("hr.templateList", "Saved Templates")}</div>
              {templates.length === 0 ? (
                <div className="op-kanban-col__empty">{t("hr.noTemplates", "No templates yet")}</div>
              ) : (
                <div className="op-stack" style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-3)" }}>
                  {templates.map(tmpl => (
                    <div key={tmpl.id} className="op-section-card" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--op-space-3)" }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600 }}>{tmpl.name}</div>
                        <div style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                          {tmpl.title || "—"}
                          {tmpl.employmentType ? ` · ${EMPLOYMENT_TYPE_LABELS[tmpl.employmentType] ?? tmpl.employmentType}` : ""}
                          {(tmpl.minSalary || tmpl.maxSalary) ? ` · ${salaryRange(tmpl)}` : ""}
                        </div>
                      </div>
                      <button
                        className="op-btn op-btn--secondary op-btn--sm"
                        onClick={() => applyTemplate(tmpl)}
                      >
                        {t("hr.useTemplate", "Create posting from template")}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
