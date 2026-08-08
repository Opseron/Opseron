import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { format } from "date-fns";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";

interface Employee {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email: string;
  hireDate: string;
  employmentType: string;
  department: string | null;
  jobTitle: string | null;
  status: string;
  terminatedAt: string | null;
}

const STATUS_COLORS: Record<string, string> = {
  active: "success",
  on_leave: "warning",
  terminated: "danger",
};

const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  full_time: "Full-Time",
  part_time: "Part-Time",
  contractor: "Contractor",
};

export default function EmployeesList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    employeeNumber: "",
    firstName: "",
    lastName: "",
    email: "",
    hireDate: new Date().toISOString().split("T")[0],
    employmentType: "full_time",
    department: "",
    jobTitle: "",
  });

  const { data, isLoading } = useQuery<Employee[]>({
    queryKey: ["hr-employees"],
    queryFn: () => api.get("/api/hr/employees").then(r => Array.isArray(r.data) ? r.data : r.data?.items ?? r.data?.employees ?? []),
  });

  const createEmployee = useMutation({
    mutationFn: (data: typeof form) => api.post("/api/hr/employees", data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hr-employees"] });
      toast.success(t("hr.employeeCreated", "Employee created successfully"));
      setShowForm(false);
      setForm({
        employeeNumber: "",
        firstName: "",
        lastName: "",
        email: "",
        hireDate: new Date().toISOString().split("T")[0],
        employmentType: "full_time",
        department: "",
        jobTitle: "",
      });
    },
    onError: () => toast.error(t("hr.employeeCreateError", "Failed to create employee")),
  });

  const employees = data || [];
  const filtered = employees.filter(e => {
    if (statusFilter && e.status !== statusFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        (e.firstName ?? "").toLowerCase().includes(q) ||
        (e.lastName ?? "").toLowerCase().includes(q) ||
        (e.email ?? "").toLowerCase().includes(q) ||
        (e.employeeNumber ?? "").toLowerCase().includes(q) ||
        ((e.department ?? "").toLowerCase().includes(q))
      );
    }
    return true;
  });

  const activeCount = employees.filter(e => e.status === "active").length;
  const onLeaveCount = employees.filter(e => e.status === "on_leave").length;
  const terminatedCount = employees.filter(e => e.status === "terminated").length;

  return (
    <>
      <ListPageLayout
        title={t("hr.employees", "Employees")}
        subtitle={t("hr.employeesSubtitle", "Manage employee records and organizational structure")}
        icon={Users}
        onCreateNew={() => setShowForm(true)}
        createButtonLabel={t("hr.newEmployee", "New Employee")}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t("hr.searchEmployees", "Search by name, email, or employee number…")}
        isLoading={isLoading}
        showEmptyState={filtered.length === 0 && !showForm}
        emptyState={{
          icon: Users,
          title: t("hr.noEmployees", "No employees found"),
          description: search || statusFilter ? t("table.adjustFilters", "Try adjusting your filters") : t("hr.addFirstEmployee", "Add your first employee to get started"),
          actions: !search && !statusFilter ? (
            <button
              className="op-btn op-btn--primary op-btn--sm"
              onClick={() => setShowForm(true)}
            >
              + {t("hr.addFirstEmployee", "Add first employee")}
            </button>
          ) : undefined,
        }}
      >
        {/* Stats */}
        <div className="op-stats-grid">
          <div className="op-stat-card">
            <div className="op-stat-card__label">{t("hr.totalEmployees", "Total Employees")}</div>
            <div className="op-stat-card__value">{employees.length}</div>
          </div>
          <div className="op-stat-card">
            <div className="op-stat-card__label">{t("status.active", "Active")}</div>
            <div className="op-stat-card__value">{activeCount}</div>
          </div>
          <div className="op-stat-card">
            <div className="op-stat-card__label">{t("hr.onLeave", "On Leave")}</div>
            <div className="op-stat-card__value">{onLeaveCount}</div>
          </div>
          <div className="op-stat-card">
            <div className="op-stat-card__label">{t("hr.terminated", "Terminated")}</div>
            <div className="op-stat-card__value">{terminatedCount}</div>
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
            <option value="active">{t("status.active", "Active")}</option>
            <option value="on_leave">{t("hr.onLeave", "On Leave")}</option>
            <option value="terminated">{t("hr.terminated", "Terminated")}</option>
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
              createEmployee.mutate(form);
            }}
            className="op-section-card"
          >
            <div className="op-grid--2">
              <div className="op-form-group">
                <label className="op-form-label form-label-required">{t("hr.employeeNumber", "Employee Number")}</label>
                <input className="op-input" value={form.employeeNumber} onChange={e => setForm(f => ({ ...f, employeeNumber: e.target.value }))} required />
              </div>
              <div className="op-form-group">
                <label className="op-form-label form-label-required">{t("common.email", "Email")}</label>
                <input type="email" className="op-input" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} required />
              </div>
              <div className="op-form-group">
                <label className="op-form-label form-label-required">{t("common.firstName", "First Name")}</label>
                <input className="op-input" value={form.firstName} onChange={e => setForm(f => ({ ...f, firstName: e.target.value }))} required />
              </div>
              <div className="op-form-group">
                <label className="op-form-label form-label-required">{t("common.lastName", "Last Name")}</label>
                <input className="op-input" value={form.lastName} onChange={e => setForm(f => ({ ...f, lastName: e.target.value }))} required />
              </div>
              <div className="op-form-group">
                <label className="op-form-label form-label-required">{t("hr.hireDate", "Hire Date")}</label>
                <input type="date" className="op-input" value={form.hireDate} onChange={e => setForm(f => ({ ...f, hireDate: e.target.value }))} required />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">{t("hr.employmentType", "Employment Type")}</label>
                <select className="op-select" value={form.employmentType} onChange={e => setForm(f => ({ ...f, employmentType: e.target.value }))}>
                  <option value="full_time">{t("hr.fullTime", "Full-Time")}</option>
                  <option value="part_time">{t("hr.partTime", "Part-Time")}</option>
                  <option value="contractor">{t("hr.contractor", "Contractor")}</option>
                </select>
              </div>
              <div className="op-form-group">
                <label className="op-form-label">{t("common.department", "Department")}</label>
                <input className="op-input" value={form.department} onChange={e => setForm(f => ({ ...f, department: e.target.value }))} />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">{t("hr.jobTitle", "Job Title")}</label>
                <input className="op-input" value={form.jobTitle} onChange={e => setForm(f => ({ ...f, jobTitle: e.target.value }))} />
              </div>
            </div>
            <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
              <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createEmployee.isPending}>
                {createEmployee.isPending ? t("actions.saving", "Saving…") : t("actions.save", "Save")}
              </button>
              <button type="button" className="op-btn op-btn--secondary op-btn--sm" onClick={() => setShowForm(false)}>
                {t("actions.cancel", "Cancel")}
              </button>
            </div>
          </form>
        )}

        {/* Table */}
        <div className="op-table-container">
          <table className="op-table">
            <thead>
              <tr>
                <th>{t("hr.employeeNumber", "Emp #")}</th>
                <th>{t("common.name", "Name")}</th>
                <th>{t("common.email", "Email")}</th>
                <th>{t("common.department", "Department")}</th>
                <th>{t("hr.jobTitle", "Job Title")}</th>
                <th>{t("hr.employmentType", "Type")}</th>
                <th>{t("hr.hireDate", "Hire Date")}</th>
                <th>{t("common.status", "Status")}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(employee => (
                <tr key={employee.id} onClick={() => navigate(`/hr/employees/${employee.id}`)} style={{ cursor: "pointer" }}>
                  <td>
                    <span style={{ fontFamily: "monospace", fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                      {employee.employeeNumber}
                    </span>
                  </td>
                  <td>
                    <span style={{ fontWeight: 600, color: "var(--op-accent)" }}>
                      {employee.firstName} {employee.lastName}
                    </span>
                  </td>
                  <td style={{ color: "var(--op-muted)" }}>{employee.email}</td>
                  <td style={{ color: "var(--op-muted)" }}>{employee.department || "—"}</td>
                  <td style={{ color: "var(--op-muted)" }}>{employee.jobTitle || "—"}</td>
                  <td>
                    <span style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                      {t(`hr.${employee.employmentType}`, EMPLOYMENT_TYPE_LABELS[employee.employmentType] || employee.employmentType)}
                    </span>
                  </td>
                  <td style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                    {format(new Date(employee.hireDate), "MMM d, yyyy")}
                  </td>
                  <td>
                    <span className={`op-badge op-badge--${STATUS_COLORS[employee.status] || "gray"}`}>
                      {t(`hr.status.${employee.status}`, employee.status.replace(/_/g, " "))}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ListPageLayout>
    </>
  );
}



