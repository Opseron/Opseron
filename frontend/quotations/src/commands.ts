/** Quotations module command palette registrations (R10) */
export interface PlatformCommand {
  id: string;
  label: string;
  href: string;
  icon?: string;
  keywords: string[];
}

export const commands: PlatformCommand[] = [
  { id: "quotations-list",      label: "Quotations: All Quotes",           href: "/quotations/list",          icon: "file",   keywords: ["quotes", "quotations", "cpq"] },
  { id: "quotations-new",       label: "Quotations: New Quote",            href: "/quotations/new",           icon: "plus",   keywords: ["new quote", "create quote", "cpq"] },
  { id: "quotations-builder",   label: "Quotations: Quote Builder",        href: "/quotations/builder",       icon: "edit",   keywords: ["quote builder", "cpq", "configure price"] },
  { id: "quotations-preview",   label: "Quotations: Quotes (open to preview)", href: "/quotations/list",      icon: "eye",    keywords: ["preview", "customer view", "quote pdf", "open quote"] },
  { id: "quotations-approvals", label: "Quotations: Approval queue",       href: "/quotations/approvals",     icon: "shield", keywords: ["approvals", "pending approval", "sign off"] },
  { id: "quotations-expiring",  label: "Quotations: Expiring quotes",      href: "/quotations/expiring",      icon: "clock",  keywords: ["expiring", "expiry", "valid until", "renew"] },
  { id: "quotations-analytics", label: "Quotations: Analytics",            href: "/quotations/analytics",     icon: "chart",  keywords: ["analytics", "metrics", "quote stats"] },
  { id: "quotations-win-loss",  label: "Quotations: Win/Loss",             href: "/quotations/win-loss",      icon: "chart",  keywords: ["win loss", "conversion rate", "closed deals"] },
  { id: "quotations-templates", label: "Quotations: Templates",            href: "/quotations/templates",     icon: "copy",   keywords: ["templates", "quote template"] },
  { id: "quotations-approved",  label: "Quotations: Approved Quotes",      href: "/quotations/list?status=approved", icon: "check", keywords: ["approved", "won quotes"] },
  { id: "quotations-pending",   label: "Quotations: Pending Quotes",       href: "/quotations/list?status=pending_approval", icon: "clock", keywords: ["pending", "awaiting approval"] },
  { id: "quotations-convert",   label: "Quotations: Convert to Order",     href: "/quotations/list?action=convert", icon: "arrow", keywords: ["convert", "order", "close deal"] },
  { id: "quotations-rules",     label: "Quotations: Pricing Rules",        href: "/quotations/cpq-rules",     icon: "tag",    keywords: ["pricing rules", "discounts", "cpq rules"] },
];
