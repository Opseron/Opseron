/**
 * MRP widgets — decision engine approach.
 *
 *  1. mrp-production-efficiency → "Are we producing efficiently?"
 *  2. mrp-supply-chain-risk     → "Are we at risk of running out of materials?"
 *  3. mrp-capacity-utilization  → "Are we using our production capacity optimally?"
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";

const ROLES = ["admin", "mrp_manager"] as const;
const PERMS = ["mrp:read"] as const;
type JsonRow = Record<string, unknown>;

registerModuleWidgets("mrp", [

  // ── 1. "Are we producing efficiently?" ────────────────────────────────────
  {
    widgetId: "mrp-production-efficiency",
    module: "mrp",
    title: "Production Efficiency",
    type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [eff, wip, onTime, workOrders] = await Promise.allSettled([
          api.get("/api/mrp/stats/efficiency",          { params: { tenantId } }),
          api.get("/api/mrp/stats/wip",                 { params: { tenantId } }),
          api.get("/api/mrp/stats/on-time-delivery",    { params: { tenantId } }),
          api.get("/api/mrp/work-orders",               { params: { tenantId, limit: 5 } }),
        ]);

        const ef = eff.status        === "fulfilled" ? eff.value.data        : {};
        const wi = wip.status        === "fulfilled" ? wip.value.data        : {};
        const ot = onTime.status     === "fulfilled" ? onTime.value.data     : {};
        const wo = workOrders.status === "fulfilled" ? workOrders.value.data : [];

        const effRate = Number(ef?.rate ?? ef?.efficiency ?? 0);
        const wipUnits = Number(wi?.units ?? wi?.count ?? 0);
        const onTimeRate = Number(ot?.rate ?? 0);
        const woItems: JsonRow[] = Array.isArray(wo) ? wo as JsonRow[] : (wo as Record<string, unknown>)?.items as JsonRow[] ?? [];
        const TARGET_EFF = 80;

        const status = effRate >= TARGET_EFF && onTimeRate >= 85 ? "good"
          : effRate >= TARGET_EFF * 0.8 ? "warning" : "critical";

        const insightSummary = effRate >= TARGET_EFF && onTimeRate >= 85
          ? i18n.t("mrp.widgets.productionEfficiency.summaryGood", "Production efficiency is {{eff}}% with {{onTime}}% on-time delivery — both above target.", { eff: effRate.toFixed(1), onTime: onTimeRate.toFixed(1) })
          : effRate >= TARGET_EFF * 0.8
            ? i18n.t("mrp.widgets.productionEfficiency.summaryWarning", "Efficiency at {{eff}}% is below the {{target}}% target. On-time delivery at {{onTime}}% needs improvement.", { eff: effRate.toFixed(1), target: TARGET_EFF, onTime: onTimeRate.toFixed(1) })
            : i18n.t("mrp.widgets.productionEfficiency.summaryCritical", "Production efficiency is {{eff}}% — {{gap}}% below target. {{wip}} units in WIP.", { eff: effRate.toFixed(1), gap: (TARGET_EFF - effRate).toFixed(1), wip: wipUnits });

        const confidence = woItems.length > 50 ? "high" : woItems.length > 20 ? "medium" : "low";

        return {
          question: i18n.t("mrp.widgets.productionEfficiency.question", "Are we producing efficiently?"),
          insightSummary,
          accentColor: "var(--op-accent)",
          confidence,
          dataFreshness: i18n.t("mrp.updatedNow", "Updated now"),
          metric: {
            value: `${effRate.toFixed(1)}%`,
            unit: " efficiency",
            trend: parseFloat((effRate - 75).toFixed(1)),
            targetLabel: `Target: ${TARGET_EFF}%`,
            previousLabel: `On-time delivery: ${onTimeRate.toFixed(1)}%`,
            status,
            statusLabel: effRate >= TARGET_EFF
              ? i18n.t("mrp.widgets.productionEfficiency.statusGood", "Efficient")
              : effRate >= TARGET_EFF * 0.8
                ? i18n.t("mrp.widgets.productionEfficiency.statusWarning", "Below target")
                : i18n.t("mrp.widgets.productionEfficiency.statusCritical", "Production issues"),
          },
          secondary: {
            label: "WIP units in production",
            value: String(wipUnits),
            status: wipUnits > 100 ? "warning" : "neutral",
          },
          driversLabel: i18n.t("mrp.widgets.productionEfficiency.driversLabel", "Production factors"),
          drivers: [
            {
              label: "Production efficiency",
              impact: parseFloat((effRate - 75).toFixed(1)),
              detail: `${effRate.toFixed(1)}%`,
            },
            {
              label: "On-time delivery",
              impact: onTimeRate >= 85 ? 8 : -12,
              detail: `${onTimeRate.toFixed(1)}%`,
            },
            {
              label: "WIP volume",
              impact: wipUnits > 100 ? -8 : 5,
              detail: `${wipUnits} units`,
            },
          ],
          itemsLabel: i18n.t("mrp.widgets.productionEfficiency.itemsLabel", "Active work orders"),
          itemsLimit: 3,
          items: woItems.slice(0, 5).map(w => ({
            id: String(w.id ?? ""),
            title: String(w.orderNumber ?? w.woNumber ?? `WO-${String(w.id ?? "").slice(0, 6)}`),
            subtitle: String(w.productName ?? w.product ?? "—"),
            reason: w.status === "overdue"
              ? i18n.t("mrp.widgets.productionEfficiency.reasonOverdue", "Overdue — production delayed")
              : w.status === "in_progress"
                ? i18n.t("mrp.widgets.productionEfficiency.reasonInProgress", "In progress — on schedule")
                : i18n.t("mrp.widgets.productionEfficiency.reasonStatus", "Status: {{status}}", { status: w.status ?? "planned" }),
            badge: String(w.status ?? "planned"),
            badgeStatus: w.status === "in_progress" ? "good" as const : w.status === "planned" ? "neutral" as const : "warning" as const,
            href: `/mrp/work-orders/${String(w.id ?? "")}`,
          })),
          actions: [
            { label: i18n.t("mrp.widgets.productionEfficiency.actionBoard", "Work order board"), href: "/mrp/work-order-board", variant: "primary" as const },
            { label: i18n.t("mrp.widgets.productionEfficiency.actionCapacity", "Capacity planning"), href: "/mrp/capacity-planning", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("mrp.widgets.productionEfficiency.question", "Are we producing efficiently?"),
          insightSummary: i18n.t("mrp.widgets.productionEfficiency.unableToLoad", "Unable to load production data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("mrp.widgets.productionEfficiency.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 2. "Are we at risk of running out of materials?" ──────────────────────
  {
    widgetId: "mrp-supply-chain-risk",
    module: "mrp",
    title: "Supply Chain Risk",
    type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [shortages, alerts, invTurns] = await Promise.allSettled([
          api.get("/api/mrp/stats/materials/shortages",  { params: { tenantId, limit: 5 } }),
          api.get("/api/mrp/stats/alerts/supply-chain",  { params: { tenantId, limit: 5 } }),
          api.get("/api/mrp/stats/inventory-turns",      { params: { tenantId } }),
        ]);

        const sh = shortages.status === "fulfilled" ? shortages.value.data : {};
        const al = alerts.status    === "fulfilled" ? alerts.value.data    : {};
        const it = invTurns.status  === "fulfilled" ? invTurns.value.data  : {};

        const shItems: JsonRow[] = Array.isArray(sh) ? sh as JsonRow[] : (sh as Record<string, unknown>)?.items as JsonRow[] ?? [];
        const alItems: JsonRow[] = Array.isArray(al) ? al as JsonRow[] : (al as Record<string, unknown>)?.alerts as JsonRow[] ?? [];
        const turns = Number(it?.turns ?? 0);
        const criticalShortages = shItems.filter(i => i.status === "Critical").length;

        const status = shItems.length === 0 ? "good" : criticalShortages > 0 ? "critical" : "warning";

        const insightSummary = shItems.length === 0
          ? i18n.t("mrp.widgets.supplyChainRisk.summaryGood", "No material shortages — supply chain is healthy with {{turns}}x inventory turns.", { turns: turns.toFixed(1) })
          : criticalShortages > 0
            ? i18n.t("mrp.widgets.supplyChainRisk.summaryCritical", "{{critical}} critical shortages detected — production is at risk. {{total}} total SKUs below reorder point.", { critical: criticalShortages, total: shItems.length })
            : i18n.t("mrp.widgets.supplyChainRisk.summaryWarning", "{{total}} materials below reorder point with {{alerts}} active supply chain alerts. Order now to prevent stoppage.", { total: shItems.length, alerts: alItems.length });

        const confidence = shItems.length > 20 ? "high" : shItems.length > 5 ? "medium" : "low";

        return {
          question: i18n.t("mrp.widgets.supplyChainRisk.question", "Are we at risk of running out of materials?"),
          insightSummary,
          accentColor: "var(--op-danger)",
          confidence,
          dataFreshness: i18n.t("mrp.updatedNow", "Updated now"),
          metric: {
            value: String(shItems.length),
            unit: " material shortages",
            trend: shItems.length > 0 ? -shItems.length * 10 : 5,
            targetLabel: `${criticalShortages} critical · ${alItems.length} alerts`,
            previousLabel: `Inventory turns: ${turns.toFixed(1)}x`,
            status,
            statusLabel: shItems.length === 0
              ? i18n.t("mrp.widgets.supplyChainRisk.statusGood", "No shortages")
              : criticalShortages > 0
                ? i18n.t("mrp.widgets.supplyChainRisk.statusCritical", "Critical shortages")
                : i18n.t("mrp.widgets.supplyChainRisk.statusWarning", "Low stock warnings"),
          },
          secondary: {
            label: "Inventory turns",
            value: `${turns.toFixed(1)}x`,
            status: turns >= 6 ? "good" : turns >= 3 ? "warning" : "critical",
          },
          driversLabel: i18n.t("mrp.widgets.supplyChainRisk.driversLabel", "Supply chain risk factors"),
          drivers: [
            {
              label: "Critical shortages",
              impact: -criticalShortages * 20,
              detail: `${criticalShortages} SKUs at zero`,
            },
            {
              label: "Low stock warnings",
              impact: -(shItems.length - criticalShortages) * 10,
              detail: `${shItems.length - criticalShortages} SKUs below reorder`,
            },
            {
              label: "Supply chain alerts",
              impact: -alItems.length * 5,
              detail: `${alItems.length} active alerts`,
            },
          ],
          itemsLabel: i18n.t("mrp.widgets.supplyChainRisk.itemsLabel", "Critical shortages — order now"),
          itemsLimit: 3,
          items: shItems.slice(0, 5).map(m => ({
            id: String(m.id ?? ""),
            title: String(m.materialName ?? m.name ?? `MAT-${String(m.id ?? "").slice(0, 6)}`),
            subtitle: `Qty: ${m.quantity ?? 0} · Reorder at: ${m.reorderPoint ?? 0}`,
            reason: m.status === "Critical"
              ? i18n.t("mrp.widgets.supplyChainRisk.reasonCritical", "Stock at zero — production stopped")
              : i18n.t("mrp.widgets.supplyChainRisk.reasonLow", "Below reorder point of {{point}}", { point: m.reorderPoint ?? 0 }),
            badge: String(m.status ?? "Low"),
            badgeStatus: m.status === "Critical" ? "critical" as const : "warning" as const,
            href: `/mrp/materials/${String(m.id ?? "")}`,
            action: { label: i18n.t("mrp.widgets.supplyChainRisk.actionOrder", "Order"), href: `/procurement/purchase-requests/new`, variant: "danger" as const },
          })),
          actions: [
            {
              label: shItems.length > 0
                ? i18n.t("mrp.widgets.supplyChainRisk.actionOrderShort", "Order {{count}} short materials", { count: shItems.length })
                : i18n.t("mrp.widgets.supplyChainRisk.actionMrpRun", "MRP run"),
              href: "/mrp",
              variant: "primary" as const,
            },
            { label: i18n.t("mrp.widgets.supplyChainRisk.actionPurchaseRequest", "Create purchase request"), href: "/procurement/purchase-requests/new", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("mrp.widgets.supplyChainRisk.question", "Are we at risk of running out of materials?"),
          insightSummary: i18n.t("mrp.widgets.supplyChainRisk.unableToLoad", "Unable to load supply chain data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("mrp.widgets.supplyChainRisk.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── 3. "Are we using our production capacity optimally?" ──────────────────
  {
    widgetId: "mrp-capacity-utilization",
    module: "mrp",
    title: "Capacity Utilization",
    type: "insight",
    defaultPosition: { col: 0, row: 7, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [capacity, schedule, forecast] = await Promise.allSettled([
          api.get("/api/mrp/stats/capacity/utilization", { params: { tenantId } }),
          api.get("/api/mrp/stats/production-schedule",  { params: { tenantId } }),
          api.get("/api/mrp/stats/demand-forecast",      { params: { tenantId } }),
        ]);

        const ca = capacity.status === "fulfilled" ? capacity.value.data : {};
        const sc = schedule.status === "fulfilled" ? schedule.value.data : {};
        const fc = forecast.status === "fulfilled" ? forecast.value.data : {};

        const capRate = Number(ca?.utilizationRate ?? ca?.rate ?? 0);
        const lines: Array<{ name: string; inProgress: number; planned: number; overdue: number }> = sc?.lines ?? [];
        const months: Array<{ month: string; forecast: number; actual: number }> = fc?.months ?? fc?.points ?? [];
        const TARGET_CAP = 75;
        const totalOverdue = lines.reduce((s, l) => s + l.overdue, 0);

        const status = capRate >= TARGET_CAP && capRate <= 90 ? "good"
          : capRate > 90 ? "warning"
          : capRate < 50 ? "warning" : "neutral";

        const insightSummary = capRate > 90
          ? i18n.t("mrp.widgets.capacityUtilization.summaryOverloaded", "Capacity is {{cap}}% — overloaded. {{overdue}} overdue work orders are creating a backlog.", { cap: capRate.toFixed(1), overdue: totalOverdue })
          : capRate >= TARGET_CAP
            ? i18n.t("mrp.widgets.capacityUtilization.summaryGood", "Capacity utilization is {{cap}}% — optimal range. {{lines}} production lines tracked.", { cap: capRate.toFixed(1), lines: lines.length })
            : i18n.t("mrp.widgets.capacityUtilization.summaryLow", "Capacity is underutilized at {{cap}}% — {{gap}}% below the {{target}}% target.", { cap: capRate.toFixed(1), gap: (TARGET_CAP - capRate).toFixed(1), target: TARGET_CAP });

        const confidence = lines.length > 20 ? "high" : lines.length > 5 ? "medium" : "low";

        return {
          question: i18n.t("mrp.widgets.capacityUtilization.question", "Are we using our production capacity optimally?"),
          insightSummary,
          accentColor: "var(--op-badge-purple)",
          confidence,
          dataFreshness: i18n.t("mrp.updatedNow", "Updated now"),
          metric: {
            value: `${capRate.toFixed(1)}%`,
            unit: " capacity used",
            trend: parseFloat((capRate - 70).toFixed(1)),
            targetLabel: `Target: ${TARGET_CAP}–90%`,
            status,
            statusLabel: capRate > 90
              ? i18n.t("mrp.widgets.capacityUtilization.statusOverloaded", "Overloaded")
              : capRate >= TARGET_CAP
                ? i18n.t("mrp.widgets.capacityUtilization.statusGood", "Optimal")
                : capRate >= 50
                  ? i18n.t("mrp.widgets.capacityUtilization.statusWarning", "Underutilized")
                  : i18n.t("mrp.widgets.capacityUtilization.statusCritical", "Very low utilization"),
          },
          secondary: {
            label: "Production lines tracked",
            value: `${lines.length} lines`,
          },
          driversLabel: i18n.t("mrp.widgets.capacityUtilization.driversLabel", "Capacity factors"),
          drivers: [
            {
              label: "Capacity utilization",
              impact: parseFloat((capRate - 70).toFixed(1)),
              detail: `${capRate.toFixed(1)}%`,
            },
            {
              label: "Overdue work orders",
              impact: -totalOverdue * 10,
              detail: `${totalOverdue} overdue`,
            },
            {
              label: "Demand vs actual",
              impact: months.length > 0 ? (months[months.length - 1]?.actual ?? 0) >= (months[months.length - 1]?.forecast ?? 0) ? 8 : -8 : 0,
              detail: "vs forecast",
            },
          ],
          trend: months.slice(-7).map(d => ({ label: d.month, value: d.actual })),
          actions: [
            { label: i18n.t("mrp.widgets.capacityUtilization.actionCapacity", "Capacity planning"), href: "/mrp/capacity-planning", variant: "primary" as const },
            { label: i18n.t("mrp.widgets.capacityUtilization.actionBoard", "Work order board"), href: "/mrp/work-order-board", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("mrp.widgets.capacityUtilization.question", "Are we using our production capacity optimally?"),
          insightSummary: i18n.t("mrp.widgets.capacityUtilization.unableToLoad", "Unable to load capacity data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("mrp.widgets.capacityUtilization.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);
