/**
 * GET /launcher/commands?q=
 * Returns matching platform actions from all registered modules.
 * R10: Command palette support.
 */
import { Router, Request, Response } from "express";

const router = Router();

// Static command registry — each module's top actions
// In production these would be dynamically registered by modules at startup
const PLATFORM_COMMANDS = [
  // CRM
  { id: "crm-accounts",       module: "crm",         label: "CRM: View Accounts",          href: "/crm",                  icon: "users",    keywords: ["accounts", "customers", "crm"] },
  { id: "crm-contacts",       module: "crm",         label: "CRM: View Contacts",           href: "/crm/contacts",         icon: "user",     keywords: ["contacts", "people", "crm"] },
  { id: "crm-new-account",    module: "crm",         label: "CRM: New Account",             href: "/crm?new=1",            icon: "plus",     keywords: ["new account", "create account", "crm"] },
  { id: "crm-pipeline",       module: "crm",         label: "CRM: Pipeline",                href: "/crm/pipeline",         icon: "kanban",   keywords: ["pipeline", "opportunities", "deals"] },
  { id: "crm-ai-intel",       module: "crm",         label: "CRM: AI Intelligence",         href: "/crm/ai-intelligence",  icon: "brain",    keywords: ["ai", "intelligence", "recommendations"] },
  // Finance
  { id: "finance-dashboard",  module: "finance",     label: "Finance: Dashboard",           href: "/finance",              icon: "dollar",   keywords: ["finance", "accounting", "dashboard"] },
  { id: "finance-invoices",   module: "finance",     label: "Finance: Invoices",            href: "/finance/invoices",     icon: "file",     keywords: ["invoices", "billing", "finance"] },
  { id: "finance-reports",    module: "finance",     label: "Finance: Reports",             href: "/finance/reports",      icon: "chart",    keywords: ["reports", "financial", "balance sheet"] },
  // HR
  { id: "hr-employees",       module: "hr",          label: "HR: Employees",                href: "/hr",                   icon: "users",    keywords: ["employees", "hr", "people"] },
  { id: "hr-payroll",         module: "hr",          label: "HR: Payroll Runs",             href: "/hr/payroll",           icon: "money",    keywords: ["payroll", "salary", "hr"] },
  { id: "hr-leave",           module: "hr",          label: "HR: Leave Calendar",           href: "/hr/leave",             icon: "calendar", keywords: ["leave", "vacation", "hr"] },
  // Projects
  { id: "projects-list",      module: "projects",    label: "Projects: All Projects",       href: "/projects",             icon: "folder",   keywords: ["projects", "tasks", "milestones"] },
  { id: "projects-gantt",     module: "projects",    label: "Projects: Gantt View",         href: "/projects/gantt",       icon: "gantt",    keywords: ["gantt", "timeline", "projects"] },
  { id: "projects-new",       module: "projects",    label: "Projects: New Project",        href: "/projects?new=1",       icon: "plus",     keywords: ["new project", "create project"] },
  // Tickets
  { id: "tickets-list",       module: "tickets",     label: "Tickets: All Tickets",         href: "/tickets",              icon: "ticket",   keywords: ["tickets", "support", "helpdesk"] },
  { id: "tickets-new",        module: "tickets",     label: "Tickets: New Ticket",          href: "/tickets?new=1",        icon: "plus",     keywords: ["new ticket", "create ticket", "support"] },
  { id: "tickets-sla",        module: "tickets",     label: "Tickets: SLA Configuration",  href: "/tickets/sla",          icon: "clock",    keywords: ["sla", "service level", "tickets"] },
  // Procurement
  { id: "procurement-pos",    module: "procurement", label: "Procurement: Purchase Orders", href: "/procurement",          icon: "cart",     keywords: ["purchase orders", "procurement", "po"] },
  { id: "procurement-inv",    module: "procurement", label: "Procurement: Inventory",       href: "/procurement/inventory",icon: "box",      keywords: ["inventory", "stock", "warehouse"] },
  // MRP
  { id: "mrp-boms",           module: "mrp",         label: "MRP: Bill of Materials",       href: "/mrp",                  icon: "layers",   keywords: ["bom", "bill of materials", "mrp"] },
  { id: "mrp-workorders",     module: "mrp",         label: "MRP: Work Orders",             href: "/mrp/work-orders",      icon: "wrench",   keywords: ["work orders", "manufacturing", "mrp"] },
  // Commerce
  { id: "commerce-orders",    module: "commerce",    label: "Commerce: Sales Orders",       href: "/commerce",             icon: "shopping", keywords: ["orders", "sales", "commerce"] },
  { id: "commerce-contracts", module: "commerce",    label: "Commerce: Contracts",          href: "/commerce/contracts",   icon: "file",     keywords: ["contracts", "agreements", "commerce"] },
  // Knowledge
  { id: "knowledge-articles", module: "knowledge",   label: "Knowledge: Articles",          href: "/knowledge",            icon: "book",     keywords: ["knowledge", "articles", "documentation"] },
  { id: "knowledge-new",      module: "knowledge",   label: "Knowledge: New Article",       href: "/knowledge?new=1",      icon: "plus",     keywords: ["new article", "write", "knowledge"] },
  // Quotations
  { id: "quotations-list",    module: "quotations",  label: "Quotations: All Quotes",       href: "/quotations",           icon: "file",     keywords: ["quotes", "quotations", "cpq"] },
  { id: "quotations-new",     module: "quotations",  label: "Quotations: New Quote",        href: "/quotations?new=1",     icon: "plus",     keywords: ["new quote", "create quote"] },
  // Settings
  { id: "settings-main",      module: "shell",       label: "Settings",                     href: "/settings",             icon: "gear",     keywords: ["settings", "configuration", "preferences"] },
  { id: "settings-appearance",module: "shell",       label: "Settings: Appearance",         href: "/settings/appearance",  icon: "palette",  keywords: ["appearance", "theme", "dark mode", "light mode"] },
  { id: "settings-team",      module: "shell",       label: "Settings: Team",               href: "/settings/team",        icon: "users",    keywords: ["team", "users", "members"] },
  { id: "settings-security",  module: "shell",       label: "Settings: Security",           href: "/settings/security",    icon: "lock",     keywords: ["security", "sso", "password"] },
  { id: "settings-billing",   module: "shell",       label: "Settings: Billing",            href: "/settings/billing",     icon: "credit",   keywords: ["billing", "plan", "subscription"] },
  // Workflows
  { id: "workflows-list",     module: "shell",       label: "Workflows",                    href: "/workflows",            icon: "flow",     keywords: ["workflows", "automation", "rules"] },
  { id: "workflows-new",      module: "shell",       label: "New Workflow",                 href: "/workflows/new",        icon: "plus",     keywords: ["new workflow", "create automation"] },
  // Reports
  { id: "reports-main",       module: "shell",       label: "Reports",                      href: "/reports",              icon: "chart",    keywords: ["reports", "analytics", "dashboards"] },
  // Approvals
  { id: "approvals-inbox",    module: "shell",       label: "Approvals Inbox",              href: "/approvals",            icon: "check",    keywords: ["approvals", "pending", "inbox"] },
  // Marketing
  { id: "marketing-campaigns",module: "marketing",   label: "Marketing: Campaigns",         href: "/marketing",            icon: "megaphone",keywords: ["campaigns", "marketing", "email"] },
];

router.get("/launcher/commands", (req: Request, res: Response) => {
  const q = ((req.query["q"] as string) ?? "").toLowerCase().trim();

  if (!q) {
    // Return top 20 commands when no query
    res.json({ commands: PLATFORM_COMMANDS.slice(0, 20) });
    return;
  }

  const results = PLATFORM_COMMANDS.filter((cmd) => {
    const labelMatch = cmd.label.toLowerCase().includes(q);
    const keywordMatch = cmd.keywords.some((kw) => kw.includes(q));
    return labelMatch || keywordMatch;
  });

  res.json({ commands: results.slice(0, 20) });
});

export default router;
