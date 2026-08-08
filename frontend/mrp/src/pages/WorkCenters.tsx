import { customFetch } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

interface WorkCenter {
  id: string;
  name: string;
  code: string;
  capacityPerHour: string;
  costPerHour: string | null;
  currency: string;
  calendarId: string | null;
  isActive: boolean;
}

interface Routing {
  id: string;
  name: string;
  productSkuId: string;
  isActive: boolean;
  operations?: RoutingOperation[];
}

interface RoutingOperation {
  id: string;
  routingId: string;
  sequence: number;
  operationName: string;
  workCenterId: string;
  setupTimeMinutes: number;
  cycleTimeMinutes: number;
}

interface WorkOrderOperation {
  id: string;
  workOrderId: string;
  operationName: string;
  workCenterId: string;
  sequence: number;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  status: string;
}

const EMPTY_WC = { name: "", code: "", capacityPerHour: "1", costPerHour: null as string | null, currency: "USD", calendarId: null as string | null, isActive: true };

// The backend list endpoints return `{ items, nextCursor }`; some environments
// still return bare arrays. Normalize both shapes.
function unwrapItems<T>(res: T[] | { items?: T[] } | null | undefined): T[] {
  if (Array.isArray(res)) return res;
  return res?.items ?? [];
}

// The backend validates `capacityPerHour`/`costPerHour` as numbers and rejects
// `null` for optional fields — build a payload that only includes real values.
function toWorkCenterPayload(d: typeof EMPTY_WC): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    name: d.name,
    code: d.code,
    capacityPerHour: Number(d.capacityPerHour),
    currency: d.currency,
    isActive: d.isActive,
  };
  if (d.costPerHour !== null && d.costPerHour !== "") {
    const cost = Number(d.costPerHour);
    if (Number.isFinite(cost) && cost > 0) payload.costPerHour = cost;
  }
  if (d.calendarId) payload.calendarId = d.calendarId;
  return payload;
}

