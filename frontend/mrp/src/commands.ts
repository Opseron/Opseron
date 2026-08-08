/** MRP module command palette registrations (R10) */
export interface PlatformCommand {
  id: string;
  label: string;
  href: string;
  icon?: string;
  keywords: string[];
}

export const commands: PlatformCommand[] = [
  { id: "mrp-dashboard",    label: "MRP: Dashboard",            href: "/mrp",                icon: "home",    keywords: ["mrp", "manufacturing", "dashboard"] },
  { id: "mrp-boms",         label: "MRP: Bill of Materials",    href: "/mrp/boms",           icon: "layers",  keywords: ["bom", "bill of materials", "components"] },
  { id: "mrp-new-bom",      label: "MRP: New BOM",              href: "/mrp/boms?new=1",     icon: "plus",    keywords: ["new bom", "create bom"] },
  { id: "mrp-workorders",   label: "MRP: Work Orders",          href: "/mrp/work-orders",    icon: "wrench",  keywords: ["work orders", "manufacturing", "production"] },
  { id: "mrp-capacity",     label: "MRP: Capacity Planning",    href: "/mrp/capacity-planning", icon: "chart", keywords: ["capacity", "planning", "work centers"] },
  { id: "mrp-runs",         label: "MRP: MRP Runs",             href: "/mrp/mrp-run",        icon: "play",    keywords: ["mrp run", "material requirements", "planning"] },
  { id: "mrp-quality",      label: "MRP: Quality Inspections",  href: "/mrp/quality-inspections", icon: "check", keywords: ["quality", "inspections", "qc"] },
  { id: "mrp-ncrs",         label: "MRP: NCRs",                  href: "/mrp/ncrs",                 icon: "alert", keywords: ["ncr", "nonconformance", "nonconformances", "defect"] },
  { id: "mrp-new-ncr",      label: "MRP: New NCR",               href: "/mrp/ncrs?new=1",           icon: "plus",  keywords: ["new ncr", "create ncr", "nonconformance"] },
  { id: "mrp-capa",         label: "MRP: CAPA",                  href: "/mrp/capa",                 icon: "wrench", keywords: ["capa", "corrective action", "preventive action"] },
  { id: "mrp-inspection-plans", label: "MRP: Inspection Plans",  href: "/mrp/inspection-plans",     icon: "check", keywords: ["inspection plan", "sampling", "quality plan"] },
  { id: "mrp-workcenters",  label: "MRP: Work Centers",         href: "/mrp/work-centers",   icon: "building",keywords: ["work centers", "machines", "resources"] },
  { id: "mrp-new-wo",       label: "MRP: New Work Order",       href: "/mrp/work-orders?new=1",icon: "plus",  keywords: ["new work order", "create work order"] },
  { id: "mrp-calendar",     label: "MRP: Capacity Calendar",    href: "/mrp/capacity-calendar", icon: "calendar",keywords: ["calendar", "capacity calendar", "schedule"] },
  { id: "mrp-reports",      label: "MRP: Production Board",     href: "/mrp/work-order-board", icon: "chart", keywords: ["production reports", "manufacturing stats", "board"] },
];
