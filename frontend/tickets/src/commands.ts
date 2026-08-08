/** Tickets module command palette registrations (R10) */
export interface PlatformCommand {
  id: string;
  label: string;
  href: string;
  icon?: string;
  keywords: string[];
}

export const commands: PlatformCommand[] = [
  { id: "tickets-list",       label: "Tickets: All Tickets",         href: "/tickets/list",              icon: "ticket",  keywords: ["tickets", "support", "helpdesk"] },
  { id: "tickets-new",        label: "Tickets: New Ticket",          href: "/tickets/new",               icon: "plus",    keywords: ["new ticket", "create ticket", "report issue"] },
  { id: "tickets-sla",        label: "Tickets: SLA Tracking",       href: "/tickets/sla",               icon: "clock",   keywords: ["sla", "deadlines", "breaches", "tracking"] },
  { id: "tickets-sla-policies", label: "Tickets: SLA Configuration", href: "/tickets/sla-configuration", icon: "settings", keywords: ["sla", "policy", "response time", "targets"] },
  { id: "tickets-escalation", label: "Tickets: Escalation Rules",    href: "/tickets/escalation",        icon: "alert",   keywords: ["escalation", "rules", "priority"] },
  { id: "tickets-portal",     label: "Tickets: Portal Config",       href: "/tickets/portal-config",    icon: "globe",   keywords: ["portal", "customer portal", "self-service"] },
  { id: "tickets-templates", label: "Tickets: Ticket Templates",    href: "/tickets/templates",        icon: "file",    keywords: ["templates", "canned ticket"] },
  { id: "tickets-canned",    label: "Tickets: Canned Responses",    href: "/tickets/canned-responses", icon: "message", keywords: ["canned", "macros", "replies"] },
  { id: "tickets-workload",  label: "Tickets: Agent Workload",       href: "/tickets/agent-workload",   icon: "users",   keywords: ["workload", "agents", "capacity"] },
  { id: "tickets-metrics",   label: "Tickets: Analytics",            href: "/tickets/analytics",       icon: "chart",   keywords: ["analytics", "metrics", "performance"] },
  { id: "tickets-bulk",      label: "Tickets: Bulk Actions",         href: "/tickets/list?bulk=1",       icon: "layers",  keywords: ["bulk", "mass update", "batch"] },
  { id: "tickets-my",        label: "Tickets: My Tickets",           href: "/tickets/list?assignedToId=me", icon: "user", keywords: ["my tickets", "assigned to me"] },
  { id: "tickets-open",      label: "Tickets: Open Tickets",         href: "/tickets/list?status=open", icon: "inbox",   keywords: ["open tickets", "unresolved"] },
];
