// Dashboard interfaces

export interface WidgetConfig {
  id: string;
  type: "kpi" | "table" | "chart" | "donut" | "activity";
  title: string;
  dataSource: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DashboardLayout {
  userId: string;
  role: string;
  widgets: WidgetConfig[];
  isShared: boolean;
}

// CommandPalette interface

export interface CommandEntry {
  id: string;
  category: "navigate" | "create" | "search" | "action";
  label: string;
  subtitle?: string;
  requiredPermission?: string;
  action: () => void;
}

// OrgChart interface

export interface OrgNode {
  id: string;
  type: "department" | "manager" | "employee";
  label: string;
  parentId: string | null;
  departmentId: string;
  metadata: Record<string, unknown>;
}
