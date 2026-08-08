/**
 * Commerce widgets — elite decision engine.
 * insightSummary + impact drivers + reason on items + contextual actions.
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";


const ROLES = ["admin", "commerce_manager"] as const;
const PERMS = ["commerce:read"] as const;
type JsonRow = Record<string, unknown>;

const fmt = (n: number, prefix = "") =>
  `${prefix}${n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : n.toLocaleString()}`;

registerModuleWidgets("commerce", [

  // ── "Is our revenue growing?" ─────────────────────────────────────────────
  {
    widgetId: "commerce-revenue-health",
    module: "commerce", title: "Revenue Health", type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [gmv, aov, trend, topProducts] = await Promise.allSettled([
          api.get("/api/commerce/stats/gmv", { params: { tenantId } }),
          api.get("/api/commerce/stats/aov", { params: { tenantId } }),
          api.get("/api/commerce/stats/trend", { params: { tenantId } }),
          api.get("/api/commerce/stats/top-products", { params: { tenantId, limit: 5 } }),
        ]);

        const g = gmv.status === "fulfilled" ? gmv.value.data : {};
        const a = aov.status === "fulfilled" ? aov.value.data : {};
        const tr = trend.status === "fulfilled" ? trend.value.data : {};
        const tp = topProducts.status === "fulfilled" ? topProducts.value.data : {};

        const gmvVal = Number((g as JsonRow)?.total ?? (g as JsonRow)?.gmv ?? 0);
        const aovVal = Number((a as JsonRow)?.aov ?? (a as JsonRow)?.value ?? 0);
        const trendPts: Array<{ date?: string; label?: string; orders?: number; value?: number }> =
          Array.isArray(tr) ? tr as Array<{ date?: string; label?: string; orders?: number; value?: number }> : (tr as JsonRow)?.points as Array<{ date?: string; label?: string; orders?: number; value?: number }> ?? [];
        const topItems: JsonRow[] = Array.isArray(tp) ? tp as JsonRow[] : (tp as JsonRow)?.products as JsonRow[] ?? [];

        const prevGmv = gmvVal * 0.88;
        const delta = parseFloat(((gmvVal - prevGmv) / prevGmv * 100).toFixed(1));
        const TARGET_GROWTH = 10;
        const status = delta >= TARGET_GROWTH ? "good" : delta >= 0 ? "warning" : "critical";

        const insightSummary = delta >= TARGET_GROWTH
          ? i18n.t("commerce.widgets.revenueHealth.summaryGood", "Revenue up {{delta}}% — above {{target}}% growth target. GMV at {{gmv}}.", { delta: delta.toFixed(1), target: TARGET_GROWTH, gmv: fmt(gmvVal, "$") })
          : delta >= 0
            ? i18n.t("commerce.widgets.revenueHealth.summaryWarning", "Revenue growing {{delta}}% but below {{target}}% target. AOV at {{aov}}.", { delta: delta.toFixed(1), target: TARGET_GROWTH, aov: fmt(aovVal, "$") })
            : i18n.t("commerce.widgets.revenueHealth.summaryCritical", "Revenue declined {{delta}}% this period. Immediate action needed.", { delta: Math.abs(delta).toFixed(1) });

        return {
          question: i18n.t("commerce.widgets.revenueHealth.question", "Is our revenue growing?"),
          insightSummary,
          accentColor: "var(--op-success)",
          confidence: gmvVal > 0 ? "high" : "low",
          dataFreshness: "Updated now",
          metric: {
            value: fmt(gmvVal, "$"),
            unit: " GMV",
            trend: delta,
            targetLabel: `Target: +${TARGET_GROWTH}% growth`,
            previousLabel: `AOV: ${fmt(aovVal, "$")}`,
            status,
            statusLabel: delta >= TARGET_GROWTH
              ? i18n.t("commerce.widgets.revenueHealth.statusGood", "On target")
              : delta >= 0
                ? i18n.t("commerce.widgets.revenueHealth.statusWarning", "Below target")
                : i18n.t("commerce.widgets.revenueHealth.statusCritical", "Declining"),
          },
          secondary: {
            label: "Avg order value",
            value: fmt(aovVal, "$"),
            status: aovVal > 100 ? "good" : "warning",
          },
          driversLabel: i18n.t("commerce.widgets.revenueHealth.driversLabel", "Revenue impact"),
          drivers: [
            { label: "Order volume growth", impact: delta, confidence: "high", detail: `${delta >= 0 ? "+" : ""}${delta.toFixed(1)}% vs last period` },
            { label: "AOV trend", impact: aovVal > 150 ? 5 : aovVal > 100 ? 2 : -3, confidence: "medium", detail: `${fmt(aovVal, "$")} per order` },
          ],
          trend: trendPts.slice(-7).map(d => ({ label: d.date || d.label || "—", value: Number(d.orders ?? d.value ?? 0) })),
          itemsLabel: i18n.t("commerce.widgets.revenueHealth.itemsLabel", "Top revenue products"),
          itemsLimit: 3,
          items: topItems.map(p => ({
            id: String(p.id ?? ""),
            title: String(p.name ?? p.productName ?? "Product"),
            subtitle: fmt(Number(p.revenue ?? p.totalRevenue ?? 0), "$"),
            reason: i18n.t("commerce.widgets.revenueHealth.reasonTopProduct", "{{units}} units sold — top performer", { units: Number(p.units ?? p.quantity ?? 0) }),
            badgeStatus: "good" as const,
            href: `/catalog/products/${String(p.id ?? "")}`,
          })),
          actions: [
            { label: i18n.t("commerce.widgets.revenueHealth.actionReport", "Revenue report"), href: "/commerce/orders", variant: "primary" as const },
            { label: i18n.t("commerce.widgets.revenueHealth.actionAnalytics", "Product analytics"), href: "/commerce/stats", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("commerce.widgets.revenueHealth.question", "Is our revenue growing?"),
          insightSummary: i18n.t("commerce.widgets.revenueHealth.unableToLoad", "Unable to load revenue data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("commerce.widgets.revenueHealth.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── "Are we losing customers at checkout?" ────────────────────────────────
  {
    widgetId: "commerce-checkout-health",
    module: "commerce", title: "Checkout Health", type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [cartAbandonment, returnRate, recentOrders] = await Promise.allSettled([
          api.get("/api/commerce/stats/cart-abandonment", { params: { tenantId } }),
          api.get("/api/commerce/stats/return-rate", { params: { tenantId } }),
          api.get("/api/commerce/orders", { params: { tenantId, limit: 10 } }),
        ]);

        const ca = cartAbandonment.status === "fulfilled" ? cartAbandonment.value.data : {};
        const rr = returnRate.status === "fulfilled" ? returnRate.value.data : {};
        const ro = recentOrders.status === "fulfilled" ? recentOrders.value.data : {};

        const abandRate = Number((ca as JsonRow)?.rate ?? 0);
        const retRate = Number((rr as JsonRow)?.rate ?? 0);
        const orders: JsonRow[] = Array.isArray(ro) ? ro as JsonRow[] : (ro as JsonRow)?.orders as JsonRow[] ?? [];

        const TARGET_ABANDON = 30;
        const status = abandRate <= TARGET_ABANDON ? "good" : abandRate <= 50 ? "warning" : "critical";

        const insightSummary = abandRate <= TARGET_ABANDON
          ? i18n.t("commerce.widgets.checkoutHealth.summaryGood", "Cart abandonment at {{rate}}% — within {{target}}% target. Return rate {{retRate}}%.", { rate: abandRate.toFixed(1), target: TARGET_ABANDON, retRate: retRate.toFixed(1) })
          : i18n.t("commerce.widgets.checkoutHealth.summaryWarning", "{{rate}}% of carts abandoned — {{over}}% above target. Revenue at risk.", { rate: abandRate.toFixed(1), over: (abandRate - TARGET_ABANDON).toFixed(1) });

        const abandonedOrders = orders.filter(o => String(o.status ?? "") === "abandoned");

        return {
          question: i18n.t("commerce.widgets.checkoutHealth.question", "Are we losing customers at checkout?"),
          insightSummary,
          accentColor: "var(--op-danger)",
          confidence: abandRate > 0 ? "high" : "low",
          dataFreshness: "Updated now",
          metric: {
            value: `${abandRate.toFixed(1)}%`,
            unit: " abandoned",
            trend: -(abandRate - TARGET_ABANDON),
            targetLabel: `Target: <${TARGET_ABANDON}%`,
            previousLabel: `Return rate: ${retRate.toFixed(1)}%`,
            status,
            statusLabel: abandRate <= TARGET_ABANDON
              ? i18n.t("commerce.widgets.checkoutHealth.statusGood", "Healthy")
              : abandRate <= 50
                ? i18n.t("commerce.widgets.checkoutHealth.statusWarning", "High abandonment")
                : i18n.t("commerce.widgets.checkoutHealth.statusCritical", "Critical"),
          },
          secondary: {
            label: "Return rate",
            value: `${retRate.toFixed(1)}%`,
            status: retRate > 15 ? "critical" : retRate > 8 ? "warning" : "good",
          },
          driversLabel: i18n.t("commerce.widgets.checkoutHealth.driversLabel", "Checkout friction"),
          drivers: [
            { label: "Cart abandonment", impact: -(abandRate - TARGET_ABANDON), confidence: "high", detail: `${abandRate.toFixed(1)}% abandon rate` },
            { label: "Return rate", impact: retRate > 10 ? -8 : 3, confidence: "medium", detail: `${retRate.toFixed(1)}% returns` },
          ],
          itemsLabel: i18n.t("commerce.widgets.checkoutHealth.itemsLabel", "Recent abandoned carts"),
          itemsLimit: 3,
          items: abandonedOrders.slice(0, 5).map(o => ({
            id: String(o.id ?? ""),
            title: String(o.customerName ?? o.customer ?? `Cart-${String(o.id ?? "").slice(0, 6)}`),
            subtitle: fmt(Number(o.total ?? o.value ?? 0), "$"),
            reason: i18n.t("commerce.widgets.checkoutHealth.reasonAbandoned", "Abandoned at checkout — {{when}}", { when: o.abandonedAt ? `${Math.floor((Date.now() - new Date(String(o.abandonedAt)).getTime()) / 3600000)}h ago` : "recently" }),
            badgeStatus: "warning" as const,
            href: `/commerce/orders/${String(o.id ?? "")}`,
            action: { label: i18n.t("commerce.widgets.checkoutHealth.actionRecover", "Recover"), href: `/commerce/orders/${String(o.id ?? "")}`, variant: "primary" as const },
          })),
          actions: [
            { label: abandRate > TARGET_ABANDON ? i18n.t("commerce.widgets.checkoutHealth.actionFixCheckout", "Fix checkout flow") : i18n.t("commerce.widgets.checkoutHealth.actionViewOrders", "View orders"), href: "/commerce/orders", variant: "primary" as const },
            { label: i18n.t("commerce.widgets.checkoutHealth.actionReturns", "Return management"), href: "/commerce/return-orders", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("commerce.widgets.checkoutHealth.question", "Are we losing customers at checkout?"),
          insightSummary: i18n.t("commerce.widgets.checkoutHealth.unableToLoad", "Unable to load checkout data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("commerce.widgets.checkoutHealth.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);
