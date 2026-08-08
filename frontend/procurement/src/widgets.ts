/**
 * Procurement widgets — decision engine approach.
 *
 *  1. procurement-spend-control  → "Are we controlling procurement spend?"
 *  2. procurement-supplier-risk  → "Are our suppliers reliable?"
 *  3. procurement-approval-queue → "What's blocking procurement flow?"
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";


const ROLES = ["admin", "procurement_manager"] as const;
const PERMS = ["procurement:read"] as const;

const fmt = (n: number, prefix = "") =>
  `${prefix}${n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : n.toLocaleString()}`;
type JsonRow = Record<string, unknown>;

registerModuleWidgets("procurement", [

  // ── 1. "Are we controlling procurement spend?" ────────────────────────────
  {
    widgetId: "procurement-spend-control",
    module: "procurement",
    title: "Spend Control",
    type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [stats, spend, savings, cycleTime] = await Promise.allSettled([
          api.get("/api/procurement/stats",             { params: { tenantId } }),
          api.get("/api/procurement/stats/spend",       { params: { tenantId } }),
          api.get("/api/procurement/stats/savings",     { params: { tenantId } }),
          api.get("/api/procurement/stats/cycle-time",  { params: { tenantId } }),
        ]);

        const st = stats.status     === "fulfilled" ? stats.value.data     : {};
        const sp = spend.status     === "fulfilled" ? spend.value.data     : {};
        const sv = savings.status   === "fulfilled" ? savings.value.data   : {};
        const ct = cycleTime.status === "fulfilled" ? cycleTime.value.data : {};

        const openPOs   = Number(st?.active ?? st?.open ?? 0);
        const spendVal  = Number(sp?.thisMonth ?? sp?.total ?? 0);
        const savingsVal = Number(sv?.total ?? sv?.savings ?? 0);
        const cycleDays = Number(ct?.avgDays ?? ct?.cycleTime ?? 0);
        const TARGET_CYCLE = 7;

        const status = cycleDays <= TARGET_CYCLE && openPOs <= 20 ? "good"
          : cycleDays <= TARGET_CYCLE * 2 ? "warning" : "critical";

        const insightSummary = cycleDays <= TARGET_CYCLE
          ? i18n.t("procurement.widgets.spendControl.summaryGood", "Procurement spend is {{spend}} this month with {{savings}} in savings. Cycle time of {{days}}d is within target.", { spend: fmt(spendVal, "$"), savings: fmt(savingsVal, "$"), days: cycleDays.toFixed(1) })
          : i18n.t("procurement.widgets.spendControl.summaryWarning", "PO cycle time is {{days}}d — {{over}}d over the {{target}}d target. {{open}} open POs in progress.", { days: cycleDays.toFixed(1), over: (cycleDays - TARGET_CYCLE).toFixed(1), target: TARGET_CYCLE, open: openPOs });

        const confidence = openPOs > 50 ? "high" : openPOs > 20 ? "medium" : "low";

        return {
          question: i18n.t("procurement.widgets.spendControl.question", "Are we controlling procurement spend?"),
          insightSummary,
          accentColor: "var(--op-badge-purple)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: fmt(spendVal, "$"),
            unit: " this month",
            trend: savingsVal > 0 ? 8 : -5,
            targetLabel: `Savings: ${fmt(savingsVal, "$")}`,
            previousLabel: `${openPOs} open POs · ${cycleDays.toFixed(1)}d avg cycle`,
            status,
            statusLabel: cycleDays <= TARGET_CYCLE
              ? i18n.t("procurement.widgets.spendControl.statusGood", "Efficient")
              : cycleDays <= TARGET_CYCLE * 2
                ? i18n.t("procurement.widgets.spendControl.statusWarning", "Slowing")
                : i18n.t("procurement.widgets.spendControl.statusCritical", "Bottleneck detected"),
          },
          secondary: {
            label: "PO cycle time",
            value: `${cycleDays.toFixed(1)} days`,
            status: cycleDays <= TARGET_CYCLE ? "good" : cycleDays <= TARGET_CYCLE * 2 ? "warning" : "critical",
          },
          driversLabel: i18n.t("procurement.widgets.spendControl.driversLabel", "Spend control factors"),
          drivers: [
            {
              label: "Monthly spend",
              impact: spendVal > 0 ? 5 : -5,
              detail: fmt(spendVal, "$"),
            },
            {
              label: "Savings achieved",
              impact: savingsVal > 0 ? 12 : -8,
              detail: fmt(savingsVal, "$"),
            },
            {
              label: "PO cycle time",
              impact: cycleDays <= TARGET_CYCLE ? 10 : -15,
              detail: `${cycleDays.toFixed(1)}d (target: ${TARGET_CYCLE}d)`,
            },
          ],
          actions: [
            { label: i18n.t("procurement.widgets.spendControl.actionPOs", "Purchase orders"), href: "/procurement/purchase-orders", variant: "primary" as const },
            { label: i18n.t("procurement.widgets.spendControl.actionAnalytics", "Spend analytics"), href: "/procurement", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("procurement.widgets.spendControl.question", "Are we controlling procurement spend?"),
          insightSummary: i18n.t("procurement.widgets.spendControl.unableToLoad", "Unable to load spend data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("procurement.widgets.spendControl.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 2. "Are our suppliers reliable?" ──────────────────────────────────────
  {
    widgetId: "procurement-supplier-risk",
    module: "procurement",
    title: "Supplier Reliability",
    type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [onTime, topSuppliers, vendorCount] = await Promise.allSettled([
          api.get("/api/procurement/stats/supplier-on-time", { params: { tenantId } }),
          api.get("/api/procurement/stats/top-suppliers",    { params: { tenantId, limit: 5 } }),
          api.get("/api/vendors",                            { params: { tenantId, limit: 200 } }),
        ]);

        const ot = onTime.status       === "fulfilled" ? onTime.value.data       : {};
        const ts = topSuppliers.status === "fulfilled" ? topSuppliers.value.data : {};
        const vc = vendorCount.status  === "fulfilled" ? vendorCount.value.data  : [];

        const onTimeRate = Number(ot?.rate ?? 0);
        const tsItems: JsonRow[] = Array.isArray(ts) ? ts as JsonRow[] : (ts as Record<string, unknown>)?.suppliers as JsonRow[] ?? [];
        const vcData: JsonRow[] = Array.isArray(vc) ? vc as JsonRow[] : (vc as Record<string, unknown>)?.vendors as JsonRow[] ?? [];
        const activeVendors = vcData.filter(v => v.isActive !== false).length;
        const TARGET_OT = 85;

        const status = onTimeRate >= TARGET_OT ? "good" : onTimeRate >= TARGET_OT * 0.8 ? "warning" : "critical";

        const insightSummary = onTimeRate >= TARGET_OT
          ? i18n.t("procurement.widgets.supplierRisk.summaryGood", "Supplier on-time delivery is {{rate}}% — above the {{target}}% target across {{vendors}} active vendors.", { rate: onTimeRate.toFixed(1), target: TARGET_OT, vendors: activeVendors })
          : i18n.t("procurement.widgets.supplierRisk.summaryWarning", "On-time delivery is {{rate}}%, {{gap}}% below target. {{vendors}} active vendors — review underperformers.", { rate: onTimeRate.toFixed(1), gap: (TARGET_OT - onTimeRate).toFixed(1), vendors: activeVendors });

        const confidence = activeVendors > 50 ? "high" : activeVendors > 20 ? "medium" : "low";

        return {
          question: i18n.t("procurement.widgets.supplierRisk.question", "Are our suppliers reliable?"),
          insightSummary,
          accentColor: "var(--op-success)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: `${onTimeRate.toFixed(1)}%`,
            unit: " on-time delivery",
            trend: parseFloat((onTimeRate - 80).toFixed(1)),
            targetLabel: `Target: ${TARGET_OT}%`,
            previousLabel: `${activeVendors} active vendors`,
            status,
            statusLabel: onTimeRate >= TARGET_OT
              ? i18n.t("procurement.widgets.supplierRisk.statusGood", "Reliable suppliers")
              : onTimeRate >= TARGET_OT * 0.8
                ? i18n.t("procurement.widgets.supplierRisk.statusWarning", "Some delays")
                : i18n.t("procurement.widgets.supplierRisk.statusCritical", "Supplier risk"),
          },
          secondary: {
            label: "Active vendors",
            value: String(activeVendors),
            status: activeVendors > 5 ? "good" : "warning",
          },
          driversLabel: i18n.t("procurement.widgets.supplierRisk.driversLabel", "Top suppliers by spend"),
          drivers: tsItems.slice(0, 3).map(s => ({
            label: String(s.name ?? s.vendorName ?? "Supplier"),
            impact: 5,
            detail: fmt(Number(s.totalSpend ?? s.spend ?? 0), "$"),
          })),
          itemsLabel: i18n.t("procurement.widgets.supplierRisk.itemsLabel", "Top suppliers"),
          itemsLimit: 3,
          items: tsItems.slice(0, 5).map(s => ({
            id: String(s.id ?? ""),
            title: String(s.name ?? s.vendorName ?? "Supplier"),
            subtitle: fmt(Number(s.totalSpend ?? s.spend ?? 0), "$"),
            reason: Number(s.onTimeRate ?? 100) < TARGET_OT
              ? i18n.t("procurement.widgets.supplierRisk.reasonBelowTarget", "On-time rate {{rate}}% — below target", { rate: Number(s.onTimeRate ?? 100).toFixed(0) })
              : i18n.t("procurement.widgets.supplierRisk.reasonReliable", "Reliable supplier"),
            badge: String(s.status ?? "active"),
            badgeStatus: "good" as const,
            href: `/vendors/${String(s.id ?? "")}`,
          })),
          actions: [
            { label: i18n.t("procurement.widgets.supplierRisk.actionEvaluations", "Vendor evaluations"), href: "/vendors/evaluations", variant: "primary" as const },
            { label: i18n.t("procurement.widgets.supplierRisk.actionVendors", "All vendors"), href: "/vendors", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("procurement.widgets.supplierRisk.question", "Are our suppliers reliable?"),
          insightSummary: i18n.t("procurement.widgets.supplierRisk.unableToLoad", "Unable to load supplier data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("procurement.widgets.supplierRisk.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 3. "What's blocking procurement flow?" ────────────────────────────────
  {
    widgetId: "procurement-approval-queue",
    module: "procurement",
    title: "Procurement Queue",
    type: "insight",
    defaultPosition: { col: 0, row: 7, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [pending, overdue, stats] = await Promise.allSettled([
          api.get("/api/procurement/orders/pending-approval", { params: { tenantId, limit: 5 } }),
          api.get("/api/procurement/orders/overdue",          { params: { tenantId, limit: 5 } }),
          api.get("/api/procurement/stats",                   { params: { tenantId } }),
        ]);

        const pe = pending.status === "fulfilled" ? pending.value.data : [];
        const ov = overdue.status === "fulfilled" ? overdue.value.data : [];
        const st = stats.status   === "fulfilled" ? stats.value.data   : {};

        const peItems: JsonRow[] = Array.isArray(pe) ? pe as JsonRow[] : (pe as Record<string, unknown>)?.orders as JsonRow[] ?? [];
        const ovItems: JsonRow[] = Array.isArray(ov) ? ov as JsonRow[] : (ov as Record<string, unknown>)?.orders as JsonRow[] ?? [];
        const openPOs = Number(st?.active ?? st?.open ?? 0);

        const totalBlocked = peItems.length + ovItems.length;
        const status = totalBlocked === 0 ? "good" : totalBlocked <= 5 ? "warning" : "critical";

        const insightSummary = totalBlocked === 0
          ? i18n.t("procurement.widgets.approvalQueue.summaryGood", "Procurement flow is clear — no blocked POs. {{open}} POs in progress.", { open: openPOs })
          : i18n.t("procurement.widgets.approvalQueue.summaryWarning", "{{total}} items are blocking procurement: {{pending}} pending approval and {{overdue}} overdue. {{open}} total open POs.", { total: totalBlocked, pending: peItems.length, overdue: ovItems.length, open: openPOs });

        const confidence = openPOs > 50 ? "high" : openPOs > 20 ? "medium" : "low";

        return {
          question: i18n.t("procurement.widgets.approvalQueue.question", "What's blocking procurement flow?"),
          insightSummary,
          accentColor: "var(--op-warning)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: String(totalBlocked),
            unit: " items blocked",
            trend: totalBlocked > 0 ? -totalBlocked * 8 : 5,
            targetLabel: `${peItems.length} pending approval · ${ovItems.length} overdue`,
            status,
            statusLabel: totalBlocked === 0
              ? i18n.t("procurement.widgets.approvalQueue.statusGood", "Flow clear")
              : totalBlocked <= 5
                ? i18n.t("procurement.widgets.approvalQueue.statusWarning", "Minor blockage")
                : i18n.t("procurement.widgets.approvalQueue.statusCritical", "Procurement blocked"),
          },
          secondary: {
            label: "Total open POs",
            value: String(openPOs),
          },
          driversLabel: i18n.t("procurement.widgets.approvalQueue.driversLabel", "Blockage breakdown"),
          drivers: [
            {
              label: "Pending approval",
              impact: -peItems.length * 10,
              detail: `${peItems.length} POs waiting`,
            },
            {
              label: "Overdue POs",
              impact: -ovItems.length * 15,
              detail: `${ovItems.length} past due date`,
            },
            {
              label: "Total open POs",
              impact: openPOs <= 20 ? 5 : -8,
              detail: `${openPOs} in progress`,
            },
          ],
          itemsLabel: i18n.t("procurement.widgets.approvalQueue.itemsLabel", "Pending approval — unblock now"),
          itemsLimit: 3,
          items: [...peItems, ...ovItems].slice(0, 5).map(o => ({
            id: String(o.id ?? ""),
            title: String(o.poNumber ?? o.orderNumber ?? `PO-${String(o.id ?? "").slice(0, 6)}`),
            subtitle: String(o.vendorName ?? o.vendor ?? "—"),
            reason: peItems.includes(o)
              ? i18n.t("procurement.widgets.approvalQueue.reasonPending", "Awaiting approval — {{when}}", { when: o.submittedAt ? `submitted ${Math.floor((Date.now() - new Date(String(o.submittedAt)).getTime()) / 86400000)}d ago` : "pending" })
              : i18n.t("procurement.widgets.approvalQueue.reasonOverdue", "Overdue — {{when}}", { when: o.dueDate ? `due ${new Date(String(o.dueDate)).toLocaleDateString()}` : "past due date" }),
            badge: peItems.includes(o)
              ? i18n.t("procurement.widgets.approvalQueue.badgePending", "Pending")
              : i18n.t("procurement.widgets.approvalQueue.badgeOverdue", "Overdue"),
            badgeStatus: peItems.includes(o) ? "warning" as const : "critical" as const,
            href: "/procurement/purchase-orders",
            action: {
              label: peItems.includes(o)
                ? i18n.t("procurement.widgets.approvalQueue.actionApprove", "Approve")
                : i18n.t("procurement.widgets.approvalQueue.actionResolve", "Resolve"),
              href: "/procurement/purchase-orders",
              variant: peItems.includes(o) ? "primary" as const : "danger" as const,
            },
          })),
          actions: [
            {
              label: peItems.length > 0
                ? i18n.t("procurement.widgets.approvalQueue.actionApprovePending", "Approve {{count}} pending POs", { count: peItems.length })
                : i18n.t("procurement.widgets.approvalQueue.actionRequests", "Purchase requests"),
              href: "/procurement/purchase-requests",
              variant: "primary" as const,
            },
            { label: i18n.t("procurement.widgets.approvalQueue.actionAllPOs", "All POs"), href: "/procurement/purchase-orders", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("procurement.widgets.approvalQueue.question", "What's blocking procurement flow?"),
          insightSummary: i18n.t("procurement.widgets.approvalQueue.unableToLoad", "Unable to load procurement data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("procurement.widgets.approvalQueue.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);
