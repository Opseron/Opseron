/**
 * Shared widget primitives — re-exported from the shell renderers path.
 * Module widgets import from here: "@shared/components/widgets"
 *
 * These are thin wrappers that inline the same Recharts-based renderers
 * so module packages don't need a @shell alias.
 */
export { KpiRenderer }       from "./KpiRenderer";
export { GaugeRenderer }     from "./GaugeRenderer";
export { BarChartWidget }    from "./BarChartWidget";
export { AreaChartWidget }   from "./AreaChartWidget";
export { DonutWidget }       from "./DonutWidget";
export { ListWidget }        from "./ListWidget";
export { ProgressListWidget } from "./ProgressListWidget";
