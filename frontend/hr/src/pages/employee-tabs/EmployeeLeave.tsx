import React from "react";
import { useParams } from "react-router-dom";
import { format } from "date-fns";
import { toast } from "sonner";
import api from "@shared/lib/apiClient";

const HR_BASE = "/api/hr";

interface LeaveRequest {
  id: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  durationDays: string | number;
  status: string;
  reason?: string | null;
  createdAt: string;
}

interface LeaveBalance {
  leaveType: string;
  year: number;
  balance: number;
  used: number;
  total: number;
}

const STATUS_BADGE: Record<string, string> = {
  pending: "op-badge--warning",
  approved: "op-badge--success",
  rejected: "op-badge--danger",
  cancelled: "op-badge--neutral",
};

const LEAVE_TYPE_OPTIONS = ["annual", "sick", "maternity", "paternity", "unpaid", "custom"];

function fmtDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return format(d, "MMM d, yyyy");
}

export default function EmployeeLeave() {
  const { id } = useParams<{ id: string }>();
  const [requests, setRequests] = React.useState<LeaveRequest[]>([]);
  const [balances, setBalances] = React.useState<LeaveBalance[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(false);

  const [showForm, setShowForm] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [form, setForm] = React.useState({
    leaveType: "annual",
    startDate: "",
    endDate: "",
    reason: "",
  });

  const load = React.useCallback(() => {
    if (!id) return;
    setLoading(true);
    Promise.all([
      api.get(`${HR_BASE}/employees/${id}/leave-requests`).then(r => r.data),
      api.get(`${HR_BASE}/employees/${id}/leave-balances`).then(r => r.data),
    ])
      .then(([reqs, bals]) => {
        setRequests(Array.isArray(reqs) ? reqs : []);
        setBalances(Array.isArray(bals) ? bals : []);
        setError(false);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [id]);

  React.useEffect(() => { load(); }, [load]);

  if (loading) return <div className="op-spinner" style={{ margin: "2rem auto" }} />;
  if (error) return <div className="op-alert op-alert--danger">Failed to load leave data.</div>;

  function calcDuration(start: string, end: string): number {
    if (!start || !end) return 0;
    const ms = new Date(end).getTime() - new Date(start).getTime();
    return Math.max(1, Math.ceil(ms / (1000 * 60 * 60 * 24)) + 1);
  }

  async function handleCreateLeave(e: React.FormEvent) {
    e.preventDefault();
    if (!id) return;
    setSubmitting(true);
    try {
      await api.post(`${HR_BASE}/leave-requests`, {
        employeeId: id,
        leaveType: form.leaveType,
        startDate: form.startDate,
        endDate: form.endDate,
        durationDays: String(calcDuration(form.startDate, form.endDate)),
        reason: form.reason || null,
      });
      toast.success("Leave request submitted");
      setForm({ leaveType: "annual", startDate: "", endDate: "", reason: "" });
      setShowForm(false);
      load();
    } catch {
      toast.error("Failed to submit leave request");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-5)" }}>
      {/* Leave Balances */}
      {balances.length > 0 && (
        <div className="op-section-card">
          <div className="op-section-card__header"><span className="op-section-card__title">Leave Balances</span></div>
          <div className="op-section-card__body">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: "var(--op-space-3)" }}>
              {balances.map(b => (
                <div key={`${b.leaveType}-${b.year}`} style={{
                  padding: "var(--op-space-3)",
                  background: "var(--op-gray-50)",
                  borderRadius: "var(--op-radius-md)",
                  textAlign: "center",
                }}>
                  <div style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)", textTransform: "capitalize", marginBottom: "var(--op-space-1)" }}>
                    {b.leaveType.replace(/_/g, " ")}
                  </div>
                  <div style={{ fontSize: "var(--op-text-2xl)", fontWeight: 700, color: "var(--op-accent)" }}>
                    {b.balance}
                  </div>
                  <div style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                    {b.used} used / {b.total} total · {b.year}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Create leave form */}
      <div className="op-section-card">
        <div className="op-section-card__header">
          <span className="op-section-card__title">Request Leave</span>
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(!showForm)}>
            {showForm ? "Cancel" : "+ New Request"}
          </button>
        </div>
        {showForm && (
          <form className="op-section-card__body" onSubmit={handleCreateLeave} style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-4)" }}>
            <div className="op-grid--2">
              <div className="op-form-group">
                <label className="op-form-label">Leave Type</label>
                <select className="op-select" value={form.leaveType} onChange={e => setForm(f => ({ ...f, leaveType: e.target.value }))}>
                  {LEAVE_TYPE_OPTIONS.map(lt => (
                    <option key={lt} value={lt}>{lt.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase())}</option>
                  ))}
                </select>
              </div>
              <div className="op-form-group">
                <label className="op-form-label">Reason</label>
                <input className="op-input" value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} placeholder="Optional" />
              </div>
            </div>
            <div className="op-grid--2">
              <div className="op-form-group">
                <label className="op-form-label">Start Date</label>
                <input className="op-input" type="date" required value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} />
              </div>
              <div className="op-form-group">
                <label className="op-form-label">End Date</label>
                <input className="op-input" type="date" required value={form.endDate} onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))} />
              </div>
            </div>
            <div className="op-form-actions">
              <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={submitting}>
                {submitting ? "Submitting…" : "Submit Request"}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Leave Requests */}
      <div className="op-section-card">
        <div className="op-section-card__header"><span className="op-section-card__title">Leave Requests</span></div>
        <div className="op-section-card__body">
          {requests.length === 0 ? (
            <div style={{ textAlign: "center", padding: "var(--op-space-8)", color: "var(--op-muted)" }}>
              No leave requests found.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--op-space-3)" }}>
              {requests.map(req => {
                const badgeClass = STATUS_BADGE[req.status] ?? "op-badge--neutral";
                const days = parseFloat(String(req.durationDays));
                return (
                  <div key={req.id} className="op-section-card" style={{ padding: "var(--op-space-3)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div>
                        <div style={{ fontWeight: 600, textTransform: "capitalize", marginBottom: "var(--op-space-1)" }}>
                          {req.leaveType.replace(/_/g, " ")}
                          <span style={{ marginLeft: "var(--op-space-2)", fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
                            ({days} day{days !== 1 ? "s" : ""})
                          </span>
                        </div>
                        <div style={{ fontSize: "var(--op-text-sm)", color: "var(--op-secondary)" }}>
                          {fmtDate(req.startDate)} → {fmtDate(req.endDate)}
                        </div>
                        {req.reason && (
                          <div style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)", marginTop: "var(--op-space-1)" }}>
                            {req.reason}
                          </div>
                        )}
                      </div>
                      <span className={`op-badge ${badgeClass}`}>
                        {req.status}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
