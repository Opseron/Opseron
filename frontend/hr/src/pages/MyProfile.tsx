import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { UserRound, Clock, Plane, FileText, GraduationCap, Star, Briefcase } from "lucide-react";
import { ListPageLayout } from "@shared/components/ListPageLayout";
import { DataTable } from "@shared/components/data/DataTable";
import type { Column } from "@shared/components/data/DataTable";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";

// ── Types (loose — self-service payloads vary with permission level) ─────────

interface MeProfile {
  id: string;
  employeeNumber?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  jobTitle?: string | null;
  department?: string | null;
  departmentId?: string | null;
  employmentType?: string | null;
  status?: string | null;
  hireDate?: string | null;
  managerId?: string | null;
  branchId?: string | null;
  compensation?: { salary?: string | null; currency?: string | null; payFrequency?: string | null } | null;
}

interface LeaveRequest {
  id: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  durationDays: string;
  status: string;
  reason: string | null;
}

interface AttendanceRecord {
  id: string;
  date: string;
  clockIn: string | null;
  clockOut: string | null;
  totalHours: string | null;
  status: string;
  workType: string | null;
}

interface Payslip {
  id: string;
  payrollRunId: string;
  grossPay: string;
  deductions: string;
  netPay: string;
  currency: string | null;
  createdAt: string;
}

const LEAVE_STATUS_BADGE: Record<string, string> = {
  pending: "op-badge--warning",
  approved: "op-badge--success",
  rejected: "op-badge--danger",
  cancelled: "op-badge--neutral",
};

function asArray(raw: unknown): unknown[] {
  return Array.isArray(raw) ? raw : [];
}

// ── MyProfile page ────────────────────────────────────────────────────────────

type TabKey = "overview" | "leave" | "attendance" | "payslips" | "learning" | "reviews";

