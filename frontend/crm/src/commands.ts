/** CRM module command palette registrations (R10) */
export interface PlatformCommand {
  id: string;
  label: string;
  href: string;
  icon?: string;
  keywords: string[];
}

export const commands: PlatformCommand[] = [
  { id: "crm-dashboard",   label: "CRM: Dashboard",        href: "/crm",                 icon: "home",   keywords: ["crm", "overview", "dashboard"] },
  { id: "crm-accounts",    label: "CRM: Accounts",         href: "/crm/accounts",        icon: "users",  keywords: ["accounts", "customers", "crm"] },
  { id: "crm-contacts",    label: "CRM: Contacts",         href: "/crm/contacts",        icon: "user",   keywords: ["contacts", "people"] },
  { id: "crm-leads",       label: "CRM: Lead records",     href: "/crm/leads",         icon: "users",  keywords: ["leads", "crm leads", "prospects"] },
  { id: "crm-pipeline",    label: "CRM: Deal pipeline",    href: "/crm/pipeline",        icon: "kanban", keywords: ["pipeline", "opportunities", "deals"] },
  { id: "crm-new-account", label: "CRM: New Account",      href: "/crm/accounts/new",   icon: "plus",   keywords: ["new account", "create account"] },
  { id: "crm-new-contact", label: "CRM: New Contact",    href: "/crm/contacts/new",   icon: "plus",   keywords: ["new contact", "create contact"] },
  { id: "crm-new-lead",    label: "CRM: New Lead (Sales)", href: "/leads/new",          icon: "plus",   keywords: ["new lead", "create lead", "sales"] },
  { id: "crm-calendar",    label: "CRM: Activity Calendar", href: "/crm/calendar",       icon: "calendar", keywords: ["calendar", "activities", "meetings"] },
  { id: "crm-activities",  label: "CRM: Activities",       href: "/crm/activities",     icon: "calendar", keywords: ["activities", "tasks", "timeline"] },
  { id: "crm-territories", label: "CRM: Territories",      href: "/crm/territories",     icon: "map",    keywords: ["territories", "regions"] },
  { id: "crm-playbooks",   label: "CRM: Playbooks",        href: "/crm/playbooks",       icon: "book",   keywords: ["playbooks", "sales process"] },
  { id: "crm-nps",         label: "CRM: NPS Dashboard",    href: "/crm/nps",             icon: "star",   keywords: ["nps", "satisfaction", "survey"] },
  { id: "crm-ai",          label: "CRM: AI Intelligence",  href: "/crm/ai-intelligence", icon: "brain",  keywords: ["ai", "intelligence", "recommendations"] },
  { id: "crm-import",      label: "CRM: Import Data",      href: "/crm/import",          icon: "upload", keywords: ["import", "csv", "data"] },
  { id: "crm-duplicates",  label: "CRM: Duplicates",       href: "/crm/duplicates",    icon: "copy",   keywords: ["duplicates", "merge", "dedupe"] },
  { id: "crm-segmentation", label: "CRM: Segmentation",    href: "/crm/segmentation",  icon: "layers", keywords: ["segmentation", "segments", "crm"] },
  { id: "crm-saved-views", label: "CRM: Saved Views",     href: "/crm/saved-views",   icon: "bookmark", keywords: ["saved views", "views", "filters"] },
  { id: "crm-reports",     label: "CRM: Reports",          href: "/crm/reports",       icon: "chart",  keywords: ["reports", "analytics", "crm"] },
  { id: "crm-favorites",   label: "CRM: Favorites",        href: "/crm/favorites",     icon: "star",   keywords: ["favorites", "bookmarks", "starred"] },
  { id: "crm-email-signatures", label: "CRM: Email Signatures", href: "/crm/email-signatures", icon: "mail", keywords: ["email", "signatures", "templates"] },
];
