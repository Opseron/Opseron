import React, { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { useResolvedAvatar } from "@shared/hooks/useResolvedAvatar";

// ── Types ─────────────────────────────────────────────────────────────────────

interface Employee {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  jobTitle: string | null;
  department: string | null;
  managerId: string | null;
  employmentType: string;
  status: string;
  employeeNumber: string;
  profilePhotoUrl?: string | null;
}

interface Department {
  id: string;
  name: string;
  parentDepartmentId: string | null;
  managerId: string | null;
  children?: Department[];
}

interface DeptForm {
  name: string;
  parentDepartmentId: string;
  managerId: string;
}

const EMPTY_FORM: DeptForm = { name: "", parentDepartmentId: "", managerId: "" };

// ── Layout constants (same as Settings org chart) ─────────────────────────────
const NW = 130, NH = 82, HGAP = 28, VGAP = 56;
const ZOOM_MIN = 0.2, ZOOM_MAX = 2, ZOOM_STEP = 0.12;

interface LayoutNode {
  id: string; x: number; y: number;
  emp: Employee; group: "manager" | "member" | "unassigned";
}

// ── Tree helpers ──────────────────────────────────────────────────────────────

interface EmpNode { emp: Employee; children: EmpNode[] }

function buildEmpTree(employees: Employee[]) {
  const byId = new Map(employees.map(e => [e.id, e]));
  const childrenMap = new Map<string, Employee[]>();
  const hasParent = new Set<string>();

  for (const e of employees) {
    if (e.managerId && byId.has(e.managerId)) {
      if (!childrenMap.has(e.managerId)) childrenMap.set(e.managerId, []);
      childrenMap.get(e.managerId)!.push(e);
      hasParent.add(e.id);
    }
  }

  const hasChildren = new Set(childrenMap.keys());
  // Roots = no parent (CEO, admins without manager)
  const roots = employees.filter(e => !hasParent.has(e.id) && (hasChildren.has(e.id) || !e.managerId));
  // Unassigned = no parent, no children, no managerId
  const unassigned = employees.filter(e => !hasParent.has(e.id) && !hasChildren.has(e.id) && !roots.includes(e));

  // No limits — show all nodes. The chart uses zoom-to-fit so all are visible.
  function toNode(e: Employee): EmpNode {
    return { emp: e, children: (childrenMap.get(e.id) ?? []).map(toNode) };
  }

  return { roots: roots.map(toNode), unassigned };
}

function subtreeWidth(n: EmpNode): number {
  if (!n.children.length) return NW;
  return Math.max(NW, n.children.reduce((s, c) => s + subtreeWidth(c), 0) + HGAP * (n.children.length - 1));
}

function layoutTree(n: EmpNode, cx: number, y: number, out: LayoutNode[], group: "manager" | "member") {
  const isRoot = group === "manager";
  out.push({ id: n.emp.id, x: cx - NW / 2, y, emp: n.emp, group: isRoot ? "manager" : "member" });
  if (!n.children.length) return;
  const total = n.children.reduce((s, c) => s + subtreeWidth(c), 0) + HGAP * (n.children.length - 1);
  let lx = cx - total / 2;
  for (const c of n.children) {
    const w = subtreeWidth(c);
    layoutTree(c, lx + w / 2, y + NH + VGAP, out, "member");
    lx += w + HGAP;
  }
}

function buildLayout(employees: Employee[]) {
  if (!employees.length) return { nodes: [] as LayoutNode[], edges: [] as { x1: number; y1: number; x2: number; y2: number }[], W: 0, H: 0 };

  const { roots, unassigned } = buildEmpTree(employees);
  const PAD = 32;
  const nodes: LayoutNode[] = [];
  let currentY = PAD + 16;

  // Lay out each root tree side by side
  let lx = PAD;
  for (const r of roots) {
    const w = subtreeWidth(r);
    layoutTree(r, lx + w / 2, currentY, nodes, "manager");
    lx += w + HGAP;
  }

  if (nodes.length) {
    currentY = Math.max(...nodes.map(n => n.y)) + NH + VGAP + 16;
  }

  // Unassigned row
  if (unassigned.length) {
    let ux = PAD;
    for (const e of unassigned) {
      nodes.push({ id: e.id, x: ux, y: currentY, emp: e, group: "unassigned" });
      ux += NW + HGAP;
    }
  }

  const byId = new Map(nodes.map(n => [n.id, n]));
  const edges: { x1: number; y1: number; x2: number; y2: number }[] = [];
  for (const n of nodes) {
    const cx = n.x + NW / 2;
    const children = employees.filter(e => e.managerId === n.id);
    for (const ch of children) {
      const cl = byId.get(ch.id);
      if (cl) edges.push({ x1: cx, y1: n.y + NH, x2: cl.x + NW / 2, y2: cl.y });
    }
  }

  // W computed after all nodes are placed (including unassigned row)
  const W = Math.max(...nodes.map(n => n.x + NW)) + PAD;
  const H = Math.max(...nodes.map(n => n.y)) + NH + PAD;
  return { nodes, edges, W, H };
}

// ── SVG Avatar ────────────────────────────────────────────────────────────────
function SvgAvatar({ name, cx, cy, r, isManager, uid, avatarUrl }: {
  name: string; cx: number; cy: number; r: number; isManager: boolean; uid: string; avatarUrl?: string | null;
}) {
  const initials = name.trim().split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase() || "?";
  const fill = isManager ? "var(--op-text)" : "var(--op-accent)";
  const clipId = `hr-av-${uid}`;
  const resolved = useResolvedAvatar(avatarUrl);
  return (
    <g>
      <defs><clipPath id={clipId}><circle cx={cx} cy={cy} r={r} /></clipPath></defs>
      <circle cx={cx} cy={cy} r={r} fill={fill} />
      {resolved
        ? <image href={resolved} x={cx - r} y={cy - r} width={r * 2} height={r * 2} clipPath={`url(#${clipId})`} preserveAspectRatio="xMidYMid slice" />
        : <text x={cx} y={cy + r * 0.38} textAnchor="middle" fill="#fff" fontSize={r * 0.72} fontWeight={700}
          style={{ fontFamily: "inherit", pointerEvents: "none" }}>{initials}</text>
      }
    </g>
  );
}

// ── SVG Org Chart ─────────────────────────────────────────────────────────────
function SvgOrgChart({ employees }: { employees: Employee[] }) {
  const { nodes, edges, W, H } = useMemo(() => buildLayout(employees), [employees]);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ mx: 0, my: 0, px: 0, py: 0 });
  const [hovered, setHovered] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fitted = useRef(false);

  useEffect(() => { fitted.current = false; }, [W, H]);

  // Dynamic ZOOM_MIN based on chart size — always allow zooming out enough to see everything
  const [zoomMin, setZoomMin] = useState(ZOOM_MIN);
  useEffect(() => {
    if (!containerRef.current || !W || !H) return;
    const { width, height } = containerRef.current.getBoundingClientRect();
    setZoomMin(Math.max(0.01, Math.min(width / W, height / H) * 0.85));
  }, [W, H]);

  const fitToScreen = useCallback(() => {
    if (!containerRef.current || !W || !H) return;
    const { width, height } = containerRef.current.getBoundingClientRect();
    // Fit both dimensions, no minimum clamp — allow any zoom needed to show all nodes
    const z = Math.min(ZOOM_MAX, Math.min(width / W, height / H) * 0.92);
    setZoom(z);
    setPan({ x: (width - W * z) / 2, y: (height - H * z) / 2 });
  }, [W, H]);

  useEffect(() => {
    if (nodes.length && !fitted.current) { fitted.current = true; setTimeout(fitToScreen, 60); }
  }, [nodes.length, fitToScreen]);

  function handleWheel(e: WheelEvent) {
    e.preventDefault();
    const rect = containerRef.current!.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    const delta = e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
    setZoom(prev => {
      const next = Math.min(ZOOM_MAX, Math.max(zoomMin, prev + delta));
      const s = next / prev;
      setPan(p => ({ x: mx - s * (mx - p.x), y: my - s * (my - p.y) }));
      return next;
    });
  }

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  });

  function onMouseDown(e: React.MouseEvent) {
    setDragging(true);
    setDragStart({ mx: e.clientX, my: e.clientY, px: pan.x, py: pan.y });
  }
  function onMouseMove(e: React.MouseEvent) {
    if (!dragging) return;
    setPan({ x: dragStart.px + e.clientX - dragStart.mx, y: dragStart.py + e.clientY - dragStart.my });
  }
  function onMouseUp() { setDragging(false); }

  if (!nodes.length) return (
    <div className="op-section-card" style={{ padding: "2rem", textAlign: "center" }}>
      <p style={{ color: "var(--op-muted)", fontSize: "var(--op-text-sm)" }}>No employees yet.</p>
    </div>
  );

  const AR = 20, NAME_DY = AR * 2 + 14, SUB_DY = AR * 2 + 27;

  return (
    <div style={{ position: "relative", flex: 1, minHeight: 480, background: "var(--op-bg)", borderRadius: 8, border: "1px solid var(--op-border, #e4e7ec)", overflow: "hidden" }}>
      {/* Zoom controls */}
      <div style={{ position: "absolute", top: 10, right: 10, zIndex: 10, display: "flex", flexDirection: "column", gap: 4 }}>
        <button type="button" title="Zoom in" onClick={() => setZoom(z => Math.min(ZOOM_MAX, +(z + ZOOM_STEP).toFixed(2)))}
          style={{ width: 28, height: 28, borderRadius: 6, border: "1px solid var(--op-gray-300)", background: "#fff", cursor: "pointer", fontSize: "1.1rem", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 1px 3px rgba(0,0,0,0.08)" }}>+</button>
        <button type="button" title="Zoom out" onClick={() => setZoom(z => Math.max(zoomMin, +(z - ZOOM_STEP).toFixed(2)))}
          style={{ width: 28, height: 28, borderRadius: 6, border: "1px solid var(--op-gray-300)", background: "#fff", cursor: "pointer", fontSize: "1.1rem", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 1px 3px rgba(0,0,0,0.08)" }}>−</button>
        <button type="button" title="Fit to screen" onClick={fitToScreen}
          style={{ width: 28, height: 28, borderRadius: 6, border: "1px solid var(--op-gray-300)", background: "#fff", cursor: "pointer", fontSize: "0.85rem", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 1px 3px rgba(0,0,0,0.08)" }}>⊡</button>
        <div style={{ fontSize: "0.6rem", textAlign: "center", color: "var(--op-muted)", marginTop: 2 }}>{Math.round(zoom * 100)}%</div>
      </div>

      {/* Canvas */}
      <div ref={containerRef} style={{ position: "absolute", inset: 0, cursor: dragging ? "grabbing" : "grab", userSelect: "none" }}
        onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseUp={onMouseUp} onMouseLeave={onMouseUp}>
        {/* SVG fills the container; transform is on inner <g> so overflow:hidden never clips content */}
        <svg width="100%" height="100%" style={{ display: "block" }}>
          <g transform={`translate(${pan.x},${pan.y}) scale(${zoom})`}>

          {/* Unassigned label */}
          {nodes.some(n => n.group === "unassigned") && (() => {
            const first = nodes.find(n => n.group === "unassigned");
            return first ? <text x={20} y={first.y - 10} fill="var(--op-muted)" fontSize={8.5} fontWeight={700} letterSpacing={1.2} style={{ fontFamily: "inherit" }}>UNASSIGNED</text> : null;
          })()}

          {/* Edges */}
          {edges.map((e, i) => {
            const my = (e.y1 + e.y2) / 2;
            return <path key={i} d={`M${e.x1},${e.y1} C${e.x1},${my} ${e.x2},${my} ${e.x2},${e.y2}`} fill="none" stroke="var(--op-gray-300)" strokeWidth={1.5} />;
          })}

          {/* Nodes */}
          {nodes.map(nl => {
            const isHov = hovered === nl.id;
            const cx = nl.x + NW / 2;
            const cy = nl.y + AR + 4;
            const isManager = nl.group === "manager";
            const name = `${nl.emp.firstName} ${nl.emp.lastName}`;
            const subtitle = nl.emp.jobTitle ?? nl.emp.department ?? nl.emp.employmentType.replace(/_/g, " ");

            return (
              <g key={nl.id} style={{ cursor: "default" }}
                onMouseEnter={() => setHovered(nl.id)}
                onMouseLeave={() => setHovered(null)}>
                <rect x={nl.x} y={nl.y} width={NW} height={NH} rx={8}
                  fill={isHov ? (isManager ? "var(--op-accent-lt)" : "var(--op-info-bg)") : "#fff"}
                  stroke={isManager ? "var(--op-text)" : "var(--op-accent)"}
                  strokeWidth={isManager ? 1.5 : 1}
                  style={{ filter: isHov ? "drop-shadow(0 2px 6px rgba(0,0,0,0.12))" : "drop-shadow(0 1px 2px rgba(0,0,0,0.06))" }}
                />
                <SvgAvatar name={name} cx={cx} cy={cy} r={AR} isManager={isManager} uid={nl.id} avatarUrl={nl.emp.profilePhotoUrl} />
                <text x={cx} y={nl.y + NAME_DY} textAnchor="middle"
                  fill={isHov ? "var(--op-text)" : "var(--op-text)"} fontSize={9.5} fontWeight={700}
                  style={{ fontFamily: "inherit", pointerEvents: "none" }}>
                  {name.length > 18 ? name.slice(0, 17) + "…" : name}
                </text>
                <text x={cx} y={nl.y + SUB_DY} textAnchor="middle" fill="var(--op-muted)" fontSize={8}
                  style={{ fontFamily: "inherit", pointerEvents: "none" }}>
                  {subtitle.slice(0, 22)}
                </text>
              </g>
            );
          })}
          </g>
        </svg>
      </div>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function OrgChart() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<DeptForm>(EMPTY_FORM);

  const toArray = <T,>(v: unknown): T[] => {
    if (Array.isArray(v)) return v as T[];
    if (v && typeof v === "object" && "items" in (v as Record<string, unknown>) && Array.isArray((v as Record<string, unknown>).items)) {
      return (v as Record<string, unknown>).items as T[];
    }
    if (v && typeof v === "object" && "data" in (v as Record<string, unknown>) && Array.isArray((v as Record<string, unknown>).data)) {
      return (v as Record<string, unknown>).data as T[];
    }
    return [];
  };

  const { data: employees = [], isLoading, error } = useQuery<Employee[]>({
    queryKey: ["hr-employees-org"],
    queryFn: () => api.get("/api/hr/employees").then(r => toArray(r.data)),
  });

  const { data: tree = [] } = useQuery<Department[]>({
    queryKey: ["departments-tree"],
    queryFn: () => api.get("/api/hr/departments/tree").then(r => toArray(r.data)),
  });

  function flattenTree(nodes: Department[]): Department[] {
    return nodes.flatMap(n => [n, ...flattenTree(n.children ?? [])]);
  }
  const allDepts = flattenTree(tree);

  const createMutation = useMutation({
    mutationFn: (data: DeptForm) =>
      api.post("/api/hr/departments", {
        name: data.name,
        parentDepartmentId: data.parentDepartmentId || null,
        managerId: data.managerId || null,
      }).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["departments-tree"] });
      setShowForm(false);
      setForm(EMPTY_FORM);
    },
  });

  const activeEmployees = useMemo(
    () => employees.filter(e => e.status !== "terminated"),
    [employees],
  );

  return (
    <div className="op-page">
      <div className="op-page-header">
        <div>
          <h1 className="op-page-title">{t("hr.orgChart", "Org Chart")}</h1>
          <p className="op-page-subtitle">{t("hr.orgChartSubtitle", "Employee hierarchy based on reporting lines")}</p>
        </div>
        <div className="op-header-actions">
          <button className="op-btn op-btn--ghost op-btn--sm" onClick={() => setShowForm(s => !s)}>
            {showForm ? t("actions.cancel", "Cancel") : `+ ${t("hr.newDepartment", "New Department")}`}
          </button>
        </div>
      </div>

      {showForm && (
        <div className="op-section-card">
          <div className="op-section-card__header">
            <span className="op-section-card__title">{t("hr.newDepartment", "New Department")}</span>
          </div>
          <div className="op-section-card__body">
            <form onSubmit={e => { e.preventDefault(); createMutation.mutate(form); }}>
              <div style={{display:"flex",gap:"var(--op-space-3)",flexWrap:"wrap"}}>
                <div className="op-form-group">
                  <label className="op-form-label form-label-required">{t("common.name", "Name")}</label>
                  <input className="op-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required placeholder="e.g. Engineering" />
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("hr.parentDepartment", "Parent Department")}</label>
                  <select className="op-select" value={form.parentDepartmentId} onChange={e => setForm(f => ({ ...f, parentDepartmentId: e.target.value }))}>
                    <option value="">— {t("hr.noneTopLevel", "None (top-level)")} —</option>
                    {allDepts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
                <div className="op-form-group">
                  <label className="op-form-label">{t("hr.manager", "Manager")}</label>
                  <select className="op-select" value={form.managerId} onChange={e => setForm(f => ({ ...f, managerId: e.target.value }))}>
                    <option value="">— {t("hr.noManager", "No manager")} —</option>
                    {activeEmployees.map(e => <option key={e.id} value={e.id}>{e.firstName} {e.lastName}</option>)}
                  </select>
                </div>
              </div>
              <div className="op-form-actions">
                <button type="submit" className="op-btn op-btn--primary op-btn--sm" disabled={createMutation.isPending}>
                  {createMutation.isPending ? t("actions.loading", "Creating…") : t("hr.createDepartment", "Create Department")}
                </button>
                <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => { setShowForm(false); setForm(EMPTY_FORM); }}>
                  {t("actions.cancel", "Cancel")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {error && (
        <div className="op-section-card" style={{ padding: "var(--op-space-4)", color: "var(--op-danger)" }}>
          {t("errors.loadFailed", "Failed to load employees.")} {(error as Error).message}
        </div>
      )}

      <div className="op-section-card" style={{ margin: 0, display: "flex", flexDirection: "column", height: "calc(100vh - 220px)", minHeight: 520 }}>
        <div className="op-section-card__header" style={{ flexShrink: 0 }}>
          <h3 className="op-section-card__title">{t("hr.orgChart", "Organization Chart")}</h3>
          <span style={{ fontSize: "var(--op-text-xs)", color: "var(--op-muted)" }}>
            {activeEmployees.length} {activeEmployees.length === 1 ? t("hr.employee", "employee") : t("hr.employees", "employees")}
          </span>
        </div>
        <div style={{ flex: 1, padding: "var(--op-space-3)", minHeight: 0, display: "flex", flexDirection: "column" }}>
          {isLoading
            ? <div className="op-spinner" style={{ margin: "2rem auto" }} />
            : <SvgOrgChart employees={activeEmployees} />
          }
        </div>
      </div>
    </div>
  );
}



