/**
 * Settings Section Registry
 * Defines all settings sections with their module requirements.
 * Sections with requiredModules.length === 0 are always visible.
 * Sections with requiredModules are only shown when the tenant has at least one of those modules selected.
 */

export interface SettingsSection {
  id: string;
  label: string;
  href: string;
  /** Roles that can see this section. If empty, all roles can see it. */
  roles?: string[];
  /** If true, only admins see this section (shown with ADMIN badge). */
  adminOnly?: boolean;
  /**
   * Module identifiers required for this section to appear.
   * Empty array = always visible (no module requirement).
   * Non-empty = visible only when tenant has at least one of these modules selected.
   */
  requiredModules: string[];
  /** Subtitle shown in the content area header */
  subtitle?: string;
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  // ── Always visible ──────────────────────────────────────────────────────────
  {
    id: "profile",
    label: "My Profile",
    href: "/settings/profile",
    requiredModules: [],
    subtitle: "Personal information and preferences",
  },
  {
    id: "notifications",
    label: "Notifications",
    href: "/settings/notifications",
    requiredModules: [],
    subtitle: "Notification preferences",
  },
  {
    id: "security",
    label: "Security",
    href: "/settings/security",
    requiredModules: [],
    subtitle: "Security settings",
  },
  {
    id: "appearance",
    label: "Appearance",
    href: "/settings/appearance",
    requiredModules: [],
    subtitle: "Appearance and theme",
  },
  // ── Admin-only, always visible ───────────────────────────────────────────────
  {
    id: "team",
    label: "Users & Roles",
    href: "/settings/team",
    adminOnly: true,
    roles: ["admin", "manager"],
    requiredModules: [],
    subtitle: "Manage users and their roles",
  },
  {
    id: "organization",
    label: "Organization",
    href: "/settings/organization",
    adminOnly: true,
    roles: ["admin"],
    requiredModules: [],
    subtitle: "Organization settings and configuration",
  },
  {
    id: "modules",
    label: "Modules",
    href: "/settings/modules",
    adminOnly: true,
    roles: ["admin"],
    requiredModules: [],
    subtitle: "Enable or disable modules for your organisation",
  },
  {
    id: "billing",
    label: "Billing",
    href: "/settings/billing",
    adminOnly: true,
    roles: ["admin", "billing_admin"],
    requiredModules: [],
    subtitle: "Billing and subscription",
  },
  {
    id: "permissions",
    label: "Permissions",
    href: "/settings/permissions",
    adminOnly: true,
    roles: ["admin"],
    requiredModules: [],
    subtitle: "Role-based access control policies",
  },
  {
    id: "abac",
    label: "ABAC Policies",
    href: "/settings/abac",
    adminOnly: true,
    roles: ["admin"],
    requiredModules: [],
    subtitle: "Attribute-based access control policies",
  },
  {
    id: "branches",
    label: "Branches & Regions",
    href: "/settings/branches",
    adminOnly: true,
    roles: ["admin"],
    requiredModules: [],
    subtitle: "Enterprise tenant hierarchy — branches, regions, divisions",
  },
  {
    id: "audit",
    label: "Audit log",
    href: "/settings/audit",
    adminOnly: true,
    roles: ["admin", "compliance_officer"],
    requiredModules: [],
    subtitle: "Audit log and activity history",
  },
  {
    id: "integrations",
    label: "API Keys",
    href: "/settings/integrations",
    adminOnly: true,
    roles: ["admin", "developer"],
    requiredModules: [],
    subtitle: "API keys and integrations",
  },
  {
    id: "import",
    label: "Data import",
    href: "/settings/import",
    adminOnly: true,
    roles: ["admin"],
    requiredModules: [],
    subtitle: "Import data into the system",
  },
  {
    id: "wizard",
    label: "Setup Wizard",
    href: "/onboarding",
    adminOnly: true,
    roles: ["admin"],
    requiredModules: [],
    subtitle: "Re-run the setup wizard",
  },
  // ── Module-dependent sections ────────────────────────────────────────────────
  {
    id: "finance",
    label: "Finance",
    href: "/settings/finance",
    adminOnly: true,
    roles: ["admin", "finance_manager"],
    requiredModules: ["finance"],
    subtitle: "Fiscal year, currency, and tax settings",
  },
  {
    id: "hr",
    label: "HR",
    href: "/settings/hr",
    adminOnly: true,
    roles: ["admin", "hr_manager"],
    requiredModules: ["hr"],
    subtitle: "HR configuration and policies",
  },
  {
    id: "crm",
    label: "CRM",
    href: "/settings/crm",
    adminOnly: true,
    roles: ["admin", "sales", "manager"],
    requiredModules: ["crm", "leads"],
    subtitle: "CRM pipeline and contact configuration",
  },
  {
    id: "tickets",
    label: "Support",
    href: "/settings/tickets",
    adminOnly: true,
    roles: ["admin", "support_engineer", "manager"],
    requiredModules: ["tickets"],
    subtitle: "Support configuration and SLA policies",
  },
  {
    id: "marketing",
    label: "Marketing",
    href: "/settings/marketing",
    adminOnly: true,
    roles: ["admin", "marketing_manager"],
    requiredModules: ["marketing"],
    subtitle: "Marketing configuration",
  },
  {
    id: "commerce",
    label: "Commerce",
    href: "/settings/commerce",
    adminOnly: true,
    roles: ["admin", "finance_manager"],
    requiredModules: ["commerce"],
    subtitle: "Commerce and subscription billing configuration",
  },
  {
    id: "procurement",
    label: "Procurement",
    href: "/settings/procurement",
    adminOnly: true,
    roles: ["admin", "procurement_manager"],
    requiredModules: ["procurement"],
    subtitle: "Procurement and vendor configuration",
  },
  {
    id: "service",
    label: "Field Service",
    href: "/settings/service",
    adminOnly: true,
    roles: ["admin", "manager"],
    requiredModules: ["service"],
    subtitle: "Field service and technician configuration",
  },
  {
    id: "sla",
    label: "SLA policies",
    href: "/settings/sla",
    adminOnly: true,
    roles: ["admin"],
    requiredModules: ["tickets", "service"],
    subtitle: "Service level agreement policies",
  },
  {
    id: "territories",
    label: "Territories",
    href: "/settings/territories",
    adminOnly: true,
    roles: ["admin"],
    requiredModules: ["crm", "leads", "sales"],
    subtitle: "Territory management",
  },
  {
    id: "approval",
    label: "Approval chains",
    href: "/settings/approval",
    adminOnly: true,
    roles: ["admin"],
    requiredModules: [],
    subtitle: "Approval chain configuration",
  },
  {
    id: "workflow",
    label: "Workflow automation",
    href: "/workflows",
    adminOnly: true,
    roles: ["admin"],
    requiredModules: [],
    subtitle: "Workflow automation rules",
  },
];
