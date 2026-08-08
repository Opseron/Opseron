import type { WidgetDefinition } from "@shared/lib/widgetRegistry";

/**
 * Helper that returns a WidgetDefinition unchanged, but validates all required
 * fields in development mode and throws a descriptive error for any that are
 * missing or malformed.
 *
 * In production (`import.meta.env.DEV === false`) this is a zero-cost identity
 * function — no validation overhead at runtime.
 *
 * @param def - The WidgetDefinition to validate and return.
 * @returns The same WidgetDefinition object (identity function).
 *
 * @example
 * ```ts
 * registerModuleWidgets("finance", [
 *   createWidgetDef({
 *     widgetId: "finance-revenue-kpi",
 *     module: "finance",
 *     title: "Total Revenue",
 *     type: "kpi",
 *     defaultPosition: { col: 1, row: 1, w: 3, h: 2 },
 *     fetchFn: (tenantId) => fetch(`/api/finance/kpis?tenantId=${tenantId}`).then(r => r.json()),
 *     RenderComponent: KpiRenderer,
 *   }),
 * ]);
 * ```
 */
export function createWidgetDef(def: WidgetDefinition): WidgetDefinition {
  if (import.meta.env.DEV) {
    if (!def.widgetId || typeof def.widgetId !== "string" || def.widgetId.trim() === "") {
      throw new Error(
        `[createWidgetDef] "widgetId" is required and must be a non-empty string. ` +
        `Received: ${JSON.stringify(def.widgetId)}`
      );
    }
    if (!def.module || typeof def.module !== "string" || def.module.trim() === "") {
      throw new Error(
        `[createWidgetDef] "module" is required and must be a non-empty string. ` +
        `Widget: "${def.widgetId}". Received: ${JSON.stringify(def.module)}`
      );
    }
    if (!def.title || typeof def.title !== "string" || def.title.trim() === "") {
      throw new Error(
        `[createWidgetDef] "title" is required and must be a non-empty string. ` +
        `Widget: "${def.widgetId}". Received: ${JSON.stringify(def.title)}`
      );
    }
    if (!def.type) {
      throw new Error(
        `[createWidgetDef] "type" is required. Widget: "${def.widgetId}".`
      );
    }
    if (!def.fetchFn || typeof def.fetchFn !== "function") {
      throw new Error(
        `[createWidgetDef] "fetchFn" is required and must be a function. ` +
        `Widget: "${def.widgetId}". Received: ${typeof def.fetchFn}`
      );
    }
    if (!def.RenderComponent || typeof def.RenderComponent !== "function") {
      throw new Error(
        `[createWidgetDef] "RenderComponent" is required and must be a React component (function). ` +
        `Widget: "${def.widgetId}". Received: ${typeof def.RenderComponent}`
      );
    }
    if (
      !def.defaultPosition ||
      typeof def.defaultPosition.col !== "number" ||
      typeof def.defaultPosition.row !== "number" ||
      typeof def.defaultPosition.w !== "number" ||
      typeof def.defaultPosition.h !== "number"
    ) {
      throw new Error(
        `[createWidgetDef] "defaultPosition" must be an object with numeric col, row, w, h fields. ` +
        `Widget: "${def.widgetId}". Received: ${JSON.stringify(def.defaultPosition)}`
      );
    }
  }
  return def;
}
