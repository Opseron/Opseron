import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { HeartHandshake } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { useHrEmployees, employeeDisplayName } from "../lib/useHrEmployees";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface Benefit {
  id: string;
  tenantId: string;
  name: string;
  type: string;
  description: string | null;
  providerName: string | null;
  monthlyCost: string | null;
  currency: string;
  branchId: string | null;
  eligibilityJobLevels: unknown;
  eligibilityRule: string;
  autoEnroll: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface EmployeeBenefit {
  id: string;
  tenantId: string;
  employeeId: string;
  benefitId: string;
  enrolledAt: string;
  unenrolledAt: string | null;
  status: string;
  cancelledById: string | null;
  cancelledAt: string | null;
  employeeContribution: string | null;
  employerContribution: string | null;
  currency: string;
  notes: string | null;
  createdAt: string;
  benefit: Benefit | null;
}

interface BenefitForm {
  name: string;
  type: string;
  description: string;
  providerName: string;
  monthlyCost: string;
  currency: string;
  eligibilityRule: string;
  eligibilityJobLevels: string;
  autoEnroll: boolean;
  isActive: boolean;
}

const EMPTY_BENEFIT_FORM: BenefitForm = {
  name: "",
  type: "health",
  description: "",
  providerName: "",
  monthlyCost: "",
  currency: "USD",
  eligibilityRule: "all",
  eligibilityJobLevels: "",
  autoEnroll: false,
  isActive: true,
};

const BENEFIT_TYPE_LABELS: Record<string, string> = {
  health: "Health",
  dental: "Dental",
  vision: "Vision",
  life_insurance: "Life Insurance",
  retirement: "Retirement",
  other: "Other",
};

const ENROLLMENT_STATUS_BADGE: Record<string, string> = {
  active: "op-badge--success",
  pending: "op-badge--warning",
  cancelled: "op-badge--neutral",
};

function asArray(raw: unknown): unknown[] {
  return Array.isArray(raw) ? raw : [];
}

// ── Benefits page ─────────────────────────────────────────────────────────────

export default function Benefits() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: employees } = useHrEmployees();
  const empList = employees ?? [];

  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<BenefitForm>(EMPTY_BENEFIT_FORM);

  // Employee-benefits section state
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");
  const [showEnrollForm, setShowEnrollForm] = useState(false);
  const [enrollForm, setEnrollForm] = useState({ benefitId: "", employeeContribution: "", employerContribution: "", currency: "USD" });

  const { data: benefits = [], isLoading } = useQuery<Benefit[]>({
    queryKey: ["hr-benefits"],
    queryFn: () => api.get("/api/hr/benefits").then(r => asArray(r.data) as Benefit[]),
  });

  const employeeBenefitsQuery = useQuery<EmployeeBenefit[]>({
    queryKey: ["hr-employee-benefits", selectedEmployeeId],
    queryFn: () => api.get(`/api/hr/employees/${selectedEmployeeId}/benefits`).then(r => asArray(r.data) as EmployeeBenefit[]),
    enabled: !!selectedEmployeeId,
  });

  const createBenefit = useMutation({
    mutationFn: (data: BenefitForm) => api.post("/api/hr/benefits", buildBenefitPayload(data)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hr-benefits"] });
      toast.success(t("hr.benefitCreated", "Benefit created successfully"));
      setShowForm(false);
      setEditingId(null);
      setForm(EMPTY_BENEFIT_FORM);
    },
    onError: () => toast.error(t("hr.benefitCreateError", "Failed to create benefit")),
  });

  const updateBenefit = useMutation({
    mutationFn: ({ id, data }: { id: string; data: BenefitForm }) => api.patch(`/api/hr/benefits/${id}`, buildBenefitPayload(data)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hr-benefits"] });
      toast.success(t("hr.benefitUpdated", "Benefit updated successfully"));
      setShowForm(false);
      setEditingId(null);
      setForm(EMPTY_BENEFIT_FORM);
    },
    onError: () => toast.error(t("hr.benefitUpdateError", "Failed to update benefit")),
  });

  const deleteBenefit = useMutation({
    mutationFn: (id: string) => api.delete(`/api/hr/benefits/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hr-benefits"] });
      toast.success(t("hr.benefitDeleted", "Benefit deleted"));
    },
    onError: () => toast.error(t("hr.benefitDeleteError", "Failed to delete benefit")),
  });

  const enrollBenefit = useMutation({
    mutationFn: ({ employeeId, data }: { employeeId: string; data: typeof enrollForm }) =>
      api.post(`/api/hr/employees/${employeeId}/benefits`, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hr-employee-benefits", selectedEmployeeId] });
      qc.invalidateQueries({ queryKey: ["hr-benefits"] });
      toast.success(t("hr.benefitEnrolled", "Employee enrolled in benefit"));
      setShowEnrollForm(false);
      setEnrollForm({ benefitId: "", employeeContribution: "", employerContribution: "", currency: "USD" });
    },
    onError: () => toast.error(t("hr.benefitEnrollError", "Failed to enroll employee. They may already be enrolled.")),
  });

  const cancelEnrollment = useMutation({
    mutationFn: ({ employeeId, enrollmentId }: { employeeId: string; enrollmentId: string }) =>
      api.post(`/api/hr/employees/${employeeId}/benefits/${enrollmentId}/cancel`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hr-employee-benefits", selectedEmployeeId] });
      toast.success(t("hr.benefitCancelled", "Enrollment cancelled"));
    },
    onError: () => toast.error(t("hr.benefitCancelError", "Failed to cancel enrollment")),
  });

  const approveEnrollment = useMutation({
    mutationFn: ({ employeeId, enrollmentId }: { employeeId: string; enrollmentId: string }) =>
      api.post(`/api/hr/employees/${employeeId}/benefits/${enrollmentId}/approve`, { approved: true }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hr-employee-benefits", selectedEmployeeId] });
      toast.success(t("hr.benefitApproved", "Enrollment approved"));
    },
    onError: () => toast.error(t("hr.benefitApproveError", "Failed to approve enrollment")),
  });

  const filtered = benefits.filter(b => {
    if (!search) return true;
    const q = search.toLowerCase();
    return b.name.toLowerCase().includes(q) || (b.providerName ?? "").toLowerCase().includes(q);
  });

  function openCreate() {
    setEditingId(null);
    setForm(EMPTY_BENEFIT_FORM);
    setShowForm(true);
  }

  function openEdit(b: Benefit) {
    setEditingId(b.id);
    setForm({
      name: b.name,
      type: b.type,
      description: b.description ?? "",
      providerName: b.providerName ?? "",
      monthlyCost: b.monthlyCost ?? "",
      currency: b.currency ?? "USD",
      eligibilityRule: b.eligibilityRule ?? "all",
      eligibilityJobLevels: Array.isArray(b.eligibilityJobLevels) ? b.eligibilityJobLevels.map(String).join(", ") : "",
      autoEnroll: b.autoEnroll,
      isActive: b.isActive,
    });
    setShowForm(true);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (editingId) updateBenefit.mutate({ id: editingId, data: form });
    else createBenefit.mutate(form);
  }

  const isSaving = createBenefit.isPending || updateBenefit.isPending;
  const enrollments = employeeBenefitsQuery.data ?? [];
  const pendingCount = enrollments.filter(x => x.status === "pending").length;

  return (
    <>
      <ListPageLayout
        title={t("hr.benefits", "Benefits")}
        subtitle={t("hr.benefitsSubtitle", "Manage the benefits catalog and employee enrollments")}
        icon={HeartHandshake}
        onCreateNew={openCreate}
        createButtonLabel={t("hr.newBenefit", "New Benefit")}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t("hr.searchBenefits", "Search benefits…")}
        isLoading={isLoading}
        showEmptyState={filtered.length === 0 && !showForm}
        emptyState={{
          icon: HeartHandshake,
          title: t("hr.noBenefits", "No benefits found"),
          description: search ? t("table.adjustFilters", "Try adjusting your filters") : t("hr.addFirstBenefit", "Add your first benefit to get started"),
          actions: !search ? (
            <button className="op-btn op-btn--primary op-btn--sm" onClick={openCreate}>
              + {t("hr.addFirstBenefit", "Add first benefit")}
            </button>
          ) : undefined,
        }}
      >
        {/* Stats */}
        <div className="op-stats-grid">
          <div className="op-stat-card">
            <div className="op-stat-card__label">{t("hr.totalBenefits", "Total Benefits")}</div>
            <div className="op-stat-card__value">{benefits.length}</div>
          </div>
          <div className="op-stat-card">
            <div className="op-stat-card__label">{t("hr.activeBenefits", "Active")}</div>
            <div className="op-stat-card__value">{benefits.filter(b => b.isActive).length}</div>
          </div>
          <div className="op-stat-card">
            <div className="op-stat-card__label">{t("hr.autoEnroll", "Auto-Enroll")}</div>
            <div className="op-stat-card__value">{benefits.filter(b => b.autoEnroll).length}</div>
          </div>
          <div className="op-stat-card">
            <div className="op-stat-card__label">{t("hr.pendingEnrollments", "Pending Enrollments")}</div>
            <div className="op-stat-card__value">{pendingCount}</div>
          </div>
        </div>

        {/* Create / Edit Form */}
        {showForm && (
          <form className="op-section-card" style={{ marginBottom: "var(--op-space-6)" }} onSubmit={handleSubmit}>
            <h2 className="op-section-card__title" style={{ marginBottom: "var(--op-space-4)" }}>
              {editingId ? t("hr.editBenefit", "Edit Benefit") : t("hr.newBenefit", "New Benefit")}
            </h2>
            <div className="op-grid--2">
              <div className="op-form-group">
                <label className="op-form-label form-label-required">{t("hr.benefitName", "Name")}</label>
                <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
              </div>
              <div className="op-form-group">
                <label className="op-form-label form-label-required">{t("hr.benefitType", "Type")}</label>
                <select className="op-select" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
                  {Object.entries(BENEFIT_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </div>
              <div className="op-form-group">
                <label className="op-form-label">{t("hr.providerName", "Provider")}</label>
                <input className="op-input" value={form.providerName} onChange={e => setForm(f => ({ ...f, providerName: e.target.value }))} />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">{t("hr.monthlyCost", "Monthly Cost")}</label>
                <input className="op-input" type="number" min="0" step="0.01" value={form.monthlyCost} onChange={e => setForm(f => ({ ...f, monthlyCost: e.target.value }))} />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">{t("hr.currency", "Currency")}</label>
                <input className="op-input" value={form.currency} onChange={e => setForm(f => ({ ...f, currency: e.target.value }))} />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">{t("hr.eligibilityRule", "Eligibility Rule")}</label>
                <select className="op-select" value={form.eligibilityRule} onChange={e => setForm(f => ({ ...f, eligibilityRule: e.target.value }))}>
                  <option value="all">{t("hr.eligibilityAll", "All employees")}</option>
                  <option value="job_level">{t("hr.eligibilityJobLevel", "Specific job levels")}</option>
                  <option value="branch">{t("hr.eligibilityBranch", "Branch-scoped")}</option>
                </select>
              </div>
              {form.eligibilityRule === "job_level" && (
                <div className="op-form-group">
                  <label className="op-form-label">{t("hr.eligibilityJobLevels", "Job Levels (comma-separated)")}</label>
                  <input className="op-input" value={form.eligibilityJobLevels} onChange={e => setForm(f => ({ ...f, eligibilityJobLevels: e.target.value }))} placeholder="e.g. senior, lead" />
                </div>
              )}
              <div className="op-form-group">
                <label className="op-form-label">{t("hr.description", "Description")}</label>
                <textarea className="op-input" rows={2} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
              </div>
            </div>
            <div className="op-form-group" style={{ display: "flex", gap: "var(--op-space-4)", alignItems: "center", marginTop: "var(--op-space-3)" }}>
              <label className="op-form-label" style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", margin: 0 }}>
                <input type="checkbox" checked={form.autoEnroll} onChange={e => setForm(f => ({ ...f, autoEnroll: e.target.checked }))} />
                {t("hr.autoEnroll", "Auto-enroll eligible employees")}
              </label>
              <label className="op-form-label" style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", margin: 0 }}>
                <input type="checkbox" checked={form.isActive} onChange={e => setForm(f => ({ ...f, isActive: e.target.checked }))} />
                {t("status.active", "Active")}
              </label>
            </div>
            <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
              <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={isSaving}>
                {isSaving ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
              </button>
              <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={() => { setShowForm(false); setEditingId(null); setForm(EMPTY_BENEFIT_FORM); }}>
                {t("actions.cancel", "Cancel")}
              </button>
            </div>
          </form>
        )}

        {/* Catalog table */}
        <div className="op-table-container">
          <table className="op-table">
            <thead>
              <tr>
                <th>{t("hr.benefitName", "Name")}</th>
                <th>{t("hr.benefitType", "Type")}</th>
                <th>{t("hr.providerName", "Provider")}</th>
                <th>{t("hr.monthlyCost", "Monthly Cost")}</th>
                <th>{t("hr.eligibility", "Eligibility")}</th>
                <th>{t("common.status", "Status")}</th>
                <th>{t("table.actions", "Actions")}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(b => (
                <tr key={b.id}>
                  <td>
                    <span style={{ fontWeight: 600, color: "var(--op-accent)" }}>{b.name}</span>
                    {b.description && (
                      <div style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>{b.description}</div>
                    )}
                  </td>
                  <td><span className="op-badge op-badge--neutral">{BENEFIT_TYPE_LABELS[b.type] ?? b.type}</span></td>
                  <td style={{ color: "var(--op-muted)" }}>{b.providerName || "—"}</td>
                  <td style={{ color: "var(--op-muted)" }}>
                    {b.monthlyCost ? `${b.currency} ${b.monthlyCost}` : "—"}
                  </td>
                  <td>
                    <span className={`op-badge ${b.eligibilityRule === "all" ? "op-badge--success" : "op-badge--info"}`}>
                      {b.eligibilityRule.replace(/_/g, " ")}
                    </span>
                    {b.autoEnroll && (
                      <span className="op-badge op-badge--neutral" style={{ marginLeft: "var(--op-space-2)" }}>
                        {t("hr.autoEnroll", "auto-enroll")}
                      </span>
                    )}
                  </td>
                  <td>
                    <span className={`op-badge ${b.isActive ? "op-badge--success" : "op-badge--neutral"}`}>
                      {b.isActive ? t("status.active", "Active") : t("status.inactive", "Inactive")}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: "var(--op-space-2)" }}>
                      <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => openEdit(b)}>{t("actions.edit", "Edit")}</button>
                      <button
                        className="op-btn op-btn--ghost op-btn--sm"
                        style={{ color: "var(--op-danger)" }}
                        onClick={() => { if (confirm(`Delete benefit "${b.name}"?`)) deleteBenefit.mutate(b.id); }}
                      >
                        {t("actions.delete", "Delete")}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* ── Employee enrollments section ── */}
        <div className="op-section-card__header" style={{ marginTop: "var(--op-space-8)", marginBottom: "var(--op-space-3)" }}>
          <h2 className="op-section-card__title">{t("hr.employeeBenefits", "Employee Enrollments")}</h2>
        </div>

        <div className="op-section-card" style={{ padding: "var(--op-space-4)", marginBottom: "var(--op-space-4)" }}>
          <div className="op-grid--2" style={{ alignItems: "end" }}>
            <div className="op-form-group">
              <label className="op-form-label">{t("hr.selectEmployee", "Select Employee")}</label>
              <select className="op-select" value={selectedEmployeeId} onChange={e => setSelectedEmployeeId(e.target.value)}>
                <option value="">{t("hr.selectEmployeePlaceholder", "Choose an employee…")}</option>
                {empList.map(e => (
                  <option key={e.id} value={e.id}>{employeeDisplayName(e)}</option>
                ))}
              </select>
            </div>
            <div className="op-form-actions" style={{ paddingBottom: "var(--op-space-1)" }}>
              <button
                className="op-btn op-btn--primary op-btn--sm"
                disabled={!selectedEmployeeId}
                onClick={() => setShowEnrollForm(s => !s)}
              >
                + {t("hr.enrollBenefit", "Enroll in Benefit")}
              </button>
            </div>
          </div>

          {showEnrollForm && selectedEmployeeId && (
            <form
              className="op-section-card"
              style={{ marginTop: "var(--op-space-4)", background: "var(--op-gray-50)" }}
              onSubmit={(e) => {
                e.preventDefault();
                if (!enrollForm.benefitId) return;
                enrollBenefit.mutate({ employeeId: selectedEmployeeId, data: enrollForm });
              }}
            >
              <div className="op-grid--2">
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("hr.benefit", "Benefit")}</label>
                  <select className="op-select" value={enrollForm.benefitId} onChange={e => setEnrollForm(f => ({ ...f, benefitId: e.target.value }))} required>
                    <option value="">{t("hr.selectBenefit", "Choose a benefit…")}</option>
                    {benefits.filter(b => b.isActive).map(b => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("hr.currency", "Currency")}</label>
                  <input className="op-input" value={enrollForm.currency} onChange={e => setEnrollForm(f => ({ ...f, currency: e.target.value }))} />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("hr.employeeContribution", "Employee Contribution")}</label>
                  <input className="op-input" type="number" min="0" step="0.01" value={enrollForm.employeeContribution} onChange={e => setEnrollForm(f => ({ ...f, employeeContribution: e.target.value }))} />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("hr.employerContribution", "Employer Contribution")}</label>
                  <input className="op-input" type="number" min="0" step="0.01" value={enrollForm.employerContribution} onChange={e => setEnrollForm(f => ({ ...f, employerContribution: e.target.value }))} />
                </div>
              </div>
              <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
                <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={enrollBenefit.isPending}>
                  {enrollBenefit.isPending ? t("actions.saving", "Saving…") : t("hr.enrollBenefit", "Enroll")}
                </button>
                <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={() => setShowEnrollForm(false)}>
                  {t("actions.cancel", "Cancel")}
                </button>
              </div>
            </form>
          )}

          {!selectedEmployeeId ? (
            <p style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)", marginTop: "var(--op-space-3)" }}>
              {t("hr.selectEmployeeHint", "Select an employee to view their benefit enrollments.")}
            </p>
          ) : employeeBenefitsQuery.isLoading ? (
            <div className="op-loading"><span className="op-spinner" /></div>
          ) : enrollments.length === 0 ? (
            <p style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)", marginTop: "var(--op-space-3)" }}>
              {t("hr.noEnrollments", "No benefit enrollments for this employee yet.")}
            </p>
          ) : (
            <div className="op-table-container" style={{ marginTop: "var(--op-space-3)" }}>
              <table className="op-table">
                <thead>
                  <tr>
                    <th>{t("hr.benefit", "Benefit")}</th>
                    <th>{t("hr.employeeContribution", "Employee")}</th>
                    <th>{t("hr.employerContribution", "Employer")}</th>
                    <th>{t("common.status", "Status")}</th>
                    <th>{t("hr.enrolledAt", "Enrolled At")}</th>
                    <th>{t("table.actions", "Actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {enrollments.map(enr => (
                    <tr key={enr.id}>
                      <td>
                        <span style={{ fontWeight: 600, color: "var(--op-accent)" }}>
                          {enr.benefit?.name ?? enr.benefitId.slice(0, 8)}
                        </span>
                        {enr.benefit && (
                          <div style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                            {BENEFIT_TYPE_LABELS[enr.benefit.type] ?? enr.benefit.type}
                          </div>
                        )}
                      </td>
                      <td style={{ color: "var(--op-muted)" }}>
                        {enr.employeeContribution ? `${enr.currency} ${enr.employeeContribution}` : "—"}
                      </td>
                      <td style={{ color: "var(--op-muted)" }}>
                        {enr.employerContribution ? `${enr.currency} ${enr.employerContribution}` : "—"}
                      </td>
                      <td>
                        <span className={`op-badge ${ENROLLMENT_STATUS_BADGE[enr.status] ?? "op-badge--neutral"}`}>
                          {enr.status}
                        </span>
                      </td>
                      <td style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                        {enr.enrolledAt ? new Date(enr.enrolledAt).toLocaleDateString() : "—"}
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: "var(--op-space-2)" }}>
                          {enr.status === "pending" && (
                            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => approveEnrollment.mutate({ employeeId: selectedEmployeeId, enrollmentId: enr.id })}>
                              {t("actions.approve", "Approve")}
                            </button>
                          )}
                          {(enr.status === "active" || enr.status === "pending") && (
                            <button
                              className="op-btn op-btn--ghost op-btn--sm"
                              style={{ color: "var(--op-danger)" }}
                              onClick={() => { if (confirm(t("hr.confirmCancelEnrollment", "Cancel this enrollment?"))) cancelEnrollment.mutate({ employeeId: selectedEmployeeId, enrollmentId: enr.id }); }}
                            >
                              {t("actions.cancel", "Cancel")}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </ListPageLayout>
    </>
  );
}

function buildBenefitPayload(form: BenefitForm): Record<string, unknown> {
  const levels = form.eligibilityJobLevels
    .split(",")
    .map(s => s.trim())
    .filter(Boolean);
  return {
    name: form.name,
    type: form.type,
    description: form.description || null,
    providerName: form.providerName || null,
    monthlyCost: form.monthlyCost ? String(form.monthlyCost) : null,
    currency: form.currency || "USD",
    eligibilityRule: form.eligibilityRule,
    eligibilityJobLevels: form.eligibilityRule === "job_level" ? levels : null,
    autoEnroll: form.autoEnroll,
    isActive: form.isActive,
  };
}
