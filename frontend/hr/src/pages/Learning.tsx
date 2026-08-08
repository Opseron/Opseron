import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { GraduationCap } from "lucide-react";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { useHrEmployees, employeeDisplayName } from "../lib/useHrEmployees";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface TrainingCourse {
  id: string;
  tenantId: string;
  title: string;
  description: string | null;
  category: string | null;
  durationHours: string | null;
  provider: string | null;
  url: string | null;
  isMandatory: boolean;
  createdAt: string;
}

export interface TrainingEnrollment {
  id: string;
  tenantId: string;
  courseId: string;
  employeeId: string;
  enrolledAt: string;
  completedAt: string | null;
  score: string | null;
  certificateUrl: string | null;
  status: string;
  course?: TrainingCourse | null;
}

export interface Certification {
  id: string;
  tenantId: string;
  employeeId: string;
  name: string;
  issuer: string | null;
  issueDate: string | null;
  expiryDate: string | null;
  credentialUrl: string | null;
  isActive: boolean;
  createdAt: string;
  expired?: boolean;
  daysUntilExpiry?: number | null;
}

export interface LearningPath {
  id: string;
  tenantId: string;
  name: string;
  description: string | null;
  courseIds: string[];
  isActive: boolean;
  createdAt: string;
}

interface CourseForm {
  title: string;
  description: string;
  category: string;
  durationHours: string;
  provider: string;
  url: string;
  isMandatory: boolean;
}

const EMPTY_COURSE_FORM: CourseForm = {
  title: "",
  description: "",
  category: "",
  durationHours: "",
  provider: "",
  url: "",
  isMandatory: false,
};

interface CertForm {
  employeeId: string;
  name: string;
  issuer: string;
  issueDate: string;
  expiryDate: string;
  credentialUrl: string;
  isActive: boolean;
}

const EMPTY_CERT_FORM: CertForm = {
  employeeId: "",
  name: "",
  issuer: "",
  issueDate: "",
  expiryDate: "",
  credentialUrl: "",
  isActive: true,
};

interface PathForm {
  name: string;
  description: string;
  courseIds: string[];
  isActive: boolean;
}

const EMPTY_PATH_FORM: PathForm = { name: "", description: "", courseIds: [], isActive: true };

const ENROLLMENT_STATUS_BADGE: Record<string, string> = {
  enrolled: "op-badge--info",
  in_progress: "op-badge--warning",
  completed: "op-badge--success",
  failed: "op-badge--danger",
  expired: "op-badge--neutral",
};

function asArray(raw: unknown): unknown[] {
  return Array.isArray(raw) ? raw : [];
}

type TabKey = "courses" | "enrollments" | "certifications" | "skill-matrix" | "paths";

// ── Learning page ─────────────────────────────────────────────────────────────

export default function Learning() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: employees } = useHrEmployees();
  const empList = employees ?? [];

  const [tab, setTab] = useState<TabKey>("courses");
  const [courseSearch, setCourseSearch] = useState("");

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: "courses", label: t("hr.courses", "Courses") },
    { key: "enrollments", label: t("hr.enrollments", "Enrollments") },
    { key: "certifications", label: t("hr.certifications", "Certifications") },
    { key: "skill-matrix", label: t("hr.skillMatrix", "Skill Matrix") },
    { key: "paths", label: t("hr.learningPaths", "Learning Paths") },
  ];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div className="op-page-header-left">
          <div className="op-title-row">
            <GraduationCap size={18} color="var(--op-accent)" />
            <h1 className="op-page-title">{t("hr.learning", "Learning & Certifications")}</h1>
          </div>
          <p className="op-page-subtitle">{t("hr.learningSubtitle", "Manage training courses, certifications, and skills")}</p>
        </div>
      </div>

      <div className="op-tabs">
        {tabs.map(tabItem => (
          <button
            key={tabItem.key}
            className={`op-tab${tab === tabItem.key ? " op-tab--active" : ""}`}
            onClick={() => setTab(tabItem.key)}
          >
            {tabItem.label}
          </button>
        ))}
      </div>

      {tab === "courses" && (
        <CoursesTab
          search={courseSearch}
          onSearchChange={setCourseSearch}
          employees={empList}
        />
      )}
      {tab === "enrollments" && <EnrollmentsTab employees={empList} />}
      {tab === "certifications" && <CertificationsTab employees={empList} />}
      {tab === "skill-matrix" && <SkillMatrixTab employees={empList} />}
      {tab === "paths" && <LearningPathsTab employees={empList} />}
    </div>
  );
}

// ── Courses tab ───────────────────────────────────────────────────────────────

