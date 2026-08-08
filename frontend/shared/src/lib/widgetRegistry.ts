import type React from "react";
import type { i18n } from "i18next";

export type WidgetType =
  | "kpi"
  | "area-chart"
  | "bar-chart"
  | "donut"
  | "gauge"
  | "list"
  | "histogram"
  | "funnel"
  | "calendar"
  | "stat-card"
  | "progress-list"
  | "map"
  | "org-chart"
  | "composite"
  | "insight";

export interface WidgetRenderProps {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}

export interface WidgetDefinition {
  widgetId: string;
  module: string;
  title: string;
  type: WidgetType;
  defaultPosition: { col: number; row: number; w: number; h: number };
  fetchFn: (tenantId: string, i18n: i18n) => Promise<unknown>;
  RenderComponent: React.ComponentType<WidgetRenderProps>;
  requiredRoles?: string[];
  requiredPermissions?: string[];
  requiredModuleRole?: { module: string; roles: string[] };
  href?: string;
}

export interface WidgetLayout {
  widgetId: string;
  col: number;
  row: number;
  w: number;
  h: number;
  hidden?: boolean;
}

export interface WidgetRegistry {
  register(def: WidgetDefinition): void;
  getForModules(selectedModules: string[]): WidgetDefinition[];
  getAll(): WidgetDefinition[];
}

class WidgetRegistryImpl implements WidgetRegistry {
  private defs = new Map<string, WidgetDefinition>();

  register(def: WidgetDefinition) {
    this.defs.set(def.widgetId, def);
  }

  getForModules(selectedModules: string[]): WidgetDefinition[] {
    return [...this.defs.values()].filter(d => selectedModules.includes(d.module));
  }

  getAll(): WidgetDefinition[] {
    return [...this.defs.values()];
  }
}

export const widgetRegistry = new WidgetRegistryImpl();

export function registerModuleWidgets(module: string, defs: WidgetDefinition[]): void {
  defs.forEach(def => widgetRegistry.register({ ...def, module }));
}
