import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Briefcase, X, Plus, Check } from "lucide-react";
import { format } from "date-fns";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";

const STAGES = [
  { id: "applied", label: "Applied", color: "var(--op-info)" },
  { id: "screening", label: "Screening", color: "var(--op-warning)" },
  { id: "interview", label: "Interview", color: "var(--op-chart-3)" },
  { id: "technical_assessment", label: "Technical Assessment", color: "var(--op-chart-2)" },
  { id: "hr_interview", label: "HR Interview", color: "var(--op-chart-4)" },
  { id: "manager_interview", label: "Manager Interview", color: "var(--op-accent)" },
  { id: "offer", label: "Offer", color: "var(--op-chart-5)" },
  { id: "accepted", label: "Accepted", color: "var(--op-success)" },
  { id: "hired", label: "Hired", color: "var(--op-success)" },
  { id: "rejected", label: "Rejected", color: "var(--op-danger)" },
];

const TERMINAL_STAGES = new Set(["hired", "rejected"]);

interface JobPosting {
  id: string;
  title: string;
  department: string | null;
  status: string;
}

interface Applicant {
  id: string;
  jobPostingId: string;
  name: string;
  email: string;
  phone: string | null;
  title: string | null;
  currentCompany: string | null;
  source: string | null;
  stage: string;
  applicationDate: string;
  expectedSalary: string | null;
}

const EMPTY_FORM = { name: "", email: "", jobPostingId: "", source: "", phone: "", title: "" };

