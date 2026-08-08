import { useState, type FormEvent } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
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
  approvedAt: string | null;
  createdAt: string;
}

interface Applicant {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  title: string | null;
  source: string | null;
  stage: string;
  applicationDate: string;
}

interface Employee {
  id: string;
  firstName: string;
  lastName: string;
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

const STAGE_BADGE: Record<string, string> = {
  hired: "op-badge--success",
  rejected: "op-badge--danger",
  offer: "op-badge--warning",
  accepted: "op-badge--success",
};

const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  full_time: "Full-Time",
  part_time: "Part-Time",
  contractor: "Contractor",
  intern: "Intern",
  freelance: "Freelance",
};

export default function JobPostingDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const idSafe = id ?? "";
  const [showEdit, setShowEdit] = useState(false);
  const [editForm, setEditForm] = useState<Record<string, string>>({});

  const { data: posting, isLoading } = useQuery<JobPosting>({
    queryKey: ["hr-job-posting", idSafe],
    queryFn: () => api.get(`/api/hr/job-postings/${idSafe}`).then((r) => r.data as JobPosting),
    enabled: !!idSafe,
  });

  const { data: applicants = [] } = useQuery<Applicant[]>({
    queryKey: ["hr-job-posting-applicants", idSafe],
    queryFn: () => api.get("/api/hr/applicants", { params: { jobPostingId: idSafe } }).then(r => Array.isArray(r.data) ? r.data : r.data?.items ?? []),
    enabled: !!idSafe,
  });

  const { data: employees = [] } = useQuery<Employee[]>({
    queryKey: ["hr-employees"],
    queryFn: () => api.get("/api/hr/employees").then(r => Array.isArray(r.data) ? r.data : r.data?.employees ?? r.data?.items ?? []),
  });

  const managerName = employees.find(e => e.id === posting?.hiringManagerId);

  const approve = useMutation({
    mutationFn: () => api.post(`/api/hr/job-postings/${idSafe}/approve`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hr-job-posting", idSafe] });
      qc.invalidateQueries({ queryKey: ["hr-job-postings"] });
      toast.success(t("hr.postingApproved", "Job posting approved"));
    },
    onError: () => toast.error(t("hr.postingApproveError", "Failed to approve job posting")),
  });

  const reject = useMutation({
    mutationFn: () => api.post(`/api/hr/job-postings/${idSafe}/reject`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hr-job-posting", idSafe] });
      qc.invalidateQueries({ queryKey: ["hr-job-postings"] });
      toast.success(t("hr.postingRejected", "Job posting rejected"));
    },
    onError: () => toast.error(t("hr.postingRejectError", "Failed to reject job posting")),
  });

  const updatePosting = useMutation({
    mutationFn: (data: Record<string, unknown>) => api.patch(`/api/hr/job-postings/${idSafe}`, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hr-job-posting", idSafe] });
      qc.invalidateQueries({ queryKey: ["hr-job-postings"] });
      toast.success(t("hr.postingUpdated", "Job posting updated"));
      setShowEdit(false);
    },
    onError: () => toast.error(t("hr.postingUpdateError", "Failed to update job posting")),
  });

  const deletePosting = useMutation({
    mutationFn: () => api.delete(`/api/hr/job-postings/${idSafe}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hr-job-postings"] });
      toast.success(t("hr.postingDeleted", "Job posting deleted"));
      navigate("/hr/job-postings");
    },
    onError: (err: unknown) => {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 409) {
        toast.error(t("hr.postingHasApplicants", "Cannot delete a job posting with applicants — close it instead"));
      } else {
        toast.error(t("hr.postingDeleteError", "Failed to delete job posting"));
      }
    },
  });

  if (isLoading) {
    return <div className="op-spinner op-spinner--lg" style={{ margin: "4rem auto", display: "block" }} />;
  }

  if (!posting) {
    return (
      <div className="op-page">
        <div className="op-alert op-alert--danger">
          {t("hr.jobPostingNotFound", "Job posting not found")}{" "}
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => navigate("/hr/job-postings")}>
            ← {t("actions.back", "Back")}
          </button>
        </div>
      </div>
    );
  }

  const current = posting;

  const salaryStr = (() => {
    if (!current.minSalary && !current.maxSalary) return "—";
    const cur = current.salaryCurrency ?? "USD";
    const min = current.minSalary ? `${cur} ${Number(current.minSalary).toLocaleString()}` : "";
    const max = current.maxSalary ? `${cur} ${Number(current.maxSalary).toLocaleString()}` : "";
    return min && max ? `${min} – ${max}` : min || max;
  })();

  function openEdit() {
    setEditForm({
      title: current.title,
      department: current.department ?? "",
      location: current.location ?? "",
      employmentType: current.employmentType,
      description: current.description ?? "",
      requirements: current.requirements ?? "",
      minSalary: current.minSalary ?? "",
      maxSalary: current.maxSalary ?? "",
      salaryCurrency: current.salaryCurrency ?? "USD",
      status: current.status,
      requiredSkills: (current.requiredSkills ?? []).join(", "),
      requiredCertifications: (current.requiredCertifications ?? []).join(", "),
    });
    setShowEdit(true);
  }

  function submitEdit(e: FormEvent) {
    e.preventDefault();
    updatePosting.mutate({
      ...editForm,
      minSalary: editForm.minSalary || undefined,
      maxSalary: editForm.maxSalary || undefined,
      requiredSkills: editForm.requiredSkills.split(",").map(s => s.trim()).filter(Boolean),
      requiredCertifications: editForm.requiredCertifications.split(",").map(s => s.trim()).filter(Boolean),
    });
  }

  function handleDelete() {
    if (window.confirm(t("hr.confirmDeletePosting", "Delete this job posting?"))) {
      deletePosting.mutate();
    }
  }

  const renderTags = (tags: string[] | null | undefined) =>
    !tags || tags.length === 0 ? (
      <span className="op-text-muted" style={{ fontSize: "var(--op-text-sm)" }}>{t("hr.noneSpecified", "None specified")}</span>
    ) : (
      <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--op-space-2)" }}>
        {tags.map(tag => (
          <span key={tag} className="op-badge op-badge--sm" style={{ background: "var(--op-accent-lt)", color: "var(--op-accent)" }}>
            {tag}
          </span>
        ))}
      </div>
    );

  const isPending = posting.approvalStatus === "pending";

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div className="op-page-header__left">
          <h1 className="op-page-header__title">{posting.title}</h1>
          <p className="op-page-header__sub">
            {[posting.department, posting.location].filter(Boolean).join(" · ") || t("hr.positionDetail", "Position details")}
          </p>
        </div>
        <div className="op-page-header__actions" style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", flexWrap: "wrap" }}>
          <span className={`op-badge ${STATUS_BADGE[posting.status] || "op-badge--neutral"}`}>{posting.status}</span>
          <span className={`op-badge ${APPROVAL_BADGE[posting.approvalStatus] || "op-badge--neutral"}`}>
            {posting.approvalStatus ?? "pending"}
          </span>
          {isPending && (
            <>
              <button className="op-btn op-btn--primary op-btn--sm" disabled={approve.isPending} onClick={() => approve.mutate()}>
                {t("hr.approve", "Approve")}
              </button>
              <button className="op-btn op-btn--danger op-btn--sm" disabled={reject.isPending} onClick={() => reject.mutate()}>
                {t("hr.reject", "Reject")}
              </button>
            </>
          )}
          <button className="op-btn op-btn--secondary op-btn--sm" onClick={openEdit}>
            {t("actions.edit", "Edit")}
          </button>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={handleDelete} style={{ color: "var(--op-danger)" }}>
            {t("actions.delete", "Delete")}
          </button>
          <button className="op-btn op-btn--secondary op-btn--sm" onClick={() => navigate("/hr/job-postings")}>
            ← {t("actions.back", "Back")}
          </button>
        </div>
      </div>

      <div className="op-grid--2 op-gap-lg">
        <div className="op-section-card">
          <div className="op-section-card__header">
            <span className="op-section-card__title">{t("hr.positionDetail", "Position Details")}</span>
          </div>
          <div className="op-section-card__body">
            <div className="op-stack op-stack--gap-md">
              <div className="op-inline op-inline--justify-between">
                <span className="op-text-sm op-text-muted">{t("hr.employmentType", "Type")}</span>
                <span className="op-font-medium">{EMPLOYMENT_TYPE_LABELS[posting.employmentType] || posting.employmentType}</span>
              </div>
              <div className="op-inline op-inline--justify-between">
                <span className="op-text-sm op-text-muted">{t("common.department", "Department")}</span>
                <span className="op-font-medium">{posting.department || "—"}</span>
              </div>
              <div className="op-inline op-inline--justify-between">
                <span className="op-text-sm op-text-muted">{t("common.location", "Location")}</span>
                <span className="op-font-medium">{posting.location || "—"}</span>
              </div>
              <div className="op-inline op-inline--justify-between">
                <span className="op-text-sm op-text-muted">{t("hr.salary", "Salary")}</span>
                <span className="op-font-medium">{salaryStr}</span>
              </div>
              <div className="op-inline op-inline--justify-between">
                <span className="op-text-sm op-text-muted">{t("hr.hiringManager", "Hiring Manager")}</span>
                <span className="op-font-medium">
                  {managerName ? `${managerName.firstName} ${managerName.lastName}` : posting.hiringManagerId ? posting.hiringManagerId : "—"}
                </span>
              </div>
              <div className="op-inline op-inline--justify-between">
                <span className="op-text-sm op-text-muted">{t("common.createdAt", "Created")}</span>
                <span className="op-font-medium">{format(new Date(posting.createdAt), "MMM d, yyyy")}</span>
              </div>
              {posting.approvedAt && (
                <div className="op-inline op-inline--justify-between">
                  <span className="op-text-sm op-text-muted">{t("hr.approvedAt", "Approved")}</span>
                  <span className="op-font-medium">{format(new Date(posting.approvedAt), "MMM d, yyyy")}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="op-section-card">
          <div className="op-section-card__header">
            <span className="op-section-card__title">{t("hr.requiredSkills", "Required Skills")}</span>
          </div>
          <div className="op-section-card__body">{renderTags(posting.requiredSkills)}</div>
        </div>
      </div>

      {posting.description && (
        <div className="op-section-card op-mt-lg">
          <div className="op-section-card__header">
            <span className="op-section-card__title">{t("common.description", "Description")}</span>
          </div>
          <div className="op-section-card__body">
            <p className="op-whitespace-pre-wrap">{posting.description}</p>
          </div>
        </div>
      )}

      {posting.requirements && (
        <div className="op-section-card op-mt-lg">
          <div className="op-section-card__header">
            <span className="op-section-card__title">{t("hr.requirements", "Requirements")}</span>
          </div>
          <div className="op-section-card__body">
            <p className="op-whitespace-pre-wrap">{posting.requirements}</p>
          </div>
        </div>
      )}

      {posting.requiredCertifications && posting.requiredCertifications.length > 0 && (
        <div className="op-section-card op-mt-lg">
          <div className="op-section-card__header">
            <span className="op-section-card__title">{t("hr.requiredCertifications", "Required Certifications")}</span>
          </div>
          <div className="op-section-card__body">{renderTags(posting.requiredCertifications)}</div>
        </div>
      )}

      <div className="op-section-card op-mt-lg">
        <div className="op-section-card__header">
          <span className="op-section-card__title">{t("hr.applicantsForPosting", "Applicants")} ({applicants.length})</span>
        </div>
        <div className="op-section-card__body">
          {applicants.length === 0 ? (
            <div className="op-kanban-col__empty">{t("hr.noApplicantsForPosting", "No applicants yet for this posting")}</div>
          ) : (
            <div className="op-table-wrapper">
              <table className="op-table">
                <thead>
                  <tr>
                    <th>{t("common.name", "Name")}</th>
                    <th>{t("common.email", "Email")}</th>
                    <th>{t("hr.applicantSource", "Source")}</th>
                    <th>{t("hr.stage", "Stage")}</th>
                    <th>{t("hr.appliedOn", "Applied")}</th>
                  </tr>
                </thead>
                <tbody>
                  {applicants.map(a => (
                    <tr key={a.id}>
                      <td style={{ fontWeight: 600, color: "var(--op-accent)" }}>{a.name}</td>
                      <td style={{ color: "var(--op-muted)" }}>{a.email}</td>
                      <td style={{ color: "var(--op-muted)" }}>{a.source || "—"}</td>
                      <td>
                        <span className={`op-badge ${STAGE_BADGE[a.stage] || "op-badge--neutral"}`}>
                          {a.stage.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                        {a.applicationDate ? format(new Date(a.applicationDate), "MMM d, yyyy") : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Edit Modal */}
      {showEdit && (
        <div className="op-overlay" onClick={() => setShowEdit(false)}>
          <div
            className="op-card"
            style={{ maxWidth: "36rem", width: "100%", maxHeight: "90vh", overflowY: "auto", margin: "2rem auto" }}
            onClick={e => e.stopPropagation()}
          >
            <div className="op-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "var(--op-space-4)" }}>
              <h2 className="op-page-title">{t("hr.editPosting", "Edit Job Posting")}</h2>
              <button className="op-btn op-btn--ghost op-btn--icon" onClick={() => setShowEdit(false)} aria-label="Close"><X size={14} /></button>
            </div>
            <form onSubmit={submitEdit}>
              <div className="op-card__body" style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)", padding: "0 var(--op-space-4) var(--op-space-4)" }}>
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("hr.jobTitle", "Job Title")} <span className="op-form-field__req">*</span></label>
                  <input className="op-input" value={editForm.title} onChange={e => setEditForm(f => ({ ...f, title: e.target.value }))} required />
                </div>
                <div className="op-form-grid op-form-grid--2">
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("common.department", "Department")}</label>
                    <input className="op-input" value={editForm.department} onChange={e => setEditForm(f => ({ ...f, department: e.target.value }))} />
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("common.location", "Location")}</label>
                    <input className="op-input" value={editForm.location} onChange={e => setEditForm(f => ({ ...f, location: e.target.value }))} />
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.employmentType", "Employment Type")}</label>
                    <select className="op-select" value={editForm.employmentType} onChange={e => setEditForm(f => ({ ...f, employmentType: e.target.value }))}>
                      {Object.entries(EMPLOYMENT_TYPE_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.status", "Status")}</label>
                    <select className="op-select" value={editForm.status} onChange={e => setEditForm(f => ({ ...f, status: e.target.value }))}>
                      <option value="draft">{t("status.draft", "Draft")}</option>
                      <option value="open">{t("hr.open", "Open")}</option>
                      <option value="closed">{t("hr.closed", "Closed")}</option>
                      <option value="filled">{t("hr.filled", "Filled")}</option>
                    </select>
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.minSalary", "Min Salary")}</label>
                    <input type="number" className="op-input" value={editForm.minSalary} onChange={e => setEditForm(f => ({ ...f, minSalary: e.target.value }))} />
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.maxSalary", "Max Salary")}</label>
                    <input type="number" className="op-input" value={editForm.maxSalary} onChange={e => setEditForm(f => ({ ...f, maxSalary: e.target.value }))} />
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.salaryCurrency", "Currency")}</label>
                    <select className="op-select" value={editForm.salaryCurrency} onChange={e => setEditForm(f => ({ ...f, salaryCurrency: e.target.value }))}>
                      <option value="USD">USD</option>
                      <option value="EUR">EUR</option>
                      <option value="GBP">GBP</option>
                      <option value="MAD">MAD</option>
                    </select>
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.requiredSkills", "Required Skills (comma-separated)")}</label>
                    <input className="op-input" value={editForm.requiredSkills} onChange={e => setEditForm(f => ({ ...f, requiredSkills: e.target.value }))} />
                  </div>
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("common.description", "Description")}</label>
                  <textarea className="op-input" value={editForm.description} onChange={e => setEditForm(f => ({ ...f, description: e.target.value }))} />
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("hr.requirements", "Requirements")}</label>
                  <textarea className="op-input" value={editForm.requirements} onChange={e => setEditForm(f => ({ ...f, requirements: e.target.value }))} />
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--op-space-2)", padding: "var(--op-space-4)", borderTop: "1px solid var(--op-border)" }}>
                <button type="button" className="op-btn op-btn--secondary" onClick={() => setShowEdit(false)}>
                  {t("common.cancel", "Cancel")}
                </button>
                <button type="submit" className="op-btn op-btn--primary" disabled={updatePosting.isPending}>
                  {updatePosting.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
