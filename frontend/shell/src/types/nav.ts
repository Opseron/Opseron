// NavRegistry interfaces

export interface NavRegistryItem {
  id: string;
  label: string;
  route: string;
  icon: string;
  group: string;
  requiredRoles: string[];
  requiredPermissions: string[];
  sortOrder: number;
}

export interface NavRegistryGroup {
  groupId: string;
  label: string;
  sortOrder?: number;
  items: NavRegistryItem[];
}

export interface NavRegistryContextValue {
  groups: NavRegistryGroup[];
  loading: boolean;
  error: boolean;
  fromCache: boolean;
  refetch: () => void;
}

export interface NavRegistryResponse {
  groups: Array<{
    groupId: string;
    label: string;
    sortOrder: number;
    items: Array<{
      id: string;
      label: string;
      route: string;
      icon: string;
      group: string;
      requiredRoles: string[];
      requiredPermissions: string[];
      sortOrder: number;
    }>;
  }>;
}

// ModuleNav interfaces

export interface ModuleNavItem {
  label: string;
  route: string;
  requiredPermission?: string;
}

export interface ModuleNavRegistration {
  moduleId: string;
  items: ModuleNavItem[];
  /** Derived in register() when omitted: tabs if ≤6 items, else sidebar. */
  layout?: "tabs" | "sidebar";
}

export interface ModuleNavContextValue {
  register: (nav: ModuleNavRegistration) => void;
  unregister: (moduleId: string) => void;
  current: ModuleNavRegistration | null;
}