function ApplicantCard({
  applicant,
  jobTitle,
  onStageChange,
  onView,
  pendingStage,
}: {
  applicant: Applicant;
  jobTitle: string | undefined;
  onStageChange: (applicant: Applicant, stage: string) => void;
  onView: (applicant: Applicant) => void;
  pendingStage: boolean;
}) {
  const { t } = useTranslation();
  const moveTargets = STAGES.filter(s => s.id !== applicant.stage);
  const isTerminal = TERMINAL_STAGES.has(applicant.stage);

  return (
    <div
      className="op-section-card"
      onClick={() => onView(applicant)}
      style={{
        padding: "var(--op-space-3)",
        cursor: "pointer",
        borderLeft: `3px solid ${STAGES.find(s => s.id === applicant.stage)?.color ?? "var(--op-border)"}`,
      }}
    >
      <div style={{ fontWeight: 600, fontSize: "var(--op-text-sm)", marginBottom: "var(--op-space-1)" }}>
        {applicant.name}
      </div>
      <div style={{ color: "var(--op-muted)", fontSize: "var(--op-text-xs)", marginBottom: "var(--op-space-1)" }}>
        {applicant.email}
      </div>
      {applicant.currentCompany && (
        <div style={{ color: "var(--op-muted)", fontSize: "var(--op-text-xs)", marginBottom: "var(--op-space-1)" }}>
          {applicant.currentCompany}
        </div>
      )}
      {jobTitle && (
        <div style={{ color: "var(--op-muted)", fontSize: "var(--op-text-xs)", marginBottom: "var(--op-space-2)" }}>
          {jobTitle}
        </div>
      )}
      {applicant.applicationDate && (
        <div style={{ color: "var(--op-muted)", fontSize: "var(--op-text-xs)", marginBottom: "var(--op-space-2)" }}>
          {t("hr.appliedOn", "Applied")}: {format(new Date(applicant.applicationDate), "MMM d, yyyy")}
        </div>
      )}

      {isTerminal ? (
        <div
          style={{
            textAlign: "center",
            fontSize: "var(--op-text-xs)",
            fontWeight: 600,
            color: applicant.stage === "hired" ? "var(--op-success)" : "var(--op-danger)",
          }}
        >
          {applicant.stage === "hired"
            ? <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Check size={12} /> Hired</span>
            : <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><X size={12} /> Rejected</span>}
        </div>
      ) : (
        <select
          className="op-select"
          style={{ width: "100%", fontSize: "var(--op-text-xs)" }}
          disabled={pendingStage}
          value=""
          aria-label={t("hr.moveApplicantTo", "Move applicant to stage")}
          onClick={e => e.stopPropagation()}
          onChange={e => {
            const stage = e.target.value;
            if (stage) onStageChange(applicant, stage);
            e.currentTarget.value = "";
          }}
        >
          <option value="" disabled>{t("hr.moveTo", "Move to…")}</option>
          {moveTargets.map(s => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
      )}
    </div>
  );
}

export default function RecruitmentBoard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [duplicate, setDuplicate] = useState(false);
  const [selectedApplicant, setSelectedApplicant] = useState<Applicant | null>(null);

  const { data: board = {}, isLoading, isError, refetch } = useQuery<Record<string, Applicant[]>>({
    queryKey: ["hr-applicants-board"],
    queryFn: () => api.get("/api/hr/applicants/board").then(r => r.data as Record<string, Applicant[]>),
  });

  const { data: jobPostings = [] } = useQuery<JobPosting[]>({
    queryKey: ["hr-job-postings"],
    queryFn: () => api.get("/api/hr/job-postings").then(r => Array.isArray(r.data) ? r.data : r.data?.items ?? r.data?.jobPostings ?? []),
  });

  const postingById = new Map(jobPostings.map(jp => [jp.id, jp]));

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["hr-applicants-board"] });
    qc.invalidateQueries({ queryKey: ["hr-applicants"] });
  };

  const createApplicant = useMutation({
    mutationFn: (data: typeof form) => api.post("/api/hr/applicants", data),
    onSuccess: res => {
      invalidate();
      const created = res.data as Applicant & { duplicate?: boolean };
      if (created.duplicate) {
        setDuplicate(true);
        toast.warning(t("hr.duplicateApplicant", "Applicant added — duplicate email already exists"));
      } else {
        setDuplicate(false);
        toast.success(t("hr.applicantAdded", "Applicant added to pipeline"));
        setForm(EMPTY_FORM);
        setShowModal(false);
      }
    },
    onError: () => toast.error(t("hr.applicantAddError", "Failed to add applicant")),
  });

  const updateStage = useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: string }) =>
      api.patch(`/api/hr/applicants/${id}/stage`, { stage }),
    onSuccess: res => {
      invalidate();
      const data = res.data as { stage?: string; hired?: { employeeId?: string; employeeNumber?: string } };
      if (data?.hired?.employeeNumber) {
        toast.success(t("hr.employeeCreated", "Employee created") + ` (${data.hired.employeeNumber})`);
      } else if (data?.stage) {
        toast.success(t("hr.applicantMoved", "Applicant moved to") + ` ${data.stage.replace(/_/g, " ")}`);
      }
    },
    onError: () => toast.error(t("hr.applicantMoveError", "Failed to move applicant")),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.jobPostingId) {
      toast.error(t("hr.selectJobPosting", "Please select a job posting"));
      return;
    }
    createApplicant.mutate(form);
  }

  function handleClose() {
    setForm(EMPTY_FORM);
    setDuplicate(false);
    setShowModal(false);
  }

  const totalCount = Object.values(board).reduce((sum, arr) => sum + (arr?.length ?? 0), 0);

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div className="op-page-header-left">
          <div className="op-title-row">
            <Briefcase size={18} color="var(--op-accent)" />
            <h1 className="op-page-title">{t("hr.recruitmentBoard", "Recruitment Board")}</h1>
          </div>
          <p className="op-page-subtitle">{t("hr.recruitmentBoardSubtitle", "Applicant pipeline by stage")}</p>
        </div>
        <div className="op-header-actions">
          <span className="op-badge op-badge--neutral">{totalCount} applicants</span>
          <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowModal(true)}>
            <Plus size={14} strokeWidth={2.5} />
            <span>{t("hr.addApplicant", "Add Applicant")}</span>
          </button>
        </div>
      </div>

      {isLoading && <div className="op-spinner" style={{ margin: "2rem auto" }} />}

      {isError && (
        <div className="op-alert op-alert--danger">
          {t("hr.boardLoadError", "Failed to load applicants")}{" "}
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => refetch()}>
            {t("actions.retry", "Retry")}
          </button>
        </div>
      )}

      {!isLoading && !isError && (
        <>
          <div className="op-filter-bar" style={{ marginBottom: "var(--op-space-4)" }}>
            <span className="op-filter-bar__label">{t("hr.recruitmentSummary", "Recruitment summary")}:</span>
            {STAGES.map(s => {
              const count = board[s.id]?.length ?? 0;
              if (count === 0) return null;
              return (
                <span key={s.id} className="op-badge op-badge--sm" style={{ background: s.color + "22", color: s.color }}>
                  {s.label}: {count}
                </span>
              );
            })}
          </div>

          {totalCount === 0 ? (
            <div className="op-section-card" style={{ padding: "var(--op-space-12)", textAlign: "center" }}>
              <div className="op-empty-icon" style={{ margin: "0 auto 1rem" }}>
                <Briefcase size={26} strokeWidth={1.5} color="var(--op-accent)" />
              </div>
              <div className="op-empty-title">{t("hr.noApplicants", "No applicants yet")}</div>
              <div className="op-empty-desc">{t("hr.noApplicantsDesc", "Add your first applicant to start building the pipeline")}</div>
              <button className="op-btn op-btn--primary op-btn--sm" style={{ marginTop: "var(--op-space-4)" }} onClick={() => setShowModal(true)}>
                + {t("hr.addApplicant", "Add Applicant")}
              </button>
            </div>
          ) : (
            <div
              className="op-kanban-board"
              style={{
                overflowX: "auto",
                paddingBottom: "var(--op-space-4)",
              }}
            >
              {STAGES.map(stage => {
                const stageApplicants = board[stage.id] ?? [];
                return (
                  <div key={stage.id} className="op-kanban-col">
                    <div className="op-kanban-col__header" style={{ border: "none", padding: 0, marginBottom: "var(--op-space-2)" }}>
                      <div className="op-kanban-col__header-left">
                        <div className="op-kanban-col__dot" style={{ width: 10, height: 10, background: stage.color }} />
                        <span className="op-kanban-col__title">{stage.label}</span>
                      </div>
                      <span className="op-kanban-col__count" style={{ background: stage.color + "22", color: stage.color }}>
                        {stageApplicants.length}
                      </span>
                    </div>
                    <div className="op-kanban-col__drop-zone">
                      {stageApplicants.length === 0 ? (
                        <div className="op-kanban-col__empty">{t("hr.emptyStage", "No applicants")}</div>
                      ) : (
                        stageApplicants.map(applicant => (
                          <ApplicantCard
                            key={applicant.id}
                            applicant={applicant}
                            jobTitle={postingById.get(applicant.jobPostingId)?.title}
                            onStageChange={(a, stage) => updateStage.mutate({ id: a.id, stage })}
                            onView={setSelectedApplicant}
                            pendingStage={updateStage.isPending}
                          />
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Add Applicant Modal */}
      {showModal && (
        <div className="op-overlay" onClick={handleClose}>
          <div className="op-card" style={{ maxWidth: "30rem", width: "100%", margin: "2rem auto" }} onClick={e => e.stopPropagation()}>
            <div className="op-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "var(--op-space-4)" }}>
              <h2 className="op-page-title">{t("hr.addApplicant", "Add Applicant")}</h2>
              <button className="op-btn op-btn--ghost op-btn--icon" onClick={handleClose} aria-label="Close"><X size={14} /></button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="op-card__body" style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)", padding: "0 var(--op-space-4) var(--op-space-4)" }}>
                <div className="op-form-field">
                  <label className="op-form-field__label" htmlFor="applicant-name">
                    {t("hr.applicantName", "Name")} <span className="op-form-field__req">*</span>
                  </label>
                  <input
                    id="applicant-name"
                    type="text"
                    className="op-input"
                    placeholder="Full name"
                    required
                    value={form.name}
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  />
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label" htmlFor="applicant-email">
                    {t("hr.applicantEmail", "Email")} <span className="op-form-field__req">*</span>
                  </label>
                  <input
                    id="applicant-email"
                    type="email"
                    className="op-input"
                    placeholder="email@example.com"
                    required
                    value={form.email}
                    onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                  />
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label" htmlFor="applicant-job">
                    {t("hr.jobPosting", "Job Posting")} <span className="op-form-field__req">*</span>
                  </label>
                  <select
                    id="applicant-job"
                    className="op-select"
                    required
                    value={form.jobPostingId}
                    onChange={e => setForm(f => ({ ...f, jobPostingId: e.target.value }))}
                  >
                    <option value="">{t("hr.selectPosting", "Select a job posting…")}</option>
                    {jobPostings.map(jp => (
                      <option key={jp.id} value={jp.id}>{jp.title}{jp.status === "open" ? "" : ` (${jp.status})`}</option>
                    ))}
                  </select>
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label" htmlFor="applicant-title">
                    {t("hr.applicantTitle", "Position Title")}
                  </label>
                  <input
                    id="applicant-title"
                    type="text"
                    className="op-input"
                    placeholder="e.g. Software Engineer"
                    value={form.title}
                    onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                  />
                </div>
                <div className="op-form-grid op-form-grid--2">
                  <div className="op-form-field">
                    <label className="op-form-field__label" htmlFor="applicant-phone">
                      {t("common.phone", "Phone")}
                    </label>
                    <input
                      id="applicant-phone"
                      type="text"
                      className="op-input"
                      placeholder="+1 555 000 0000"
                      value={form.phone}
                      onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                    />
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label" htmlFor="applicant-source">
                      {t("hr.applicantSource", "Source")}
                    </label>
                    <input
                      id="applicant-source"
                      type="text"
                      className="op-input"
                      placeholder="e.g. LinkedIn, Referral"
                      value={form.source}
                      onChange={e => setForm(f => ({ ...f, source: e.target.value }))}
                    />
                  </div>
                </div>
                {duplicate && (
                  <div className="op-alert op-alert--warning">
                    {t("hr.duplicateApplicant", "A candidate with this email already exists in the pipeline.")}
                  </div>
                )}
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--op-space-2)", padding: "var(--op-space-4)", borderTop: "1px solid var(--op-border)" }}>
                <button type="button" className="op-btn op-btn--secondary" onClick={handleClose}>
                  {t("common.cancel", "Cancel")}
                </button>
                <button type="submit" className="op-btn op-btn--primary" disabled={createApplicant.isPending}>
                  {createApplicant.isPending ? t("actions.saving", "Saving…") : t("hr.addApplicant", "Add Applicant")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Applicant detail modal */}
      {selectedApplicant && (
        <div className="op-overlay" onClick={() => setSelectedApplicant(null)}>
          <div className="op-card" style={{ maxWidth: "32rem", width: "100%", margin: "2rem auto" }} onClick={e => e.stopPropagation()}>
            <div className="op-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "var(--op-space-4)" }}>
              <h2 className="op-page-title">{selectedApplicant.name}</h2>
              <button className="op-btn op-btn--ghost op-btn--icon" onClick={() => setSelectedApplicant(null)} aria-label="Close"><X size={14} /></button>
            </div>
            <div className="op-card__body" style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-3)", padding: "0 var(--op-space-4) var(--op-space-4)" }}>
              <div className="op-inline op-inline--justify-between">
                <span className="op-text-sm op-text-muted">{t("common.email", "Email")}</span>
                <span className="op-font-medium">{selectedApplicant.email}</span>
              </div>
              <div className="op-inline op-inline--justify-between">
                <span className="op-text-sm op-text-muted">{t("hr.jobPosting", "Job Posting")}</span>
                <span className="op-font-medium">{postingById.get(selectedApplicant.jobPostingId)?.title ?? "—"}</span>
              </div>
              <div className="op-inline op-inline--justify-between">
                <span className="op-text-sm op-text-muted">{t("hr.stage", "Stage")}</span>
                <span className="op-badge op-badge--sm" style={{ background: "var(--op-accent-lt)", color: "var(--op-accent)" }}>
                  {selectedApplicant.stage.replace(/_/g, " ")}
                </span>
              </div>
              <div className="op-inline op-inline--justify-between">
                <span className="op-text-sm op-text-muted">{t("hr.appliedOn", "Applied")}</span>
                <span className="op-font-medium">
                  {selectedApplicant.applicationDate ? format(new Date(selectedApplicant.applicationDate), "MMM d, yyyy") : "—"}
                </span>
              </div>
              {selectedApplicant.expectedSalary && (
                <div className="op-inline op-inline--justify-between">
                  <span className="op-text-sm op-text-muted">{t("hr.expectedSalary", "Expected Salary")}</span>
                  <span className="op-font-medium">{selectedApplicant.expectedSalary}</span>
                </div>
              )}
              <button
                className="op-btn op-btn--secondary op-btn--sm"
                onClick={() => { setSelectedApplicant(null); navigate(`/hr/job-postings/${selectedApplicant.jobPostingId}`); }}
              >
                {t("hr.viewPosting", "View Job Posting")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
