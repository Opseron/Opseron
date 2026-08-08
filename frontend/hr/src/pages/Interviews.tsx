import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, X, Star } from "lucide-react";
import { format } from "date-fns";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";

interface Applicant {
  id: string;
  name: string;
  email: string;
  jobPostingId: string;
  stage: string;
}

interface Employee {
  id: string;
  firstName: string;
  lastName: string;
}

interface Interview {
  id: string;
  applicantId: string;
  jobPostingId: string | null;
  round: number;
  stageEnum: string | null;
  scheduledAt: string | null;
  durationMinutes: number | null;
  location: string | null;
  meetingUrl: string | null;
  status: string;
  interviewerIds: string[];
  createdAt: string;
}

interface Feedback {
  id: string;
  interviewId: string;
  interviewerId: string | null;
  rating: number | null;
  scores: Record<string, unknown> | null;
  feedback: string | null;
  submittedAt: string | null;
}

const STATUS_BADGE: Record<string, string> = {
  scheduled: "op-badge--info",
  in_progress: "op-badge--warning",
  completed: "op-badge--success",
  cancelled: "op-badge--neutral",
  no_show: "op-badge--danger",
};

const EMPTY_SCHEDULE = {
  applicantId: "",
  round: "1",
  scheduledAt: "",
  durationMinutes: "60",
  location: "",
  meetingUrl: "",
  interviewerIds: [] as string[],
};

function Stars({ rating }: { rating: number | null }) {
  return (
    <span aria-label={`Rating ${rating ?? 0} of 5`}>
      {[1, 2, 3, 4, 5].map(n => (
        <span key={n} style={{ display: "inline-flex" }}>
          <Star
            size={16}
            color={(rating ?? 0) >= n ? "var(--op-warning)" : "var(--op-border)"}
            fill={(rating ?? 0) >= n ? "var(--op-warning)" : "transparent"}
          />
        </span>
      ))}
    </span>
  );
}

