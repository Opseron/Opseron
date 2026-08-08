import { assertModuleDefinition, type ModuleDefinition } from "./moduleContract";

const moduleDefinitions: ModuleDefinition[] = [
  assertModuleDefinition({
    id: "leads",
    nav: { label: "Sales", href: "/leads", priority: 1, focusTier: "secondary" },
    permissions: {},
    routes: [
      { path: "/leads", module: "leads", kind: "dashboard" },
      { path: "/leads/*", module: "leads", kind: "app" },
      { path: "/opportunities/*", module: "leads", kind: "alias", redirectTo: "/leads/opportunities" },
      { path: "/pipeline", module: "leads", kind: "alias", redirectTo: "/leads/pipeline" },
      { path: "/forecast", module: "leads", kind: "alias", redirectTo: "/leads/forecast" },
      { path: "/win-loss", module: "leads", kind: "alias", redirectTo: "/leads/win-loss" },
    ],
  }),
  assertModuleDefinition({
    id: "presales",
    nav: { label: "Pre-sales", href: "/presales/list", priority: 3, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/presales/*", module: "presales", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "quotations",
    nav: { label: "Quotations", href: "/quotations/list", priority: 4, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/quotations/*", module: "quotations", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "crm",
    nav: { label: "CRM", href: "/crm", priority: 0, focusTier: "hero" },
    permissions: {},
    routes: [{ path: "/crm/*", module: "crm", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "marketing",
    nav: { label: "Marketing", href: "/marketing", priority: 6, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/marketing", module: "marketing", kind: "dashboard" }, { path: "/marketing/*", module: "marketing", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "commerce",
    nav: { label: "Commerce", href: "/commerce/orders", priority: 7, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/commerce/*", module: "commerce", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "vendors",
    nav: { label: "Vendors", href: "/vendors/list", priority: 8, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/vendors/*", module: "vendors", kind: "app" }, { path: "/contracts/*", module: "vendors", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "projects",
    nav: { label: "Projects", href: "/projects/list", priority: 5, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/projects/*", module: "projects", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "tickets",
    nav: { label: "Tickets", href: "/tickets", priority: 9, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/tickets/*", module: "tickets", kind: "app" }, { path: "/tickets", module: "tickets", kind: "alias", redirectTo: "/tickets/list" }],
  }),
  assertModuleDefinition({
    id: "knowledge",
    nav: { label: "Knowledge", href: "/knowledge/articles", priority: 10, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/knowledge/*", module: "knowledge", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "service",
    nav: { label: "Service", href: "/service/list", priority: 11, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/service/*", module: "service", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "finance",
    nav: { label: "Finance", href: "/finance", priority: 2, focusTier: "hero" },
    permissions: {},
    routes: [{ path: "/finance", module: "finance", kind: "dashboard" }, { path: "/finance/*", module: "finance", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "hr",
    nav: { label: "HR", href: "/hr", priority: 12, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/hr", module: "hr", kind: "dashboard" }, { path: "/hr/*", module: "hr", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "procurement",
    nav: { label: "Procurement", href: "/procurement/purchase-orders", priority: 13, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/procurement/*", module: "procurement", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "catalog",
    nav: { label: "Catalog", href: "/catalog/products", priority: 14, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/catalog/*", module: "catalog", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "mrp",
    nav: { label: "MRP", href: "/mrp/work-orders", priority: 15, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/mrp/*", module: "mrp", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "reports",
    nav: { label: "Reports", href: "/reports", priority: 16, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/reports", module: "reports", kind: "dashboard" }, { path: "/reports/*", module: "reports", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "config",
    nav: { label: "Config", href: "/config/custom-fields", priority: 17, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/config/*", module: "config", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "developer",
    nav: { label: "Developer", href: "/developer/api-keys", priority: 18, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/developer/*", module: "developer", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "compliance",
    nav: { label: "Compliance", href: "/compliance/dsar-requests", priority: 19, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/compliance/*", module: "compliance", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "notifications",
    nav: { label: "Notifications", href: "/notifications", priority: 20, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/notifications/*", module: "notifications", kind: "app" }],
  }),
  assertModuleDefinition({
    id: "collaboration",
    nav: { label: "Activity", href: "/activity", priority: 21, focusTier: "secondary" },
    permissions: {},
    routes: [{ path: "/activity/*", module: "collaboration", kind: "app" }],
  }),
];

export function getRegisteredModules(): ModuleDefinition[] {
  return moduleDefinitions;
}

export const HERO_FOCUS_MODULE = "crm";
