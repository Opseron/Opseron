import React, { useMemo, useState, useEffect, useRef, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";
import { toast } from "sonner";
import { useSelectedModules } from "@shared/hooks/useSelectedModules";

const INVITE_ROLES = [
  "admin", "manager", "sales", "presales_engineer", "project_manager", "support_engineer", "viewer",
  "finance_manager", "hr_manager", "procurement_manager", "mrp_operator", "compliance_officer",
  "marketing_manager", "developer", "billing_admin", "read_only",
] as const;
type InviteRole = typeof INVITE_ROLES[number];
const DEPARTMENTS = ["sales", "presales", "project_management", "support", "management", "finance", "operations"] as const;

// Module scope chips per role (Req 25.1, 25.3)
const ROLE_MODULE_SCOPE: Record<string, string[]> = {
  admin:               ["all"],
  manager:             ["all"],
  viewer:              ["all (read-only)"],
  read_only:           ["all (read-only)"],
  sales:               ["leads", "quotations", "crm"],
  presales_engineer:   ["leads", "presales", "quotations"],
  project_manager:     ["projects"],
  support_engineer:    ["tickets", "knowledge"],
  finance_manager:     ["finance", "commerce"],
  hr_manager:          ["hr"],
  procurement_manager: ["procurement", "catalog"],
  mrp_operator:        ["mrp", "catalog", "procurement"],
  compliance_officer:  ["compliance", "reports"],
  marketing_manager:   ["marketing", "crm"],
  developer:           ["developer"],
  billing_admin:       ["commerce"] };

interface ProfileRow {
  id: string; userId: string; firstName: string; lastName: string; email: string;
  department?: (typeof DEPARTMENTS)[number] | null; createdAt: string;
  deletedAt?: string | null; isActive?: boolean; role?: string; avatarUrl?: string | null;
}
interface HierarchyTeam {
  id: string; name: string; description: string | null; leadUserId: string | null;
  lead: { userId: string; firstName: string; lastName: string; email: string } | null;
  members: Array<{ membershipId: string; userId: string; role: string; profile: { userId: string; firstName: string; lastName: string; email: string } }>;
  children: HierarchyTeam[];
}
interface HierarchyResponse {
  teams: HierarchyTeam[];
  flat: Array<{ id: string; name: string; parentTeamId: string | null }>;
}

// ─── Data model ───────────────────────────────────────────────────────────────
interface PersonNode {
  userId: string; name: string; role: string; teamName?: string;
  isAdmin: boolean; isLead: boolean; avatarUrl?: string | null;
  children: PersonNode[];
}

const TOP_ROLES = new Set(["admin", "manager"]);

function buildPersonTree(profiles: ProfileRow[], hierarchy: HierarchyResponse | undefined) {
  if (!hierarchy) return { adminNodes: [] as PersonNode[], teamRoots: [] as PersonNode[], unassigned: [] as PersonNode[] };

  const byId = new Map((Array.isArray(profiles) ? profiles : []).map(p => [p.userId, p]));
  const inAnyTeam = new Set<string>();
  const nodes = new Map<string, PersonNode>();

  const allTeams: HierarchyTeam[] = [];
  function collectTeams(t: HierarchyTeam) { allTeams.push(t); (Array.isArray(t.children) ? t.children : []).forEach(collectTeams); }
  (hierarchy.teams ?? []).forEach(collectTeams);

  for (const team of allTeams) {
    for (const m of team.members) {
      inAnyTeam.add(m.userId);
      if (!nodes.has(m.userId)) {
        const p = byId.get(m.userId);
        nodes.set(m.userId, {
          userId: m.userId, name: `${m.profile.firstName} ${m.profile.lastName}`,
          role: p?.role ?? m.role, teamName: team.name,
          isAdmin: TOP_ROLES.has(p?.role ?? ""), isLead: team.leadUserId === m.userId,
          avatarUrl: p?.avatarUrl ?? null, children: [] });
      }
    }
    if (team.lead && !nodes.has(team.lead.userId)) {
      inAnyTeam.add(team.lead.userId);
      const p = byId.get(team.lead.userId);
      nodes.set(team.lead.userId, {
        userId: team.lead.userId, name: `${team.lead.firstName} ${team.lead.lastName}`,
        role: p?.role ?? "lead", teamName: team.name,
        isAdmin: TOP_ROLES.has(p?.role ?? ""), isLead: true,
        avatarUrl: p?.avatarUrl ?? null, children: [] });
    }
  }

  const hasParent = new Set<string>();
  for (const team of allTeams) {
    if (!team.lead) continue;
    const leadNode = nodes.get(team.lead.userId);
    if (!leadNode) continue;
    // Limit to 8 direct reports per lead to keep chart readable with large datasets
    const members = team.members.filter(m => m.userId !== team.lead!.userId).slice(0, 8);
    for (const m of members) {
      const mNode = nodes.get(m.userId);
      if (mNode && !hasParent.has(m.userId)) { leadNode.children.push(mNode); hasParent.add(m.userId); }
    }
  }

  // Admins/managers who are top-level in the team graph → pull to admin row
  const inTeamAdminIds = new Set([...nodes.values()].filter(n => n.isAdmin && !hasParent.has(n.userId)).map(n => n.userId));
  const teamRoots = [...nodes.values()].filter(n => n.isLead && !hasParent.has(n.userId) && !inTeamAdminIds.has(n.userId));

  const notInTeam = profiles.filter(p => p.isActive !== false && !inAnyTeam.has(p.userId));
  const freeAdmins: PersonNode[] = notInTeam.filter(p => TOP_ROLES.has(p.role ?? "")).map(p => ({
    userId: p.userId, name: `${p.firstName} ${p.lastName}`, role: p.role ?? "",
    isAdmin: true, isLead: true, avatarUrl: p.avatarUrl ?? null, children: [] }));
  const inTeamAdmins = [...nodes.values()].filter(n => inTeamAdminIds.has(n.userId));
  const adminNodes = [...freeAdmins, ...inTeamAdmins];

  const unassigned: PersonNode[] = notInTeam.filter(p => !TOP_ROLES.has(p.role ?? "")).map(p => ({
    userId: p.userId, name: `${p.firstName} ${p.lastName}`, role: p.role ?? "",
    isAdmin: false, isLead: false, avatarUrl: p.avatarUrl ?? null, children: [] }));

  // No limit on unassigned — show all users. Chart uses zoom-to-fit.
  return { adminNodes, teamRoots, unassigned };
}

// ─── Layout ───────────────────────────────────────────────────────────────────
const NW = 130, NH = 82, HGAP = 28, VGAP = 56;
interface LayoutNode { id: string; x: number; y: number; node: PersonNode; group: "admin" | "team" | "unassigned" }

function subtreeWidth(n: PersonNode): number {
  if (!n.children.length) return NW;
  return Math.max(NW, n.children.reduce((s, c) => s + subtreeWidth(c), 0) + HGAP * (n.children.length - 1));
}
function layoutTree(n: PersonNode, cx: number, y: number, out: LayoutNode[], group: "admin" | "team" | "unassigned") {
  out.push({ id: n.userId, x: cx - NW / 2, y, node: n, group });
  if (!n.children.length) return;
  const total = n.children.reduce((s, c) => s + subtreeWidth(c), 0) + HGAP * (n.children.length - 1);
  let lx = cx - total / 2;
  for (const c of n.children) { const w = subtreeWidth(c); layoutTree(c, lx + w / 2, y + NH + VGAP, out, group); lx += w + HGAP; }
}

function buildLayout(adminNodes: PersonNode[], teamRoots: PersonNode[], unassigned: PersonNode[]) {
  if (!adminNodes.length && !teamRoots.length && !unassigned.length) return { nodes: [] as LayoutNode[], edges: [] as {x1:number;y1:number;x2:number;y2:number}[], W: 0, H: 0 };
  const PAD = 32;
  const nodes: LayoutNode[] = [];
  let currentY = PAD + 16; // leave room for section label

  // Row 0: admins/managers
  if (adminNodes.length) {
    let ax = PAD;
    for (const a of adminNodes) { nodes.push({ id: a.userId, x: ax, y: currentY, node: a, group: "admin" }); ax += NW + HGAP; }
    currentY += NH + VGAP;
  }

  // Team trees
  if (teamRoots.length) {
    let lx = PAD;
    for (const r of teamRoots) { const w = subtreeWidth(r); layoutTree(r, lx + w / 2, currentY, nodes, "team"); lx += w + HGAP; }
    const teamNodes = nodes.filter(n => n.group === "team");
    if (teamNodes.length) currentY = Math.max(...teamNodes.map(n => n.y)) + NH + VGAP;
  }

  // Unassigned row
  if (unassigned.length) {
    currentY += 16; // extra gap + label space
    let ux = PAD;
    for (const u of unassigned) { nodes.push({ id: u.userId, x: ux, y: currentY, node: u, group: "unassigned" }); ux += NW + HGAP; }
  }

  // Centre admin row over full chart width — compute W AFTER shifting so it includes shifted nodes
  if (adminNodes.length && nodes.length > adminNodes.length) {
    const nonAdminMaxRight = Math.max(...nodes.filter(n => n.group !== "admin").map(n => n.x + NW), PAD);
    const adminRowW = adminNodes.length * (NW + HGAP) - HGAP;
    const adminOffset = Math.max((nonAdminMaxRight + PAD - adminRowW) / 2 - PAD, 0);
    for (const n of nodes) { if (n.group === "admin") n.x += adminOffset; }
  }

  const byId = new Map(nodes.map(n => [n.id, n]));
  const edges: {x1:number;y1:number;x2:number;y2:number}[] = [];
  for (const n of nodes) {
    const cx = n.x + NW / 2;
    for (const ch of n.node.children) {
      const cl = byId.get(ch.userId);
      if (cl) edges.push({ x1: cx, y1: n.y + NH, x2: cl.x + NW / 2, y2: cl.y });
    }
  }

  // W must account for all nodes including shifted admin row
  const W = Math.max(...nodes.map(n => n.x + NW)) + PAD;
  const H = Math.max(...nodes.map(n => n.y)) + NH + PAD;
  return { nodes, edges, W, H };
}

// ─── SVG Avatar ───────────────────────────────────────────────────────────────
function SvgAvatar({ name, cx, cy, r, isAdmin, isLead, avatarUrl, uid }: {
  name: string; cx: number; cy: number; r: number;
  isAdmin: boolean; isLead: boolean; avatarUrl?: string | null; uid: string;
}) {
  const initials = name.trim().split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase() || "?";
  const fill = isAdmin ? "var(--op-text)" : isLead ? "var(--op-accent)" : "var(--op-info)";
  const clipId = `av-${uid}`;
  const isFileId = avatarUrl
    ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(avatarUrl)
    : false;
  const { data: resolvedUrl } = useQuery<string | null>({
    queryKey: ["avatar-url", avatarUrl],
    queryFn: async () => {
      if (!avatarUrl) return null;
      if (!isFileId) return avatarUrl;
      const r = await api.get(`/api/files/${avatarUrl}/download`);
      return (r.data as { downloadUrl: string }).downloadUrl ?? null;
    },
    enabled: !!avatarUrl,
    staleTime: 45 * 60 * 1000,
    retry: false });
  const displayUrl = resolvedUrl ?? null;
  return (
    <g>
      <defs><clipPath id={clipId}><circle cx={cx} cy={cy} r={r} /></clipPath></defs>
      <circle cx={cx} cy={cy} r={r} fill={fill} />
      {displayUrl
        ? <image href={displayUrl} x={cx-r} y={cy-r} width={r*2} height={r*2} clipPath={`url(#${clipId})`} preserveAspectRatio="xMidYMid slice" />
        : <text x={cx} y={cy+r*0.38} textAnchor="middle" fill="#fff" fontSize={r*0.72} fontWeight={700} style={{ fontFamily: "inherit", pointerEvents: "none" }}>{initials}</text>
      }
    </g>
  );
}

// ─── Org Chart ────────────────────────────────────────────────────────────────
const ZOOM_MIN = 0.01, ZOOM_MAX = 2, ZOOM_STEP = 0.12;

function OrgChart({ profiles, hierarchy, onEditTeam, onEditPerson }: {
  profiles: ProfileRow[]; hierarchy: HierarchyResponse | undefined;
  onEditTeam: (teamId: string) => void; onEditPerson: (userId: string) => void;
}) {
  const { adminNodes, teamRoots, unassigned } = useMemo(() => buildPersonTree(profiles, hierarchy), [profiles, hierarchy]);
  const { nodes, edges, W, H } = useMemo(() => buildLayout(adminNodes, teamRoots, unassigned), [adminNodes, teamRoots, unassigned]);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ mx: 0, my: 0, px: 0, py: 0 });
  const [hovered, setHovered] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fitted = useRef(false);
  // Reset fit when data changes so new nodes trigger a re-fit
  useEffect(() => { fitted.current = false; }, [W, H]);

  const allTeams = useMemo(() => {
    const acc: HierarchyTeam[] = [];
    function collect(t: HierarchyTeam) { acc.push(t); (Array.isArray(t.children) ? t.children : []).forEach(collect); }
    (hierarchy?.teams ?? []).forEach(collect);
    return acc;
  }, [hierarchy]);

  const fitToScreen = useCallback(() => {
    if (!containerRef.current || !W || !H) return;
    const { width, height } = containerRef.current.getBoundingClientRect();
    // No minimum clamp — allow any zoom needed to fit all nodes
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
      const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, prev + delta));
      const s = next / prev;
      setPan(p => ({ x: mx - s * (mx - p.x), y: my - s * (my - p.y) }));
      return next;
    });
  }

  // Attach wheel as non-passive so preventDefault works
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
    <div style={{ padding: "2rem", textAlign: "center", color: "var(--op-text-muted)", fontSize: "0.875rem", border: "1px dashed var(--op-border)", borderRadius: 8 }}>
      No people or teams yet.
    </div>
  );

  const AR = 20, NAME_DY = AR * 2 + 14, SUB_DY = AR * 2 + 27;

  return (
    <div style={{ position: "relative", flex: 1, minHeight: 480, background: "var(--op-gray-50)", borderRadius: 8, border: "1px solid var(--op-border)", overflow: "hidden" }}>
      {/* Zoom controls */}
      <div style={{ position: "absolute", top: 10, right: 10, zIndex: 10, display: "flex", flexDirection: "column", gap: 4 }}>
        <button type="button" title="Zoom in" onClick={() => setZoom(z => Math.min(ZOOM_MAX, +(z + ZOOM_STEP).toFixed(2)))}
          style={{ width: 28, height: 28, borderRadius: 6, border: "1px solid var(--op-gray-300)", background: "#fff", cursor: "pointer", fontSize: "1.1rem", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 1px 3px rgba(0,0,0,0.08)" }}>+</button>
        <button type="button" title="Zoom out" onClick={() => setZoom(z => Math.max(ZOOM_MIN, +(z - ZOOM_STEP).toFixed(2)))}
          style={{ width: 28, height: 28, borderRadius: 6, border: "1px solid var(--op-gray-300)", background: "#fff", cursor: "pointer", fontSize: "1.1rem", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 1px 3px rgba(0,0,0,0.08)" }}>−</button>
        <button type="button" title="Fit" onClick={fitToScreen}
          style={{ width: 28, height: 28, borderRadius: 6, border: "1px solid var(--op-gray-300)", background: "#fff", cursor: "pointer", fontSize: "0.85rem", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 1px 3px rgba(0,0,0,0.08)" }}>⊡</button>
        <div style={{ fontSize: "0.6rem", textAlign: "center", color: "var(--op-muted)", marginTop: 2 }}>{Math.round(zoom * 100)}%</div>
      </div>

      {/* Canvas */}
      <div ref={containerRef} style={{ position: "absolute", inset: 0, cursor: dragging ? "grabbing" : "grab", userSelect: "none" }}
        onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseUp={onMouseUp} onMouseLeave={onMouseUp}>
        {/* SVG fills the container; transform on inner <g> prevents overflow clipping */}
        <svg width="100%" height="100%" style={{ display: "block" }}>
          <g transform={`translate(${pan.x},${pan.y}) scale(${zoom})`}>

          {/* Section labels */}
          {adminNodes.length > 0 && (
            <text x={20} y={18} fill="var(--op-text)" fontSize={8.5} fontWeight={700} letterSpacing={1.2} style={{ fontFamily: "inherit" }}>ADMINISTRATION</text>
          )}
          {unassigned.length > 0 && (() => {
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
            const ledTeam = allTeams.find(t => t.leadUserId === nl.id);
            const { isAdmin, isLead } = nl.node;

            return (
              <g key={nl.id} style={{ cursor: "pointer" }}
                onClick={() => ledTeam ? onEditTeam(ledTeam.id) : onEditPerson(nl.id)}
                onMouseEnter={() => setHovered(nl.id)}
                onMouseLeave={() => setHovered(null)}>
                <rect x={nl.x} y={nl.y} width={NW} height={NH} rx={8}
                  fill={isHov ? (isAdmin ? "var(--op-accent-lt)" : "var(--op-info-bg)") : "#fff"}
                  stroke={isAdmin ? "var(--op-text)" : isLead ? "var(--op-accent)" : "var(--op-border)"}
                  strokeWidth={isAdmin || isLead ? 1.5 : 1}
                  style={{ filter: isHov ? "drop-shadow(0 2px 6px rgba(0,0,0,0.12))" : "drop-shadow(0 1px 2px rgba(0,0,0,0.06))" }}
                />
                <SvgAvatar name={nl.node.name} cx={cx} cy={cy} r={AR}
                  isAdmin={isAdmin} isLead={isLead} avatarUrl={nl.node.avatarUrl} uid={nl.id} />
                <text x={cx} y={nl.y + NAME_DY} textAnchor="middle"
                  fill={isHov ? "var(--op-text)" : "var(--op-text)"} fontSize={9.5} fontWeight={700}
                  style={{ fontFamily: "inherit", pointerEvents: "none" }}>
                  {nl.node.name.length > 18 ? nl.node.name.slice(0, 17) + "…" : nl.node.name}
                </text>
                <text x={cx} y={nl.y + SUB_DY} textAnchor="middle" fill="var(--op-muted)" fontSize={8}
                  style={{ fontFamily: "inherit", pointerEvents: "none" }}>
                  {(nl.node.teamName ?? nl.node.role.replace(/_/g, " ")).slice(0, 22)}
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

// ─── DOM Avatar ───────────────────────────────────────────────────────────────
function Avatar({ name, size = 32, avatarUrl }: { name: string; size?: number; avatarUrl?: string | null }) {
  const initials = name.trim().split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase() || "?";
  const isFileId = avatarUrl
    ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(avatarUrl)
    : false;
  const { data: resolvedUrl } = useQuery<string | null>({
    queryKey: ["avatar-url", avatarUrl],
    queryFn: async () => {
      if (!avatarUrl) return null;
      if (!isFileId) return avatarUrl;
      const r = await api.get(`/api/files/${avatarUrl}/download`);
      return (r.data as { downloadUrl: string }).downloadUrl ?? null;
    },
    enabled: !!avatarUrl,
    staleTime: 45 * 60 * 1000,
    retry: false });
  const displayUrl = resolvedUrl ?? null;
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", background: "var(--op-primary-500)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.34, fontWeight: 700, flexShrink: 0, overflow: "hidden", border: "1.5px solid var(--op-border)" }}>
      {displayUrl ? <img src={displayUrl} alt={initials} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : initials}
    </div>
  );
}

// ─── Module Roles Panel ───────────────────────────────────────────────────────
// Per-module role assignment for a user. Shown inside PersonEditDrawer.

const MODULE_ROLE_OPTIONS: Record<string, string[]> = {
  leads:       ["sales_manager", "sales_rep", "sales_ops", "viewer"],
  presales:    ["presales_manager", "sales_engineer", "presales_viewer"],
  crm:         ["account_manager", "crm_viewer"],
  quotations:  ["sales_manager", "sales_rep", "viewer"],
  finance:     ["finance_manager", "billing_admin", "finance_viewer"],
  commerce:    ["billing_admin", "viewer"],
  hr:          ["hr_manager", "hr_viewer"],
  procurement: ["procurement_manager", "viewer"],
  catalog:     ["procurement_manager", "viewer"],
  mrp:         ["mrp_operator", "viewer"],
  projects:    ["project_manager", "project_member", "project_viewer"],
  tickets:     ["support_engineer", "viewer"],
  knowledge:   ["support_engineer", "viewer"],
  marketing:   ["marketing_manager", "viewer"],
  service:     ["service_manager", "technician", "viewer"],
  compliance:  ["compliance_officer", "viewer"],
  developer:   ["developer", "viewer"] };

function ModuleRolesPanel({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const { data: selectedModules } = useSelectedModules();

  const { data: moduleRoles = {} } = useQuery<Record<string, string>>({
    queryKey: ["user-module-roles", userId],
    queryFn: () => api.get(`/api/auth/users/${userId}/module-roles`).then(r => r.data),
    enabled: !!userId });

  const setRole = useMutation({
    mutationFn: ({ moduleId, role }: { moduleId: string; role: string }) =>
      role
        ? api.put(`/api/auth/users/${userId}/module-roles/${moduleId}`, { role }).then(r => r.data)
        : api.delete(`/api/auth/users/${userId}/module-roles/${moduleId}`).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["user-module-roles", userId] });
      toast.success("Module role updated");
    },
    onError: () => toast.error("Failed to update module role") });

  const visibleModules = Object.keys(MODULE_ROLE_OPTIONS).filter(
    m => !selectedModules || selectedModules.includes(m),
  );

  if (!visibleModules.length) return null;

  return (
    <div style={{ paddingTop: "0.75rem", borderTop: "1px solid var(--op-border)" }}>
      <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--op-text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.625rem" }}>
        Module Roles
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
        {visibleModules.map(moduleId => {
          const options = MODULE_ROLE_OPTIONS[moduleId] ?? [];
          const current = moduleRoles[moduleId] ?? "";
          return (
            <div key={moduleId} style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <div style={{ flex: 1, fontSize: "0.8125rem", color: "var(--op-text)", textTransform: "capitalize" }}>
                {moduleId.replace(/_/g, " ")}
              </div>
              <select
                className="op-select"
                style={{ flex: 2, fontSize: "0.8rem", padding: "0.25rem 0.5rem" }}
                value={current}
                disabled={setRole.isPending}
                onChange={e => setRole.mutate({ moduleId, role: e.target.value })}
              >
                <option value="">— Inherit global —</option>
                {options.map(r => (
                  <option key={r} value={r}>{r.replace(/_/g, " ")}</option>
                ))}
              </select>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Person Edit Drawer ───────────────────────────────────────────────────────
function PersonEditDrawer({ profile, flat: _flat, onClose, onPatch, pending }: {
  profile: ProfileRow; flat: HierarchyResponse["flat"];
  onClose: () => void; onPatch: (userId: string, body: object) => void; pending: boolean;
}) {
  const [dept, setDept] = useState(profile.department ?? "");
  const [role, setRole] = useState(profile.role ?? "");
  // Track locally-changed fields so profile prop updates don't overwrite user edits
  const localChanges = React.useRef<{ role?: string; dept?: string }>({});

  useEffect(() => {
    // Only sync from profile if the user hasn't locally changed that field
    const id = setTimeout(() => {
      if (localChanges.current.role === undefined) setRole(profile.role ?? "");
      if (localChanges.current.dept === undefined) setDept(profile.department ?? "");
    }, 0);
    return () => clearTimeout(id);
  }, [profile.userId, profile.role, profile.department]); // only re-sync when switching to a different person
  const name = `${profile.firstName} ${profile.lastName}`;
  const initials = name.trim().split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase();
  const isFileId = profile.avatarUrl
    ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(profile.avatarUrl)
    : false;
  const { data: resolvedAvatarUrl } = useQuery<string | null>({
    queryKey: ["avatar-url", profile.avatarUrl],
    queryFn: async () => {
      if (!profile.avatarUrl) return null;
      if (!isFileId) return profile.avatarUrl;
      const r = await api.get(`/api/files/${profile.avatarUrl}/download`);
      return (r.data as { downloadUrl: string }).downloadUrl ?? null;
    },
    enabled: !!profile.avatarUrl,
    staleTime: 45 * 60 * 1000,
    retry: false });
  const displayAvatarUrl = resolvedAvatarUrl ?? null;
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1000, display: "flex" }} onClick={onClose}>
      <div style={{ flex: 1, background: "rgba(0,0,0,0.3)" }} />
      <div style={{ width: "min(400px,100vw)", background: "#fff", boxShadow: "-4px 0 24px rgba(0,0,0,0.12)", overflowY: "auto", display: "flex", flexDirection: "column" }} onClick={e => e.stopPropagation()}>
        <div style={{ padding: "1.25rem 1.5rem", borderBottom: "1px solid var(--op-border)", display: "flex", justifyContent: "space-between", alignItems: "flex-start", background: "var(--op-primary-600, var(--op-text))", color: "#fff" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <div style={{ width: 44, height: 44, borderRadius: "50%", background: "rgba(255,255,255,0.2)", border: "2px solid rgba(255,255,255,0.4)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1rem", fontWeight: 700, overflow: "hidden", flexShrink: 0 }}>
              {displayAvatarUrl ? <img src={displayAvatarUrl} alt={initials} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : initials}
            </div>
            <div>
              <div style={{ fontSize: "0.6875rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", opacity: 0.6, marginBottom: 2 }}>Person</div>
              <div style={{ fontWeight: 700, fontSize: "1.0625rem" }}>{name}</div>
              <div style={{ fontSize: "0.8rem", opacity: 0.65 }}>{profile.email}</div>
            </div>
          </div>
          <button type="button" onClick={onClose} style={{ background: "rgba(255,255,255,0.15)", border: "none", color: "#fff", width: 28, height: 28, borderRadius: "50%", cursor: "pointer", fontSize: "1rem", display: "flex", alignItems: "center", justifyContent: "center" }}>×</button>
        </div>
        <div style={{ padding: "1.25rem 1.5rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div style={{ margin: 0 }}>
            <label className="op-label">Role</label>
            <select className="op-select" value={role} disabled={pending} onChange={e => { localChanges.current.role = e.target.value; setRole(e.target.value); onPatch(profile.userId, { role: e.target.value }); }}>
              <option value="">— Unset —</option>
              {(["admin","manager","sales","presales_engineer","project_manager","support_engineer","viewer",
                 "finance_manager","hr_manager","procurement_manager","mrp_operator","compliance_officer",
                 "marketing_manager","developer","billing_admin","read_only"] as const).map(r => (
                <option key={r} value={r}>{r.replace(/_/g, " ")}</option>
              ))}
            </select>
          </div>
          <div className="op-form-group" style={{ margin: 0 }}>
            <label className="op-label">Department</label>
            <select className="op-select" value={dept} disabled={pending} onChange={e => { localChanges.current.dept = e.target.value; setDept(e.target.value); onPatch(profile.userId, { department: e.target.value || null }); }}>
              <option value="">— Unset —</option>
              {DEPARTMENTS.map(d => <option key={d} value={d}>{d.replace(/_/g, " ")}</option>)}
            </select>
          </div>
          <div style={{ paddingTop: "0.5rem", borderTop: "1px solid var(--op-border)" }}>
            <div style={{ fontSize: "0.75rem", color: "var(--op-text-muted)", marginBottom: "0.25rem" }}>Email</div>
            <div style={{ fontSize: "0.875rem" }}>{profile.email}</div>
          </div>
          <ModuleRolesPanel userId={profile.userId} />
          <div>
            <div style={{ fontSize: "0.75rem", color: "var(--op-text-muted)", marginBottom: "0.25rem" }}>Member since</div>
            <div style={{ fontSize: "0.875rem" }}>{new Date(profile.createdAt).toLocaleDateString()}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Edit drawer ──────────────────────────────────────────────────────────────
function EditDrawer(props: {
  node: HierarchyTeam; flat: HierarchyResponse["flat"]; profiles: ProfileRow[];
  onClose: () => void; onPatch: (teamId: string, body: object) => void;
  onAddMember: (teamId: string, userId: string) => void;
  onRemoveMember: (teamId: string, membershipId: string) => void; pending: boolean;
}) {
  const { node, flat, profiles, onClose, onPatch, onAddMember, onRemoveMember, pending } = props;
  const [addSel, setAddSel] = useState("");
  const [parentVal, setParentVal] = useState(flat.find(f => f.id === node.id)?.parentTeamId ?? "");
  const [leadVal, setLeadVal] = useState(node.leadUserId ?? "");
  useEffect(() => { Promise.resolve().then(() => { setParentVal(flat.find(f => f.id === node.id)?.parentTeamId ?? ""); setLeadVal(node.leadUserId ?? ""); }); }, [node, flat]);
  const parentOptions = useMemo(() => {
    const desc = new Set<string>();
    function walk(t: HierarchyTeam) { desc.add(t.id); t.children.forEach(walk); }
    walk(node);
    return flat.filter(f => f.id !== node.id && !desc.has(f.id));
  }, [flat, node]);
  const memberIds = new Set(node.members.map(m => m.userId));
  const addable = profiles.filter(p => p.userId && !memberIds.has(p.userId) && p.isActive !== false);
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1000, display: "flex" }} onClick={onClose}>
      <div style={{ flex: 1, background: "rgba(0,0,0,0.3)" }} />
      <div style={{ width: "min(440px,100vw)", background: "#fff", boxShadow: "-4px 0 24px rgba(0,0,0,0.12)", overflowY: "auto", display: "flex", flexDirection: "column" }} onClick={e => e.stopPropagation()}>
        <div style={{ padding: "1.25rem 1.5rem", borderBottom: "1px solid var(--op-border)", display: "flex", justifyContent: "space-between", alignItems: "flex-start", background: "var(--op-primary-600, var(--op-text))", color: "#fff" }}>
          <div>
            <div style={{ fontSize: "0.6875rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", opacity: 0.6, marginBottom: 4 }}>Team</div>
            <div style={{ fontWeight: 700, fontSize: "1.0625rem" }}>{node.name}</div>
            {node.description && <div style={{ fontSize: "0.8rem", opacity: 0.65, marginTop: 3 }}>{node.description}</div>}
          </div>
          <button type="button" onClick={onClose} style={{ background: "rgba(255,255,255,0.15)", border: "none", color: "#fff", width: 28, height: 28, borderRadius: "50%", cursor: "pointer", fontSize: "1rem", display: "flex", alignItems: "center", justifyContent: "center" }}>×</button>
        </div>
        <div style={{ padding: "1.25rem 1.5rem", display: "flex", flexDirection: "column", gap: "1.5rem" }}>
          <div>
            <div style={{ fontSize: "0.6875rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-text-muted)", marginBottom: "0.625rem" }}>Structure</div>
            <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
              <div className="op-form-group" style={{ margin: 0 }}>
                <label className="op-label">Reports to</label>
                <select className="op-select" value={parentVal} disabled={pending} onChange={e => { setParentVal(e.target.value); onPatch(node.id, { parentTeamId: e.target.value || null }); }}>
                  <option value="">— Top level —</option>
                  {parentOptions.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div className="op-form-group" style={{ margin: 0 }}>
                <label className="op-label">Team lead</label>
                <select className="op-select" value={leadVal} disabled={pending} onChange={e => { setLeadVal(e.target.value); onPatch(node.id, { leadUserId: e.target.value || null }); }}>
                  <option value="">— Unassigned —</option>
                  {profiles.map(p => <option key={p.userId} value={p.userId}>{p.firstName} {p.lastName}</option>)}
                </select>
              </div>
            </div>
          </div>
          <div>
            <div style={{ fontSize: "0.6875rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-text-muted)", marginBottom: "0.625rem" }}>Members ({node.members.length})</div>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.375rem", marginBottom: "0.75rem" }}>
              {node.members.length === 0 && <div style={{ padding: "1rem", background: "var(--op-surface-raised)", borderRadius: 6, textAlign: "center", fontSize: "0.8125rem", color: "var(--op-text-muted)" }}>No members yet</div>}
              {node.members.map(m => {
                const mp = profiles.find(p => p.userId === m.userId);
                return (
                  <div key={m.membershipId} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.5rem 0.625rem", background: "var(--op-surface-raised)", border: "1px solid var(--op-border)", borderRadius: 6 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", minWidth: 0 }}>
                      <Avatar name={`${m.profile.firstName} ${m.profile.lastName}`} size={28} avatarUrl={mp?.avatarUrl} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: "0.8125rem", fontWeight: 600 }}>{m.profile.firstName} {m.profile.lastName}</div>
                        <div style={{ fontSize: "0.75rem", color: "var(--op-text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.profile.email}</div>
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.375rem", flexShrink: 0 }}>
                      <span className="op-badge">{m.role}</span>
                      <button type="button" className="op-btn op-btn--ghost op-btn--sm" disabled={pending} onClick={() => onRemoveMember(node.id, m.membershipId)} style={{ color: "var(--op-danger-500)" }}>Remove</button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <select className="op-select" value={addSel} onChange={e => setAddSel(e.target.value)} style={{ flex: 1 }}>
                <option value="">Add member…</option>
                {addable.map(p => <option key={p.userId} value={p.userId}>{p.firstName} {p.lastName}</option>)}
              </select>
              <button type="button" className="op-btn op-btn--primary op-btn--sm" disabled={!addSel || pending} onClick={() => { if (addSel) { onAddMember(node.id, addSel); setAddSel(""); } }}>Add</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Tab bar ──────────────────────────────────────────────────────────────────
type Tab = "org" | "teams" | "people" | "invite";
function TabBar({ active, onChange }: { active: Tab; onChange: (t: Tab) => void }) {
  const tabs: { id: Tab; label: string }[] = [
    { id: "org", label: "Org Chart" }, { id: "teams", label: "Teams" },
    { id: "people", label: "People" }, { id: "invite", label: "Invite User" },
  ];
  return (
    <div style={{ display: "flex", borderBottom: "1px solid var(--op-border)", marginBottom: "1.25rem" }}>
      {tabs.map(t => {
        const on = active === t.id;
        return (
          <button key={t.id} type="button" onClick={() => onChange(t.id)}
            style={{ padding: "0.625rem 1.125rem", border: "none", borderBottom: on ? "2px solid var(--op-primary-500)" : "2px solid transparent", background: "none", cursor: "pointer", fontFamily: "inherit", fontSize: "0.8125rem", fontWeight: on ? 700 : 500, color: on ? "var(--op-primary-600, var(--op-text))" : "var(--op-text-muted)", marginBottom: -1, transition: "color 0.15s" }}>
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function TeamSettings() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("org");
  const [inviteForm, setInviteForm] = useState({ email: "", role: "viewer" as InviteRole, firstName: "", lastName: "" });
  const { data: selectedModules } = useSelectedModules();
  const [search, setSearch] = useState("");
  const [newTeam, setNewTeam] = useState({ name: "", description: "", parentTeamId: "", leadUserId: "" });
  const [selectedNode, setSelectedNode] = useState<HierarchyTeam | null>(null);
  const [selectedPerson, setSelectedPerson] = useState<ProfileRow | null>(null);

  const { data: rawProfiles = [], isLoading } = useQuery<ProfileRow[]>({
    queryKey: ["users"],
    queryFn: () => api.get("/api/users?limit=500").then(r => (Array.isArray(r.data) ? r.data : (r.data as { users?: ProfileRow[] }).users ?? []) as ProfileRow[]) });
  const profiles = useMemo(() => rawProfiles.map(p => ({ ...p, userId: p.userId ?? p.id })), [rawProfiles]);

  // Fetch HR employees for manager hierarchy (used by org chart)
  const { data: hrEmployees = [] } = useQuery<Array<{ id: string; userId: string | null; firstName: string; lastName: string; jobTitle: string | null; department: string | null; managerId: string | null; status: string }>>({
    queryKey: ["hr-employees-settings-org"],
    queryFn: () => api.get("/api/hr/employees").then(r => Array.isArray(r.data) ? r.data : []) });

  // Build a synthetic hierarchy from HR manager relationships so the org chart
  // shows all employees (not just the 12 in teams)
  const hrHierarchy = useMemo((): HierarchyResponse | undefined => {
    if (!hrEmployees.length) return undefined;
    // Map userId → employee for profile enrichment
    const _byUserId = new Map(hrEmployees.filter(e => e.userId).map(e => [e.userId!, e]));
    // Build manager → children map using employee IDs
    const childrenByMgrId = new Map<string, typeof hrEmployees>();
    const hasParent = new Set<string>();
    for (const e of hrEmployees) {
      if (e.managerId) {
        if (!childrenByMgrId.has(e.managerId)) childrenByMgrId.set(e.managerId, []);
        childrenByMgrId.get(e.managerId)!.push(e);
        hasParent.add(e.id);
      }
    }
    // Build synthetic teams: each manager becomes a "team lead" with their reports as members
    const teams: HierarchyTeam[] = [];
    const flat: HierarchyResponse["flat"] = [];
    for (const [mgrId, children] of childrenByMgrId.entries()) {
      const mgr = hrEmployees.find(e => e.id === mgrId);
      if (!mgr || !mgr.userId) continue;
      const teamId = `hr-team-${mgrId}`;
      flat.push({ id: teamId, name: `${mgr.firstName} ${mgr.lastName}'s Team`, parentTeamId: null });
      teams.push({
        id: teamId,
        name: `${mgr.firstName} ${mgr.lastName}'s Team`,
        description: mgr.department,
        leadUserId: mgr.userId,
        lead: { userId: mgr.userId, firstName: mgr.firstName, lastName: mgr.lastName, email: '' },
        members: children.filter(c => c.userId).map(c => ({
          membershipId: c.id,
          userId: c.userId!,
          role: c.jobTitle ?? 'member',
          profile: { userId: c.userId!, firstName: c.firstName, lastName: c.lastName, email: '' } })),
        children: [] });
    }
    return { teams, flat };
  }, [hrEmployees]);

  const { data: hierarchy, isLoading: hierLoading } = useQuery<HierarchyResponse>({
    queryKey: ["teams", "hierarchy"],
    queryFn: () => api.get("/api/users/teams/hierarchy").then(r => r.data as HierarchyResponse) });

  // Use HR hierarchy if it has more coverage than teams hierarchy
  const _effectiveHierarchy = useMemo(() => {
    const hrMemberCount = hrHierarchy?.teams?.reduce((s, t) => s + t.members.length, 0) ?? 0;
    const teamMemberCount = hierarchy?.teams?.reduce((s, t) => s + t.members.length, 0) ?? 0;
    return hrMemberCount > teamMemberCount ? hrHierarchy : (hierarchy ?? hrHierarchy);
  }, [hrHierarchy, hierarchy]);

  // Seat usage for header counter (Req 25.6)
  const { data: subscription } = useQuery<{ seatCount?: number }>({
    queryKey: ["billing", "subscription"],
    queryFn: () => api.get("/api/auth/billing/subscription").then(r => r.data) });
  const totalSeats = subscription?.seatCount ?? null;
  const usedSeats = profiles.filter(p => p.isActive !== false).length;
  const atSeatLimit = totalSeats !== null && usedSeats >= totalSeats;

  const inviteUser = useMutation({
    mutationFn: (d: typeof inviteForm) => api.post("/api/invites", d).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["users"] }); setInviteForm({ email: "", role: "viewer", firstName: "", lastName: "" }); toast.success("Invitation sent"); },
    onError: (e: unknown) => toast.error((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? "Failed to send invitation") });
  const updateDepartment = useMutation({
    mutationFn: ({ userId, department }: { userId: string; department: string }) => api.patch(`/api/users/${userId}`, { department }).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["users"] }); toast.success("Department updated"); },
    onError: () => toast.error("Failed to update department") });
  const patchUser = useMutation({
    mutationFn: async ({ userId, body }: { userId: string; body: Record<string, unknown> }) => {
      const { role, ...profileFields } = body;
      if (role !== undefined) {
        await api.patch(`/api/auth/users/${userId}/role`, { role });
      }
      if (Object.keys(profileFields).length > 0) {
        await api.patch(`/api/users/${userId}`, profileFields);
      }
    },
    onSuccess: () => {
      // Invalidate both users list and individual profile caches
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["users", "me"] });
      toast.success("Updated");
    },
    onError: (e: unknown) => toast.error((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? "Failed to update") });
  const deactivateUser = useMutation({
    mutationFn: (userId: string) => api.delete(`/api/users/${userId}`).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["users"] }); toast.success("User deactivated"); },
    onError: () => toast.error("Failed to deactivate user") });
  const createTeam = useMutation({
    mutationFn: () => api.post("/api/users/teams", { name: newTeam.name.trim(), description: newTeam.description.trim() || undefined, parentTeamId: newTeam.parentTeamId || undefined, leadUserId: newTeam.leadUserId || undefined }).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["teams", "hierarchy"] }); setNewTeam({ name: "", description: "", parentTeamId: "", leadUserId: "" }); toast.success("Team created"); },
    onError: () => toast.error("Could not create team") });
  const patchTeam = useMutation({
    mutationFn: ({ teamId, body }: { teamId: string; body: object }) => api.patch(`/api/users/teams/${teamId}`, body).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["teams", "hierarchy"] }); toast.success("Team updated"); },
    onError: () => toast.error("Could not update team") });
  const addMember = useMutation({
    mutationFn: ({ teamId, userId }: { teamId: string; userId: string }) => api.post(`/api/users/teams/${teamId}/members`, { userId, role: "member" }).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["teams", "hierarchy"] }); toast.success("Member added"); },
    onError: () => toast.error("Could not add member") });
  const removeMember = useMutation({
    mutationFn: ({ teamId, membershipId }: { teamId: string; membershipId: string }) => api.delete(`/api/users/teams/${teamId}/members/${membershipId}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["teams", "hierarchy"] }); toast.success("Removed from team"); },
    onError: () => toast.error("Could not remove member") });

  const pending = patchTeam.isPending || addMember.isPending || removeMember.isPending;
  const flat = hierarchy?.flat ?? [];

  useEffect(() => {
    if (!selectedNode || !hierarchy) return;
    function find(ts: HierarchyTeam[]): HierarchyTeam | null {
      for (const t of ts) { if (t.id === selectedNode!.id) return t; const f = find(Array.isArray(t.children) ? t.children : []); if (f) return f; }
      return null;
    }
    const fresh = find(hierarchy.teams ?? []);
    if (fresh) Promise.resolve().then(() => setSelectedNode(fresh));
  }, [hierarchy, selectedNode]);

  useEffect(() => {
    if (!selectedPerson) return;
    const fresh = profiles.find(p => p.userId === selectedPerson.userId);
    if (fresh) Promise.resolve().then(() => setSelectedPerson(fresh));
  }, [profiles, selectedPerson]);

  function findTeamById(id: string): HierarchyTeam | null {
    if (!hierarchy) return null;
    function find(ts: HierarchyTeam[]): HierarchyTeam | null {
      for (const t of ts) { if (t.id === id) return t; const f = find(t.children ?? []); if (f) return f; }
      return null;
    }
    return find(hierarchy.teams ?? []);
  }

  const filtered = profiles.filter(u => { const q = search.toLowerCase(); return !q || `${u.firstName} ${u.lastName} ${u.email}`.toLowerCase().includes(q); });

  return (
    <div>
      <TabBar active={tab} onChange={setTab} />

      {/* ── Org Chart ── */}
      {tab === "org" && (
        <div className="op-section-card" style={{ margin: 0, display: "flex", flexDirection: "column", height: "calc(100vh - 220px)", minHeight: 520 }}>
          <div className="op-section-card__header" style={{ flexShrink: 0 }}>
            <h3 className="op-section-card__title">Organization chart</h3>
          </div>
          <div style={{ flex: 1, padding: "0.75rem", minHeight: 0, display: "flex", flexDirection: "column" }}>
            {hierLoading || isLoading
              ? <div className="op-spinner" style={{ margin: "2rem auto" }} />
              : <OrgChart
                  profiles={profiles} hierarchy={hierarchy}
                  onEditTeam={id => { const t = findTeamById(id); if (t) setSelectedNode(t); }}
                  onEditPerson={userId => { const p = profiles.find(x => x.userId === userId); if (p) setSelectedPerson(p); }}
                />
            }
          </div>
        </div>
      )}

      {/* ── Teams ── */}
      {tab === "teams" && (
        <div style={{ display: "grid", gap: "1.25rem" }}>
          <div className="op-section-card" style={{ margin: 0 }}>
            <div className="op-section-card__header"><h3 className="op-section-card__title">Create team</h3></div>
            <div className="op-section-card__body">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(10rem, 1fr))", gap: "1rem", alignItems: "end" }}>
                <div className="op-form-group" style={{ margin: 0 }}>
                  <label className="op-label">Team name</label>
                  <input className="op-input" value={newTeam.name} onChange={e => setNewTeam(s => ({ ...s, name: e.target.value }))} placeholder="e.g. Enterprise Sales" />
                </div>
                <div className="op-form-group" style={{ margin: 0 }}>
                  <label className="op-label">Description</label>
                  <input className="op-input" value={newTeam.description} onChange={e => setNewTeam(s => ({ ...s, description: e.target.value }))} placeholder="Optional" />
                </div>
                <div className="op-form-group" style={{ margin: 0 }}>
                  <label className="op-label">Parent team</label>
                  <select className="op-select" value={newTeam.parentTeamId} onChange={e => setNewTeam(s => ({ ...s, parentTeamId: e.target.value }))}>
                    <option value="">— None (root) —</option>
                    {flat.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </div>
                <div className="op-form-group" style={{ margin: 0 }}>
                  <label className="op-label">Team lead</label>
                  <select className="op-select" value={newTeam.leadUserId} onChange={e => setNewTeam(s => ({ ...s, leadUserId: e.target.value }))}>
                    <option value="">— Assign later —</option>
                    {profiles.map(p => <option key={p.userId} value={p.userId}>{p.firstName} {p.lastName}</option>)}
                  </select>
                </div>
                <button type="button" className="op-btn op-btn--primary" disabled={!newTeam.name.trim() || createTeam.isPending} onClick={() => createTeam.mutate()}>
                  {createTeam.isPending ? "Creating…" : "Create team"}
                </button>
              </div>
            </div>
          </div>
          <div className="op-section-card" style={{ margin: 0 }}>
            <div className="op-section-card__header"><h3 className="op-section-card__title">All teams ({flat.length})</h3></div>
            <div className="op-section-card__body" style={{ padding: 0 }}>
              {hierLoading ? <div className="op-spinner" style={{ margin: "2rem auto" }} /> : (
                <table className="op-table">
                  <thead><tr><th>Team</th><th>Parent</th><th>Lead</th><th>Members</th><th style={{ textAlign: "right" }}>Actions</th></tr></thead>
                  <tbody>
                    {flat.length === 0 && <tr><td colSpan={5} style={{ textAlign: "center", color: "var(--op-text-muted)", padding: "2rem" }}>No teams yet</td></tr>}
                    {flat.map(f => {
                      const team = findTeamById(f.id);
                      const parentName = flat.find(p => p.id === f.parentTeamId)?.name;
                      return (
                        <tr key={f.id}>
                          <td>
                            <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>{f.name}</div>
                            {team?.description && <div style={{ fontSize: "0.75rem", color: "var(--op-text-muted)" }}>{team.description}</div>}
                          </td>
                          <td style={{ color: "var(--op-text-muted)", fontSize: "0.8125rem" }}>{parentName ?? "—"}</td>
                          <td style={{ fontSize: "0.8125rem" }}>
                            {team?.lead
                              ? <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
                                  <Avatar name={`${team.lead.firstName} ${team.lead.lastName}`} size={22} avatarUrl={profiles.find(p => p.userId === team.lead?.userId)?.avatarUrl} />
                                  {team.lead.firstName} {team.lead.lastName}
                                </div>
                              : <span style={{ color: "var(--op-text-muted)" }}>—</span>}
                          </td>
                          <td style={{ fontSize: "0.8125rem", color: "var(--op-text-muted)" }}>{team?.members.length ?? 0}</td>
                          <td style={{ textAlign: "right" }}>
                            <button type="button" className="op-btn op-btn--ghost op-btn--sm" onClick={() => { if (team) setSelectedNode(team); }}>Edit</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── People ── */}
      {tab === "people" && (() => {
        const admins = filtered.filter(u => u.role === "admin" || !u.department);
        const rest = filtered.filter(u => u.role !== "admin" && !!u.department);
        const sorted = [...admins, ...rest];
        return (
          <div className="op-section-card" style={{ margin: 0 }}>
            <div className="op-section-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
                <h3 className="op-section-card__title">All people ({filtered.length})</h3>
                {totalSeats !== null && (
                  <span style={{ fontSize: "0.8125rem", color: atSeatLimit ? "var(--op-danger-500)" : "var(--op-text-muted)", fontWeight: atSeatLimit ? 600 : 400 }}>
                    {usedSeats} / {totalSeats} seats used
                  </span>
                )}
              </div>
              <input className="op-input" placeholder="Search by name or email…" value={search} onChange={e => setSearch(e.target.value)} style={{ width: "min(20rem,100%)" }} />
            </div>
            <div className="op-section-card__body" style={{ padding: 0, overflowX: "auto" }}>
              {isLoading ? <div className="op-spinner" style={{ margin: "2rem auto" }} /> : (
                <table className="op-table" style={{ minWidth: 700 }}>
                  <thead><tr><th>{t("common.name", "Name")}</th><th>Email</th><th>Role</th><th>Department</th><th>Joined</th><th style={{ textAlign: "right" }}>Actions</th></tr></thead>
                  <tbody>
                    {sorted.map((u, idx) => {
                      const isAdmin = u.role === "admin";
                      const isManager = u.role === "manager";
                      const showDivider = idx === admins.length && admins.length > 0 && rest.length > 0;
                      return (
                        <>
                          {showDivider && (
                            <tr key={`divider-${u.userId}`}>
                              <td colSpan={6} style={{ padding: "0.25rem 1rem", background: "var(--op-surface-raised)", fontSize: "0.6875rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--op-text-muted)", borderTop: "2px solid var(--op-border)" }}>
                                Department members
                              </td>
                            </tr>
                          )}
                          <tr key={u.userId} style={{ opacity: u.isActive === false ? 0.5 : 1, background: isAdmin ? "var(--op-primary-50, var(--op-info-bg))" : undefined }}>
                            <td>
                              <div style={{ display: "flex", alignItems: "center", gap: "0.625rem" }}>
                                <Avatar name={`${u.firstName} ${u.lastName}`} size={30} avatarUrl={u.avatarUrl} />
                                <div>
                                  <span style={{ fontWeight: 600, fontSize: "0.875rem" }}>{u.firstName} {u.lastName}</span>
                                  {isAdmin && <div style={{ fontSize: "0.7rem", color: "var(--op-primary-600, var(--op-text))", fontWeight: 600 }}>All departments</div>}
                                </div>
                              </div>
                            </td>
                            <td style={{ color: "var(--op-text-muted)", fontSize: "0.8125rem" }}>{u.email}</td>
                            <td>{u.role
                              ? (
                                <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                                  <span className="op-badge" style={{ textTransform: "capitalize", background: isAdmin ? "var(--op-primary-600, var(--op-text))" : undefined, color: isAdmin ? "#fff" : undefined }}>
                                    {u.role.replace(/_/g, " ")}
                                  </span>
                                  {(ROLE_MODULE_SCOPE[u.role] ?? []).length > 0 && (
                                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.2rem" }}>
                                      {(ROLE_MODULE_SCOPE[u.role] ?? []).map(mod => (
                                        <span key={mod} style={{ fontSize: "0.6rem", padding: "0.1rem 0.35rem", borderRadius: 3, background: "var(--op-surface-raised)", border: "1px solid var(--op-border)", color: "var(--op-text-muted)", fontWeight: 500 }}>
                                          {mod}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )
                              : <span style={{ color: "var(--op-text-muted)" }}>—</span>
                            }</td>
                            <td>
                              {isAdmin
                                ? <span style={{ fontSize: "0.8125rem", color: "var(--op-primary-600, var(--op-text))", fontWeight: 600 }}>All departments</span>
                                : isManager
                                  ? <select className="op-select" value={u.department ?? ""} disabled={u.isActive === false} onChange={e => { if (e.target.value) updateDepartment.mutate({ userId: u.userId, department: e.target.value }); }} style={{ padding: "0.25rem 0.5rem", fontSize: "0.8125rem" }}>
                                      <option value="">— Set —</option>
                                      {DEPARTMENTS.map(d => <option key={d} value={d}>{d.replace(/_/g, " ")}</option>)}
                                    </select>
                                  : <span style={{ fontSize: "0.8125rem", color: "var(--op-text-muted)" }}>{u.department ? u.department.replace(/_/g, " ") : "—"}</span>
                              }
                            </td>
                            <td style={{ color: "var(--op-text-muted)", fontSize: "0.8125rem" }}>{new Date(u.createdAt).toLocaleDateString()}</td>
                            <td style={{ textAlign: "right" }}>
                              {isManager && u.isActive !== false
                                ? <button type="button" className="op-btn op-btn--ghost op-btn--sm" style={{ color: "var(--op-danger-500)" }} onClick={() => { if (confirm(`Deactivate ${u.firstName} ${u.lastName}?`)) deactivateUser.mutate(u.userId); }}>Deactivate</button>
                                : u.isActive === false ? <span className="op-badge">Inactive</span> : null}
                            </td>
                          </tr>
                        </>
                      );
                    })}
                    {sorted.length === 0 && <tr><td colSpan={6} style={{ textAlign: "center", color: "var(--op-text-muted)", padding: "2rem" }}>No people found</td></tr>}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        );
      })()}

      {/* ── Invite ── */}
      {tab === "invite" && (
        <div style={{ display: "grid", gap: "1.25rem", width: "100%", minWidth: 0 }}>
          <div className="op-section-card" style={{ margin: 0, maxWidth: "36rem", width: "100%" }}>
            <div className="op-section-card__header">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h3 className="op-section-card__title">Invite a new user</h3>
                {totalSeats !== null && (
                  <span style={{ fontSize: "0.8125rem", color: atSeatLimit ? "var(--op-danger-500)" : "var(--op-text-muted)", fontWeight: atSeatLimit ? 600 : 400 }}>
                    {usedSeats} / {totalSeats} seats used
                  </span>
                )}
              </div>
              {atSeatLimit && (
                <p style={{ margin: "0.5rem 0 0", fontSize: "0.8125rem", color: "var(--op-danger-500)" }}>
                  Seat limit reached. Upgrade your plan to invite more users.
                </p>
              )}
            </div>
            <div className="op-section-card__body">
              <form onSubmit={e => { e.preventDefault(); inviteUser.mutate(inviteForm); }} style={{ display: "grid", gap: "1rem" }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 140px), 1fr))", gap: "1rem" }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}><label className="op-label">First name</label><input className="op-input" value={inviteForm.firstName} onChange={e => setInviteForm(f => ({ ...f, firstName: e.target.value }))} placeholder="First" /></div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}><label className="op-label">Last name</label><input className="op-input" value={inviteForm.lastName} onChange={e => setInviteForm(f => ({ ...f, lastName: e.target.value }))} placeholder="Last" /></div>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
                  <label className="op-label">Email address <span style={{ color: "var(--op-danger-500)" }}>*</span></label>
                  <input className="op-input" type="email" required value={inviteForm.email} onChange={e => setInviteForm(f => ({ ...f, email: e.target.value }))} placeholder="user@company.com" />
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", flex: 1, minWidth: "10rem" }}>
                  <label className="op-label">Role</label>
                  <select className="op-select" value={inviteForm.role} onChange={e => setInviteForm(f => ({ ...f, role: e.target.value as InviteRole }))}>
                    {INVITE_ROLES.filter(r => {
                      if (["admin", "manager", "viewer", "read_only"].includes(r)) return true;
                      const mods = Array.isArray(selectedModules) ? selectedModules : [];
                      const scope = ROLE_MODULE_SCOPE[r] ?? [];
                      return scope.some(m => m === "all" || mods.includes(m));
                    }).map(r => <option key={r} value={r}>{r.replace(/_/g, " ")}</option>)}
                  </select>
                </div>
                <div><button type="submit" className="op-btn op-btn--primary" disabled={inviteUser.isPending || atSeatLimit} title={atSeatLimit ? "Seat limit reached" : undefined}>{inviteUser.isPending ? "Sending…" : "Send invitation"}</button></div>
              </form>
            </div>
          </div>

          {/* Role legend (Req 25.3) */}
          <div className="op-section-card" style={{ margin: 0, width: "100%", minWidth: 0, overflow: "hidden" }}>
            <div className="op-section-card__header"><h3 className="op-section-card__title">Role reference</h3></div>
            <div className="op-section-card__body" style={{ padding: 0, overflowX: "auto" }}>
              <table className="op-table">
                <thead><tr><th>Role</th><th>Module scope</th><th>Description</th></tr></thead>
                <tbody>
                  {(Object.entries({
                    admin:               "Full platform access — all modules, all actions",
                    manager:             "Read + write across all modules, no delete",
                    viewer:              "Read-only across all selected modules",
                    read_only:           "Read-only across all selected modules",
                    sales:               "Leads, quotations, and CRM",
                    presales_engineer:   "Leads, presales, and quotations",
                    project_manager:     "Projects module — full access",
                    support_engineer:    "Tickets and knowledge base",
                    finance_manager:     "Finance (full) + Commerce invoices (read)",
                    hr_manager:          "HR module — full access",
                    procurement_manager: "Procurement (full) + Catalog (read)",
                    mrp_operator:        "MRP (full) + Catalog & Procurement (read)",
                    compliance_officer:  "Compliance (full) + Audit reports (read)",
                    marketing_manager:   "Marketing (full) + CRM contacts (read)",
                    developer:           "Developer tools — API keys, webhooks, plugins",
                    billing_admin:       "Subscription and seat management only" }) as [string, string][]).map(([role, desc]) => (
                    <tr key={role}>
                      <td>
                        <span className="op-badge" style={{ textTransform: "capitalize", background: role === "admin" ? "var(--op-primary-600, var(--op-text))" : undefined, color: role === "admin" ? "#fff" : undefined }}>
                          {role.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.2rem" }}>
                          {(ROLE_MODULE_SCOPE[role] ?? []).map(mod => (
                            <span key={mod} style={{ fontSize: "0.6875rem", padding: "0.15rem 0.4rem", borderRadius: 3, background: "var(--op-surface-raised)", border: "1px solid var(--op-border)", color: "var(--op-text-muted)" }}>
                              {mod}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td style={{ fontSize: "0.8125rem", color: "var(--op-text-muted)" }}>{desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {selectedNode && (
        <EditDrawer node={selectedNode} flat={flat} profiles={profiles}
          onClose={() => setSelectedNode(null)}
          onPatch={(teamId, body) => patchTeam.mutate({ teamId, body })}
          onAddMember={(teamId, userId) => addMember.mutate({ teamId, userId })}
          onRemoveMember={(teamId, membershipId) => removeMember.mutate({ teamId, membershipId })}
          pending={pending} />
      )}
      {selectedPerson && (
        <PersonEditDrawer profile={selectedPerson} flat={flat}
          onClose={() => setSelectedPerson(null)}
          onPatch={(userId, body) => patchUser.mutate({ userId, body: body as Record<string, unknown> })}
          pending={patchUser.isPending} />
      )}
    </div>
  );
}