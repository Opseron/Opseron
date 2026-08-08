export const ALL_MODULES = [
  "leads", "crm", "marketing", "presales", "quotations", "commerce", "finance",
  "projects", "tickets", "knowledge", "service", "hr", "procurement", "vendors",
  "catalog", "mrp", "compliance", "config", "developer", "reports", "notifications", "collaboration",
];

const ALL_ALLOWED = new Set(ALL_MODULES);

/** Every authenticated role gets every module. Backend enforces its own API-level permissions. */
export function useModulePermissions(): Set<string> {
  return ALL_ALLOWED;
}