function CoursesTab({ search, onSearchChange, employees }: { search: string; onSearchChange: (v: string) => void; employees: ReturnType<typeof useHrEmployees>["data"] }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const empList = employees ?? [];

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CourseForm>(EMPTY_COURSE_FORM);
  const [enrollCourse, setEnrollCourse] = useState<TrainingCourse | null>(null);
  const [assignCourse, setAssignCourse] = useState<TrainingCourse | null>(null);

  const { data: courses = [], isLoading } = useQuery<TrainingCourse[]>({
    queryKey: ["hr-training-courses"],
    queryFn: () => api.get("/api/hr/training-courses").then(r => asArray(r.data) as TrainingCourse[]),
  });

  const createCourse = useMutation({
    mutationFn: (data: CourseForm) => api.post("/api/hr/training-courses", { ...data, durationHours: data.durationHours ? String(data.durationHours) : null, url: data.url || null, description: data.description || null, category: data.category || null, provider: data.provider || null }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-training-courses"] }); toast.success(t("hr.courseCreated", "Course created")); setShowForm(false); setEditingId(null); setForm(EMPTY_COURSE_FORM); },
    onError: () => toast.error(t("hr.courseCreateError", "Failed to create course")),
  });

  const updateCourse = useMutation({
    mutationFn: ({ id, data }: { id: string; data: CourseForm }) => api.patch(`/api/hr/training-courses/${id}`, { ...data, durationHours: data.durationHours ? String(data.durationHours) : null, url: data.url || null, description: data.description || null, category: data.category || null, provider: data.provider || null }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-training-courses"] }); toast.success(t("hr.courseUpdated", "Course updated")); setShowForm(false); setEditingId(null); setForm(EMPTY_COURSE_FORM); },
    onError: () => toast.error(t("hr.courseUpdateError", "Failed to update course")),
  });

  const deleteCourse = useMutation({
    mutationFn: (id: string) => api.delete(`/api/hr/training-courses/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-training-courses"] }); toast.success(t("hr.courseDeleted", "Course deleted")); },
    onError: () => toast.error(t("hr.courseDeleteError", "Failed to delete course")),
  });

  const enroll = useMutation({
    mutationFn: ({ courseId, employeeId }: { courseId: string; employeeId: string }) => api.post(`/api/hr/training-courses/${courseId}/enroll`, { employeeId }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-training-courses"] }); toast.success(t("hr.enrolled", "Employee enrolled")); setEnrollCourse(null); },
    onError: () => toast.error(t("hr.enrollError", "Failed to enroll. They may already be enrolled.")),
  });

  const assign = useMutation({
    mutationFn: ({ courseId, employeeIds }: { courseId: string; employeeIds: string[] }) => api.post(`/api/hr/training-courses/${courseId}/assign`, { employeeIds }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-training-courses"] }); toast.success(t("hr.assigned", "Course assigned")); setAssignCourse(null); },
    onError: () => toast.error(t("hr.assignError", "Failed to assign course")),
  });

  const filtered = courses.filter(c => {
    if (!search) return true;
    const q = search.toLowerCase();
    return c.title.toLowerCase().includes(q) || (c.category ?? "").toLowerCase().includes(q) || (c.provider ?? "").toLowerCase().includes(q);
  });

  const mandatoryCount = courses.filter(c => c.isMandatory).length;

  return (
    <div style={{ marginTop: "var(--op-space-5)" }}>
      {/* toolbar */}
      <div className="op-toolbar" style={{ border: "1px solid var(--op-border)", borderRadius: "var(--op-radius-lg)", marginBottom: "var(--op-space-4)" }}>
        <div className="op-search-wrap">
          <input
            className="op-search-input"
            placeholder={t("hr.searchCourses", "Search courses…")}
            value={search}
            onChange={e => onSearchChange(e.target.value)}
          />
        </div>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => { setEditingId(null); setForm(EMPTY_COURSE_FORM); setShowForm(s => !s); }}>
          + {t("hr.newCourse", "New Course")}
        </button>
      </div>

      <div className="op-stats-grid" style={{ marginBottom: "var(--op-space-4)" }}>
        <div className="op-stat-card">
          <div className="op-stat-card__label">{t("hr.totalCourses", "Total Courses")}</div>
          <div className="op-stat-card__value">{courses.length}</div>
        </div>
        <div className="op-stat-card">
          <div className="op-stat-card__label">{t("hr.mandatoryCourses", "Mandatory")}</div>
          <div className="op-stat-card__value">{mandatoryCount}</div>
        </div>
        <div className="op-stat-card">
          <div className="op-stat-card__label">{t("hr.categories", "Categories")}</div>
          <div className="op-stat-card__value">{new Set(courses.map(c => c.category).filter(Boolean)).size}</div>
        </div>
      </div>

      {showForm && (
        <form
          className="op-section-card"
          style={{ marginBottom: "var(--op-space-6)" }}
          onSubmit={(e) => {
            e.preventDefault();
            if (editingId) updateCourse.mutate({ id: editingId, data: form });
            else createCourse.mutate(form);
          }}
        >
          <h2 className="op-section-card__title" style={{ marginBottom: "var(--op-space-4)" }}>
            {editingId ? t("hr.editCourse", "Edit Course") : t("hr.newCourse", "New Course")}
          </h2>
          <div className="op-grid--2">
            <div className="op-form-group">
              <label className="op-form-label form-label-required">{t("hr.courseTitle", "Title")}</label>
              <input className="op-input" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("hr.category", "Category")}</label>
              <input className="op-input" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("hr.durationHours", "Duration (hours)")}</label>
              <input className="op-input" type="number" min="0" step="0.5" value={form.durationHours} onChange={e => setForm(f => ({ ...f, durationHours: e.target.value }))} />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("hr.provider", "Provider")}</label>
              <input className="op-input" value={form.provider} onChange={e => setForm(f => ({ ...f, provider: e.target.value }))} />
            </div>
            <div className="op-form-group" style={{ gridColumn: "1 / -1" }}>
              <label className="op-form-label">{t("hr.courseUrl", "Course URL")}</label>
              <input className="op-input" type="url" value={form.url} onChange={e => setForm(f => ({ ...f, url: e.target.value }))} />
            </div>
            <div className="op-form-group" style={{ gridColumn: "1 / -1" }}>
              <label className="op-form-label">{t("hr.description", "Description")}</label>
              <textarea className="op-input" rows={2} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
            </div>
          </div>
          <div className="op-form-group" style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", marginTop: "var(--op-space-3)" }}>
            <input type="checkbox" id="isMandatory" checked={form.isMandatory} onChange={e => setForm(f => ({ ...f, isMandatory: e.target.checked }))} />
            <label htmlFor="isMandatory" className="op-form-label" style={{ margin: 0 }}>{t("hr.mandatoryCourse", "Mandatory course")}</label>
          </div>
          <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createCourse.isPending || updateCourse.isPending}>
              {createCourse.isPending || updateCourse.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
            </button>
            <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={() => { setShowForm(false); setEditingId(null); setForm(EMPTY_COURSE_FORM); }}>
              {t("actions.cancel", "Cancel")}
            </button>
          </div>
        </form>
      )}

      {enrollCourse && (
        <CourseEnrollForm
          course={enrollCourse}
          employees={empList}
          onCancel={() => setEnrollCourse(null)}
          onSubmit={(employeeId) => enroll.mutate({ courseId: enrollCourse.id, employeeId })}
          isPending={enroll.isPending}
        />
      )}

      {assignCourse && (
        <CourseAssignForm
          course={assignCourse}
          employees={empList}
          onCancel={() => setAssignCourse(null)}
          onSubmit={(employeeIds) => assign.mutate({ courseId: assignCourse.id, employeeIds })}
          isPending={assign.isPending}
        />
      )}

      {isLoading ? (
        <div className="op-loading"><span className="op-spinner" /></div>
      ) : filtered.length === 0 ? (
        <div className="op-section-card">
          <p style={{ color: "var(--op-muted)", textAlign: "center", padding: "var(--op-space-8)" }}>
            {t("hr.noCourses", "No courses found.")}
          </p>
        </div>
      ) : (
        <div className="op-table-container">
          <table className="op-table">
            <thead>
              <tr>
                <th>{t("hr.courseTitle", "Title")}</th>
                <th>{t("hr.category", "Category")}</th>
                <th>{t("hr.durationHours", "Hours")}</th>
                <th>{t("hr.provider", "Provider")}</th>
                <th>{t("common.status", "Status")}</th>
                <th>{t("table.actions", "Actions")}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(c => (
                <tr key={c.id}>
                  <td>
                    <span style={{ fontWeight: 600, color: "var(--op-accent)" }}>{c.title}</span>
                    {c.url && (
                      <div style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                        <a href={c.url} target="_blank" rel="noreferrer">{c.url}</a>
                      </div>
                    )}
                  </td>
                  <td style={{ color: "var(--op-muted)" }}>{c.category || "—"}</td>
                  <td style={{ color: "var(--op-muted)" }}>{c.durationHours ?? "—"}</td>
                  <td style={{ color: "var(--op-muted)" }}>{c.provider || "—"}</td>
                  <td>
                    {c.isMandatory && <span className="op-badge op-badge--warning">{t("hr.mandatory", "Mandatory")}</span>}
                    {!c.isMandatory && <span className="op-badge op-badge--neutral">{t("hr.optional", "Optional")}</span>}
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: "var(--op-space-2)", flexWrap: "wrap" }}>
                      <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setEnrollCourse(c)}>{t("hr.enroll", "Enroll")}</button>
                      <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setAssignCourse(c)}>{t("hr.assign", "Assign")}</button>
                      <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setEditingId(c.id); setForm({ title: c.title, description: c.description ?? "", category: c.category ?? "", durationHours: c.durationHours ?? "", provider: c.provider ?? "", url: c.url ?? "", isMandatory: c.isMandatory }); setShowForm(true); }}>{t("actions.edit", "Edit")}</button>
                      <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={() => { if (confirm(`Delete course "${c.title}"?`)) deleteCourse.mutate(c.id); }}>{t("actions.delete", "Delete")}</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function CourseEnrollForm({ course, employees, onCancel, onSubmit, isPending }: {
  course: TrainingCourse;
  employees: NonNullable<ReturnType<typeof useHrEmployees>["data"]>;
  onCancel: () => void;
  onSubmit: (employeeId: string) => void;
  isPending: boolean;
}) {
  const { t } = useTranslation();
  const [employeeId, setEmployeeId] = useState("");
  return (
    <form className="op-section-card" style={{ marginBottom: "var(--op-space-4)", background: "var(--op-gray-50)" }} onSubmit={(e) => { e.preventDefault(); if (employeeId) onSubmit(employeeId); }}>
      <div style={{ display: "flex", gap: "var(--op-space-3)", alignItems: "end", flexWrap: "wrap" }}>
        <div className="op-form-group" style={{ flex: 1, minWidth: 220 }}>
          <label className="op-form-label">{t("hr.enrollEmployeeIn", "Enroll employee in")} <strong>{course.title}</strong></label>
          <select className="op-select" value={employeeId} onChange={e => setEmployeeId(e.target.value)} required>
            <option value="">{t("hr.selectEmployeePlaceholder", "Choose an employee…")}</option>
            {employees.map(e => <option key={e.id} value={e.id}>{employeeDisplayName(e)}</option>)}
          </select>
        </div>
        <div className="op-form-actions">
          <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={!employeeId || isPending}>{isPending ? t("actions.saving", "Saving…") : t("hr.enroll", "Enroll")}</button>
          <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={onCancel}>{t("actions.cancel", "Cancel")}</button>
        </div>
      </div>
    </form>
  );
}

function CourseAssignForm({ course, employees, onCancel, onSubmit, isPending }: {
  course: TrainingCourse;
  employees: NonNullable<ReturnType<typeof useHrEmployees>["data"]>;
  onCancel: () => void;
  onSubmit: (employeeIds: string[]) => void;
  isPending: boolean;
}) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  return (
    <form className="op-section-card" style={{ marginBottom: "var(--op-space-4)", background: "var(--op-gray-50)" }} onSubmit={(e) => { e.preventDefault(); if (selected.size > 0) onSubmit([...selected]); }}>
      <div className="op-form-group">
        <label className="op-form-label">{t("hr.assignCourseTo", "Assign")} <strong>{course.title}</strong></label>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: "var(--op-space-2)", maxHeight: 200, overflowY: "auto", border: "1px solid var(--op-border)", borderRadius: "var(--op-radius-md)", padding: "var(--op-space-3)" }}>
          {employees.map(e => {
            const checked = selected.has(e.id);
            return (
              <label key={e.id} style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", fontSize: "var(--op-text-sm)", cursor: "pointer" }}>
                <input type="checkbox" checked={checked} onChange={() => setSelected(s => { const n = new Set(s); if (n.has(e.id)) n.delete(e.id); else n.add(e.id); return n; })} />
                {employeeDisplayName(e)}
              </label>
            );
          })}
        </div>
      </div>
      <div className="op-form-actions" style={{ marginTop: "var(--op-space-3)" }}>
        <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={selected.size === 0 || isPending}>
          {isPending ? t("actions.saving", "Saving…") : `${t("hr.assign", "Assign")} (${selected.size})`}
        </button>
        <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={onCancel}>{t("actions.cancel", "Cancel")}</button>
      </div>
    </form>
  );
}

// ── Enrollments tab ───────────────────────────────────────────────────────────

function EnrollmentsTab({ employees }: { employees: NonNullable<ReturnType<typeof useHrEmployees>["data"]> }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const empList = employees ?? [];

  const [courseId, setCourseId] = useState("");
  const [employeeId, setEmployeeId] = useState("");

  const { data: courses = [] } = useQuery<TrainingCourse[]>({
    queryKey: ["hr-training-courses"],
    queryFn: () => api.get("/api/hr/training-courses").then(r => asArray(r.data) as TrainingCourse[]),
  });

  const useEnrollments = (cid: string, eid: string) => {
    return useQuery<Array<TrainingEnrollment & { course?: TrainingCourse | null }>>({
      queryKey: ["hr-training-enrollments", cid, eid],
      queryFn: () =>
        cid
          ? api.get(`/api/hr/training-courses/${cid}/enrollments`).then(r => asArray(r.data) as Array<TrainingEnrollment & { course?: TrainingCourse | null }>)
          : api.get(`/api/hr/employees/${eid}/trainings`).then(r => asArray(r.data) as Array<TrainingEnrollment & { course?: TrainingCourse | null }>),
      enabled: !!cid || !!eid,
    });
  };

  // eslint-disable-next-line react-hooks/rules-of-hooks
  const { data: enrollments = [], isLoading } = useEnrollments(courseId, employeeId);

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.patch(`/api/hr/training-enrollments/${id}`, { status }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-training-enrollments"] }); toast.success(t("hr.enrollmentUpdated", "Enrollment updated")); },
    onError: () => toast.error(t("hr.enrollmentUpdateError", "Failed to update enrollment")),
  });

  const deleteEnrollment = useMutation({
    mutationFn: (id: string) => api.delete(`/api/hr/training-enrollments/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-training-enrollments"] }); toast.success(t("hr.enrollmentDeleted", "Enrollment removed")); },
    onError: () => toast.error(t("hr.enrollmentDeleteError", "Failed to remove enrollment")),
  });

  const courseMap = new Map(courses.map(c => [c.id, c]));
  const courseName = (id: string) => courseMap.get(id)?.title ?? id.slice(0, 8);
  const empMap = new Map(empList.map(e => [e.id, e]));

  return (
    <div style={{ marginTop: "var(--op-space-5)" }}>
      <div className="op-section-card" style={{ padding: "var(--op-space-4)", marginBottom: "var(--op-space-4)" }}>
        <div className="op-grid--2">
          <div className="op-form-group">
            <label className="op-form-label">{t("hr.filterByCourse", "Filter by Course")}</label>
            <select className="op-select" value={courseId} onChange={e => { setCourseId(e.target.value); setEmployeeId(""); }}>
              <option value="">{t("hr.allCourses", "All courses")}</option>
              {courses.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </div>
          <div className="op-form-group">
            <label className="op-form-label">{t("hr.filterByEmployee", "Filter by Employee")}</label>
            <select className="op-select" value={employeeId} onChange={e => { setEmployeeId(e.target.value); setCourseId(""); }}>
              <option value="">{t("hr.allEmployees", "All employees")}</option>
              {empList.map(e => <option key={e.id} value={e.id}>{employeeDisplayName(e)}</option>)}
            </select>
          </div>
        </div>
      </div>

      {(!courseId && !employeeId) ? (
        <div className="op-section-card">
          <p style={{ color: "var(--op-muted)", textAlign: "center", padding: "var(--op-space-8)" }}>
            {t("hr.enrollmentsHint", "Select a course or employee to view enrollments.")}
          </p>
        </div>
      ) : isLoading ? (
        <div className="op-loading"><span className="op-spinner" /></div>
      ) : enrollments.length === 0 ? (
        <div className="op-section-card">
          <p style={{ color: "var(--op-muted)", textAlign: "center", padding: "var(--op-space-8)" }}>
            {t("hr.noEnrollments", "No enrollments found.")}
          </p>
        </div>
      ) : (
        <div className="op-table-container">
          <table className="op-table">
            <thead>
              <tr>
                <th>{t("hr.course", "Course")}</th>
                <th>{t("hr.employee", "Employee")}</th>
                <th>{t("hr.enrolledAt", "Enrolled At")}</th>
                <th>{t("common.status", "Status")}</th>
                <th>{t("table.actions", "Actions")}</th>
              </tr>
            </thead>
            <tbody>
              {enrollments.map(enr => {
                const emp = empMap.get(enr.employeeId);
                const name = enr.course?.title ?? courseName(enr.courseId);
                return (
                  <tr key={enr.id}>
                    <td style={{ fontWeight: 600, color: "var(--op-accent)" }}>{name}</td>
                    <td style={{ color: "var(--op-muted)" }}>{employeeDisplayName(emp)}</td>
                    <td style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                      {enr.enrolledAt ? new Date(enr.enrolledAt).toLocaleDateString() : "—"}
                    </td>
                    <td>
                      <span className={`op-badge ${ENROLLMENT_STATUS_BADGE[enr.status] ?? "op-badge--neutral"}`}>{enr.status}</span>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: "var(--op-space-2)" }}>
                        {enr.status !== "completed" && (
                          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => updateStatus.mutate({ id: enr.id, status: "completed" })}>
                            {t("hr.markComplete", "Mark Complete")}
                          </button>
                        )}
                        {enr.status === "enrolled" && (
                          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => updateStatus.mutate({ id: enr.id, status: "in_progress" })}>
                            {t("hr.inProgress", "In Progress")}
                          </button>
                        )}
                        <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={() => { if (confirm(t("hr.confirmRemoveEnrollment", "Remove this enrollment?"))) deleteEnrollment.mutate(enr.id); }}>
                          {t("actions.remove", "Remove")}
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
  );
}

// ── Certifications tab ───────────────────────────────────────────────────────

function CertificationsTab({ employees }: { employees: NonNullable<ReturnType<typeof useHrEmployees>["data"]> }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const empList = employees ?? [];

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CertForm>(EMPTY_CERT_FORM);
  const [employeeFilter, setEmployeeFilter] = useState("");

  const { data: certs = [], isLoading } = useQuery<Certification[]>({
    queryKey: ["hr-certifications", employeeFilter],
    queryFn: () => api.get(`/api/hr/certifications${employeeFilter ? `?employeeId=${employeeFilter}` : ""}`).then(r => asArray(r.data) as Certification[]),
  });

  const createCert = useMutation({
    mutationFn: (data: CertForm) => api.post("/api/hr/certifications", { ...data, issuer: data.issuer || null, credentialUrl: data.credentialUrl || null, issueDate: data.issueDate || null, expiryDate: data.expiryDate || null }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-certifications"] }); toast.success(t("hr.certCreated", "Certification created")); setShowForm(false); setForm(EMPTY_CERT_FORM); },
    onError: () => toast.error(t("hr.certCreateError", "Failed to create certification")),
  });

  const updateCert = useMutation({
    mutationFn: ({ id, data }: { id: string; data: CertForm }) => api.patch(`/api/hr/certifications/${id}`, { name: data.name, issuer: data.issuer || null, credentialUrl: data.credentialUrl || null, issueDate: data.issueDate || null, expiryDate: data.expiryDate || null, isActive: data.isActive }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-certifications"] }); toast.success(t("hr.certUpdated", "Certification updated")); setShowForm(false); setEditingId(null); setForm(EMPTY_CERT_FORM); },
    onError: () => toast.error(t("hr.certUpdateError", "Failed to update certification")),
  });

  const deleteCert = useMutation({
    mutationFn: (id: string) => api.delete(`/api/hr/certifications/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-certifications"] }); toast.success(t("hr.certDeleted", "Certification deleted")); },
    onError: () => toast.error(t("hr.certDeleteError", "Failed to delete certification")),
  });

  const renewCert = useMutation({
    mutationFn: ({ id, expiryDate, issueDate }: { id: string; expiryDate: string; issueDate: string }) => api.post(`/api/hr/certifications/${id}/renew`, { expiryDate: expiryDate || undefined, issueDate: issueDate || undefined }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-certifications"] }); toast.success(t("hr.certRenewed", "Certification renewed")); },
    onError: () => toast.error(t("hr.certRenewError", "Failed to renew certification")),
  });

  const empMap = new Map(empList.map(e => [e.id, e]));
  const today = new Date();

  const expiringCount = certs.filter(c => c.isActive && c.expiryDate && !c.expired && (c.daysUntilExpiry ?? 999) <= 30).length;
  const expiredCount = certs.filter(c => c.expired).length;

  function renewWithYear(c: Certification) {
    const year = new Date().getFullYear() + 1;
    renewCert.mutate({
      id: c.id,
      issueDate: c.expiryDate ?? c.issueDate ?? "",
      expiryDate: `${year}-12-31`,
    });
  }

  return (
    <div style={{ marginTop: "var(--op-space-5)" }}>
      <div className="op-toolbar" style={{ border: "1px solid var(--op-border)", borderRadius: "var(--op-radius-lg)", marginBottom: "var(--op-space-4)" }}>
        <div className="op-form-group" style={{ margin: 0 }}>
          <select className="op-select" value={employeeFilter} onChange={e => setEmployeeFilter(e.target.value)}>
            <option value="">{t("hr.allEmployees", "All employees")}</option>
            {empList.map(e => <option key={e.id} value={e.id}>{employeeDisplayName(e)}</option>)}
          </select>
        </div>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => { setEditingId(null); setForm(EMPTY_CERT_FORM); setShowForm(s => !s); }}>
          + {t("hr.newCertification", "New Certification")}
        </button>
      </div>

      <div className="op-stats-grid" style={{ marginBottom: "var(--op-space-4)" }}>
        <div className="op-stat-card">
          <div className="op-stat-card__label">{t("hr.totalCertifications", "Total Certifications")}</div>
          <div className="op-stat-card__value">{certs.length}</div>
        </div>
        <div className="op-stat-card">
          <div className="op-stat-card__label">{t("hr.expiringSoon", "Expiring ≤ 30d")}</div>
          <div className="op-stat-card__value" style={{ color: "var(--op-warning)" }}>{expiringCount}</div>
        </div>
        <div className="op-stat-card">
          <div className="op-stat-card__label">{t("hr.expired", "Expired")}</div>
          <div className="op-stat-card__value" style={{ color: "var(--op-danger)" }}>{expiredCount}</div>
        </div>
      </div>

      {showForm && (
        <form
          className="op-section-card"
          style={{ marginBottom: "var(--op-space-6)" }}
          onSubmit={(e) => {
            e.preventDefault();
            if (editingId) updateCert.mutate({ id: editingId, data: form });
            else createCert.mutate(form);
          }}
        >
          <h2 className="op-section-card__title" style={{ marginBottom: "var(--op-space-4)" }}>
            {editingId ? t("hr.editCertification", "Edit Certification") : t("hr.newCertification", "New Certification")}
          </h2>
          <div className="op-grid--2">
            {!editingId && (
              <div className="op-form-group">
                <label className="op-form-label form-label-required">{t("hr.employee", "Employee")}</label>
                <select className="op-select" value={form.employeeId} onChange={e => setForm(f => ({ ...f, employeeId: e.target.value }))} required>
                  <option value="">{t("hr.selectEmployeePlaceholder", "Choose an employee…")}</option>
                  {empList.map(e => <option key={e.id} value={e.id}>{employeeDisplayName(e)}</option>)}
                </select>
              </div>
            )}
            <div className="op-form-group">
              <label className="op-form-label form-label-required">{t("hr.certName", "Name")}</label>
              <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("hr.issuer", "Issuer")}</label>
              <input className="op-input" value={form.issuer} onChange={e => setForm(f => ({ ...f, issuer: e.target.value }))} />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("hr.issueDate", "Issue Date")}</label>
              <input className="op-input" type="date" value={form.issueDate} onChange={e => setForm(f => ({ ...f, issueDate: e.target.value }))} />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("hr.expiryDate", "Expiry Date")}</label>
              <input className="op-input" type="date" value={form.expiryDate} onChange={e => setForm(f => ({ ...f, expiryDate: e.target.value }))} />
            </div>
            <div className="op-form-group" style={{ gridColumn: "1 / -1" }}>
              <label className="op-form-label">{t("hr.credentialUrl", "Credential URL")}</label>
              <input className="op-input" type="url" value={form.credentialUrl} onChange={e => setForm(f => ({ ...f, credentialUrl: e.target.value }))} />
            </div>
          </div>
          <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createCert.isPending || updateCert.isPending}>
              {createCert.isPending || updateCert.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
            </button>
            <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={() => { setShowForm(false); setEditingId(null); setForm(EMPTY_CERT_FORM); }}>
              {t("actions.cancel", "Cancel")}
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="op-loading"><span className="op-spinner" /></div>
      ) : certs.length === 0 ? (
        <div className="op-section-card">
          <p style={{ color: "var(--op-muted)", textAlign: "center", padding: "var(--op-space-8)" }}>
            {t("hr.noCertifications", "No certifications found.")}
          </p>
        </div>
      ) : (
        <div className="op-table-container">
          <table className="op-table">
            <thead>
              <tr>
                <th>{t("hr.certName", "Name")}</th>
                <th>{t("hr.employee", "Employee")}</th>
                <th>{t("hr.issuer", "Issuer")}</th>
                <th>{t("hr.issueDate", "Issue Date")}</th>
                <th>{t("hr.expiryDate", "Expiry")}</th>
                <th>{t("hr.expiryStatus", "Expiry Status")}</th>
                <th>{t("table.actions", "Actions")}</th>
              </tr>
            </thead>
            <tbody>
              {certs.map(c => {
                const emp = empMap.get(c.employeeId);
                const expired = Boolean(c.expired);
                const expiring = !expired && c.daysUntilExpiry != null && c.daysUntilExpiry <= 30;
                return (
                  <tr key={c.id}>
                    <td>
                      <span style={{ fontWeight: 600, color: "var(--op-accent)" }}>{c.name}</span>
                      {c.credentialUrl && <div style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}><a href={c.credentialUrl} target="_blank" rel="noreferrer">{c.credentialUrl}</a></div>}
                    </td>
                    <td style={{ color: "var(--op-muted)" }}>{employeeDisplayName(emp)}</td>
                    <td style={{ color: "var(--op-muted)" }}>{c.issuer || "—"}</td>
                    <td style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>{c.issueDate ?? "—"}</td>
                    <td style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>{c.expiryDate ?? "—"}</td>
                    <td>
                      {expired
                        ? <span className="op-badge op-badge--danger">{t("hr.expired", "Expired")}</span>
                        : expiring
                          ? <span className="op-badge op-badge--warning">{t("hr.expiring", "Expiring")} {c.daysUntilExpiry}d</span>
                          : c.isActive
                            ? <span className="op-badge op-badge--success">{t("hr.valid", "Valid")}</span>
                            : <span className="op-badge op-badge--neutral">{t("status.inactive", "Inactive")}</span>}
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: "var(--op-space-2)", flexWrap: "wrap" }}>
                        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => renewWithYear(c)}>{t("hr.renew", "Renew")}</button>
                        <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setEditingId(c.id); setForm({ employeeId: c.employeeId, name: c.name, issuer: c.issuer ?? "", issueDate: c.issueDate ?? "", expiryDate: c.expiryDate ?? "", credentialUrl: c.credentialUrl ?? "", isActive: c.isActive }); setShowForm(true); }}>{t("actions.edit", "Edit")}</button>
                        <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={() => { if (confirm(`Delete certification "${c.name}"?`)) deleteCert.mutate(c.id); }}>{t("actions.delete", "Delete")}</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {today.toISOString().length > 0 && null}
    </div>
  );
}

// ── Skill Matrix tab ──────────────────────────────────────────────────────────

function SkillMatrixTab({ employees }: { employees: NonNullable<ReturnType<typeof useHrEmployees>["data"]> }) {
  const { t } = useTranslation();
  const empList = employees ?? [];
  const [employeeId, setEmployeeId] = useState("");

  interface SkillRow { skill: string; proficiency: string | null; lastVerified: string | null; source: Record<string, unknown>; }

  const { data: skills = [], isLoading } = useQuery<SkillRow[]>({
    queryKey: ["hr-skill-matrix", employeeId],
    queryFn: () => api.get(`/api/hr/employees/${employeeId}/skill-matrix`).then(r => asArray(r.data) as SkillRow[]),
    enabled: !!employeeId,
  });

  return (
    <div style={{ marginTop: "var(--op-space-5)" }}>
      <div className="op-section-card" style={{ padding: "var(--op-space-4)", marginBottom: "var(--op-space-4)" }}>
        <div className="op-form-group">
          <label className="op-form-label">{t("hr.selectEmployee", "Select Employee")}</label>
          <select className="op-select" value={employeeId} onChange={e => setEmployeeId(e.target.value)}>
            <option value="">{t("hr.selectEmployeePlaceholder", "Choose an employee…")}</option>
            {empList.map(e => <option key={e.id} value={e.id}>{employeeDisplayName(e)}</option>)}
          </select>
        </div>
      </div>

      {!employeeId ? (
        <div className="op-section-card">
          <p style={{ color: "var(--op-muted)", textAlign: "center", padding: "var(--op-space-8)" }}>
            {t("hr.skillMatrixHint", "Select an employee to view their skill matrix.")}
          </p>
        </div>
      ) : isLoading ? (
        <div className="op-loading"><span className="op-spinner" /></div>
      ) : skills.length === 0 ? (
        <div className="op-section-card">
          <p style={{ color: "var(--op-muted)", textAlign: "center", padding: "var(--op-space-8)" }}>
            {t("hr.noSkills", "No skills recorded for this employee.")}
          </p>
        </div>
      ) : (
        <div className="op-table-container">
          <table className="op-table">
            <thead>
              <tr>
                <th>{t("hr.skill", "Skill")}</th>
                <th>{t("hr.proficiency", "Proficiency")}</th>
                <th>{t("hr.lastVerified", "Last Verified")}</th>
              </tr>
            </thead>
            <tbody>
              {skills.map((s, i) => (
                <tr key={i}>
                  <td style={{ fontWeight: 600, color: "var(--op-accent)" }}>{s.skill}</td>
                  <td style={{ color: "var(--op-muted)" }}>{s.proficiency || "—"}</td>
                  <td style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                    {s.lastVerified ? new Date(s.lastVerified).toLocaleDateString() : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Learning Paths tab ────────────────────────────────────────────────────────

function LearningPathsTab({ employees }: { employees: NonNullable<ReturnType<typeof useHrEmployees>["data"]> }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const empList = employees ?? [];

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PathForm>(EMPTY_PATH_FORM);

  const { data: courses = [] } = useQuery<TrainingCourse[]>({
    queryKey: ["hr-training-courses"],
    queryFn: () => api.get("/api/hr/training-courses").then(r => asArray(r.data) as TrainingCourse[]),
  });

  const { data: paths = [], isLoading } = useQuery<LearningPath[]>({
    queryKey: ["hr-learning-paths"],
    queryFn: () => api.get("/api/hr/learning-paths").then(r => asArray(r.data) as LearningPath[]),
  });

  const createPath = useMutation({
    mutationFn: (data: PathForm) => api.post("/api/hr/learning-paths", { ...data, description: data.description || null }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-learning-paths"] }); toast.success(t("hr.pathCreated", "Learning path created")); setShowForm(false); setForm(EMPTY_PATH_FORM); },
    onError: () => toast.error(t("hr.pathCreateError", "Failed to create learning path")),
  });

  const updatePath = useMutation({
    mutationFn: ({ id, data }: { id: string; data: PathForm }) => api.patch(`/api/hr/learning-paths/${id}`, { ...data, description: data.description || null }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-learning-paths"] }); toast.success(t("hr.pathUpdated", "Learning path updated")); setShowForm(false); setEditingId(null); setForm(EMPTY_PATH_FORM); },
    onError: () => toast.error(t("hr.pathUpdateError", "Failed to update learning path")),
  });

  const deletePath = useMutation({
    mutationFn: (id: string) => api.delete(`/api/hr/learning-paths/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-learning-paths"] }); toast.success(t("hr.pathDeleted", "Learning path deleted")); },
    onError: () => toast.error(t("hr.pathDeleteError", "Failed to delete learning path")),
  });

  const courseMap = new Map(courses.map(c => [c.id, c]));

  return (
    <div style={{ marginTop: "var(--op-space-5)" }}>
      <div className="op-toolbar" style={{ border: "1px solid var(--op-border)", borderRadius: "var(--op-radius-lg)", marginBottom: "var(--op-space-4)" }}>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => { setEditingId(null); setForm(EMPTY_PATH_FORM); setShowForm(s => !s); }}>
          + {t("hr.newPath", "New Learning Path")}
        </button>
      </div>

      {showForm && (
        <form
          className="op-section-card"
          style={{ marginBottom: "var(--op-space-6)" }}
          onSubmit={(e) => {
            e.preventDefault();
            if (editingId) updatePath.mutate({ id: editingId, data: form });
            else createPath.mutate(form);
          }}
        >
          <h2 className="op-section-card__title" style={{ marginBottom: "var(--op-space-4)" }}>
            {editingId ? t("hr.editPath", "Edit Learning Path") : t("hr.newPath", "New Learning Path")}
          </h2>
          <div className="op-grid--2">
            <div className="op-form-group">
              <label className="op-form-label form-label-required">{t("hr.pathName", "Name")}</label>
              <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
            </div>
            <div className="op-form-group">
              <label className="op-form-label">{t("hr.pathCourses", "Courses")}</label>
              <select className="op-select" multiple value={form.courseIds} onChange={e => setForm(f => ({ ...f, courseIds: Array.from(e.target.selectedOptions, o => o.value) }))}>
                {courses.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
              <span style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>{t("hr.multiSelectHint", "Hold Ctrl/Cmd to select multiple")}</span>
            </div>
            <div className="op-form-group" style={{ gridColumn: "1 / -1" }}>
              <label className="op-form-label">{t("hr.description", "Description")}</label>
              <textarea className="op-input" rows={2} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
            </div>
          </div>
          <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
            <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createPath.isPending || updatePath.isPending}>
              {createPath.isPending || updatePath.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
            </button>
            <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={() => { setShowForm(false); setEditingId(null); setForm(EMPTY_PATH_FORM); }}>
              {t("actions.cancel", "Cancel")}
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="op-loading"><span className="op-spinner" /></div>
      ) : paths.length === 0 ? (
        <div className="op-section-card">
          <p style={{ color: "var(--op-muted)", textAlign: "center", padding: "var(--op-space-8)" }}>
            {t("hr.noPaths", "No learning paths defined.")}
          </p>
        </div>
      ) : (
        <div className="op-table-container">
          <table className="op-table">
            <thead>
              <tr>
                <th>{t("hr.pathName", "Name")}</th>
                <th>{t("hr.pathCourses", "Courses")}</th>
                <th>{t("common.status", "Status")}</th>
                <th>{t("table.actions", "Actions")}</th>
              </tr>
            </thead>
            <tbody>
              {paths.map(p => (
                <tr key={p.id}>
                  <td>
                    <span style={{ fontWeight: 600, color: "var(--op-accent)" }}>{p.name}</span>
                    {p.description && <div style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>{p.description}</div>}
                  </td>
                  <td style={{ color: "var(--op-muted)" }}>
                    <div style={{ display: "flex", gap: "var(--op-space-1)", flexWrap: "wrap" }}>
                      {p.courseIds.length === 0
                        ? "—"
                        : p.courseIds.map(id => <span key={id} className="op-badge op-badge--neutral">{courseMap.get(id)?.title ?? id.slice(0, 6)}</span>)}
                    </div>
                  </td>
                  <td>
                    <span className={`op-badge ${p.isActive ? "op-badge--success" : "op-badge--neutral"}`}>
                      {p.isActive ? t("status.active", "Active") : t("status.inactive", "Inactive")}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: "var(--op-space-2)" }}>
                      <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setEditingId(p.id); setForm({ name: p.name, description: p.description ?? "", courseIds: p.courseIds, isActive: p.isActive }); setShowForm(true); }}>{t("actions.edit", "Edit")}</button>
                      <button className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger)" }} onClick={() => { if (confirm(`Delete learning path "${p.name}"?`)) deletePath.mutate(p.id); }}>{t("actions.delete", "Delete")}</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {empList.length > 0 && null}
    </div>
  );
}
