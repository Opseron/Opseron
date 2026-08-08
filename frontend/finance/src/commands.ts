/** Finance module command palette registrations (R10) */
export interface PlatformCommand {
  id: string;
  label: string;
  href: string;
  icon?: string;
  keywords: string[];
}

export const commands: PlatformCommand[] = [
  { id: "finance-dashboard",   label: "Finance: Dashboard",          href: "/finance",                icon: "dollar",  keywords: ["finance", "accounting", "dashboard"] },
  { id: "finance-invoices",    label: "Finance: Invoices",           href: "/finance/receivable",       icon: "file",    keywords: ["invoices", "billing", "accounts receivable"] },
  { id: "finance-new-invoice", label: "Finance: New Invoice",        href: "/finance/receivable?new=1", icon: "plus",    keywords: ["new invoice", "create invoice"] },
  { id: "finance-payments",    label: "Finance: Payments",           href: "/finance/payments",       icon: "credit",  keywords: ["payments", "receipts", "cash"] },
  { id: "finance-journal",     label: "Finance: Journal Entries",    href: "/finance/journal-entries", icon: "book",    keywords: ["journal entries", "gl", "general ledger"] },
  { id: "finance-reports",     label: "Finance: Financial Reports",  href: "/finance/reports",        icon: "chart",   keywords: ["reports", "balance sheet", "income statement"] },
  { id: "finance-coa",         label: "Finance: Chart of Accounts",  href: "/finance/accounts",       icon: "list",    keywords: ["chart of accounts", "coa", "accounts"] },
  { id: "finance-tax",         label: "Finance: Tax Configuration",  href: "/finance/tax-configuration", icon: "percent", keywords: ["tax", "vat", "tva", "fiscal"] },
  { id: "finance-reconcile",   label: "Finance: Bank Reconciliation",href: "/finance/bank-reconciliation", icon: "check", keywords: ["reconciliation", "bank", "matching"] },
  { id: "finance-budgets",     label: "Finance: Budgets",            href: "/finance/budgets",        icon: "target",  keywords: ["budgets", "planning", "forecast"] },
];
