/**
 * registerAllWidgets.ts — thin orchestrator
 *
 * Each module registers its own widgets via its `src/widgets.ts` file.
 * This file simply imports each module's widgets.ts to trigger registration,
 * and handles the command palette registrations that remain shell-level concerns.
 *
 * To add a new module's widgets: add a single import line below.
 * Requirements: 7.3, 7.4, 7.5
 */

import { commandRegistry } from "./commandRegistry";
import { commands as crmCommands } from "../../../crm/src/commands";
import { commands as hrCommands } from "../../../hr/src/commands";
import { commands as projectsCommands } from "../../../projects/src/commands";
import { commands as ticketsCommands } from "../../../tickets/src/commands";
import { commands as procurementCommands } from "../../../procurement/src/commands";
import { commands as mrpCommands } from "../../../mrp/src/commands";
import { commands as commerceCommands } from "../../../commerce/src/commands";
import { commands as knowledgeCommands } from "../../../knowledge/src/commands";
import { commands as quotationsCommands } from "../../../quotations/src/commands";
import { commands as financeCommands } from "../../../finance/src/commands";
import { commands as marketingCommands } from "../../../marketing/src/commands";
import { commands as leadsCommands } from "../../../leads/src/commands";
import { commands as serviceCommands } from "../../../service/src/commands";

// ── Command palette registrations (shell-level) ───────────────────────────────
commandRegistry.register(crmCommands, "crm");
commandRegistry.register(hrCommands, "hr");
commandRegistry.register(projectsCommands, "projects");
commandRegistry.register(ticketsCommands, "tickets");
commandRegistry.register(procurementCommands, "procurement");
commandRegistry.register(mrpCommands, "mrp");
commandRegistry.register(commerceCommands, "commerce");
commandRegistry.register(knowledgeCommands, "knowledge");
commandRegistry.register(quotationsCommands, "quotations");
commandRegistry.register(financeCommands, "finance");
commandRegistry.register(marketingCommands, "marketing");
commandRegistry.register(leadsCommands, "leads");
commandRegistry.register(serviceCommands, "service");

commandRegistry.register([
  { id: "shell-settings",      label: "Settings",               href: "/settings",            icon: "gear",     keywords: ["settings", "configuration"] },
  { id: "shell-appearance",    label: "Settings: Appearance",   href: "/settings/appearance", icon: "palette",  keywords: ["appearance", "theme", "dark mode"] },
  { id: "shell-team",          label: "Settings: Team",         href: "/settings/team",       icon: "users",    keywords: ["team", "users", "members"] },
  { id: "shell-security",      label: "Settings: Security",     href: "/settings/security",   icon: "lock",     keywords: ["security", "sso", "password"] },
  { id: "shell-billing",       label: "Settings: Billing",      href: "/settings/billing",    icon: "credit",   keywords: ["billing", "plan", "subscription"] },
  { id: "shell-work",          label: "Work Inbox",             href: "/work",                icon: "inbox",    keywords: ["work", "inbox", "tasks", "queue"] },
  { id: "shell-workflows",     label: "Workflows",              href: "/workflows",           icon: "flow",     keywords: ["workflows", "automation"] },
  { id: "shell-reports",       label: "Reports",                href: "/reports",             icon: "chart",    keywords: ["reports", "analytics"] },
  { id: "shell-approvals",     label: "Approval Chains",        href: "/settings/approval",   icon: "check",    keywords: ["approvals", "approval chain", "pending"] },
  { id: "shell-notifications", label: "Notifications",          href: "/notifications",       icon: "bell",     keywords: ["notifications", "alerts"] },
  { id: "shell-shortcuts",     label: "Keyboard Shortcuts",     href: "?shortcuts=1",         icon: "keyboard", keywords: ["shortcuts", "keyboard", "hotkeys"] },
], "shell");

// ── Per-module widget registrations ──────────────────────────────────────────
// All 22 application modules have widgets.ts files registered here.
// The 3 infrastructure modules (auth, shared, shell) do not expose widgets.
// Each module exports ≥2 KPI widgets satisfying REQ-ARCH-05 / AC-20.
import "../../../leads/src/widgets";
import "../../../crm/src/widgets";
import "../../../finance/src/widgets";
import "../../../hr/src/widgets";
import "../../../tickets/src/widgets";
import "../../../projects/src/widgets";
import "../../../procurement/src/widgets";
import "../../../marketing/src/widgets";
import "../../../mrp/src/widgets";
import "../../../commerce/src/widgets";
import "../../../catalog/src/widgets";
import "../../../service/src/widgets";
import "../../../knowledge/src/widgets";
import "../../../compliance/src/widgets";
import "../../../quotations/src/widgets";
import "../../../presales/src/widgets";
import "../../../developer/src/widgets";
import "../../../config/src/widgets";
import "../../../reports/src/widgets";
import "../../../notifications/src/widgets";
import "../../../collaboration/src/widgets";
import "../../../vendors/src/widgets";
