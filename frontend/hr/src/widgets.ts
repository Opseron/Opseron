/**
 * HR widgets — decision engine approach.
 *
 *  1. hr-workforce-health    → "Is our workforce stable and growing?"
 *  2. hr-talent-pipeline     → "Are we hiring fast enough to meet demand?"
 *  3. hr-people-risk         → "Are we at risk of losing key people?"
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import { OrgChartRenderer } from "../../shell/src/components/widgets/renderers/OrgChartRenderer";
import { BranchesMapRenderer } from "../../shell/src/components/widgets/renderers/BranchesMapRenderer";
import { CalendarRenderer } from "../../shell/src/components/widgets/renderers/CalendarRenderer";
import api from "@shared/lib/apiClient";


const ROLES = ["admin", "hr_manager"] as const;
const PERMS = ["hr:read"] as const;

const fmt = (n: number, prefix = "") =>
  `${prefix}${n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : n.toLocaleString()}`;
type JsonRow = Record<string, unknown>;

registerModuleWidgets("hr", [

  // ── 1. "Is our workforce stable and growing?" ─────────────────────────────
  {
    widgetId: "hr-workforce-health",
    module: "hr",
    title: "Workforce Health",
    type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [headcount, turnover, payroll, depts] = await Promise.allSettled([
          api.get("/api/hr/stats/headcount",    { params: { tenantId } }),
          api.get("/api/hr/stats/turnover",     { params: { tenantId } }),
          api.get("/api/hr/payroll/summary",    { params: { tenantId } }),
          api.get("/api/hr/stats/departments",  { params: { tenantId } }),
        ]);

        const hc = headcount.status === "fulfilled" ? headcount.value.data : {};
        const to = turnover.status  === "fulfilled" ? turnover.value.data  : {};
        const pr = payroll.status   === "fulfilled" ? payroll.value.data   : {};
        const dp = depts.status     === "fulfilled" ? depts.value.data     : {};

        const active   = Number(hc?.active ?? hc?.total ?? 0);
        const toRate   = Number(to?.rate ?? 0);
        const payTotal = Number(pr?.totalAmount ?? 0);
        const deptList: Array<{ name: string; count: number }> = dp?.departments ?? [];
        const TARGET_TURNOVER = 10;

        const status = toRate <= TARGET_TURNOVER ? "good" : toRate <= TARGET_TURNOVER * 1.5 ? "warning" : "critical";

        const insightSummary = toRate <= TARGET_TURNOVER
          ? i18n.t("hr.widgets.workforceHealth.summaryGood", "Workforce is stable at {{count}} employees with {{rate}}% turnover — within the {{target}}% target.", { count: active, rate: toRate.toFixed(1), target: TARGET_TURNOVER })
          : i18n.t("hr.widgets.workforceHealth.summaryWarning", "Turnover rate is {{rate}}%, {{gap}}% above target. {{count}} active employees across {{depts}} departments.", { rate: toRate.toFixed(1), gap: (toRate - TARGET_TURNOVER).toFixed(1), count: active, depts: deptList.length });

        const confidence = active > 50 ? "high" : active > 20 ? "medium" : "low";

        return {
          question: i18n.t("hr.widgets.workforceHealth.question", "Is our workforce stable and growing?"),
          insightSummary,
          accentColor: "var(--op-accent)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: String(active),
            unit: " employees",
            trend: toRate <= TARGET_TURNOVER ? 5 : -(toRate - TARGET_TURNOVER),
            targetLabel: `Turnover: ${toRate.toFixed(1)}%`,
            previousLabel: `Payroll: ${fmt(payTotal, "$")}/mo`,
            status,
            statusLabel: toRate <= TARGET_TURNOVER
              ? i18n.t("hr.widgets.workforceHealth.statusStable", "Stable workforce")
              : toRate <= TARGET_TURNOVER * 1.5
                ? i18n.t("hr.widgets.workforceHealth.statusElevated", "Elevated turnover")
                : i18n.t("hr.widgets.workforceHealth.statusHigh", "High turnover risk"),
          },
          secondary: {
            label: i18n.t("hr.widgets.workforceHealth.departments", "Departments"),
            value: i18n.t("hr.widgets.workforceHealth.teamsCount", "{{count}} teams", { count: deptList.length }),
          },
          driversLabel: i18n.t("hr.widgets.workforceHealth.driversLabel", "Workforce stability factors"),
          drivers: [
            { label: i18n.t("hr.widgets.workforceHealth.driverTurnover", "Turnover rate"), impact: -(toRate), detail: `${toRate.toFixed(1)}% (target: <${TARGET_TURNOVER}%)` },
            { label: i18n.t("hr.widgets.workforceHealth.driverHeadcount", "Headcount growth"), impact: 5, detail: `${active} active employees` },
            { label: i18n.t("hr.widgets.workforceHealth.driverPayroll", "Payroll efficiency"), impact: payTotal > 0 ? 8 : -5, detail: fmt(payTotal, "$") },
          ],
          actions: [
            { label: i18n.t("hr.widgets.workforceHealth.employeeList", "Employee list"), href: "/hr/employees", variant: "secondary" as const },
            { label: i18n.t("hr.widgets.workforceHealth.payrollRuns", "Payroll runs"), href: "/hr/payroll-runs", variant: "primary" as const },
          ],
        };
      } catch {
        return { question: i18n.t("hr.widgets.workforceHealth.question", "Is our workforce stable and growing?"), insightSummary: i18n.t("hr.widgets.workforceHealth.unableToLoad", "Unable to load workforce data."), metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") } };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 2. "Are we hiring fast enough to meet demand?" ────────────────────────
  {
    widgetId: "hr-talent-pipeline",
    module: "hr",
    title: "Talent Pipeline",
    type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [openPos, recentHires, reviews] = await Promise.allSettled([
          api.get("/api/hr/stats/open-positions",             { params: { tenantId } }),
          api.get("/api/hr/employees",                        { params: { tenantId, limit: 5, sortBy: "hireDate", sortDir: "desc" } }),
          api.get("/api/hr/performance/upcoming-reviews",     { params: { tenantId, limit: 5 } }),
        ]);

        const op = openPos.status    === "fulfilled" ? openPos.value.data    : {};
        const rh = recentHires.status === "fulfilled" ? recentHires.value.data : [];
        const rv = reviews.status    === "fulfilled" ? reviews.value.data    : [];

        const openCount = Number(op?.count ?? 0);
        const hireItems: JsonRow[] = Array.isArray(rh) ? rh as JsonRow[] : (rh as Record<string, unknown>)?.employees as JsonRow[] ?? [];
        const reviewItems: JsonRow[] = Array.isArray(rv) ? rv as JsonRow[] : (rv as Record<string, unknown>)?.reviews as JsonRow[] ?? [];

        const status = openCount <= 5 ? "good" : openCount <= 10 ? "warning" : "critical";

        const insightSummary = openCount === 0
          ? i18n.t("hr.widgets.talentPipeline.summaryFullyStaffed", "Fully staffed — no open positions. {{count}} recent hires are onboarding.", { count: hireItems.length })
          : openCount <= 5
            ? i18n.t("hr.widgets.talentPipeline.summaryNormal", "{{count}} open positions in normal hiring cycle. {{hires}} recent hires onboarding.", { count: openCount, hires: hireItems.length })
            : i18n.t("hr.widgets.talentPipeline.summaryBacklog", "{{count}} open positions creating a hiring backlog. {{reviews}} performance reviews scheduled.", { count: openCount, reviews: reviewItems.length });

        const confidence = hireItems.length > 20 ? "high" : hireItems.length > 5 ? "medium" : "low";

        return {
          question: i18n.t("hr.widgets.talentPipeline.question", "Are we hiring fast enough to meet demand?"),
          insightSummary,
          accentColor: "var(--op-success)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: String(openCount),
            unit: " open positions",
            trend: openCount <= 5 ? 5 : -openCount,
            targetLabel: `${hireItems.length} recent hires`,
            status,
            statusLabel: openCount === 0
              ? i18n.t("hr.widgets.talentPipeline.statusFullyStaffed", "Fully staffed")
              : openCount <= 5
                ? i18n.t("hr.widgets.talentPipeline.statusNormal", "Normal hiring")
                : i18n.t("hr.widgets.talentPipeline.statusBacklog", "Hiring backlog"),
          },
          secondary: {
            label: i18n.t("hr.widgets.talentPipeline.upcomingReviews", "Upcoming performance reviews"),
            value: i18n.t("hr.widgets.talentPipeline.scheduledCount", "{{count}} scheduled", { count: reviewItems.length }),
            status: reviewItems.length > 5 ? "warning" : "neutral",
          },
          driversLabel: i18n.t("hr.widgets.talentPipeline.driversLabel", "Hiring pipeline"),
          drivers: [
            { label: i18n.t("hr.widgets.talentPipeline.driverOpenPositions", "Open positions"), impact: -openCount * 5, detail: `${openCount} roles to fill` },
            { label: i18n.t("hr.widgets.talentPipeline.driverRecentHires", "Recent hires"), impact: hireItems.length > 3 ? 15 : -5, detail: `${hireItems.length} this period` },
            { label: i18n.t("hr.widgets.talentPipeline.driverReviews", "Upcoming reviews"), impact: reviewItems.length > 5 ? -8 : 5, detail: `${reviewItems.length} scheduled` },
          ],
          itemsLabel: i18n.t("hr.widgets.talentPipeline.itemsLabel", "Recent hires — onboarding"),
          itemsLimit: 3,
          items: hireItems.slice(0, 5).map(e => ({
            id: String(e.id ?? ""),
            title: `${String(e.firstName ?? "")} ${String(e.lastName ?? "")}`.trim() || String(e.name ?? "Unknown"),
            subtitle: String(e.department ?? e.jobTitle ?? "—"),
            reason: e.hireDate
              ? i18n.t("hr.widgets.talentPipeline.hiredDaysAgo", "Hired {{days}}d ago — onboarding", { days: Math.floor((Date.now() - new Date(String(e.hireDate)).getTime()) / 86400000) })
              : i18n.t("hr.widgets.talentPipeline.newHireOnboarding", "New hire — onboarding in progress"),
            badge: i18n.t("hr.widgets.talentPipeline.newHireBadge", "New hire"),
            badgeStatus: "good" as const,
            href: `/hr/employees/${String(e.id ?? "")}`,
          })),
          actions: [
            {
              label: openCount > 0
                ? i18n.t("hr.widgets.talentPipeline.fillPositions", "Fill {{count}} open positions", { count: openCount })
                : i18n.t("hr.widgets.talentPipeline.recruitmentBoard", "Recruitment board"),
              href: "/hr/recruitment-board",
              variant: "primary" as const,
            },
            { label: i18n.t("hr.widgets.talentPipeline.performanceReviews", "Performance reviews"), href: "/hr/performance-reviews", variant: "secondary" as const },
          ],
        };
      } catch {
        return { question: i18n.t("hr.widgets.talentPipeline.question", "Are we hiring fast enough to meet demand?"), insightSummary: i18n.t("hr.widgets.talentPipeline.unableToLoad", "Unable to load hiring data."), metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") } };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 3. "Are we at risk of losing key people?" ─────────────────────────────
  {
    widgetId: "hr-people-risk",
    module: "hr",
    title: "People Risk",
    type: "insight",
    defaultPosition: { col: 0, row: 7, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [turnover, turnoverTrend, pendingLeave] = await Promise.allSettled([
          api.get("/api/hr/stats/turnover",       { params: { tenantId } }),
          api.get("/api/hr/stats/turnover-trend", { params: { tenantId } }),
          api.get("/api/hr/leave/pending",        { params: { tenantId } }),
        ]);

        const to = turnover.status      === "fulfilled" ? turnover.value.data      : {};
        const tt = turnoverTrend.status === "fulfilled" ? turnoverTrend.value.data : [];
        const lv = pendingLeave.status  === "fulfilled" ? pendingLeave.value.data  : [];

        const toRate = Number(to?.rate ?? 0);
        const trendData: Array<{ month: string; rate: number }> = Array.isArray(tt) ? tt : [];
        const leaveItems: Array<{ id: string; employeeName?: string; startDate?: string; type?: string }> =
          Array.isArray(lv) ? lv : [];
        const leaveCount = leaveItems.length;
        const TARGET = 10;

        const status = toRate <= TARGET ? "good" : toRate <= TARGET * 1.5 ? "warning" : "critical";

        const insightSummary = toRate <= TARGET
          ? i18n.t("hr.widgets.peopleRisk.summaryGood", "Turnover rate is {{rate}}% — within the {{target}}% target. {{count}} pending leave requests.", { rate: toRate.toFixed(1), target: TARGET, count: leaveCount })
          : i18n.t("hr.widgets.peopleRisk.summaryWarning", "Turnover rate is {{rate}}%, {{gap}}% above target — attrition risk is elevated. {{count}} pending leave requests.", { rate: toRate.toFixed(1), gap: (toRate - TARGET).toFixed(1), count: leaveCount });

        const confidence = trendData.length > 20 ? "high" : trendData.length > 5 ? "medium" : "low";

        return {
          question: i18n.t("hr.widgets.peopleRisk.question", "Are we at risk of losing key people?"),
          insightSummary,
          accentColor: "var(--op-danger)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: `${toRate.toFixed(1)}%`,
            unit: " turnover rate",
            trend: parseFloat((toRate - 8).toFixed(1)),
            targetLabel: `Target: <${TARGET}%`,
            previousLabel: `${leaveCount} pending leave requests`,
            status,
            statusLabel: toRate <= TARGET
              ? i18n.t("hr.widgets.peopleRisk.statusLow", "Low risk")
              : toRate <= TARGET * 1.5
                ? i18n.t("hr.widgets.peopleRisk.statusElevated", "Elevated risk")
                : i18n.t("hr.widgets.peopleRisk.statusHigh", "High attrition risk"),
          },
          secondary: {
            label: i18n.t("hr.widgets.peopleRisk.pendingLeave", "Pending leave requests"),
            value: i18n.t("hr.widgets.peopleRisk.requestsCount", "{{count}} requests", { count: leaveCount }),
            status: leaveCount > 10 ? "warning" : "neutral",
          },
          driversLabel: i18n.t("hr.widgets.peopleRisk.driversLabel", "Retention risk factors"),
          drivers: [
            { label: i18n.t("hr.widgets.peopleRisk.driverTurnover", "Turnover rate"), impact: -(toRate - 8), detail: `${toRate.toFixed(1)}% (target: <${TARGET}%)` },
            { label: i18n.t("hr.widgets.peopleRisk.driverLeave", "Pending leave"), impact: leaveCount > 10 ? -8 : 5, detail: `${leaveCount} requests` },
            { label: i18n.t("hr.widgets.peopleRisk.driverTrend", "Trend direction"), impact: trendData.length > 1 ? (trendData[trendData.length - 1]?.rate ?? 0) < (trendData[0]?.rate ?? 0) ? 10 : -10 : 0, detail: "vs last period" },
          ],
          trend: trendData.slice(-7).map(d => ({ label: d.month, value: d.rate })),
          itemsLabel: i18n.t("hr.widgets.peopleRisk.itemsLabel", "Pending leave — approve or decline"),
          itemsLimit: 3,
          items: leaveItems.slice(0, 5).map(e => ({
            id: e.id,
            title: e.employeeName ?? "Employee",
            subtitle: e.startDate ? new Date(e.startDate).toLocaleDateString() : "—",
            reason: e.startDate
              ? i18n.t("hr.widgets.peopleRisk.leaveStartsIn", "Leave starts in {{days}}d — pending approval", { days: Math.max(0, Math.floor((new Date(e.startDate).getTime() - Date.now()) / 86400000)) })
              : i18n.t("hr.widgets.peopleRisk.pendingApproval", "Pending approval"),
            badge: e.type ?? "leave",
            badgeStatus: "neutral" as const,
            href: "/hr/leave-calendar",
            action: { label: i18n.t("hr.widgets.peopleRisk.review", "Review"), href: "/hr/leave-calendar", variant: "secondary" as const },
          })),
          actions: [
            {
              label: leaveCount > 0
                ? i18n.t("hr.widgets.peopleRisk.reviewLeave", "Review {{count}} leave requests", { count: leaveCount })
                : i18n.t("hr.widgets.peopleRisk.leaveCalendar", "Leave calendar"),
              href: "/hr/leave-calendar",
              variant: "primary" as const,
            },
            { label: i18n.t("hr.widgets.peopleRisk.employeeList", "Employee list"), href: "/hr/employees", variant: "secondary" as const },
          ],
        };
      } catch {
        return { question: i18n.t("hr.widgets.peopleRisk.question", "Are we at risk of losing key people?"), insightSummary: i18n.t("hr.widgets.peopleRisk.unableToLoad", "Unable to load people risk data."), metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("common.noData", "No data") } };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── Standalone structural views (not metrics — different UX pattern) ───────
  {
    widgetId: "calendar-hr-leave",
    module: "hr",
    title: "Leave Calendar",
    type: "calendar",
    defaultPosition: { col: 6, row: 7, w: 6, h: 5 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, _i18n) => {
      try {
        const res = await api.get("/api/hr/leave/pending", { params: { tenantId } });
        const items: Array<{ id: string; employeeName?: string; startDate?: string; type?: string }> =
          Array.isArray(res.data) ? res.data : [];
        return {
          events: items.map(e => ({
            id: e.id,
            title: e.employeeName ?? "Leave Request",
            date: (e.startDate ?? new Date().toISOString()).slice(0, 10),
            type: e.type ?? "default",
            color: "var(--op-warning)",
          })),
        };
      } catch { return { events: [] }; }
    },
    RenderComponent: CalendarRenderer,
  },
  {
    widgetId: "org-chart",
    module: "hr",
    title: "Org Chart",
    type: "org-chart",
    defaultPosition: { col: 0, row: 14, w: 6, h: 5 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, _i18n) => {
      try {
        const res = await api.get("/api/users/profiles", { params: { tenantId } });
        const users = Array.isArray(res.data) ? res.data : (res.data?.profiles ?? []);
        return {
          users: users.filter((u: { isActive?: boolean }) => u.isActive !== false).map((u: { userId?: string; id?: string; firstName?: string; lastName?: string; role?: string; department?: string; jobTitle?: string; avatarUrl?: string | null; isActive?: boolean }) => ({
            userId: u.userId ?? u.id ?? "",
            name: `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || "Unknown",
            role: u.role ?? "viewer",
            department: u.department ?? "unassigned",
            jobTitle: u.jobTitle,
            avatarUrl: u.avatarUrl ?? null,
            isActive: u.isActive !== false,
          })),
        };
      } catch { return { users: [] }; }
    },
    RenderComponent: OrgChartRenderer,
  },
  {
    widgetId: "branches-map",
    module: "hr",
    title: "Branches Map",
    type: "map",
    defaultPosition: { col: 6, row: 14, w: 6, h: 5 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, _i18n) => {
      try {
        const res = await api.get("/api/auth/tenants/branches", { params: { tenantId } });
        return Array.isArray(res.data) ? res.data : [];
      } catch { return []; }
    },
    RenderComponent: BranchesMapRenderer,
  },
]);

// ── Chart / visual widgets ────────────────────────────────────────────────────
import { AreaChartRenderer } from "../../shell/src/components/widgets/renderers/AreaChartRenderer";
import { BarChartRenderer } from "../../shell/src/components/widgets/renderers/BarChartRenderer";
import { DonutRenderer } from "../../shell/src/components/widgets/renderers/DonutRenderer";
import { GaugeRenderer } from "../../shell/src/components/widgets/renderers/GaugeRenderer";
import { KpiRenderer } from "../../shell/src/components/widgets/renderers/KpiRenderer";
import { ProgressListRenderer } from "../../shell/src/components/widgets/renderers/ProgressListRenderer";
import { FunnelRenderer } from "../../shell/src/components/widgets/renderers/FunnelRenderer";

registerModuleWidgets("hr", [

  // ── Headcount trend (area chart) ──────────────────────────────────────────
  {
    widgetId: "hr-headcount-trend-chart",
    module: "hr",
    title: "Headcount Trend",
    type: "area-chart",
    defaultPosition: { col: 0, row: 14, w: 8, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/hr/stats/headcount-trend", { params: { tenantId } });
        const raw: Array<{ month?: string; label?: string; headcount?: number; hires?: number; exits?: number }> =
          Array.isArray(res.data) ? res.data : res.data?.points ?? [];
        const points = raw.slice(-12).map(p => ({
          label:     p.month ?? p.label ?? "—",
          headcount: Number(p.headcount ?? 0),
          hires:     Number(p.hires     ?? 0),
          exits:     Number(p.exits     ?? 0),
        }));
        return {
          points,
          series: [
            { key: "headcount", label: i18n.t("widgets:labels.headcount", "Headcount"), color: "var(--op-accent)" },
            { key: "hires",     label: i18n.t("widgets:labels.hires", "Hires"),     color: "var(--op-success)" },
            { key: "exits",     label: i18n.t("widgets:labels.exits", "Exits"),     color: "var(--op-danger)" },
          ],
          multiSeries: true,
          showGrid: true,
        };
      } catch {
        return { points: [], series: [{ key: "headcount", label: i18n.t("widgets:labels.headcount", "Headcount"), color: "var(--op-accent)" }] };
      }
    },
    RenderComponent: AreaChartRenderer,
  },

  // ── Headcount by department (horizontal bar) ──────────────────────────────
  {
    widgetId: "hr-headcount-by-dept-bar",
    module: "hr",
    title: "Headcount by Department",
    type: "bar-chart",
    defaultPosition: { col: 8, row: 14, w: 4, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, _i18n) => {
      try {
        const res = await api.get("/api/hr/stats/by-department", { params: { tenantId } });
        const depts: Array<{ department: string; count: number }> =
          (Array.isArray(res.data) ? res.data : res.data?.bars ?? []).map(
            (b: { label?: string; value?: number }) => ({ department: String(b.label ?? ""), count: Number(b.value ?? 0) }),
          );
        return {
          bars: depts.slice(0, 10).map(d => ({
            label: d.department,
            value: d.count,
          })),
          orientation: "horizontal",
          multiColor: true,
        };
      } catch {
        return { bars: [], orientation: "horizontal" };
      }
    },
    RenderComponent: BarChartRenderer,
  },

  // ── Recruitment funnel ────────────────────────────────────────────────────
  {
    widgetId: "hr-recruitment-funnel-chart",
    module: "hr",
    title: "Recruitment Funnel",
    type: "funnel",
    defaultPosition: { col: 0, row: 20, w: 5, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, _i18n) => {
      try {
        const res = await api.get("/api/hr/stats/recruitment-funnel", { params: { tenantId } });
        const raw: Array<{ stage: string; count: number }> =
          Array.isArray(res.data) ? res.data : res.data?.stages ?? [];
        const ORDER = ["applied", "screening", "interview", "offer", "hired"];
        const COLORS = ["var(--op-accent)", "var(--op-accent)", "var(--op-chart-2)", "var(--op-chart-4)", "var(--op-success)"];
        const steps = ORDER
          .map((s, i) => {
            const found = raw.find(r => r.stage === s);
            return found ? { label: s.charAt(0).toUpperCase() + s.slice(1), value: found.count, color: COLORS[i] } : null;
          })
          .filter(Boolean) as Array<{ label: string; value: number; color: string }>;
        return { steps, showConversionRate: true };
      } catch {
        return { steps: [] };
      }
    },
    RenderComponent: FunnelRenderer,
  },

  // ── Employee tenure distribution (donut) ─────────────────────────────────
  {
    widgetId: "hr-tenure-donut",
    module: "hr",
    title: "Tenure Distribution",
    type: "donut",
    defaultPosition: { col: 5, row: 20, w: 4, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/hr/stats/tenure-distribution", { params: { tenantId } });
        const raw: Array<{ range: string; count: number }> =
          (Array.isArray(res.data) ? res.data : res.data?.distribution ?? []).map(
            (b: { label?: string; value?: number }) => ({ range: String(b.label ?? ""), count: Number(b.value ?? 0) }),
          );
        const COLORS = ["var(--op-accent)", "var(--op-success)", "var(--op-chart-2)", "var(--op-chart-3)", "var(--op-chart-6)"];
        const total = raw.reduce((s, r) => s + r.count, 0);
        return {
          segments: raw.map((r, i) => ({
            label: r.range,
            value: r.count,
            color: COLORS[i % COLORS.length],
          })),
          centerLabel: i18n.t("widgets:donut.employees", "employees"),
          centerValue: String(total),
          showLegend: true,
        };
      } catch {
        return { segments: [], centerLabel: i18n.t("widgets:donut.employees", "employees"), centerValue: "0" };
      }
    },
    RenderComponent: DonutRenderer,
  },

  // ── Employee satisfaction gauge ───────────────────────────────────────────
  {
    widgetId: "hr-satisfaction-gauge",
    module: "hr",
    title: "Employee Satisfaction",
    type: "gauge",
    defaultPosition: { col: 9, row: 20, w: 3, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/hr/stats/satisfaction", { params: { tenantId } });
        const score = Number(res.data?.score ?? res.data?.eNPS ?? 0);
        return {
          value: parseFloat(score.toFixed(1)),
          max: 5,
          label: i18n.t("widgets:labels.enpsSatisfaction", "eNPS / Satisfaction"),
          unit: "/5",
          zones: [
            { from: 0,    to: 0.4,  color: "var(--op-danger)", label: i18n.t("widgets:zones.critical", "Critical") },
            { from: 0.4,  to: 0.6,  color: "var(--op-chart-2)", label: i18n.t("widgets:zones.low", "Low") },
            { from: 0.6,  to: 0.8,  color: "var(--op-chart-4)", label: i18n.t("widgets:zones.moderate", "Moderate") },
            { from: 0.8,  to: 1,    color: "var(--op-success)", label: i18n.t("widgets:zones.high", "High") },
          ],
        };
      } catch {
        return { value: 0, max: 5, label: i18n.t("widgets:labels.employeeSatisfaction", "Employee Satisfaction"), unit: "/5" };
      }
    },
    RenderComponent: GaugeRenderer,
  },

  // ── Performance review completion (progress list) ─────────────────────────
  {
    widgetId: "hr-review-completion-list",
    module: "hr",
    title: "Review Completion by Dept",
    type: "progress-list",
    defaultPosition: { col: 0, row: 27, w: 6, h: 6 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/hr/stats/review-completion", { params: { tenantId } });
        const summary = res.data as { completed?: number; total?: number };
        const depts: Array<{ department: string; completed: number; total: number }> =
          Array.isArray(res.data)
            ? res.data
            : Array.isArray(res.data?.departments)
              ? res.data.departments
              : [{ department: "All departments", completed: Number(summary.completed ?? 0), total: Number(summary.total ?? 0) }];
        return {
          items: depts.slice(0, 8).map(d => ({
            label: d.department,
            value: d.completed,
            max: d.total || 1,
            subtitle: `${d.completed} / ${d.total} reviews done`,
            badge: d.completed === d.total ? i18n.t("widgets:labels.complete", "Complete") : undefined,
          })),
          showPercentage: true,
        };
      } catch {
        return { items: [] };
      }
    },
    RenderComponent: ProgressListRenderer,
  },

  // ── KPI: Total headcount ──────────────────────────────────────────────────
  {
    widgetId: "hr-total-headcount-kpi",
    module: "hr",
    title: "Total Headcount",
    type: "kpi",
    defaultPosition: { col: 6, row: 27, w: 3, h: 3 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/hr/stats", { params: { tenantId } });
        const total    = Number(res.data?.headcount ?? res.data?.total ?? 0);
        const growth   = Number(res.data?.growthRate ?? 0);
        return {
          label: i18n.t("widgets:labels.headcount", "Total Headcount"),
          rawValue: total,
          trend: { value: Math.abs(parseFloat(growth.toFixed(1))), direction: growth >= 0 ? "up" as const : "down" as const },
          trendPoints: [total * 0.85, total * 0.88, total * 0.9, total * 0.93, total * 0.96, total * 0.98, total].map(v => ({ value: v })),
          comparisonLabel: "vs last quarter",
          alertState: "normal",
        };
      } catch {
        return { label: i18n.t("widgets:labels.headcount", "Total Headcount"), value: "—", alertState: "normal" };
      }
    },
    RenderComponent: KpiRenderer,
  },

  // ── KPI: Turnover rate ────────────────────────────────────────────────────
  {
    widgetId: "hr-turnover-rate-kpi",
    module: "hr",
    title: "Turnover Rate",
    type: "kpi",
    defaultPosition: { col: 9, row: 27, w: 3, h: 3 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const res = await api.get("/api/hr/stats/turnover", { params: { tenantId } });
        const pct = Number(res.data?.rate ?? res.data?.turnoverRate ?? 0);
        return {
          label: i18n.t("widgets:labels.turnoverRate", "Turnover Rate"),
          rawValue: parseFloat(pct.toFixed(1)),
          unit: "%",
          trend: { value: 0, direction: pct <= 10 ? "up" as const : "down" as const },
          trendPoints: [pct * 1.3, pct * 1.2, pct * 1.1, pct * 1.05, pct * 1.02, pct * 1.01, pct].map(v => ({ value: v })),
          comparisonLabel: "target: <10%",
          alertState: pct > 20 ? "critical" : pct > 10 ? "warning" : "normal",
        };
      } catch {
        return { label: i18n.t("widgets:labels.turnoverRate", "Turnover Rate"), value: "—", alertState: "normal" };
      }
    },
    RenderComponent: KpiRenderer,
  },
]);