export default function Interviews() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduleForm, setScheduleForm] = useState(EMPTY_SCHEDULE);
  const [feedbackFor, setFeedbackFor] = useState<string | null>(null);
  const [addFeedbackFor, setAddFeedbackFor] = useState<string | null>(null);
  const [rating, setRating] = useState(0);
  const [feedbackText, setFeedbackText] = useState("");
  const [interviewerId, setInterviewerId] = useState("");

  const { data: interviews = [], isLoading, isError, refetch } = useQuery<Interview[]>({
    queryKey: ["hr-interviews"],
    queryFn: () => api.get("/api/hr/interviews").then(r => Array.isArray(r.data) ? r.data : r.data?.items ?? r.data?.interviews ?? []),
  });

  const { data: applicants = [] } = useQuery<Applicant[]>({
    queryKey: ["hr-applicants"],
    queryFn: () => api.get("/api/hr/applicants").then(r => Array.isArray(r.data) ? r.data : r.data?.items ?? []),
  });

  const { data: employees = [] } = useQuery<Employee[]>({
    queryKey: ["hr-employees"],
    queryFn: () => api.get("/api/hr/employees").then(r => Array.isArray(r.data) ? r.data : r.data?.employees ?? r.data?.items ?? []),
  });

  const { data: feedbacks = [] } = useQuery<Feedback[]>({
    queryKey: ["hr-interview-feedback", feedbackFor],
    queryFn: () => api.get(`/api/hr/interviews/${feedbackFor}/feedback`).then(r => Array.isArray(r.data) ? r.data : r.data?.items ?? []),
    enabled: !!feedbackFor,
  });

  const applicantById = new Map(applicants.map(a => [a.id, a]));
  const employeeById = new Map(employees.map(e => [e.id, e]));
  const employeeName = (id: string | null | undefined) =>
    id ? (employeeById.get(id) ? `${employeeById.get(id)!.firstName} ${employeeById.get(id)!.lastName}` : null) : null;

  const invalidate = () => qc.invalidateQueries({ queryKey: ["hr-interviews"] });

  const createInterview = useMutation({
    mutationFn: (data: typeof EMPTY_SCHEDULE) => {
      const applicant = applicantById.get(data.applicantId);
      return api.post("/api/hr/interviews", {
        applicantId: data.applicantId,
        jobPostingId: applicant?.jobPostingId ?? null,
        round: Number(data.round) || 1,
        scheduledAt: data.scheduledAt ? new Date(data.scheduledAt).toISOString() : null,
        durationMinutes: Number(data.durationMinutes) || null,
        location: data.location || null,
        meetingUrl: data.meetingUrl || null,
        interviewerIds: data.interviewerIds,
      });
    },
    onSuccess: () => {
      invalidate();
      toast.success(t("hr.interviewScheduled", "Interview scheduled"));
      setScheduleForm(EMPTY_SCHEDULE);
      setShowSchedule(false);
    },
    onError: () => toast.error(t("hr.interviewScheduleError", "Failed to schedule interview")),
  });

  const addFeedback = useMutation({
    mutationFn: (interviewId: string) =>
      api.post(`/api/hr/interviews/${interviewId}/feedback`, {
        interviewerId: interviewerId || undefined,
        rating: rating || undefined,
        feedback: feedbackText || undefined,
      }),
    onSuccess: () => {
      if (feedbackFor) qc.invalidateQueries({ queryKey: ["hr-interview-feedback", feedbackFor] });
      toast.success(t("hr.feedbackAdded", "Feedback submitted"));
      setRating(0);
      setFeedbackText("");
      setInterviewerId("");
      setAddFeedbackFor(null);
    },
    onError: () => toast.error(t("hr.feedbackError", "Failed to submit feedback")),
  });

  function toggleInterviewer(id: string) {
    setScheduleForm(f => ({
      ...f,
      interviewerIds: f.interviewerIds.includes(id)
        ? f.interviewerIds.filter(i => i !== id)
        : [...f.interviewerIds, id],
    }));
  }

  const sorted = [...interviews].sort((a, b) => new Date(b.scheduledAt ?? b.createdAt).getTime() - new Date(a.scheduledAt ?? a.createdAt).getTime());

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div className="op-page-header-left">
          <div className="op-title-row">
            <CalendarClock size={18} color="var(--op-accent)" />
            <h1 className="op-page-title">{t("hr.interviews", "Interviews")}</h1>
          </div>
          <p className="op-page-subtitle">{t("hr.interviewsSubtitle", "Schedule interviews and collect interviewer feedback")}</p>
        </div>
        <div className="op-header-actions">
          <span className="op-badge op-badge--neutral">{interviews.length} interviews</span>
          <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowSchedule(true)}>
            + {t("hr.scheduleInterview", "Schedule Interview")}
          </button>
        </div>
      </div>

      {isLoading && <div className="op-spinner" style={{ margin: "2rem auto" }} />}

      {isError && (
        <div className="op-alert op-alert--danger">
          {t("hr.interviewsLoadError", "Failed to load interviews")}{" "}
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => refetch()}>
            {t("actions.retry", "Retry")}
          </button>
        </div>
      )}

      {!isLoading && !isError && (
        <div className="op-section-card">
          {sorted.length === 0 ? (
            <div className="op-empty" style={{ padding: "var(--op-space-12)" }}>
              <div className="op-empty-icon"><CalendarClock size={26} strokeWidth={1.5} color="var(--op-accent)" /></div>
              <div className="op-empty-title">{t("hr.noInterviews", "No interviews scheduled")}</div>
              <div className="op-empty-desc">{t("hr.noInterviewsDesc", "Schedule your first interview to get started")}</div>
              <button className="op-btn op-btn--primary op-btn--sm" style={{ marginTop: "var(--op-space-4)" }} onClick={() => setShowSchedule(true)}>
                + {t("hr.scheduleInterview", "Schedule Interview")}
              </button>
            </div>
          ) : (
            <div className="op-table-wrapper">
              <table className="op-table">
                <thead>
                  <tr>
                    <th>{t("hr.applicant", "Applicant")}</th>
                    <th>{t("hr.round", "Round")}</th>
                    <th>{t("hr.scheduledAt", "Scheduled")}</th>
                    <th>{t("hr.duration", "Duration")}</th>
                    <th>{t("hr.interviewLocation", "Location / Link")}</th>
                    <th>{t("hr.interviewers", "Interviewers")}</th>
                    <th>{t("common.status", "Status")}</th>
                    <th>{t("common.actions", "Actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map(iv => {
                    const applicant = applicantById.get(iv.applicantId);
                    return (
                      <tr key={iv.id}>
                        <td style={{ fontWeight: 600, color: "var(--op-accent)" }}>{applicant?.name ?? iv.applicantId}</td>
                        <td style={{ color: "var(--op-muted)" }}>Round {iv.round}</td>
                        <td style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                          {iv.scheduledAt ? format(new Date(iv.scheduledAt), "MMM d, yyyy h:mm a") : "—"}
                        </td>
                        <td style={{ color: "var(--op-muted)" }}>{iv.durationMinutes ? `${iv.durationMinutes} min` : "—"}</td>
                        <td style={{ color: "var(--op-muted)", fontSize: "var(--op-text-xs)" }}>
                          {iv.location ? iv.location : iv.meetingUrl ? <a href={iv.meetingUrl} target="_blank" rel="noreferrer" style={{ color: "var(--op-accent)" }}>Join link</a> : "—"}
                        </td>
                        <td style={{ color: "var(--op-muted)", fontSize: "var(--op-text-xs)" }}>
                          {iv.interviewerIds && iv.interviewerIds.length > 0
                            ? iv.interviewerIds.map(id => employeeName(id) ?? id).join(", ")
                            : "—"}
                        </td>
                        <td>
                          <span className={`op-badge ${STATUS_BADGE[iv.status] || "op-badge--neutral"}`}>
                            {iv.status.replace(/_/g, " ")}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: "var(--op-space-2)" }}>
                            <button className="op-btn op-btn--secondary op-btn--xs" onClick={() => setFeedbackFor(iv.id)}>
                              {t("hr.viewFeedback", "Feedback")}
                            </button>
                            <button className="op-btn op-btn--primary op-btn--xs" onClick={() => setAddFeedbackFor(iv.id)}>
                              {t("hr.addFeedback", "Add")}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Schedule Interview Modal */}
      {showSchedule && (
        <div className="op-overlay" onClick={() => setShowSchedule(false)}>
          <div
            className="op-card"
            style={{ maxWidth: "34rem", width: "100%", maxHeight: "90vh", overflowY: "auto", margin: "2rem auto" }}
            onClick={e => e.stopPropagation()}
          >
            <div className="op-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "var(--op-space-4)" }}>
              <h2 className="op-page-title">{t("hr.scheduleInterview", "Schedule Interview")}</h2>
              <button className="op-btn op-btn--ghost op-btn--icon" onClick={() => setShowSchedule(false)} aria-label="Close"><X size={14} /></button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); createInterview.mutate(scheduleForm); }}>
              <div className="op-card__body" style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)", padding: "0 var(--op-space-4) var(--op-space-4)" }}>
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("hr.applicant", "Applicant")} <span className="op-form-field__req">*</span></label>
                  <select className="op-select" required value={scheduleForm.applicantId} onChange={e => setScheduleForm(f => ({ ...f, applicantId: e.target.value }))}>
                    <option value="">{t("hr.selectApplicant", "Select applicant…")}</option>
                    {applicants.map(a => (
                      <option key={a.id} value={a.id}>{a.name} ({a.email})</option>
                    ))}
                  </select>
                </div>
                <div className="op-form-grid op-form-grid--2">
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.round", "Round")}</label>
                    <input type="number" min={1} className="op-input" value={scheduleForm.round} onChange={e => setScheduleForm(f => ({ ...f, round: e.target.value }))} />
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.duration", "Duration (minutes)")}</label>
                    <input type="number" min={5} className="op-input" value={scheduleForm.durationMinutes} onChange={e => setScheduleForm(f => ({ ...f, durationMinutes: e.target.value }))} />
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.scheduledAt", "Date & Time")}</label>
                    <input type="datetime-local" className="op-input" value={scheduleForm.scheduledAt} onChange={e => setScheduleForm(f => ({ ...f, scheduledAt: e.target.value }))} />
                  </div>
                  <div className="op-form-field">
                    <label className="op-form-field__label">{t("hr.interviewLocation", "Location")}</label>
                    <input className="op-input" value={scheduleForm.location} onChange={e => setScheduleForm(f => ({ ...f, location: e.target.value }))} />
                  </div>
                  <div className="op-form-field" style={{ gridColumn: "1 / -1" }}>
                    <label className="op-form-field__label">{t("hr.meetingUrl", "Meeting URL")}</label>
                    <input type="url" className="op-input" placeholder="https://meet.example.com/…" value={scheduleForm.meetingUrl} onChange={e => setScheduleForm(f => ({ ...f, meetingUrl: e.target.value }))} />
                  </div>
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("hr.interviewers", "Interviewers")}</label>
                  {employees.length === 0 ? (
                    <div className="op-text-muted" style={{ fontSize: "var(--op-text-sm)" }}>{t("hr.noEmployees", "No employees available")}</div>
                  ) : (
                    <div className="op-form-grid op-form-grid--2">
                      {employees.map(emp => (
                        <label key={emp.id} className="op-inline op-inline--align-center" style={{ fontSize: "var(--op-text-sm)", gap: "var(--op-space-2)", cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={scheduleForm.interviewerIds.includes(emp.id)}
                            onChange={() => toggleInterviewer(emp.id)}
                          />
                          <span>{emp.firstName} {emp.lastName}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--op-space-2)", padding: "var(--op-space-4)", borderTop: "1px solid var(--op-border)" }}>
                <button type="button" className="op-btn op-btn--secondary" onClick={() => setShowSchedule(false)}>
                  {t("common.cancel", "Cancel")}
                </button>
                <button type="submit" className="op-btn op-btn--primary" disabled={createInterview.isPending}>
                  {createInterview.isPending ? t("actions.saving", "Saving…") : t("hr.scheduleInterview", "Schedule")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Feedback Modal */}
      {feedbackFor && (
        <div className="op-overlay" onClick={() => setFeedbackFor(null)}>
          <div
            className="op-card"
            style={{ maxWidth: "34rem", width: "100%", maxHeight: "90vh", overflowY: "auto", margin: "2rem auto" }}
            onClick={e => e.stopPropagation()}
          >
            <div className="op-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "var(--op-space-4)" }}>
              <h2 className="op-page-title">{t("hr.interviewFeedback", "Interview Feedback")}</h2>
              <button className="op-btn op-btn--ghost op-btn--icon" onClick={() => setFeedbackFor(null)} aria-label="Close"><X size={14} /></button>
            </div>
            <div className="op-card__body" style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-3)", padding: "0 var(--op-space-4) var(--op-space-4)" }}>
              {feedbacks.length === 0 ? (
                <div className="op-kanban-col__empty">{t("hr.noFeedback", "No feedback submitted yet")}</div>
              ) : (
                feedbacks.map(fb => (
                  <div key={fb.id} className="op-section-card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--op-space-2)" }}>
                      <Stars rating={fb.rating} />
                      <span style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                        {fb.submittedAt ? format(new Date(fb.submittedAt), "MMM d, yyyy") : "—"}
                      </span>
                    </div>
                    {employeeName(fb.interviewerId) && (
                      <div style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)", marginBottom: "var(--op-space-2)" }}>
                        {employeeName(fb.interviewerId)}
                      </div>
                    )}
                    <div style={{ fontSize: "var(--op-text-sm)", whiteSpace: "pre-wrap" }}>{fb.feedback || "—"}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Feedback Modal */}
      {addFeedbackFor && (
        <div className="op-overlay" onClick={() => setAddFeedbackFor(null)}>
          <div
            className="op-card"
            style={{ maxWidth: "30rem", width: "100%", margin: "2rem auto" }}
            onClick={e => e.stopPropagation()}
          >
            <div className="op-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "var(--op-space-4)" }}>
              <h2 className="op-page-title">{t("hr.addFeedback", "Add Feedback")}</h2>
              <button className="op-btn op-btn--ghost op-btn--icon" onClick={() => setAddFeedbackFor(null)} aria-label="Close"><X size={14} /></button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); addFeedback.mutate(addFeedbackFor); }}>
              <div className="op-card__body" style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)", padding: "0 var(--op-space-4) var(--op-space-4)" }}>
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("hr.rating", "Rating (1-5)")}</label>
                  <div style={{ display: "flex", gap: "var(--op-space-1)", cursor: "pointer" }}>
                    {[1, 2, 3, 4, 5].map(n => (
                      <button
                        key={n}
                        type="button"
                        aria-label={`${n} star${n > 1 ? "s" : ""}`}
                        onClick={() => setRating(n)}
                        style={{
                          border: "none",
                          background: "transparent",
                          cursor: "pointer",
                          color: rating >= n ? "var(--op-warning)" : "var(--op-border)",
                          padding: "0 var(--op-space-1)",
                        }}
                      >
                        <Star
                          size={20}
                          color={rating >= n ? "var(--op-warning)" : "var(--op-border)"}
                          fill={rating >= n ? "var(--op-warning)" : "transparent"}
                        />
                      </button>
                    ))}
                  </div>
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("hr.interviewer", "Interviewer")}</label>
                  <select className="op-select" value={interviewerId} onChange={e => setInterviewerId(e.target.value)}>
                    <option value="">{t("hr.selectInterviewer", "Select interviewer…")}</option>
                    {employees.map(emp => (
                      <option key={emp.id} value={emp.id}>{emp.firstName} {emp.lastName}</option>
                    ))}
                  </select>
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label">{t("hr.feedbackText", "Feedback")}</label>
                  <textarea className="op-input" rows={4} value={feedbackText} onChange={e => setFeedbackText(e.target.value)} placeholder={t("hr.feedbackPlaceholder", "Notes on the candidate…")} />
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--op-space-2)", padding: "var(--op-space-4)", borderTop: "1px solid var(--op-border)" }}>
                <button type="button" className="op-btn op-btn--secondary" onClick={() => setAddFeedbackFor(null)}>
                  {t("common.cancel", "Cancel")}
                </button>
                <button type="submit" className="op-btn op-btn--primary" disabled={addFeedback.isPending}>
                  {addFeedback.isPending ? t("actions.saving", "Saving…") : t("hr.submitFeedback", "Submit Feedback")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
