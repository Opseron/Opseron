/**
 * Pure localStorage helpers for workspace persistence.
 * No React dependency — usable from any layer.
 */
const STORAGE_PREFIX = "op:workspace:";

export interface PersistedWorkspaceState {
  /** Last active module per subdomain */
  activeModuleBySubdomain: Record<string, string>;
  /** Sidebar collapsed state */
  sidebarCollapsed: boolean;
  /** Last active branch */
  activeBranchId: string | null;
  /** Per-module active tab (keyed by `module:objectType:objectId`) */
  activeTabs: Record<string, string>;
  /** Recently viewed objects per module */
  recentItems: Record<string, Array<{ type: string; id: string; label: string; timestamp: number }>>;
  /** Version for forward-compat migration */
  version: number;
}

const DEFAULT_STATE: PersistedWorkspaceState = {
  activeModuleBySubdomain: {},
  sidebarCollapsed: false,
  activeBranchId: null,
  activeTabs: {},
  recentItems: {},
  version: 1,
};

function storageKey(subdomain?: string): string {
  return `${STORAGE_PREFIX}${subdomain ?? "default"}`;
}

export function loadWorkspaceState(subdomain?: string): PersistedWorkspaceState {
  try {
    const raw = localStorage.getItem(storageKey(subdomain));
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspaceState>;
    return { ...DEFAULT_STATE, ...parsed };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function saveWorkspaceState(state: PersistedWorkspaceState, subdomain?: string): void {
  try {
    localStorage.setItem(storageKey(subdomain), JSON.stringify(state));
  } catch {
    // localStorage full or unavailable — silently ignore
  }
}

export function clearWorkspaceState(subdomain?: string): void {
  try {
    localStorage.removeItem(storageKey(subdomain));
  } catch {
    // silently ignore
  }
}

export function updateWorkspaceState(
  updater: (prev: PersistedWorkspaceState) => PersistedWorkspaceState,
  subdomain?: string,
): PersistedWorkspaceState {
  const current = loadWorkspaceState(subdomain);
  const next = updater(current);
  saveWorkspaceState(next, subdomain);
  return next;
}
