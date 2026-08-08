/**
 * Catalog widgets — elite decision engine.
 * insightSummary + impact drivers + reason on items + contextual actions.
 */
import { registerModuleWidgets } from "../../shell/src/lib/widgetRegistry";
import { InsightRenderer } from "../../shell/src/components/widgets/renderers/InsightRenderer";
import api from "@shared/lib/apiClient";


const ROLES = ["admin", "catalog_manager"] as const;
const PERMS = ["catalog:read"] as const;
type JsonRow = Record<string, unknown>;

registerModuleWidgets("catalog", [

  // ── "Is our catalog healthy and available?" ───────────────────────────────
  {
    widgetId: "catalog-availability-health",
    module: "catalog", title: "Catalog Availability", type: "insight",
    defaultPosition: { col: 0, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [total, outOfStock, lowStock, newThisMonth] = await Promise.allSettled([
          api.get("/api/catalog/products", { params: { tenantId, limit: 1 } }),
          api.get("/api/catalog/products/out-of-stock", { params: { tenantId } }),
          api.get("/api/catalog/products/low-stock", { params: { tenantId, limit: 1 } }),
          api.get("/api/catalog/stats/new-this-month", { params: { tenantId } }),
        ]);

        const tot = total.status === "fulfilled" ? total.value.data : {};
        const oos = outOfStock.status === "fulfilled" ? outOfStock.value.data : {};
        const ls = lowStock.status === "fulfilled" ? lowStock.value.data : {};
        const nm = newThisMonth.status === "fulfilled" ? newThisMonth.value.data : {};

        const totalCount = Number((tot as JsonRow)?.total ?? (tot as JsonRow)?.count ?? 0);
        const oosCount = Number((oos as JsonRow)?.count ?? (Array.isArray(oos) ? (oos as unknown[]).length : 0));
        const lowCount = Number((ls as JsonRow)?.total ?? (ls as JsonRow)?.count ?? 0);
        const newCount = Number((nm as JsonRow)?.count ?? 0);

        const availPct = totalCount > 0 ? Math.round(((totalCount - oosCount) / totalCount) * 100) : 100;
        const status = oosCount === 0 ? "good" : oosCount <= 5 ? "warning" : "critical";

        const insightSummary = oosCount === 0
          ? i18n.t("catalog.widgets.availabilityHealth.summaryGood", "All {{total}} products in stock. {{new}} new products added this month.", { total: totalCount, new: newCount })
          : i18n.t("catalog.widgets.availabilityHealth.summaryWarning", "{{oos}} products out of stock ({{pct}}% unavailable). {{low}} more running low.", { oos: oosCount, pct: 100 - availPct, low: lowCount });

        const oosItems: JsonRow[] = [];
        try {
          const oosRes = await api.get("/api/catalog/products/out-of-stock", { params: { tenantId, limit: 5 } });
          const d = oosRes.data;
          const arr: JsonRow[] = Array.isArray(d) ? d as JsonRow[] : (d as JsonRow)?.products as JsonRow[] ?? [];
          oosItems.push(...arr.slice(0, 5));
        } catch { /* ignore */ }

        return {
          question: i18n.t("catalog.widgets.availabilityHealth.question", "Is our catalog healthy and available?"),
          insightSummary,
          accentColor: "var(--op-success)",
          confidence: totalCount > 20 ? "high" : "medium",
          dataFreshness: "Updated now",
          metric: {
            value: `${availPct}%`,
            unit: " available",
            trend: oosCount > 0 ? -(oosCount * 5) : 3,
            targetLabel: `${totalCount} total products`,
            previousLabel: `${oosCount} out of stock`,
            status,
            statusLabel: oosCount === 0
              ? i18n.t("catalog.widgets.availabilityHealth.statusGood", "Fully stocked")
              : oosCount <= 5
                ? i18n.t("catalog.widgets.availabilityHealth.statusWarning", "Low stock risk")
                : i18n.t("catalog.widgets.availabilityHealth.statusCritical", "Stock critical"),
          },
          secondary: {
            label: "New products this month",
            value: String(newCount),
            status: newCount > 5 ? "good" : "neutral",
          },
          driversLabel: i18n.t("catalog.widgets.availabilityHealth.driversLabel", "Availability impact"),
          drivers: [
            { label: "Out-of-stock items", impact: oosCount > 0 ? -(oosCount * 8) : 5, confidence: "high", detail: `${oosCount} products` },
            { label: "Low stock risk", impact: lowCount > 10 ? -5 : 2, confidence: "medium", detail: `${lowCount} items running low` },
          ],
          itemsLabel: i18n.t("catalog.widgets.availabilityHealth.itemsLabel", "Out-of-stock — restock needed"),
          itemsLimit: 3,
          items: oosItems.map(p => ({
            id: String(p.id ?? ""),
            title: String(p.name ?? p.productName ?? "Product"),
            subtitle: String(p.category ?? "—"),
            reason: p.lastSoldAt
              ? i18n.t("catalog.widgets.availabilityHealth.reasonOos", "Out of stock — last sold {{days}}d ago", { days: Math.floor((Date.now() - new Date(String(p.lastSoldAt)).getTime()) / 86400000) })
              : i18n.t("catalog.widgets.availabilityHealth.reasonOosNoStock", "Out of stock — no stock"),
            badgeStatus: "critical" as const,
            href: `/catalog/products/${String(p.id ?? "")}`,
            action: { label: i18n.t("catalog.widgets.availabilityHealth.actionRestock", "Restock"), href: `/catalog/products/${String(p.id ?? "")}`, variant: "danger" as const },
          })),
          actions: [
            { label: oosCount > 0 ? i18n.t("catalog.widgets.availabilityHealth.actionRestockOos", "Restock {{count}} out-of-stock items", { count: oosCount }) : i18n.t("catalog.widgets.availabilityHealth.actionViewCatalog", "View catalog"), href: "/catalog", variant: oosCount > 0 ? "danger" as const : "secondary" as const },
            { label: i18n.t("catalog.widgets.availabilityHealth.actionLowStock", "Low stock alerts"), href: "/catalog/products?filter=low-stock", variant: "primary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("catalog.widgets.availabilityHealth.question", "Is our catalog healthy and available?"),
          insightSummary: i18n.t("catalog.widgets.availabilityHealth.unableToLoad", "Unable to load catalog data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("catalog.widgets.availabilityHealth.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },

  // ── "Which products are performing best?" ─────────────────────────────────
  {
    widgetId: "catalog-product-performance",
    module: "catalog", title: "Product Performance", type: "insight",
    defaultPosition: { col: 6, row: 0, w: 6, h: 8 },
    requiredRoles: [...ROLES], requiredPermissions: [...PERMS],
    fetchFn: async (tenantId, i18n) => {
      try {
        const [topRated, byCategory, active] = await Promise.allSettled([
          api.get("/api/catalog/products/top-rated", { params: { tenantId, limit: 5 } }),
          api.get("/api/catalog/stats/by-category", { params: { tenantId } }),
          api.get("/api/catalog/products", { params: { tenantId, status: "active", limit: 1 } }),
        ]);

        const tr = topRated.status === "fulfilled" ? topRated.value.data : {};
        const bc = byCategory.status === "fulfilled" ? byCategory.value.data : {};
        const ac = active.status === "fulfilled" ? active.value.data : {};

        const topItems: JsonRow[] = Array.isArray(tr) ? tr as JsonRow[] : (tr as JsonRow)?.products as JsonRow[] ?? [];
        const cats: Array<{ category: string; count: number }> = (bc as JsonRow)?.categories as Array<{ category: string; count: number }> ?? [];
        const activeCount = Number((ac as JsonRow)?.total ?? (ac as JsonRow)?.count ?? 0);

        const topCat = cats.sort((a, b) => b.count - a.count)[0];
        const avgRating = topItems.length > 0
          ? topItems.reduce((s, p) => s + Number(p.avgRating ?? p.rating ?? 0), 0) / topItems.length
          : 0;

        const status = avgRating >= 4 ? "good" : avgRating >= 3 ? "warning" : "critical";

        const insightSummary = avgRating >= 4
          ? i18n.t("catalog.widgets.productPerformance.summaryGood", "Top products averaging {{rating}}/5 rating. {{active}} active listings across {{cats}} categories.", { rating: avgRating.toFixed(1), active: activeCount, cats: cats.length })
          : i18n.t("catalog.widgets.productPerformance.summaryWarning", "Product ratings averaging {{rating}}/5 — below target. Review low-rated items.", { rating: avgRating.toFixed(1) });

        return {
          question: i18n.t("catalog.widgets.productPerformance.question", "Which products are performing best?"),
          insightSummary,
          accentColor: "var(--op-badge-purple)",
          confidence: topItems.length > 0 ? "high" : "low",
          dataFreshness: "Updated now",
          metric: {
            value: avgRating > 0 ? `${avgRating.toFixed(1)}/5` : `${activeCount}`,
            unit: avgRating > 0 ? " avg rating" : " active",
            trend: avgRating >= 4 ? 5 : -3,
            targetLabel: `${activeCount} active listings`,
            previousLabel: `${cats.length} categories`,
            status,
            statusLabel: avgRating >= 4
              ? i18n.t("catalog.widgets.productPerformance.statusGood", "High rated")
              : avgRating >= 3
                ? i18n.t("catalog.widgets.productPerformance.statusWarning", "Average")
                : i18n.t("catalog.widgets.productPerformance.statusCritical", "Needs review"),
          },
          secondary: {
            label: "Top category",
            value: topCat ? `${topCat.category} (${topCat.count})` : "—",
            status: "neutral",
          },
          driversLabel: i18n.t("catalog.widgets.productPerformance.driversLabel", "Performance drivers"),
          drivers: [
            { label: "Top category volume", impact: topCat ? (topCat.count > 50 ? 5 : 2) : 0, confidence: "medium", detail: topCat ? `${topCat.count} products` : "No data" },
            { label: "Rating quality", impact: avgRating >= 4 ? 8 : avgRating >= 3 ? 2 : -5, confidence: "high", detail: `${avgRating.toFixed(1)}/5 avg` },
          ],
          itemsLabel: i18n.t("catalog.widgets.productPerformance.itemsLabel", "Top rated products"),
          itemsLimit: 3,
          items: topItems.map(p => ({
            id: String(p.id ?? ""),
            title: String(p.name ?? p.productName ?? "Product"),
            subtitle: String(p.category ?? "—"),
            reason: i18n.t("catalog.widgets.productPerformance.reasonTopRated", "Rating {{rating}}/5 — top performer", { rating: Number(p.avgRating ?? p.rating ?? 0).toFixed(1) }),
            badgeStatus: "good" as const,
            href: `/catalog/products/${String(p.id ?? "")}`,
          })),
          actions: [
            { label: i18n.t("catalog.widgets.productPerformance.actionViewCatalog", "View full catalog"), href: "/catalog", variant: "primary" as const },
            { label: i18n.t("catalog.widgets.productPerformance.actionAnalytics", "Category analytics"), href: "/catalog/stats", variant: "secondary" as const },
          ],
        };
      } catch {
        return {
          question: i18n.t("catalog.widgets.productPerformance.question", "Which products are performing best?"),
          insightSummary: i18n.t("catalog.widgets.productPerformance.unableToLoad", "Unable to load product data."),
          metric: { value: "—", status: "neutral" as const, statusLabel: i18n.t("catalog.widgets.productPerformance.noData", "No data") },
        };
      }
    },
    RenderComponent: InsightRenderer,
  },
]);
