import React from "react";
import { useParams } from "react-router-dom";
import { format } from "date-fns";
import api from "@shared/lib/apiClient";
import { useResolvedAvatar } from "@shared/hooks/useResolvedAvatar";

const HR_BASE = "/api/hr";

interface EmployeeAddress {
  street?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country?: string | null;
}

interface Employee {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  maritalStatus?: string | null;
  nationalId?: string | null;
  passportNumber?: string | null;
  passportExpiry?: string | null;
  taxIdentifier?: string | null;
  profilePhotoUrl?: string | null;
  address?: EmployeeAddress | string | null;
  salaryGrade?: string | null;
  departmentId?: string | null;
  department?: string | null;
  branchId?: string | null;
  jobTitle?: string | null;
  managerId?: string | null;
  status: string;
  hireDate: string;
  employmentType: string;
  terminatedAt?: string | null;
  employeeNumber: string;
}

const STATUS_BADGE: Record<string, string> = {
  active: "op-badge--success",
  on_leave: "op-badge--warning",
  terminated: "op-badge--danger",
  probation: "op-badge--info",
  inactive: "op-badge--neutral",
};

const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  full_time: "Full-Time",
  part_time: "Part-Time",
  contractor: "Contractor",
  intern: "Intern",
  freelance: "Freelance",
};

function fmtDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return format(d, "MMM d, yyyy");
}

function fmtAddress(address: EmployeeAddress | string | null | undefined): string | null {
  if (!address) return null;
  if (typeof address === "string") return address || null;
  const parts = [address.street, address.city, address.state, address.postalCode, address.country]
    .map(p => p?.trim())
    .filter((p): p is string => Boolean(p));
  return parts.length > 0 ? parts.join(", ") : null;
}

function toDisplay(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  return String(value);
}

function Field({ label, value }: { label: string; value: unknown }) {
  const text = toDisplay(value);
  return (
    <div className="op-detail-field">
      <span className="op-detail-grid__label">{label}</span>
      <span className={`op-detail-grid__value ${text === null ? "op-detail-value--empty" : ""}`}>
        {text ?? "—"}
      </span>
    </div>
  );
}

export default function EmployeeOverview() {
  const { id } = useParams<{ id: string }>();
  const [employee, setEmployee] = React.useState<Employee | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(false);
  const profilePhoto = useResolvedAvatar(employee?.profilePhotoUrl ?? null);

  React.useEffect(() => {
    if (!id) return;
    api.get(`${HR_BASE}/employees/${id}`)
      .then(r => setEmployee((r.data ?? null) as Employee | null))
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="op-spinner" style={{ margin: "2rem auto" }} />;
  if (error) return <div className="op-alert op-alert--danger">Failed to load employee details.</div>;
  if (!employee) return <div className="op-alert op-alert--danger">Employee not found</div>;

  const firstName = employee.firstName ?? "";
  const lastName = employee.lastName ?? "";
  const fullName = [firstName, lastName].filter(Boolean).join(" ") || `Employee #${id?.slice(0, 8)}`;
  const initials = `${firstName.charAt(0) ?? ""}${lastName.charAt(0) ?? ""}`.toUpperCase() || "?";
  const statusColor = STATUS_BADGE[employee.status] ?? "op-badge--neutral";
  const statusLabel = employee.status.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());

  const hasIdentity = Boolean(
    employee.nationalId || employee.passportNumber || employee.passportExpiry || employee.taxIdentifier ||
    employee.dateOfBirth || employee.gender || employee.maritalStatus,
  );
  const address = fmtAddress(employee.address);

  const contactFields = [
    { label: "Email", value: employee.email },
    { label: "Phone", value: employee.phone },
    { label: "Address", value: address },
  ];

  const identityFields = [
    { label: "Date of Birth", value: fmtDate(employee.dateOfBirth) },
    { label: "Gender", value: employee.gender ? employee.gender.charAt(0).toUpperCase() + employee.gender.slice(1) : null },
    { label: "Marital Status", value: employee.maritalStatus ? employee.maritalStatus.replace(/_/g, " ") : null },
    { label: "National ID", value: employee.nationalId },
    { label: "Passport Number", value: employee.passportNumber },
    { label: "Passport Expiry", value: fmtDate(employee.passportExpiry) },
    { label: "Tax Identifier", value: employee.taxIdentifier },
  ];

  const employmentFields = [
    { label: "Employee Number", value: employee.employeeNumber },
    { label: "Job Title", value: employee.jobTitle },
    { label: "Department", value: employee.department ?? employee.departmentId },
    { label: "Branch", value: employee.branchId },
    { label: "Manager", value: employee.managerId },
    { label: "Hire Date", value: fmtDate(employee.hireDate) },
    { label: "Employment Type", value: EMPLOYMENT_TYPE_LABELS[employee.employmentType] ?? employee.employmentType },
    { label: "Salary Grade", value: employee.salaryGrade },
    { label: "Status", value: statusLabel },
    { label: "Terminated At", value: fmtDate(employee.terminatedAt) },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-5)" }}>
      {/* Profile header */}
      <div className="op-section-card">
        <div className="op-section-card__body" style={{ display: "flex", alignItems: "center", gap: "var(--op-space-4)" }}>
          {profilePhoto ? (
            <img
              src={profilePhoto}
              alt={fullName}
              style={{
                width: 64, height: 64, borderRadius: "var(--op-radius-full)",
                objectFit: "cover", background: "var(--op-gray-100)",
              }}
            />
          ) : (
            <div style={{
              width: 64, height: 64, borderRadius: "var(--op-radius-full)",
              background: "var(--op-accent-lt)", color: "var(--op-accent)",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: "var(--op-text-xl)", fontWeight: 700,
            }}>
              {initials}
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-3)", flexWrap: "wrap" }}>
              <span style={{ fontSize: "var(--op-text-xl)", fontWeight: 700, color: "var(--op-text-primary)" }}>{fullName}</span>
              <span className={`op-badge ${statusColor}`}>{statusLabel}</span>
            </div>
            <div style={{ fontSize: "var(--op-text-sm)", color: "var(--op-text-secondary)", marginTop: "var(--op-space-1)" }}>
              {employee.employeeNumber && <span>{employee.employeeNumber}</span>}
              {employee.employeeNumber && employee.jobTitle && <span style={{ margin: "0 var(--op-space-2)", color: "var(--op-border)" }}>·</span>}
              {employee.jobTitle && <span>{employee.jobTitle}</span>}
            </div>
          </div>
        </div>
      </div>

      {/* Contact */}
      <div className="op-section-card">
        <div className="op-section-card__header"><span className="op-section-card__title">Contact</span></div>
        <div className="op-section-card__body">
          <div className="op-detail-grid">
            {contactFields.map(f => <Field key={f.label} label={f.label} value={f.value} />)}
          </div>
        </div>
      </div>

      {/* Identity */}
      {hasIdentity && (
        <div className="op-section-card">
          <div className="op-section-card__header"><span className="op-section-card__title">Identity</span></div>
          <div className="op-section-card__body">
            <div className="op-detail-grid">
              {identityFields.map(f => <Field key={f.label} label={f.label} value={f.value} />)}
            </div>
          </div>
        </div>
      )}

      {/* Employment */}
      <div className="op-section-card">
        <div className="op-section-card__header"><span className="op-section-card__title">Employment</span></div>
        <div className="op-section-card__body">
          <div className="op-detail-grid">
            {employmentFields.map(f => <Field key={f.label} label={f.label} value={f.value} />)}
          </div>
        </div>
      </div>
    </div>
  );
}
