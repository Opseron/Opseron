/** Leads module command palette registrations (R10) */
export interface PlatformCommand {
  id: string;
  label: string;
  href: string;
  icon?: string;
  keywords: string[];
  module?: string;
}

export const commands: PlatformCommand[] = [
  { id: "leads-list",             label: "Leads: All Leads",           href: "/leads/list",               icon: "users",   keywords: ["leads", "prospects", "list"] },
  { id: "leads-new",              label: "Leads: New Lead",            href: "/leads/new",               icon: "plus",    keywords: ["new lead", "create lead", "add prospect"] },
  { id: "leads-pipeline",         label: "Leads: Pipeline",            href: "/leads/pipeline",           icon: "funnel",  keywords: ["pipeline", "kanban", "stages"] },
  { id: "leads-opportunities",    label: "Leads: Opportunities",       href: "/leads/opportunities",      icon: "target",  keywords: ["opportunities", "deals", "sales"] },
  { id: "leads-forecast",         label: "Leads: Revenue Forecast",    href: "/leads/forecast",           icon: "chart",   keywords: ["forecast", "revenue", "prediction"] },
  { id: "leads-forecast-mgr",     label: "Leads: Forecast Manager",    href: "/leads/forecast-manager",   icon: "manager", keywords: ["forecast manager", "quota", "override"] },
  { id: "leads-win-loss",         label: "Leads: Win / Loss Analysis", href: "/leads/win-loss",           icon: "trophy",  keywords: ["win loss", "analysis", "close rate"] },
  { id: "leads-scoring",          label: "Leads: Lead Scoring",        href: "/leads/scoring",            icon: "star",    keywords: ["lead scoring", "qualification", "score"] },
  { id: "leads-duplicates",       label: "Leads: Duplicate Review",    href: "/leads/duplicates",         icon: "copy",    keywords: ["duplicates", "merge", "dedup"] },
  { id: "leads-import",           label: "Leads: Import Leads",        href: "/leads/import",             icon: "upload",  keywords: ["import", "csv", "bulk upload"] },
  { id: "leads-assignment-rules", label: "Leads: Assignment Rules",    href: "/leads/assignment-rules",   icon: "route",   keywords: ["assignment rules", "routing", "round robin"] },
];
