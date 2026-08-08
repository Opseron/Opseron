import React from "react";
import { useTranslation } from "react-i18next";
import { useParams, useNavigate, Outlet } from "react-router-dom";
import { RecordDetailShell } from "@shared/components";
import api from "@shared/lib/apiClient";

const HR_BASE = "/api/hr";

const STATUS_COLOR_MAP: Record<string, "green" | "yellow" | "red" | "blue" | "gray"> = {
  active:     "green",
  on_leave:   "yellow",
  terminated: "red",
  probation:  "blue",
  inactive:   "gray",
};

export default function EmployeeDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const idSafe = id ?? "";

  const [employee, setEmployee] = React.useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    if (!idSafe) return;
    api.get(`${HR_BASE}/employees/${idSafe}`)
      .then(r => setEmployee(r.data ?? null))
      .catch(() => setEmployee(null))
      .finally(() => setLoading(false));
  }, [idSafe]);

  if (loading) {
    return (
      <div className="op-section-card" style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "12rem" }}>
        <div className="op-spinner" />
      </div>
    );
  }

  if (!employee || !idSafe) {
    return <div className="op-alert op-alert--danger">{t("hr.employeeNotFound", "Employee not found")}</div>;
  }

  const firstName = String(employee["firstName"] ?? "");
  const lastName  = String(employee["lastName"] ?? "");
  const fullName  = [firstName, lastName].filter(Boolean).join(" ") || `Employee #${idSafe.slice(0, 8)}`;
  const jobTitle  = String(employee["jobTitle"] ?? "");
  const status    = String(employee["status"] ?? "active");
  const statusColor = STATUS_COLOR_MAP[status] ?? "gray";

  async function handleTerminate() {
    if (!confirm(t("hr.confirmTerminate", "Terminate {{name}}? This action cannot be undone.", { name: fullName }))) return;
    await api.patch(`${HR_BASE}/employees/${idSafe}`, { status: "terminated" });
    navigate("/hr/employees");
  }

  return (
    <RecordDetailShell
      breadcrumbs={[
        { label: t("nav.hr", "HR"), href: "/hr" },
        { label: t("hr.employees", "Employees"), href: "/hr/employees" },
        { label: fullName, href: "" },
      ]}
      title={fullName}
      subtitle={jobTitle || undefined}
      status={{ label: status.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase()), color: statusColor }}
      tabs={[
        { id: "overview",    label: t("common.overview", "Overview"),    href: `/hr/employees/${idSafe}/overview` },
        { id: "payslips",    label: t("hr.payslips", "Payslips"),    href: `/hr/employees/${idSafe}/payslips` },
        { id: "leave",       label: t("hr.leave", "Leave"),       href: `/hr/employees/${idSafe}/leave` },
        { id: "performance", label: t("hr.performance", "Performance"), href: `/hr/employees/${idSafe}/performance` },
        { id: "documents",   label: t("hr.documents", "Documents"),   href: `/hr/employees/${idSafe}/documents` },
      ]}
      actions={[
        {
          label: t("actions.edit", "Edit"),
          variant: "secondary",
          onClick: () => navigate(`/hr/employees/${idSafe}/overview?edit=1`),
        },
        {
          label: t("hr.terminate", "Terminate"),
          variant: "danger",
          onClick: handleTerminate,
        },
      ]}
    >
      <Outlet />
    </RecordDetailShell>
  );
}



