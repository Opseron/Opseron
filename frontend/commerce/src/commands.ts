/** Commerce module command palette registrations (R10) */
export interface PlatformCommand {
  id: string;
  label: string;
  href: string;
  icon?: string;
  keywords: string[];
}

export const commands: PlatformCommand[] = [
  { id: "commerce-orders",    label: "Commerce: Sales Orders",   href: "/commerce/orders",       icon: "shopping",keywords: ["orders", "sales orders", "commerce"] },
  { id: "commerce-new-order", label: "Commerce: New Order",      href: "/commerce/orders?new=1", icon: "plus",    keywords: ["new order", "create order"] },
  { id: "commerce-contracts", label: "Commerce: Contracts",      href: "/commerce/contracts",    icon: "file",    keywords: ["contracts", "agreements"] },
  { id: "commerce-returns",   label: "Commerce: Return Orders",  href: "/commerce/return-orders", icon: "undo",   keywords: ["returns", "refunds", "rma"] },
  { id: "commerce-invoices",  label: "Commerce: Invoices",       href: "/commerce/invoices",     icon: "receipt", keywords: ["invoices", "billing"] },
  { id: "commerce-customers", label: "Commerce: Customers",      href: "/commerce/contracts",    icon: "users",   keywords: ["customers", "clients", "contracts"] },
  { id: "commerce-pricing",   label: "Commerce: Pricing",        href: "/commerce/billing",      icon: "tag",     keywords: ["pricing", "price lists", "billing"] },
  { id: "commerce-analytics", label: "Commerce: Analytics",      href: "/commerce/revenue-recognition", icon: "chart", keywords: ["analytics", "revenue", "sales stats"] },
  { id: "commerce-new-contract",label: "Commerce: New Contract", href: "/commerce/contracts?new=1",icon: "plus", keywords: ["new contract", "create contract"] },
  { id: "commerce-shipments", label: "Commerce: Shipments",      href: "/commerce/orders",       icon: "truck",   keywords: ["shipments", "delivery", "fulfillment"] },
];
