/**
 * Vendors widgets — decision engine approach.
 *
 *  1. vendors-performance-health → "Are our vendors performing to standard?"
 *  2. vendors-contract-risk      → "Are any vendor contracts at risk?"
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";


const ROLES = ["admin", "procurement_manager"] as const;
const PERMS = ["vendors:read"] as const;

const fmt = (n: number, prefix = "") =>
  `${prefix}${n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : n.toLocaleString()}`;
type JsonRow = Record<string, unknown>;

registerModuleWidgets("vendors", [

  {
    widgetId: "vendors-performance-health",
    module: "vendors",
    title: "Vendor Performance",
    type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [vendors, perf] = await Promise.allSettled([
          api.get("/api/vendors", { params: { tenantId, limit: 200 } }),
          api.get("/api/vendors/performance", { params: { tenantId } }),
        ]);
        const vd = vendors.status === "fulfilled" ? vendors.value.data : [];
        const pf = perf.status   === "fulfilled" ? perf.value.data   : [];

        const vdList: JsonRow[] = Array.isArray(vd) ? vd as JsonRow[] : (vd as Record<string, unknown>)?.vendors as JsonRow[] ?? [];
        const pfList: JsonRow[] = Array.isArray(pf) ? pf as JsonRow[] : (pf as Record<string, unknown>)?.vendors as JsonRow[] ?? [];

        const active = vdList.filter(v => v.isActive !== false).length;
        const avgScore = pfList.length > 0
          ? pfList.reduce((s, v) => s + Number(v.score ?? v.performanceScore ?? 0), 0) / pfList.length
          : 0;
        const lowPerf = pfList.filter(v => Number(v.score ?? v.performanceScore ?? 100) < 60);
        const TARGET = 75;

        const status = avgScore >= TARGET ? "good" : avgScore >= TARGET * 0.8 ? "warning" : "critical";

        const insightSummary = avgScore >= TARGET
          ? i18n.t("vendors.widgets.performanceHealth.summaryGood", "Avg vendor performance score is {{score}}/100 — above the {{target}} target across {{active}} active vendors.", { score: avgScore.toFixed(1), target: TARGET, active })
          : i18n.t("vendors.widgets.performanceHealth.summaryWarning", "Avg vendor score is {{score}}/100, below the {{target}} target. {{low}} vendors scoring under 60 need review.", { score: avgScore.toFixed(1), target: TARGET, low: lowPerf.length });

        const confidence = pfList.length > 50 ? "high" : pfList.length > 20 ? "medium" : "low";

        return {
          question: i18n.t("vendors.widgets.performanceHealth.question", "Are our vendors performing to standard?"),
          insightSummary,
          accentColor: "var(--op-success)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: avgScore > 0 ? `${avgScore.toFixed(1)}/100` : String(active),
            unit: avgScore > 0 ? "" : " active vendors",
            trend: avgScore >= TARGET ? 5 : -8,
            targetLabel: `Target: ${TARGET}+`,
            previousLabel: `${active} active vendors`,
            status,
            statusLabel: avgScore >= TARGET
              ? i18n.t("vendors.widgets.performanceHealth.statusGood", "Good performance")
              : avgScore >= TARGET * 0.8
                ? i18n.t("vendors.widgets.performanceHealth.statusWarning", "Below standard")
                : i18n.t("vendors.widgets.performanceHealth.statusCritical", "Poor performance"),
          },
          secondary: { label: "Underperforming vendors", value: `${lowPerf.length} vendors`, status: lowPerf.length > 0 ? "warning" : "good" },
          driversLabel: i18n.t("vendors.widgets.performanceHealth.driversLabel", "Performance factors"),
          drivers: [
            {
              label: "Avg performance score",
              impact: avgScore >= TARGET ? 8 : -12,
              detail: `${avgScore.toFixed(1)}/100`,
            },
            {
              label: "Active vendors",
              impact: active > 5 ? 5 : -5,
              detail: `${fmt(active)} vendors`,
            },
            {
              label: "Low performers",
              impact: -lowPerf.length * 10,
              detail: `${fmt(lowPerf.length)} below 60`,
            },
          ],
          itemsLabel: i18n.t("vendors.widgets.performanceHealth.itemsLabel", "Vendors needing review"),
          itemsLimit: 3,
          items: lowPerf.slice(0, 5).map(v => ({
            id: String(v.id ?? ""),
            title: String(v.name ?? v.companyName ?? "Vendor"),
            subtitle: `Score: ${Number(v.score ?? v.performanceScore ?? 0).toFixed(0)}/100`,
            reason: i18n.t("vendors.widgets.performanceHealth.reasonLowScore", "Score {{score}} — below 60 threshold", { score: Number(v.score ?? v.performanceScore ?? 0).toFixed(0) }),
            badge: i18n.t("vendors.widgets.performanceHealth.badgeLowScore", "Low score"),
            badgeStatus: "warning" as const,
            href: `/vendors/${String(v.id ?? "")}`,
            action: { label: i18n.t("vendors.widgets.performanceHealth.actionEvaluate", "Evaluate"), href: `/vendors/${String(v.id ?? "")}/evaluation`, variant: "secondary" as const },
          })),
          actions: [
            {
              label: lowPerf.length > 0
                ? i18n.t("vendors.widgets.performanceHealth.actionEvaluateUnderperforming", "Evaluate {{count}} underperforming vendors", { count: lowPerf.length })
                : i18n.t("vendors.widgets.performanceHealth.actionEvaluations", "Vendor evaluations"),
              href: "/vendors/evaluations",
              variant: "primary" as const,
            },
            { label: i18n.t("vendors.widgets.performanceHealth.actionAllVendors", "All vendors"), href: "/vendors", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("vendors.widgets.performanceHealth.question", "Are our vendors performing to standard?"),
          insightSummary: i18n.t("vendors.widgets.performanceHealth.unableToLoad", "Unable to load vendor data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("vendors.widgets.performanceHealth.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  {
    widgetId: "vendors-contract-risk",
    module: "vendors",
    title: "Contract Risk",
    type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 7 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [expiring, vendors] = await Promise.allSettled([
          api.get("/api/vendors/contracts/expiring-soon", { params: { tenantId, limit: 5 } }),
          api.get("/api/vendors", { params: { tenantId, limit: 200 } }),
        ]);
        const ex = expiring.status === "fulfilled" ? expiring.value.data : [];
        const vd = vendors.status  === "fulfilled" ? vendors.value.data  : [];

        const exItems: JsonRow[] = Array.isArray(ex) ? ex as JsonRow[] : (ex as Record<string, unknown>)?.contracts as JsonRow[] ?? [];
        const vdList: JsonRow[] = Array.isArray(vd) ? vd as JsonRow[] : (vd as Record<string, unknown>)?.vendors as JsonRow[] ?? [];
        const active = vdList.filter(v => v.isActive !== false).length;

        const status = exItems.length === 0 ? "good" : exItems.length <= 3 ? "warning" : "critical";

        const insightSummary = exItems.length === 0
          ? i18n.t("vendors.widgets.contractRisk.summaryGood", "All vendor contracts are current — no renewals needed across {{active}} active vendors.", { active })
          : i18n.t("vendors.widgets.contractRisk.summaryWarning", "{{count}} vendor contract{{plural}} expiring soon — renew to avoid service disruption.", { count: exItems.length, plural: exItems.length > 1 ? "s" : "" });

        const confidence = active > 50 ? "high" : active > 20 ? "medium" : "low";

        return {
          question: i18n.t("vendors.widgets.contractRisk.question", "Are any vendor contracts at risk?"),
          insightSummary,
          accentColor: "var(--op-warning)",
          confidence,
          dataFreshness: "Updated now",
          metric: {
            value: String(exItems.length),
            unit: " expiring soon",
            trend: exItems.length > 0 ? -exItems.length * 8 : 5,
            targetLabel: `${active} active vendors`,
            status,
            statusLabel: exItems.length === 0
              ? i18n.t("vendors.widgets.contractRisk.statusGood", "All contracts current")
              : exItems.length <= 3
                ? i18n.t("vendors.widgets.contractRisk.statusWarning", "Review needed")
                : i18n.t("vendors.widgets.contractRisk.statusCritical", "Contracts at risk"),
          },
          driversLabel: i18n.t("vendors.widgets.contractRisk.driversLabel", "Contract risk factors"),
          drivers: [
            {
              label: "Expiring this month",
              impact: -exItems.length * 10,
              detail: `${exItems.length} contracts`,
            },
            {
              label: "Active vendor base",
              impact: active > 5 ? 5 : -5,
              detail: `${active} vendors`,
            },
            {
              label: "Renewal pipeline",
              impact: exItems.length > 3 ? -15 : 8,
              detail: "vs last quarter",
            },
          ],
          itemsLabel: i18n.t("vendors.widgets.contractRisk.itemsLabel", "Contracts expiring — renew now"),
          itemsLimit: 3,
          items: exItems.slice(0, 5).map(c => ({
            id: String(c.id ?? ""),
            title: String(c.vendorName ?? c.vendor ?? "Vendor"),
            subtitle: c.expiryDate ? new Date(String(c.expiryDate)).toLocaleDateString() : "—",
            reason: c.expiryDate
              ? i18n.t("vendors.widgets.contractRisk.reasonExpiring", "Expires in {{days}}d — renew now", { days: Math.max(0, Math.floor((new Date(String(c.expiryDate)).getTime() - Date.now()) / 86400000)) })
              : i18n.t("vendors.widgets.contractRisk.reasonExpiringSoon", "Expiring soon — action required"),
            badge: i18n.t("vendors.widgets.contractRisk.badgeExpiring", "Expiring"),
            badgeStatus: "warning" as const,
            href: `/vendors/contracts/${String(c.id ?? "")}`,
            action: { label: i18n.t("vendors.widgets.contractRisk.actionRenew", "Renew"), href: `/vendors/contracts/${String(c.id ?? "")}`, variant: "primary" as const },
          })),
          actions: [
            {
              label: exItems.length > 0
                ? i18n.t("vendors.widgets.contractRisk.actionRenewExpiring", "Renew {{count}} expiring contracts", { count: exItems.length })
                : i18n.t("vendors.widgets.contractRisk.actionAllContracts", "All contracts"),
              href: "/vendors",
              variant: exItems.length > 0 ? "primary" as const : "secondary" as const,
            },
          ],
        };
      } catch {
        return {
          question: i18n.t("vendors.widgets.contractRisk.question", "Are any vendor contracts at risk?"),
          insightSummary: i18n.t("vendors.widgets.contractRisk.unableToLoad", "Unable to load contract data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("vendors.widgets.contractRisk.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);