const api = {
  getWorkCenters: async (): Promise<WorkCenter[]> => {
    const res = await customFetch<WorkCenter[] | { items?: WorkCenter[] }>("/api/mrp/work-centers");
    return unwrapItems(res);
  },
  createWorkCenter: (data: typeof EMPTY_WC): Promise<WorkCenter> =>
    customFetch<WorkCenter>("/api/mrp/work-centers", {
      method: "POST",
      body: JSON.stringify(toWorkCenterPayload(data)),
    }),
  updateWorkCenter: (id: string, data: typeof EMPTY_WC): Promise<WorkCenter> =>
    customFetch<WorkCenter>(`/api/mrp/work-centers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(toWorkCenterPayload(data)),
    }),
  deleteWorkCenter: (id: string): Promise<void> =>
    customFetch<void>(`/api/mrp/work-centers/${id}`, { method: "DELETE" }),
  getRoutings: async (): Promise<Routing[]> => {
    const res = await customFetch<Routing[] | { items?: Routing[] }>("/api/mrp/routings");
    return unwrapItems(res);
  },
  getRouting: (id: string): Promise<Routing> =>
    customFetch<Routing>(`/api/mrp/routings/${id}`),
  createRouting: (data: Omit<Routing, "id" | "operations">): Promise<Routing> =>
    customFetch<Routing>("/api/mrp/routings", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  addOperation: (routingId: string, data: Omit<RoutingOperation, "id" | "routingId">): Promise<RoutingOperation> =>
    customFetch<RoutingOperation>(`/api/mrp/routings/${routingId}/operations`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  deleteOperation: (routingId: string, opId: string): Promise<void> =>
    customFetch<void>(`/api/mrp/routings/${routingId}/operations/${opId}`, { method: "DELETE" }),
  getWorkOrderOperations: (workOrderId: string): Promise<WorkOrderOperation[]> =>
    customFetch<WorkOrderOperation[]>(`/api/mrp/work-orders/${workOrderId}/operations`),
};

function WorkCenterForm({ initial, onSave, onCancel, error }: {
  initial: typeof EMPTY_WC;
  onSave: (d: typeof EMPTY_WC) => void;
  onCancel: () => void;
  error?: string | null;
}) {
  const [form, setForm] = useState(initial);
  const set = (k: keyof typeof EMPTY_WC, v: unknown) => setForm((f) => ({ ...f, [k]: v }));
  return (
    <form className="op-card op-card--pad-md op-form" onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
      <div className="op-form-grid op-grid--2 op-grid--3">
        <div className="op-form-field">
          <label className="op-form-field__label" htmlFor="wc-name">Name</label>
          <input id="wc-name" className="op-input" value={form.name} onChange={(e) => set("name", e.target.value)} required />
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label" htmlFor="wc-code">Code</label>
          <input id="wc-code" className="op-input" value={form.code} onChange={(e) => set("code", e.target.value)} required />
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label" htmlFor="wc-cap">Capacity (hrs/day)</label>
          <input id="wc-cap" className="op-input" type="number" min="0.1" step="0.1" value={form.capacityPerHour} onChange={(e) => set("capacityPerHour", e.target.value)} required />
        </div>
        <div className="op-form-field">
          <label className="op-form-field__label" htmlFor="wc-cost">Cost/hr ({form.currency})</label>
          <input id="wc-cost" className="op-input" type="number" min="0" step="0.01" value={form.costPerHour ?? ""} onChange={(e) => set("costPerHour", e.target.value || null)} />
        </div>
      </div>
      <div className="op-form-field">
        <label className="op-inline op-inline--align-center op-inline--gap-sm" style={{ cursor: "pointer" }}>
          <input type="checkbox" checked={form.isActive} onChange={(e) => set("isActive", e.target.checked)} />
          Active
        </label>
      </div>
      {error && <div className="op-alert op-alert--danger">{error}</div>}
      <div className="op-form-actions op-form-actions--right">
        <button type="submit" className="op-btn op-btn--primary op-btn--sm">Save</button>
        <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function WorkCentersTab() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<WorkCenter | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const { data: workCentersData, isLoading } = useQuery({ queryKey: ["mrp", "work-centers"], queryFn: api.getWorkCenters });
  const workCenters = Array.isArray(workCentersData) ? workCentersData : [];

  const createMut = useMutation({
    mutationFn: (d: typeof EMPTY_WC) => api.createWorkCenter(d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["mrp", "work-centers"] }); setShowForm(false); setFormError(null); },
    onError: (e: Error) => setFormError(e.message),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, d }: { id: string; d: typeof EMPTY_WC }) => api.updateWorkCenter(id, d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["mrp", "work-centers"] }); setEditing(null); setFormError(null); },
    onError: (e: Error) => setFormError(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: api.deleteWorkCenter,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["mrp", "work-centers"] }),
  });

  return (
    <div>
      <div className="op-inline op-inline--justify-end" style={{ marginBottom: "1rem" }}>
        <button className="op-btn op-btn--primary op-btn--sm" onClick={() => { setEditing(null); setShowForm(!showForm); }}>+ New Work Center</button>
      </div>
      {showForm && !editing && (
        <WorkCenterForm initial={EMPTY_WC} onSave={(d) => createMut.mutate(d)} onCancel={() => setShowForm(false)} error={formError} />
      )}
      {isLoading ? <div className="op-spinner" /> : (
        <div className="op-table-wrapper">
          <table className="op-table">
            <thead><tr><th>Code</th><th>Name</th><th>Capacity (hrs)</th><th>Cost/hr</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {workCenters.length === 0 && <tr><td colSpan={6} className="op-text-center op-text-muted">No work centers yet</td></tr>}
              {workCenters.map((wc) => (
                <React.Fragment key={wc.id}>
                  <tr>
                    <td><code>{wc.code}</code></td>
                    <td>{wc.name}</td>
                    <td>{wc.capacityPerHour}</td>
                    <td>{wc.costPerHour ? `${wc.costPerHour} ${wc.currency}` : "—"}</td>
                    <td><span className={`op-badge ${wc.isActive ? "op-badge--success" : "op-badge--secondary"}`}>{wc.isActive ? "Active" : "Inactive"}</span></td>
                    <td className="op-inline op-inline--gap-xs">
                      <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setEditing(wc); setShowForm(true); }}>Edit</button>
                      <button className="op-btn op-btn--ghost op-btn--sm op-text-danger" onClick={() => deleteMut.mutate(wc.id)}>Delete</button>
                    </td>
                  </tr>
                  {editing?.id === wc.id && showForm && (
                    <tr><td colSpan={6}>
                      <WorkCenterForm
                        initial={{ name: wc.name, code: wc.code, capacityPerHour: wc.capacityPerHour, costPerHour: wc.costPerHour, currency: wc.currency, calendarId: wc.calendarId, isActive: wc.isActive }}
                        onSave={(d) => updateMut.mutate({ id: wc.id, d })}
                        onCancel={() => { setEditing(null); setShowForm(false); }}
                        error={formError}
                      />
                    </td></tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function RoutingsTab({ workCenters }: { workCenters: WorkCenter[] }) {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newRouting, setNewRouting] = useState({ name: "", productSkuId: "", isActive: true });
  const [newOp, setNewOp] = useState({ sequence: 1, operationName: "", workCenterId: "", setupTimeMinutes: 0, cycleTimeMinutes: 10 });
  const [formError, setFormError] = useState<string | null>(null);

  const { data: routingsData } = useQuery({ queryKey: ["mrp", "routings"], queryFn: api.getRoutings });
  const routings = Array.isArray(routingsData) ? routingsData : [];
  const { data: selectedRouting } = useQuery({
    queryKey: ["mrp", "routings", selectedId],
    queryFn: () => api.getRouting(selectedId!),
    enabled: !!selectedId,
  });

  const createMut = useMutation({
    mutationFn: () => api.createRouting(newRouting),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["mrp", "routings"] }); setSelectedId(r.id); setShowForm(false); setFormError(null); },
    onError: (e: Error) => setFormError(e.message),
  });

  const addOpMut = useMutation({
    mutationFn: () => api.addOperation(selectedId!, newOp),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["mrp", "routings", selectedId] }); setNewOp({ sequence: (selectedRouting?.operations?.length ?? 0) + 2, operationName: "", workCenterId: "", setupTimeMinutes: 0, cycleTimeMinutes: 10 }); },
    onError: (e: Error) => setFormError(e.message),
  });

  const deleteOpMut = useMutation({
    mutationFn: ({ opId }: { opId: string }) => api.deleteOperation(selectedId!, opId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["mrp", "routings", selectedId] }),
  });

  return (
    <div className="op-grid-weighted">
      <div>
        <div className="op-inline op-inline--justify-between op-inline--align-center" style={{ marginBottom: "0.75rem" }}>
          <h3 className="op-section__title" style={{ margin: 0 }}>Routings</h3>
          <button className="op-btn op-btn--primary op-btn--sm" onClick={() => setShowForm(!showForm)}>+ New</button>
        </div>
        {showForm && (
          <form className="op-card op-card--pad-md op-form" style={{ marginBottom: "1rem" }} onSubmit={(e) => { e.preventDefault(); createMut.mutate(); }}>
            <div className="op-form-grid op-grid--2">
              <div className="op-form-field">
                <label className="op-form-field__label">Name</label>
                <input className="op-input" value={newRouting.name} onChange={(e) => setNewRouting((f) => ({ ...f, name: e.target.value }))} required />
              </div>
              <div className="op-form-field">
                <label className="op-form-field__label">Product SKU ID</label>
                <input className="op-input" value={newRouting.productSkuId} onChange={(e) => setNewRouting((f) => ({ ...f, productSkuId: e.target.value }))} placeholder="UUID" required />
              </div>
            </div>
            {formError && <div className="op-alert op-alert--danger" style={{ fontSize: "0.8rem" }}>{formError}</div>}
            <div className="op-form-actions op-form-actions--right">
              <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createMut.isPending}>Save</button>
              <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(false)}>Cancel</button>
            </div>
          </form>
        )}
        <div className="op-stack op-stack--gap-xs">
          {routings.map((r) => (
            <button
              key={r.id}
              className={`op-btn ${selectedId === r.id ? "op-btn--primary" : "op-btn--ghost"}`}
              style={{ textAlign: "left", justifyContent: "flex-start" }}
              onClick={() => setSelectedId(r.id)}
            >
              {r.name}
            </button>
          ))}
          {routings.length === 0 && <p className="op-text-sm op-text-muted">No routings yet</p>}
        </div>
      </div>

      <div>
        {selectedRouting ? (
          <>
            <h3 className="op-section__title">{selectedRouting.name} — Operations</h3>
            <div className="op-table-wrapper" style={{ marginBottom: "1.5rem" }}>
              <table className="op-table">
                <thead><tr><th>#</th><th>Operation</th><th>Work Center</th><th>Setup (min)</th><th>Cycle (min)</th><th></th></tr></thead>
                <tbody>
                  {(selectedRouting.operations ?? []).sort((a, b) => a.sequence - b.sequence).map((op) => {
                    const wc = workCenters.find((w) => w.id === op.workCenterId);
                    return (
                      <tr key={op.id}>
                        <td>{op.sequence}</td>
                        <td>{op.operationName}</td>
                        <td>{wc?.name ?? op.workCenterId}</td>
                        <td>{op.setupTimeMinutes}</td>
                        <td>{op.cycleTimeMinutes}</td>
                        <td><button className="op-btn op-btn--ghost op-btn--sm op-text-danger" onClick={() => deleteOpMut.mutate({ opId: op.id })}>×</button></td>
                      </tr>
                    );
                  })}
                  {(selectedRouting.operations ?? []).length === 0 && (
                    <tr><td colSpan={6} className="op-text-center op-text-muted">No operations yet</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <h4 style={{ marginBottom: "0.75rem" }}>Add Operation</h4>
            <form className="op-card op-card--pad-md op-form" onSubmit={(e) => { e.preventDefault(); addOpMut.mutate(); }}>
              <div className="op-form-grid op-grid--5">
                <div className="op-form-field">
                  <label className="op-form-field__label">Seq</label>
                  <input className="op-input" type="number" min="1" value={newOp.sequence} onChange={(e) => setNewOp((f) => ({ ...f, sequence: Number(e.target.value) }))} required />
                </div>
                <div className="op-form-field" style={{ gridColumn: "span 2" }}>
                  <label className="op-form-field__label">Operation Name</label>
                  <input className="op-input" value={newOp.operationName} onChange={(e) => setNewOp((f) => ({ ...f, operationName: e.target.value }))} required />
                </div>
                <div className="op-form-field" style={{ gridColumn: "span 2" }}>
                  <label className="op-form-field__label">Work Center</label>
                  <select className="op-select" value={newOp.workCenterId} onChange={(e) => setNewOp((f) => ({ ...f, workCenterId: e.target.value }))} required>
                    <option value="">Select…</option>
                    {workCenters.filter((w) => w.isActive).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label">Setup (min)</label>
                  <input className="op-input" type="number" min="0" value={newOp.setupTimeMinutes} onChange={(e) => setNewOp((f) => ({ ...f, setupTimeMinutes: Number(e.target.value) }))} />
                </div>
                <div className="op-form-field">
                  <label className="op-form-field__label">Cycle (min)</label>
                  <input className="op-input" type="number" min="1" value={newOp.cycleTimeMinutes} onChange={(e) => setNewOp((f) => ({ ...f, cycleTimeMinutes: Number(e.target.value) }))} required />
                </div>
              </div>
              {formError && <div className="op-alert op-alert--danger" style={{ fontSize: "0.8rem" }}>{formError}</div>}
              <div className="op-form-actions op-form-actions--right">
                <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={addOpMut.isPending}>Add Operation</button>
              </div>
            </form>
          </>
        ) : (
          <div className="op-alert op-alert--info">Select a routing to view and manage its operations.</div>
        )}
      </div>
    </div>
  );
}

// ─── Capacity Gantt Chart ─────────────────────────────────────────────────────

interface GanttBar {
  workOrderId: string;
  operationName: string;
  workCenterName: string;
  workCenterId: string;
  scheduledStart: Date;
  scheduledEnd: Date;
  status: string;
}

function CapacityGantt({ workCenters }: { workCenters: WorkCenter[] }) {
  const [days, setDays] = useState(14);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Fetch all work orders to get their operations
  const { data: workOrdersData } = useQuery({
    queryKey: ["mrp", "work-orders"],
    queryFn: async () => {
      const res = await customFetch<unknown[] | { items?: unknown[] }>("/api/mrp/work-orders");
      return unwrapItems(res);
    },
  });
  const workOrders = Array.isArray(workOrdersData) ? workOrdersData : [];

  const woIds: string[] = (workOrders as { id: string }[]).map((w) => w.id);

  const opQueries = useQuery({
    queryKey: ["mrp", "gantt-ops", woIds.join(",")],
    queryFn: async () => {
      const results = await Promise.all(woIds.map((id) => api.getWorkOrderOperations(id)));
      return results.flat();
    },
    enabled: woIds.length > 0,
  });

  const bars: GanttBar[] = (opQueries.data ?? [])
    .filter((op) => op.scheduledStart && op.scheduledEnd)
    .map((op) => {
      const wc = workCenters.find((w) => w.id === op.workCenterId);
      return {
        workOrderId: op.workOrderId,
        operationName: op.operationName,
        workCenterName: wc?.name ?? "Unknown",
        workCenterId: op.workCenterId,
        scheduledStart: new Date(op.scheduledStart!),
        scheduledEnd: new Date(op.scheduledEnd!),
        status: op.status,
      };
    });

  const periodDays = Array.from({ length: days }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() + i);
    return d;
  });

  const totalMs = days * 24 * 60 * 60 * 1000;

  function barStyle(bar: GanttBar): React.CSSProperties {
    const startOffset = Math.max(0, bar.scheduledStart.getTime() - today.getTime());
    const endOffset = Math.min(totalMs, bar.scheduledEnd.getTime() - today.getTime());
    const left = (startOffset / totalMs) * 100;
    const width = Math.max(0.5, ((endOffset - startOffset) / totalMs) * 100);
    const colors: Record<string, string> = { pending: "var(--op-info)", in_progress: "var(--op-warning)", completed: "var(--op-success)" };
    return {
      position: "absolute",
      left: `${left}%`,
      width: `${width}%`,
      height: "22px",
      background: colors[bar.status] ?? "var(--op-muted)",
      borderRadius: "3px",
      opacity: 0.85,
      cursor: "default",
    };
  }

  const wcIds = [...new Set(workCenters.map((w) => w.id))];

  return (
    <div>
      <div className="op-inline op-inline--align-center op-inline--gap-md" style={{ marginBottom: "1rem" }}>
        <h3 className="op-section__title" style={{ margin: 0 }}>Capacity Gantt</h3>
        <div className="op-inline op-inline--gap-sm">
          {[7, 14, 30].map((d) => (
            <button key={d} className={`op-btn op-btn--sm ${days === d ? "op-btn--primary" : "op-btn--ghost"}`} onClick={() => setDays(d)}>{d}d</button>
          ))}
        </div>
        <div className="op-inline op-inline--gap-md op-text-xs" style={{ marginLeft: "auto" }}>
          {[["pending", "var(--op-info)"], ["in_progress", "var(--op-warning)"], ["completed", "var(--op-success)"]].map(([s, c]) => (
            <span key={s} className="op-inline op-inline--align-center op-inline--gap-xs">
              <span style={{ width: 10, height: 10, background: c, borderRadius: 2, display: "inline-block" }} />
              {s.replace("_", " ")}
            </span>
          ))}
        </div>
      </div>

      <div style={{ overflowX: "auto" }}>
        {/* Header row */}
        <div className="op-grid" style={{ gridTemplateColumns: "160px 1fr", borderBottom: "1px solid var(--op-border)", marginBottom: "4px" }}>
          <div className="op-text-sm op-font-semibold op-text-muted" style={{ padding: "4px 8px" }}>Work Center</div>
          <div style={{ position: "relative", height: "24px" }}>
            {periodDays.filter((_, i) => i % Math.ceil(days / 7) === 0).map((d) => (
              <span
                key={d.toISOString()}
                style={{
                  position: "absolute",
                  left: `${(periodDays.indexOf(d) / days) * 100}%`,
                  fontSize: "0.7rem",
                  color: "var(--op-muted)",
                  whiteSpace: "nowrap",
                }}
              >
                {d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}
              </span>
            ))}
          </div>
        </div>

        {/* Rows per work center */}
        {wcIds.map((wcId) => {
          const wc = workCenters.find((w) => w.id === wcId);
          const wcBars = bars.filter((b) => b.workCenterId === wcId);
          return (
            <div key={wcId} className="op-grid" style={{ gridTemplateColumns: "160px 1fr", borderBottom: "1px solid var(--op-border)", minHeight: "36px", alignItems: "center" }}>
              <div className="op-truncate op-font-medium" style={{ padding: "4px 8px", fontSize: "0.82rem" }}>
                {wc?.name ?? wcId}
              </div>
              <div style={{ position: "relative", height: "28px", background: "var(--op-bg)", borderRadius: "2px" }}>
                {/* Today marker */}
                <div style={{ position: "absolute", left: "0%", top: 0, bottom: 0, width: "2px", background: "var(--op-danger)", opacity: 0.5 }} />
                {wcBars.map((bar, i) => (
                  <div key={i} style={{ ...barStyle(bar), top: "3px" }} title={`${bar.operationName} (WO: ${bar.workOrderId.slice(0, 8)}…) — ${bar.status}`} />
                ))}
              </div>
            </div>
          );
        })}

        {wcIds.length === 0 && (
          <div className="op-alert op-alert--info" style={{ marginTop: "1rem" }}>No work centers with scheduled operations in this period.</div>
        )}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

type Tab = "work-centers" | "routings" | "gantt";

export default function WorkCentersPage() {
  const { t: _t } = useTranslation();
  const [tab, setTab] = useState<Tab>("work-centers");
  const { data: workCentersData } = useQuery({ queryKey: ["mrp", "work-centers"], queryFn: api.getWorkCenters });
  const workCenters = Array.isArray(workCentersData) ? workCentersData : [];

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">Work Centers & Routings</h1>
          <p className="op-page-subtitle">Manage production work centers, operation routings, and capacity</p>
        </div>
      </div>

      <div className="op-inline op-inline--gap-sm" style={{ marginBottom: "1.5rem" }}>
        {(["work-centers", "routings", "gantt"] as Tab[]).map((t) => (
          <button
            key={t}
            className={`op-btn ${tab === t ? "op-btn--primary" : "op-btn--ghost"}`}
            onClick={() => setTab(t)}
          >
            {t === "work-centers" ? "Work Centers" : t === "routings" ? "Routings" : "Capacity Gantt"}
          </button>
        ))}
      </div>

      {tab === "work-centers" && <WorkCentersTab />}
      {tab === "routings" && <RoutingsTab workCenters={workCenters} />}
      {tab === "gantt" && <CapacityGantt workCenters={workCenters} />}
    </div>
  );
}