export default function MyProfile() {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const { data: profile, isError: profileError, error: profileErr } = useQuery<MeProfile>({
    queryKey: ["hr-me-profile"],
    queryFn: () => api.get("/api/hr/me/profile").then(r => r.data as MeProfile),
    retry: false,
  });

  const { data: leaves = [] } = useQuery<LeaveRequest[]>({
    queryKey: ["hr-me-leaves"],
    queryFn: () => api.get("/api/hr/me/leave-requests").then(r => asArray(r.data) as LeaveRequest[]),
    retry: false,
  });

  const { data: attendance = [] } = useQuery<AttendanceRecord[]>({
    queryKey: ["hr-me-attendance"],
    queryFn: () => api.get("/api/hr/me/attendance").then(r => asArray(r.data) as AttendanceRecord[]),
    retry: false,
  });

  const { data: payslips = [] } = useQuery<Payslip[]>({
    queryKey: ["hr-me-payslips"],
    queryFn: () => api.get("/api/hr/me/payslips").then(r => asArray(r.data) as Payslip[]),
    retry: false,
  });

  const { data: trainings = [] } = useQuery({
    queryKey: ["hr-me-trainings"],
    queryFn: () => api.get("/api/hr/me/trainings").then(r => asArray(r.data)),
    retry: false,
  });

  const { data: certifications = [] } = useQuery({
    queryKey: ["hr-me-certifications"],
    queryFn: () => api.get("/api/hr/me/certifications").then(r => asArray(r.data)),
    retry: false,
  });

  const { data: myAssets = [] } = useQuery({
    queryKey: ["hr-me-assets"],
    queryFn: () => api.get("/api/hr/me/assets").then(r => asArray(r.data)),
    retry: false,
  });

  const { data: myReviews = [] } = useQuery({
    queryKey: ["hr-me-reviews"],
    queryFn: () => api.get("/api/hr/me/performance-reviews").then(r => asArray(r.data)),
    retry: false,
  });

  const isUnlinked = profileError && (profileErr as { response?: { status?: number } })?.response?.status === 403;

  const [leaveForm, setLeaveForm] = useState({ leaveType: "annual", startDate: "", endDate: "", durationDays: "", reason: "" });

  const createLeave = useMutation({
    mutationFn: (payload: typeof leaveForm) =>
      api.post("/api/hr/me/leave-requests", {
        leaveType: payload.leaveType,
        startDate: new Date(payload.startDate).toISOString(),
        endDate: new Date(payload.endDate).toISOString(),
        durationDays: payload.durationDays,
        reason: payload.reason || null,
      }),
    onSuccess: () => {
      toast.success("Leave request submitted");
      qc.invalidateQueries({ queryKey: ["hr-me-leaves"] });
      setLeaveForm({ leaveType: "annual", startDate: "", endDate: "", durationDays: "", reason: "" });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg ?? "Leave request failed");
    },
  });

  const clockIn = useMutation({
    mutationFn: () => api.post("/api/hr/me/clock-in", {}),
    onSuccess: () => {
      toast.success("Clocked in");
      qc.invalidateQueries({ queryKey: ["hr-me-attendance"] });
    },
    onError: () => toast.error("Clock-in failed"),
  });

  const clockOut = useMutation({
    mutationFn: () => api.post("/api/hr/me/clock-out", {}),
    onSuccess: () => {
      toast.success("Clocked out");
      qc.invalidateQueries({ queryKey: ["hr-me-attendance"] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg ?? "Clock-out failed");
    },
  });

  const exportData = useMutation({
    mutationFn: () => api.get("/api/hr/me/data", { responseType: "blob" }),
    onSuccess: (res) => {
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "my-hr-data.json";
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Data export started");
    },
    onError: () => toast.error("Export failed"),
  });

  const downloadPayslip = useMutation({
    mutationFn: (id: string) => api.get(`/api/hr/me/payslips/${id}/pdf`, { responseType: "blob" }),
    onSuccess: (res, id) => {
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `payslip-${id}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    },
    onError: () => toast.error("Could not download payslip"),
  });

  const fullName = useMemo(() => {
    if (!profile) return "";
    return [profile.firstName, profile.lastName].filter(Boolean).join(" ") || profile.email || "";
  }, [profile]);

  const [activeTab, setActiveTab] = useState<TabKey>("overview");

  const tabs = [
    { key: "overview" as const, label: "Overview" },
    { key: "leave" as const, label: "Leave", count: leaves.length },
    { key: "attendance" as const, label: "Attendance" },
    { key: "payslips" as const, label: "Payslips", count: payslips.length },
    { key: "learning" as const, label: "Learning", count: trainings.length + certifications.length },
    { key: "reviews" as const, label: "Reviews", count: myReviews.length },
  ];

  return (
    <ListPageLayout<TabKey>
      title={t("hr.myProfile", "My Profile")}
      subtitle={t("hr.myProfileSubtitle", "Your employee self-service workspace")}
      icon={UserRound}
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      additionalActions={
        <button
          className="op-btn op-btn--ghost op-btn--sm"
          onClick={() => exportData.mutate()}
          disabled={exportData.isPending}
        >
          {exportData.isPending ? "Exporting…" : "Export My Data"}
        </button>
      }
    >
      {isUnlinked ? (
        <UnlinkedNotice />
      ) : (
        <div>
          {activeTab === "overview" && (
            <OverviewTab
              profile={profile}
              fullName={fullName}
              myAssets={myAssets as Record<string, unknown>[]}
              myReviews={myReviews as Record<string, unknown>[]}
            />
          )}
          {activeTab === "leave" && (
            <LeaveTab
              leaves={leaves}
              leaveForm={leaveForm}
              setLeaveForm={setLeaveForm}
              createLeave={createLeave}
            />
          )}
          {activeTab === "attendance" && (
            <AttendanceTab
              records={attendance}
              clockIn={clockIn}
              clockOut={clockOut}
            />
          )}
          {activeTab === "payslips" && (
            <PayslipsTab payslips={payslips} downloadPayslip={downloadPayslip} />
          )}
          {activeTab === "learning" && (
            <LearningTab trainings={trainings as Record<string, unknown>[]} certifications={certifications as Record<string, unknown>[]} />
          )}
          {activeTab === "reviews" && (
            <ReviewsTab reviews={myReviews as Record<string, unknown>[]} />
          )}
        </div>
      )}
    </ListPageLayout>
  );
}

// ── Unlinked notice ───────────────────────────────────────────────────────────

function UnlinkedNotice() {
  return (
    <div className="op-empty">
      <div className="op-empty-icon">
        <UserRound size={26} strokeWidth={1.5} color="var(--op-accent)" />
      </div>
      <div className="op-empty-title">No HR profile linked</div>
      <div className="op-empty-desc">
        Your account is not linked to an employee record yet. Ask your HR administrator
        to connect your user to your employee profile before using self-service.
      </div>
    </div>
  );
}

// ── Overview tab ──────────────────────────────────────────────────────────────

function OverviewTab({ profile, fullName, myAssets, myReviews }: {
  profile: MeProfile | undefined;
  fullName: string;
  myAssets: Record<string, unknown>[];
  myReviews: Record<string, unknown>[];
}) {
  if (!profile) {
    return <div className="op-loading"><span className="op-spinner" /></div>;
  }
  const status = profile.status ?? "unknown";
  const statusBadge = status === "active" ? "op-badge--success" : status === "on_leave" ? "op-badge--warning" : "op-badge--neutral";
  const rated = (myReviews as Array<{ overallRating?: number | null }>).filter(r => r.overallRating != null);
  const avg = rated.length > 0
    ? (rated.reduce((s, r) => s + (r.overallRating ?? 0), 0) / rated.length).toFixed(1)
    : "—";

  return (
    <div className="op-grid--2">
      <div className="op-section-card" style={{ padding: "var(--op-space-5)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-4)", marginBottom: "var(--op-space-4)" }}>
          <div
            style={{
              width: 56, height: 56, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center",
              background: "var(--op-accent-lt)", color: "var(--op-accent)", fontWeight: 700, fontSize: "var(--op-text-lg)", flexShrink: 0,
            }}
          >
            {fullName ? fullName.split(" ").map(p => p[0]).slice(0, 2).join("").toUpperCase() : "?"}
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: "var(--op-text-lg)" }}>{fullName || "Employee"}</div>
            <div style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)" }}>
              {profile.jobTitle || "No title"} {profile.department ? `· ${profile.department}` : ""}
            </div>
            <div style={{ marginTop: "var(--op-space-1)" }}>
              <span className={`op-badge ${statusBadge}`}>{status}</span>
            </div>
          </div>
        </div>
        <ProfileField label="Employee #" value={profile.employeeNumber ?? "—"} />
        <ProfileField label="Email" value={profile.email ?? "—"} />
        <ProfileField label="Phone" value={profile.phone ?? "—"} />
        <ProfileField label="Employment Type" value={profile.employmentType ?? "—"} />
        <ProfileField label="Hire Date" value={profile.hireDate ? new Date(profile.hireDate).toLocaleDateString() : "—"} />
        {profile.compensation && (
          <ProfileField
            label="Compensation"
            value={`${profile.compensation.currency ?? ""} ${profile.compensation.salary ?? "—"}`.trim()}
          />
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}>
        <div className="op-section-card" style={{ padding: "var(--op-space-4)" }}>
          <div className="op-section-card__header" style={{ marginBottom: "var(--op-space-3)" }}>
            <h3 className="op-section-card__title" style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)" }}>
              <Briefcase size={14} color="var(--op-muted)" /> My Assets
            </h3>
          </div>
          {myAssets.length === 0 ? (
            <p style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)" }}>No assets assigned to you.</p>
          ) : (
            <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: "var(--op-space-2)" }}>
              {(myAssets as Array<{ assetName: string; assetType?: string; status: string }>).map(a => (
                <li key={a.assetName as string} style={{ display: "flex", justifyContent: "space-between", fontSize: "var(--op-text-sm)" }}>
                  <span>{a.assetName}</span>
                  <span className="op-badge op-badge--neutral">{a.status}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="op-section-card" style={{ padding: "var(--op-space-4)" }}>
          <div className="op-section-card__header" style={{ marginBottom: "var(--op-space-3)" }}>
            <h3 className="op-section-card__title" style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)" }}>
              <Star size={14} color="var(--op-muted)" /> Performance
            </h3>
          </div>
          <div style={{ display: "flex", gap: "var(--op-space-6)" }}>
            <div>
              <div className="op-stat-card__label">Avg Rating</div>
              <div className="op-stat-card__value">{avg}</div>
            </div>
            <div>
              <div className="op-stat-card__label">Reviews</div>
              <div className="op-stat-card__value">{myReviews.length}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ProfileField({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", padding: "var(--op-space-2) 0", borderBottom: "1px solid var(--op-border)", fontSize: "var(--op-text-sm)" }}>
      <span style={{ color: "var(--op-muted)" }}>{label}</span>
      <span style={{ fontWeight: 500, textAlign: "right" }}>{value}</span>
    </div>
  );
}

// ── Leave tab ─────────────────────────────────────────────────────────────────

function LeaveTab({ leaves, leaveForm, setLeaveForm, createLeave }: {
  leaves: LeaveRequest[];
  leaveForm: { leaveType: string; startDate: string; endDate: string; durationDays: string; reason: string };
  setLeaveForm: (v: { leaveType: string; startDate: string; endDate: string; durationDays: string; reason: string }) => void;
  createLeave: { mutate: (p: typeof leaveForm) => void; isPending: boolean };
}) {
  const columns: Column<LeaveRequest>[] = [
    { key: "leaveType", header: "Type", width: "130px" },
    { key: "startDate", header: "Start", render: (v) => new Date(v as string).toLocaleDateString() },
    { key: "endDate", header: "End", render: (v) => new Date(v as string).toLocaleDateString() },
    { key: "durationDays", header: "Days", width: "70px" },
    {
      key: "status",
      header: "Status",
      width: "120px",
      render: (v) => (
        <span className={`op-badge ${LEAVE_STATUS_BADGE[v as string] ?? "op-badge--neutral"}`}>{v as string}</span>
      ),
    },
  ];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!leaveForm.startDate || !leaveForm.endDate || !leaveForm.durationDays) {
      toast.error("Start, end and duration are required");
      return;
    }
    createLeave.mutate(leaveForm);
  }

  return (
    <div>
      <form className="op-section-card" onSubmit={handleSubmit} style={{ marginBottom: "var(--op-space-6)" }}>
        <h3 style={{ margin: "0 0 var(--op-space-4)", fontWeight: 600, display: "flex", alignItems: "center", gap: "var(--op-space-2)" }}>
          <Plane size={14} color="var(--op-muted)" /> New Leave Request
        </h3>
        <div className="op-grid--4">
          <div className="op-form-group">
            <label className="op-form-label">Type</label>
            <select className="op-input" value={leaveForm.leaveType} onChange={e => setLeaveForm({ ...leaveForm, leaveType: e.target.value })}>
              {["annual", "sick", "maternity", "paternity", "unpaid", "custom"].map(lt => (
                <option key={lt} value={lt}>{lt}</option>
              ))}
            </select>
          </div>
          <div className="op-form-group">
            <label className="op-form-label">Start</label>
            <input className="op-input" type="date" value={leaveForm.startDate} onChange={e => setLeaveForm({ ...leaveForm, startDate: e.target.value })} required />
          </div>
          <div className="op-form-group">
            <label className="op-form-label">End</label>
            <input className="op-input" type="date" value={leaveForm.endDate} onChange={e => setLeaveForm({ ...leaveForm, endDate: e.target.value })} required />
          </div>
          <div className="op-form-group">
            <label className="op-form-label">Days</label>
            <input className="op-input" type="number" min="0.5" step="0.5" value={leaveForm.durationDays} onChange={e => setLeaveForm({ ...leaveForm, durationDays: e.target.value })} required />
          </div>
          <div className="op-form-group" style={{ gridColumn: "1 / -1" }}>
            <label className="op-form-label">Reason</label>
            <input className="op-input" value={leaveForm.reason} onChange={e => setLeaveForm({ ...leaveForm, reason: e.target.value })} placeholder="Optional" />
          </div>
        </div>
        <div className="op-form-actions" style={{ marginTop: "var(--op-space-4)" }}>
          <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createLeave.isPending}>
            {createLeave.isPending ? "Submitting…" : "Submit Request"}
          </button>
        </div>
      </form>

      <DataTable<LeaveRequest>
        columns={columns}
        data={leaves}
        emptyMessage="You have no leave requests."
      />
    </div>
  );
}

// ── Attendance tab ────────────────────────────────────────────────────────────

function AttendanceTab({ records, clockIn, clockOut }: {
  records: AttendanceRecord[];
  clockIn: { mutate: () => void; isPending: boolean };
  clockOut: { mutate: () => void; isPending: boolean };
}) {
  const hasOpenShift = records.some(r => r.clockIn && !r.clockOut);
  const columns: Column<AttendanceRecord>[] = [
    { key: "date", header: "Date", render: (v) => new Date(v as string).toLocaleDateString() },
    { key: "clockIn", header: "Clock In", render: (v) => (v ? new Date(v as string).toLocaleTimeString() : "—") },
    { key: "clockOut", header: "Clock Out", render: (v) => (v ? new Date(v as string).toLocaleTimeString() : "—") },
    { key: "totalHours", header: "Hours", width: "80px", render: (v) => (v ? (v as string) : "—") },
    { key: "workType", header: "Work Type", width: "100px", render: (v) => (v ? (v as string) : "—") },
  ];

  return (
    <div>
      <div className="op-section-card" style={{ padding: "var(--op-space-4)", marginBottom: "var(--op-space-6)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-3)", flexWrap: "wrap" }}>
          <Clock size={16} color="var(--op-muted)" />
          <span style={{ fontWeight: 600 }}>{hasOpenShift ? "Shift in progress" : "No open shift"}</span>
          <div style={{ marginLeft: "auto", display: "flex", gap: "var(--op-space-2)" }}>
            <button className="op-btn op-btn--primary op-btn--sm" onClick={() => clockIn.mutate()} disabled={clockIn.isPending || hasOpenShift}>
              {clockIn.isPending ? "…" : "Clock In"}
            </button>
            <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => clockOut.mutate()} disabled={clockOut.isPending || !hasOpenShift}>
              {clockOut.isPending ? "…" : "Clock Out"}
            </button>
          </div>
        </div>
      </div>

      <DataTable<AttendanceRecord>
        columns={columns}
        data={records}
        emptyMessage="No attendance records yet."
      />
    </div>
  );
}

// ── Payslips tab ──────────────────────────────────────────────────────────────

function PayslipsTab({ payslips, downloadPayslip }: {
  payslips: Payslip[];
  downloadPayslip: { mutate: (id: string) => void; isPending: boolean };
}) {
  const columns: Column<Payslip>[] = [
    { key: "createdAt", header: "Issued", render: (v) => new Date(v as string).toLocaleDateString() },
    { key: "grossPay", header: "Gross", render: (v, r) => `${r.currency ?? ""} ${parseFloat(v as string).toLocaleString()}` },
    { key: "deductions", header: "Deductions", render: (v, r) => `${r.currency ?? ""} ${parseFloat(v as string).toLocaleString()}` },
    {
      key: "netPay",
      header: "Net Pay",
      render: (v, r) => (
        <span style={{ fontWeight: 600 }}>{`${r.currency ?? ""} ${parseFloat(v as string).toLocaleString()}`}</span>
      ),
    },
    {
      key: "actions",
      header: "",
      width: "110px",
      render: (_, row) => (
        <button
          className="op-btn op-btn--ghost op-btn--xs"
          onClick={() => downloadPayslip.mutate(row.id)}
          disabled={downloadPayslip.isPending}
        >
          PDF
        </button>
      ),
    },
  ];

  return (
    <div>
      <div className="op-section-card" style={{ padding: "var(--op-space-4)", marginBottom: "var(--op-space-6)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", color: "var(--op-muted)", fontSize: "var(--op-text-sm)" }}>
          <FileText size={14} /> Payslips are generated after each payroll run and can be downloaded as PDF.
        </div>
      </div>
      <DataTable<Payslip>
        columns={columns}
        data={payslips}
        emptyMessage="No payslips yet."
      />
    </div>
  );
}

// ── Learning tab ──────────────────────────────────────────────────────────────

function LearningTab({ trainings, certifications }: {
  trainings: Record<string, unknown>[];
  certifications: Record<string, unknown>[];
}) {
  const now = useState(() => Date.now())[0];
  const isExpiring = (expiry?: unknown): boolean => {
    if (typeof expiry !== "string") return false;
    const exp = new Date(`${expiry}T23:59:59`).getTime();
    return !isNaN(exp) && exp - now < 90 * 86400000 && exp > now;
  };
  const isExpired = (expiry?: unknown): boolean => {
    if (typeof expiry !== "string") return false;
    return new Date(`${expiry}T23:59:59`).getTime() < now;
  };

  return (
    <div className="op-grid--2">
      <div className="op-section-card" style={{ padding: "var(--op-space-4)" }}>
        <h3 className="op-section-card__title" style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", margin: 0 }}>
          <GraduationCap size={14} color="var(--op-muted)" /> Trainings
        </h3>
        {(trainings as Array<{ courseId?: string; courseName?: string; status?: string; completedAt?: string }>).length === 0 ? (
          <p style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)" }}>No training enrollments.</p>
        ) : (
          <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: "var(--op-space-2)" }}>
            {(trainings as Array<{ courseId?: string; courseName?: string; status?: string; completedAt?: string }>).map((tr, i) => (
              <li key={tr.courseId as string ?? i} style={{ display: "flex", justifyContent: "space-between", fontSize: "var(--op-text-sm)", padding: "var(--op-space-2) 0", borderBottom: "1px solid var(--op-border)" }}>
                <span>{tr.courseName ?? tr.courseId}</span>
                <span className="op-badge op-badge--neutral">{tr.status ?? "enrolled"}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="op-section-card" style={{ padding: "var(--op-space-4)" }}>
        <h3 className="op-section-card__title" style={{ display: "flex", alignItems: "center", gap: "var(--op-space-2)", margin: 0 }}>
          <Star size={14} color="var(--op-muted)" /> Certifications
        </h3>
        {certifications.length === 0 ? (
          <p style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)" }}>No certifications recorded.</p>
        ) : (
          <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: "var(--op-space-2)" }}>
            {(certifications as Array<{ id?: string; name?: string; expiryDate?: string | null; isActive?: boolean }>).map((c, i) => {
              const badge = isExpired(c.expiryDate)
                ? "op-badge--danger"
                : isExpiring(c.expiryDate)
                  ? "op-badge--warning"
                  : c.isActive === false
                    ? "op-badge--neutral"
                    : "op-badge--success";
              const label = c.expiryDate ? `expires ${new Date(c.expiryDate).toLocaleDateString()}` : c.isActive === false ? "inactive" : "active";
              return (
                <li key={c.id as string ?? i} style={{ display: "flex", justifyContent: "space-between", fontSize: "var(--op-text-sm)", padding: "var(--op-space-2) 0", borderBottom: "1px solid var(--op-border)" }}>
                  <span>{c.name}</span>
                  <span className={`op-badge ${badge}`}>{label}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

// ── Reviews tab ───────────────────────────────────────────────────────────────

function ReviewsTab({ reviews }: { reviews: Record<string, unknown>[] }) {
  const columns: Column<Record<string, unknown>>[] = [
    { key: "reviewPeriod", header: "Period" },
    { key: "reviewerId", header: "Reviewer", render: (v) => (v ? String(v).slice(0, 8) : "—") },
    { key: "overallRating", header: "Rating", render: (v) => (v != null ? `${v}/5` : "—") },
    {
      key: "status",
      header: "Status",
      render: (v) => (
        <span className={`op-badge ${v === "acknowledged" ? "op-badge--success" : v === "submitted" ? "op-badge--info" : "op-badge--neutral"}`}>
          {String(v)}
        </span>
      ),
    },
  ];

  return (
    <DataTable<Record<string, unknown>>
      columns={columns}
      data={reviews}
      emptyMessage="No performance reviews yet."
    />
  );
}
