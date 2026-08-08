import React, { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import {
  useListPerformanceReviews,
  getListPerformanceReviewsQueryKey,
  useCreatePerformanceReview,
} from "@workspace/api-client-react";
import type { PerformanceReview, CreatePerformanceReviewRequest } from "@workspace/api-client-react";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import { customFetch } from "@workspace/api-client-react";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";

// ── Types ─────────────────────────────────────────────────────────────────────

interface ReviewTemplate {
  id: string;
  name: string;
  description: string | null;
  sections: unknown;
  competencies: unknown;
  isActive: boolean;
  createdAt: string;
}

interface ReviewAssignment {
  id: string;
  reviewId: string;
  reviewerId: string;
  role: string;
  status: string;
  rating: number | null;
  feedback: string | null;
  submittedAt: string | null;
  createdAt: string;
}

// ── UserLookup ────────────────────────────────────────────────────────────────

interface UserResult {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

interface UserLookupProps {
  label: string;
  value: string; // userId stored in form
  onChange: (userId: string) => void;
  required?: boolean;
}

function UserLookup({ label, value, onChange, required }: UserLookupProps) {
  const [query, setQuery] = useState("");
  const [selectedName, setSelectedName] = useState("");
  const [results, setResults] = useState<UserResult[]>([]);
  const [open, setOpen] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  function handleInput(e: React.ChangeEvent<HTMLInputElement>) {
    const q = e.target.value;
    setQuery(q);
    // Clear selection when user types again
    if (value) {
      onChange("");
      setSelectedName("");
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (q.length < 2) {
      setResults([]);
      setOpen(false);
      return;
    }
    debounceRef.current = setTimeout(async () => {
      try {
        const raw = await customFetch(`/api/users?search=${encodeURIComponent(q)}&limit=8`);
        const data = raw as UserResult[] | { items?: UserResult[] };
        setResults(Array.isArray(data) ? data : (data as { items?: UserResult[] }).items ?? []);
        setOpen(true);
      } catch {
        // ignore
      }
    }, 250);
  }

  function handleSelect(user: UserResult) {
    onChange(user.id);
    setSelectedName(`${user.firstName} ${user.lastName}`);
    setQuery(`${user.firstName} ${user.lastName}`);
    setResults([]);
    setOpen(false);
  }

  const displayValue = selectedName || query;

  return (
    <div className="op-form-group" ref={containerRef} style={{ position: "relative" }}>
      <label className="op-form-label">{label}</label>
      <input
        className="op-input"
        value={displayValue}
        onChange={handleInput}
        onFocus={() => results.length > 0 && setOpen(true)}
        required={required}
        placeholder="Type a name or email…"
        autoComplete="off"
      />
      {/* Hidden input carries the userId for form validation */}
      <input type="hidden" value={value} />
      {open && results.length > 0 && (
        <ul className="op-dropdown-menu">
          {results.map(u => (
            <li
              key={u.id}
              onMouseDown={() => handleSelect(u)}
              className="op-dropdown-item"
              onMouseEnter={e => (e.currentTarget.style.background = "var(--op-accent-lt)")}
              onMouseLeave={e => (e.currentTarget.style.background = "")}
            >
              <span style={{ fontWeight: 500, fontSize: "var(--op-text-sm)" }}>
                {u.firstName} {u.lastName}
              </span>
              <span style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                {u.email}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── RatingStars ───────────────────────────────────────────────────────────────

function RatingStars({ rating }: { rating?: number | null }) {
  if (rating == null) return <span style={{ color: "var(--op-muted)" }}>—</span>;
  return (
    <span title={`${rating}/5`} style={{ color: "var(--op-warning)", letterSpacing: 1 }}>
      `${Math.round(rating)}/5`
    </span>
  );
}

function asArray(raw: unknown): unknown[] {
  return Array.isArray(raw) ? raw : [];
}

// ── PerformanceReviews ────────────────────────────────────────────────────────

export default function PerformanceReviews() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: reviews, isLoading } = useListPerformanceReviews();
  const createReview = useCreatePerformanceReview({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListPerformanceReviewsQueryKey() }) },
  });

  const [view, setView] = useState<"reviews" | "templates">("reviews");

  const { data: empMap } = useQuery<Record<string, string>>({
    queryKey: ["hr-employee-map"],
    queryFn: async () => {
      const raw = await api.get("/api/hr/employees");
      const list: { id: string; firstName?: string; lastName?: string; email?: string }[] = Array.isArray(raw.data) ? raw.data : raw.data?.items ?? raw.data?.employees ?? [];
      const map: Record<string, string> = {};
      for (const e of list) {
        map[e.id] = `${e.firstName ?? ""} ${e.lastName ?? ""}`.trim() || e.email || e.id.slice(0, 8);
      }
      return map;
    },
    staleTime: 120_000,
  });

  const empName = (id: string) => empMap?.[id] ?? id.slice(0, 8);

  const { data: templates = [] } = useQuery<ReviewTemplate[]>({
    queryKey: ["hr-review-templates"],
    queryFn: () => api.get("/api/hr/review-templates").then(r => asArray(r.data) as ReviewTemplate[]),
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<CreatePerformanceReviewRequest & { templateId?: string | null }>({
    employeeId: "",
    reviewerId: "",
    reviewPeriod: "",
    templateId: null,
  });

  const [expandedReviewId, setExpandedReviewId] = useState<string | null>(null);

  const list = Array.isArray(reviews) ? reviews as PerformanceReview[] : [];
  const draftCount = list.filter(r => r.status === "draft").length;
  const submittedCount = list.filter(r => r.status === "submitted").length;
  const acknowledgedCount = list.filter(r => r.status === "acknowledged").length;

  // Rating distribution: count reviews per rating 1–5
  const ratingDist = [1, 2, 3, 4, 5].map(rating => ({
    rating,
    count: list.filter(r => r.overallRating != null && Math.round(r.overallRating) === rating).length,
  }));
  const maxCount = Math.max(...ratingDist.map(d => d.count), 1);

  const columns: Column<PerformanceReview>[] = [
    {
      key: "employeeId",
      header: t("performance.employee", "Employee"),
      render: (v) => empName(v as string),
    },
    {
      key: "reviewerId",
      header: t("performance.reviewer", "Reviewer"),
      render: (v) => empName(v as string),
    },
    { key: "reviewPeriod", header: t("performance.period", "Period"), width: "120px" },
    {
      key: "overallRating",
      header: t("performance.rating", "Rating"),
      width: "110px",
      render: (v) => <RatingStars rating={v as number | null | undefined} />,
    },
    {
      key: "status",
      header: t("common.status", "Status"),
      width: "130px",
      render: (v) => {
        const s = v as string;
        const cls = s === "acknowledged" ? "op-badge--success" : s === "submitted" ? "op-badge--info" : "op-badge--neutral";
        return <span className={`op-badge ${cls}`}>{s}</span>;
      },
    },
    {
      key: "actions",
      header: "",
      width: "160px",
      render: (_, row) => (
        <button className="op-btn op-btn--ghost op-btn--xs" onClick={() => setExpandedReviewId(expandedReviewId === row.id ? null : row.id)}>
          {expandedReviewId === row.id ? "Close" : "Manage"}
        </button>
      ),
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createReview.mutate(
      {
        data: {
          employeeId: form.employeeId,
          reviewerId: form.reviewerId,
          reviewPeriod: form.reviewPeriod,
          templateId: form.templateId || undefined,
        } as CreatePerformanceReviewRequest,
      },
      {
        onSuccess: () => { setShowForm(false); setForm({ employeeId: "", reviewerId: "", reviewPeriod: "", templateId: null }); },
      },
    );
  }

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("hr.performanceReviews", "Performance Reviews")}</h1>
          <p className="op-page-subtitle">{t("hr.performanceReviewsSubtitle", "Track review cycles and ratings")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--primary" onClick={() => setShowForm(!showForm)}>
            + {t("performance.newReview", "New Review")}
          </button>
        </div>
      </div>

      <div className="op-tabs" style={{ marginBottom: "var(--op-space-4)" }}>
        <button className={`op-tab${view === "reviews" ? " op-tab--active" : ""}`} onClick={() => setView("reviews")}>
          Reviews
          <span className="op-tab-count">{list.length}</span>
        </button>
        <button className={`op-tab${view === "templates" ? " op-tab--active" : ""}`} onClick={() => setView("templates")}>
          Templates
          <span className="op-tab-count">{templates.length}</span>
        </button>
      </div>

      {view === "templates" ? (
        <TemplatesSection templates={templates} qc={qc} empName={empName} />
      ) : (
        <>
          {/* Stats */}
          <div className="op-stats-grid">
            <div className="op-stat-card">
              <div className="op-stat-card__icon" style={{ background: "var(--op-bg)" }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-muted)" strokeWidth="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                  <polyline points="14 2 14 8 20 8"/>
                </svg>
              </div>
              <div>
                <div className="op-stat-card__label">{t("performance.total", "Total")}</div>
                <div className="op-stat-card__value">{list.length}</div>
              </div>
            </div>
            <div className="op-stat-card">
              <div className="op-stat-card__icon" style={{ background: "var(--op-warning-bg)" }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-warning)" strokeWidth="2">
                  <circle cx="12" cy="12" r="10"/>
                  <polyline points="12 6 12 12 16 14"/>
                </svg>
              </div>
              <div>
                <div className="op-stat-card__label">{t("performance.draft", "Draft")}</div>
                <div className="op-stat-card__value">{draftCount}</div>
              </div>
            </div>
            <div className="op-stat-card">
              <div className="op-stat-card__icon" style={{ background: "var(--op-accent-lt)" }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-accent)" strokeWidth="2">
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
                </svg>
              </div>
              <div>
                <div className="op-stat-card__label">{t("performance.submitted", "Submitted")}</div>
                <div className="op-stat-card__value">{submittedCount}</div>
              </div>
            </div>
            <div className="op-stat-card">
              <div className="op-stat-card__icon" style={{ background: "var(--op-success-bg)" }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--op-success)" strokeWidth="2">
                  <polyline points="20 6 9 17 4 12"/>
                </svg>
              </div>
              <div>
                <div className="op-stat-card__label">{t("performance.acknowledged", "Acknowledged")}</div>
                <div className="op-stat-card__value">{acknowledgedCount}</div>
              </div>
            </div>
          </div>

          {/* Rating distribution chart */}
          <div className="op-section-card__header" style={{ marginTop: "var(--op-space-6)", marginBottom: "var(--op-space-3)" }}>
            <h2 className="op-section-card__title">{t("performance.ratingDistribution", "Rating Distribution")}</h2>
          </div>
          <div className="op-section-card" style={{ padding: "var(--op-space-4)", marginBottom: "var(--op-space-4)" }}>
            {ratingDist.map(({ rating, count }) => (
              <div
                key={rating}
                style={{ display: "flex", alignItems: "center", gap: "var(--op-space-3)", marginBottom: "var(--op-space-2)" }}
              >
                <span style={{ width: 60, fontSize: "var(--op-text-sm)", color: "var(--op-warning)", flexShrink: 0 }}>
                  {`${rating}/5`}
                </span>
                <div style={{ flex: 1, background: "var(--op-bg)", borderRadius: 4, height: 20, overflow: "hidden" }}>
                  <div
                    style={{
                      width: `${(count / maxCount) * 100}%`,
                      height: "100%",
                      background: "var(--op-warning)",
                      borderRadius: 4,
                      transition: "width 0.3s ease",
                      minWidth: count > 0 ? 4 : 0,
                    }}
                  />
                </div>
                <span style={{ width: 24, textAlign: "right", fontSize: "var(--op-text-sm)", color: "var(--op-muted)", flexShrink: 0 }}>
                  {count}
                </span>
              </div>
            ))}
            {list.filter(r => r.overallRating != null).length === 0 && (
              <p style={{ color: "var(--op-muted)", textAlign: "center", fontSize: "var(--op-text-sm)" }}>
                No ratings yet.
              </p>
            )}
          </div>

          <div className="op-section-card__header" style={{ marginTop: "var(--op-space-6)" }}>
            <h2 className="op-section-card__title">{t("performance.reviews", "Reviews")}</h2>
          </div>

          {showForm && (
            <form className="op-section-card" onSubmit={handleSubmit} style={{ marginBottom: "var(--op-space-6)" }}>
              <div className="op-grid--2">
                <UserLookup
                  label={t("performance.employeeId", "Employee")}
                  value={form.employeeId}
                  onChange={userId => setForm(f => ({ ...f, employeeId: userId }))}
                  required
                />
                <UserLookup
                  label={t("performance.reviewerId", "Reviewer")}
                  value={form.reviewerId}
                  onChange={userId => setForm(f => ({ ...f, reviewerId: userId }))}
                  required
                />
                <div className="op-form-group">
                  <label className="op-form-label">{t("performance.reviewPeriod", "Review Period")}</label>
                  <input
                    className="op-input"
                    value={form.reviewPeriod}
                    onChange={e => setForm(f => ({ ...f, reviewPeriod: e.target.value }))}
                    required
                    placeholder="e.g. Q1 2026"
                  />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("performance.template", "Template")}</label>
                  <select
                    className="op-input"
                    value={form.templateId ?? ""}
                    onChange={e => setForm(f => ({ ...f, templateId: e.target.value || null }))}
                  >
                    <option value="">No template</option>
                    {templates.filter(tp => tp.isActive).map(tp => (
                      <option key={tp.id} value={tp.id}>{tp.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
                <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createReview.isPending}>
                  {createReview.isPending ? "Saving…" : "Save"}
                </button>
                <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>
                  Cancel
                </button>
              </div>
            </form>
          )}

          <DataTable<PerformanceReview>
            columns={columns}
            data={list}
            loading={isLoading}
            emptyMessage={t("performance.noReviews", "No performance reviews found.")}
          />

          {expandedReviewId && (
            <AssignmentPanel
              reviewId={expandedReviewId}
              review={list.find(r => r.id === expandedReviewId)}
              qc={qc}
              empName={empName}
              onClose={() => setExpandedReviewId(null)}
            />
          )}
        </>
      )}
    </div>
  );
}

// ── Templates section ─────────────────────────────────────────────────────────

function TemplatesSection({ templates, qc, empName }: {
  templates: ReviewTemplate[];
  qc: ReturnType<typeof useQueryClient>;
  empName: (id: string) => string;
}) {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: "", description: "", isActive: true });
  const [editingId, setEditingId] = useState<string | null>(null);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["hr-review-templates"] });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    try {
      if (editingId) {
        await api.patch(`/api/hr/review-templates/${editingId}`, { name: form.name, description: form.description || null });
      } else {
        await api.post("/api/hr/review-templates", { name: form.name, description: form.description || null, isActive: form.isActive });
      }
      toast.success(editingId ? "Template updated" : "Template created");
      invalidate();
      setShowForm(false);
      setForm({ name: "", description: "", isActive: true });
      setEditingId(null);
    } catch {
      toast.error("Failed to save template");
    }
  };

  const toggleActive = async (tp: ReviewTemplate) => {
    try {
      await api.patch(`/api/hr/review-templates/${tp.id}`, { isActive: !tp.isActive });
      invalidate();
    } catch {
      toast.error("Failed to update template");
    }
  };

  const remove = async (tp: ReviewTemplate) => {
    if (!window.confirm(`Delete template "${tp.name}"?`)) return;
    try {
      await api.delete(`/api/hr/review-templates/${tp.id}`);
      toast.success("Template deleted");
      invalidate();
    } catch {
      toast.error("Failed to delete template");
    }
  };

  const columns: Column<ReviewTemplate>[] = [
    {
      key: "name",
      header: "Name",
      render: (v, row) => (
        <div>
          <div style={{ fontWeight: 500 }}>{v as string}</div>
          {row.description && <div style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>{row.description}</div>}
        </div>
      ),
    },
    {
      key: "isActive",
      header: "Status",
      width: "120px",
      render: (v) => (
        <span className={`op-badge ${v ? "op-badge--success" : "op-badge--neutral"}`}>
          {v ? "active" : "inactive"}
        </span>
      ),
    },
    {
      key: "createdAt",
      header: "Created",
      width: "120px",
      render: (v) => new Date(v as string).toLocaleDateString(),
    },
    {
      key: "actions",
      header: "",
      width: "200px",
      render: (_, row) => (
        <div style={{ display: "flex", gap: "var(--op-space-1)" }}>
          <button
            className="op-btn op-btn--ghost op-btn--xs"
            onClick={() => {
              setEditingId(row.id);
              setForm({ name: row.name, description: row.description ?? "", isActive: row.isActive });
              setShowForm(true);
            }}
          >
            Edit
          </button>
          <button className="op-btn op-btn--ghost op-btn--xs" onClick={() => toggleActive(row)}>
            {row.isActive ? "Deactivate" : "Activate"}
          </button>
          <button className="op-btn op-btn--ghost op-btn--xs op-btn--danger" onClick={() => remove(row)}>
            Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="op-section-card" style={{ padding: "var(--op-space-4)", marginBottom: "var(--op-space-6)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-3)", flexWrap: "wrap" }}>
          <span style={{ fontWeight: 600, fontSize: "var(--op-text-sm)" }}>
            Templates standardize review sections, competencies and scoring across review cycles.
          </span>
          <div style={{ marginLeft: "auto" }}>
            <button className="op-btn op-btn--primary op-btn--sm" onClick={() => { setEditingId(null); setForm({ name: "", description: "", isActive: true }); setShowForm(!showForm); }}>
              + New Template
            </button>
          </div>
        </div>
      </div>

      {showForm && (
        <form className="op-section-card" onSubmit={save} style={{ marginBottom: "var(--op-space-6)" }}>
          <div className="op-grid--2">
            <div className="op-form-group">
              <label className="op-form-label">Name *</label>
              <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required placeholder="e.g. Annual Review 2026" />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">Active</label>
              <select className="op-input" value={form.isActive ? "true" : "false"} onChange={e => setForm(f => ({ ...f, isActive: e.target.value === "true" }))}>
                <option value="true">Yes</option>
                <option value="false">No</option>
              </select>
            </div>
            <div className="op-form-group" style={{ gridColumn: "1 / -1" }}>
              <label className="op-form-label">Description</label>
              <input className="op-input" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="What this template covers" />
            </div>
          </div>
          <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
            <button type="submit" className="op-btn op-btn--primary op-btn--sm">{editingId ? "Save Changes" : "Create Template"}</button>
            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      )}

      <DataTable<ReviewTemplate>
        columns={columns}
        data={templates}
        emptyMessage="No templates yet — create one to standardize review cycles."
      />
    </div>
  );
}

// ── Assignment panel ──────────────────────────────────────────────────────────

function AssignmentPanel({ reviewId, review, qc, empName, onClose }: {
  reviewId: string;
  review: PerformanceReview | undefined;
  qc: ReturnType<typeof useQueryClient>;
  empName: (id: string) => string;
  onClose: () => void;
}) {
  const { data: assignments = [], isLoading } = useQuery<ReviewAssignment[]>({
    queryKey: ["hr-review-assignments", reviewId],
    queryFn: () => api.get(`/api/hr/performance-reviews/${reviewId}/assignments`).then(r => asArray(r.data) as ReviewAssignment[]),
  });

  const [newReviewerId, setNewReviewerId] = useState("");
  const [role, setRole] = useState("manager");

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["hr-review-assignments", reviewId] });
    qc.invalidateQueries({ queryKey: getListPerformanceReviewsQueryKey() });
  };

  const addAssignment = async () => {
    if (!newReviewerId) return;
    try {
      await api.post(`/api/hr/performance-reviews/${reviewId}/assignments`, { reviewerId: newReviewerId, role });
      toast.success("Reviewer assigned");
      setNewReviewerId("");
      invalidate();
    } catch {
      toast.error("Failed to add reviewer");
    }
  };

  const submitAssignment = async (a: ReviewAssignment, rating: number) => {
    try {
      await api.patch(`/api/hr/performance-reviews/${reviewId}/assignments/${a.id}`, { status: "submitted", rating });
      toast.success("Assignment submitted");
      invalidate();
    } catch {
      toast.error("Assignment is already submitted");
    }
  };

  const submitReview = async () => {
    try {
      await api.post(`/api/hr/performance-reviews/${reviewId}/submit`, {});
      toast.success("Review submitted");
      invalidate();
      onClose();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg ?? "Submit failed");
    }
  };

  if (!review) return null;

  const submittedCount = assignments.filter(a => a.status === "submitted").length;
  const canSubmit = review.status === "draft" && submittedCount > 0;

  return (
    <div className="op-section-card" style={{ marginTop: "var(--op-space-6)", padding: "var(--op-space-4)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-3)", marginBottom: "var(--op-space-4)", flexWrap: "wrap" }}>
        <div>
          <h3 style={{ margin: 0, fontWeight: 600, fontSize: "var(--op-text-base)" }}>Manage review — {empName(review.employeeId)}</h3>
          <div style={{ color: "var(--op-muted)", fontSize: "var(--op-text-xs)", marginTop: 2 }}>
            {review.reviewPeriod} · status <span className={`op-badge ${review.status === "acknowledged" ? "op-badge--success" : review.status === "submitted" ? "op-badge--info" : "op-badge--neutral"}`}>{review.status}</span>
            {review.status === "draft" && (
              <span className="op-badge op-badge--warning" style={{ marginLeft: "var(--op-space-2)" }}>
                {submittedCount}/{assignments.length} assignments submitted
              </span>
            )}
          </div>
        </div>
        <div style={{ marginLeft: "auto", display: "flex", gap: "var(--op-space-2)" }}>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={onClose}>Close</button>
          <button className="op-btn op-btn--primary op-btn--sm" disabled={!canSubmit} onClick={submitReview}>
            Submit Review
          </button>
        </div>
      </div>

      <div className="op-grid--2" style={{ marginBottom: "var(--op-space-4)" }}>
        <UserLookup label="Add reviewer" value={newReviewerId} onChange={setNewReviewerId} />
        <div className="op-form-group">
          <label className="op-form-label">Role</label>
          <div style={{ display: "flex", gap: "var(--op-space-2)" }}>
            <select className="op-input" value={role} onChange={e => setRole(e.target.value)}>
              <option value="manager">Manager</option>
              <option value="self">Self</option>
              <option value="peer">Peer</option>
              <option value="360">360</option>
            </select>
            <button className="op-btn op-btn--primary op-btn--sm" onClick={addAssignment} disabled={!newReviewerId}>
              Add
            </button>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="op-loading"><span className="op-spinner" /></div>
      ) : assignments.length === 0 ? (
        <p style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)" }}>No reviewers assigned yet.</p>
      ) : (
        <DataTable<ReviewAssignment>
          columns={[
            { key: "reviewerId", header: "Reviewer", render: (v) => empName(v as string) },
            { key: "role", header: "Role", width: "100px" },
            {
              key: "status",
              header: "Status",
              width: "110px",
              render: (v) => (
                <span className={`op-badge ${v === "submitted" ? "op-badge--success" : v === "acknowledged" ? "op-badge--info" : "op-badge--neutral"}`}>
                  {v as string}
                </span>
              ),
            },
            {
              key: "rating",
              header: "Rating",
              width: "80px",
              render: (v) => (v != null ? `${v}/5` : "—"),
            },
            {
              key: "actions",
              header: "",
              width: "180px",
              render: (_, row) =>
                row.status === "submitted" || row.status === "acknowledged" ? (
                  <span style={{ color: "var(--op-muted)", fontSize: "var(--op-text-xs)" }}>
                    {row.submittedAt ? `submitted ${new Date(row.submittedAt).toLocaleDateString()}` : ""}
                  </span>
                ) : (
                  <RateAssignment assignment={row} reviewId={reviewId} onRate={submitAssignment} />
                ),
            },
          ]}
          data={assignments}
          loading={isLoading}
          emptyMessage="No assignments"
        />
      )}
    </div>
  );
}

// ── RateAssignment ────────────────────────────────────────────────────────────

function RateAssignment({ assignment, reviewId, onRate }: {
  assignment: ReviewAssignment;
  reviewId: string;
  onRate: (a: ReviewAssignment, rating: number) => void;
}) {
  const [rating, setRating] = useState<number>(assignment.rating ?? 3);
  return (
    <div style={{ display: "flex", gap: "var(--op-space-1)", alignItems: "center" }}>
      <select
        className="op-input op-input--sm"
        value={rating}
        onChange={e => setRating(parseInt(e.target.value, 10))}
        style={{ width: 70 }}
      >
        {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}/5</option>)}
      </select>
      <button className="op-btn op-btn--ghost op-btn--xs" onClick={() => onRate(assignment, rating)}>
        Submit
      </button>
    </div>
  );
}
