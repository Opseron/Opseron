/** Procurement module command palette registrations (R10) */
export interface PlatformCommand {
  id: string;
  label: string;
  href: string;
  icon?: string;
  keywords: string[];
}

export const commands: PlatformCommand[] = [
  { id: "procurement-dashboard", label: "Procurement: Dashboard",        href: "/procurement",                       icon: "home",    keywords: ["procurement", "dashboard"] },
  { id: "procurement-new-po",    label: "Procurement: New Purchase Order", href: "/procurement/purchase-orders?new=1", icon: "plus",  keywords: ["new po", "create purchase order"] },
  { id: "procurement-pos",       label: "Procurement: Purchase Orders",  href: "/procurement/purchase-orders",       icon: "cart",    keywords: ["purchase orders", "po", "procurement"] },
  { id: "procurement-requests",  label: "Procurement: Purchase Requests",href: "/procurement/purchase-requests",     icon: "file",    keywords: ["purchase requests", "pr", "requisition"] },
  { id: "procurement-rfq",       label: "Procurement: RFQ List",         href: "/procurement/rfq",                   icon: "mail",    keywords: ["rfq", "request for quote", "vendor quotes"] },
  { id: "procurement-receipt",   label: "Procurement: Goods Receipt",    href: "/procurement/goods-receipt",         icon: "box",     keywords: ["goods receipt", "receiving", "delivery"] },
  { id: "procurement-inventory", label: "Procurement: Inventory Levels", href: "/procurement/inventory-levels",      icon: "layers",  keywords: ["inventory", "stock", "warehouse levels"] },
  { id: "procurement-warehouses",label: "Procurement: Warehouses",       href: "/procurement/warehouses",            icon: "building",keywords: ["warehouses", "bins", "putaway"] },
  { id: "procurement-shipments", label: "Procurement: Shipments",        href: "/procurement/shipments",             icon: "truck",   keywords: ["shipments", "delivery", "logistics"] },
  { id: "procurement-landed",    label: "Procurement: Landed Costs",     href: "/procurement/landed-costs",          icon: "dollar",  keywords: ["landed costs", "freight", "customs"] },
  { id: "procurement-match",     label: "Procurement: Three-Way Match",  href: "/procurement/three-way-match",       icon: "check",   keywords: ["three-way match", "invoice matching", "po match"] },
  { id: "procurement-trace",     label: "Procurement: Traceability",     href: "/procurement/traceability",          icon: "search",  keywords: ["traceability", "lot number", "serial number"] },
  { id: "procurement-forecast",  label: "Procurement: Demand Forecast",  href: "/procurement/demand-forecast",       icon: "chart",   keywords: ["demand forecast", "reorder", "planning"] },
  { id: "procurement-evaluations",label: "Procurement: Vendor Evaluations",href: "/procurement/vendor-evaluations",  icon: "star",    keywords: ["vendor evaluation", "supplier rating"] },
];
