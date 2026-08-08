/** Field service module command palette registrations */
export interface PlatformCommand {
  id: string;
  label: string;
  href: string;
  icon?: string;
  keywords: string[];
}

export const commands: PlatformCommand[] = [
  { id: "service-dashboard",   label: "Service: Dashboard",        href: "/service",              icon: "layout",  keywords: ["field service", "fsm", "operations"] },
  { id: "service-orders",      label: "Service: Orders",         href: "/service/list",         icon: "clipboard", keywords: ["work orders", "service orders"] },
  { id: "service-new",         label: "Service: New Order",        href: "/service/new",          icon: "plus",    keywords: ["create order", "schedule"] },
  { id: "service-dispatch",    label: "Service: Dispatch",       href: "/service/dispatch",     icon: "map",     keywords: ["dispatch", "routing", "map"] },
  { id: "service-equipment",   label: "Service: Equipment",      href: "/service/equipment",    icon: "wrench",  keywords: ["assets", "install base"] },
  { id: "service-maintenance", label: "Service: Maintenance",    href: "/service/maintenance",  icon: "calendar", keywords: ["preventive", "pm"] },
  { id: "service-technicians", label: "Service: Technicians",    href: "/service/technicians", icon: "users",   keywords: ["techs", "crews"] },
  { id: "service-sla",         label: "Service: SLA Tracking",    href: "/service/sla",          icon: "clock",   keywords: ["sla", "breach", "deadlines"] },
];
