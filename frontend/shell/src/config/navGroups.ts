/**
 * Primary module navigation groups — shared by desktop module nav and mobile bottom nav.
 */

export interface NavGroup {
  label: string;
  href: string;
  roles?: string[];
  moduleRoles?: string[];
  modules?: string[];
  locked?: boolean;
  children: Array<{ label: string; href: string; description: string; module?: string; section?: string }>;
}

export interface NavVisibilityUser {
  role?: string | null;
  permissions?: string[] | null;
  moduleRoles?: Record<string, string> | null;
}

function routeMatchesAllowed(route: string, allowedRoutes?: string[] | null): boolean {
  if (allowedRoutes == null) return true;
  return allowedRoutes.some((allowed) => route === allowed || route.startsWith(`${allowed}/`) || allowed.startsWith(`${route}/`));
}

function hasAnyAccessRole(user: NavVisibilityUser | null | undefined, roles?: string[], modules?: string[]): boolean {
  if (!roles || roles.length === 0) return true;
  const globalRole = user?.role ?? undefined;
  if (globalRole && roles.includes(globalRole)) return true;
  if (!modules || modules.length === 0) return false;
  return modules.some((moduleId) => {
    const moduleRole = user?.moduleRoles?.[moduleId];
    return !!moduleRole && roles.includes(moduleRole);
  });
}

function inferGroupRouteAccess(group: NavGroup, allowedRoutes?: string[] | null): boolean {
  const groupRoutes = [group.href, ...group.children.map((child) => child.href)];
  return groupRoutes.some((route) => routeMatchesAllowed(route, allowedRoutes));
}

export function buildNavGroups(t: (key: string, fallback: string) => string): NavGroup[] {
  return [
    { label: t("nav.home", "Home"), href: "/", children: [] },
    {
      label: t("nav.sales", "Sales"), href: "/leads",
      modules: ["leads", "quotations", "crm", "presales"],
      children: [
        { label: t("nav.salesOverview", "Sales overview"), href: "/leads", description: t("nav.salesOverviewDesc", "KPIs & pipeline snapshot"), module: "leads", section: t("nav.leads", "Leads") },
        { label: t("nav.leads", "Leads"), href: "/leads/list", description: t("nav.leadsListDesc", "Lead list"), module: "leads", section: t("nav.leads", "Leads") },
        { label: t("nav.pipeline", "Pipeline"), href: "/leads/pipeline", description: t("nav.pipelineDndDesc", "Drag-and-drop pipeline"), module: "leads", section: t("nav.leads", "Leads") },
        { label: t("nav.opportunities", "Opportunities"), href: "/leads/opportunities", description: t("nav.opportunitiesDesc", "Pipeline & deals"), module: "leads", section: t("nav.leads", "Leads") },
        { label: t("nav.forecasting", "Forecasting"), href: "/leads/forecast", description: t("nav.forecastingDesc", "Revenue forecast"), module: "leads", section: t("nav.leads", "Leads") },
        { label: t("nav.forecastManager", "Forecast Manager"), href: "/leads/forecast-manager", description: t("nav.forecastManagerDesc", "Manager override & quota"), module: "leads", section: t("nav.leads", "Leads") },
        { label: t("nav.winLoss", "Win / Loss"), href: "/leads/win-loss", description: t("nav.winLossDesc", "Win/loss analysis"), module: "leads", section: t("nav.leads", "Leads") },
        { label: t("nav.leadScoring", "Lead Scoring"), href: "/leads/scoring", description: t("nav.leadScoringDesc", "Lead score settings"), module: "leads", section: t("nav.leads", "Leads") },
        { label: t("nav.duplicateReview", "Duplicate Review"), href: "/leads/duplicates", description: t("nav.duplicateReviewDesc", "Detect & merge duplicates"), module: "leads", section: t("nav.leads", "Leads") },
        { label: t("nav.importLeads", "Import Leads"), href: "/leads/import", description: t("nav.importLeadsDesc", "CSV upload & mapping"), module: "leads", section: t("nav.leads", "Leads") },
        { label: t("nav.assignmentRules", "Assignment Rules"), href: "/leads/assignment-rules", description: t("nav.assignmentRulesDesc", "Lead routing rules"), module: "leads", section: t("nav.leads", "Leads") },
        { label: t("nav.quotations", "Quotations"), href: "/quotations", description: t("nav.quotationsDesc", "Quotes & proposals"), module: "quotations", section: t("nav.quotations", "Quotations") },
        { label: t("nav.approvals", "Approvals"), href: "/quotations/approvals", description: t("nav.approvalsDesc", "Pending approval queue"), module: "quotations", section: t("nav.quotations", "Quotations") },
        { label: t("nav.templates", "Templates"), href: "/quotations/templates", description: t("nav.templatesDesc", "Template library"), module: "quotations", section: t("nav.quotations", "Quotations") },
        { label: t("nav.analytics", "Analytics"), href: "/quotations/analytics", description: t("nav.quotationsAnalyticsDesc", "Win/loss & cycle time"), module: "quotations", section: t("nav.quotations", "Quotations") },
        { label: t("nav.expiringQuotes", "Expiring Quotes"), href: "/quotations/expiring", description: t("nav.expiringQuotesDesc", "Quotes expiring soon"), module: "quotations", section: t("nav.quotations", "Quotations") },
        { label: t("nav.quoteWinLoss", "Quote Win / Loss"), href: "/quotations/win-loss", description: "Win/loss analysis for quotes", module: "quotations", section: t("nav.quotations", "Quotations") },
        { label: t("nav.cpqRules", "CPQ Rules"), href: "/quotations/cpq-rules", description: "Configure-price-quote rules", module: "quotations", section: t("nav.quotations", "Quotations") },
        { label: t("nav.taxRates", "Tax Rates"), href: "/quotations/tax-rates", description: "Quote tax rate settings", module: "quotations", section: t("nav.quotations", "Quotations") },
        { label: t("nav.presales", "Pre-Sales"), href: "/presales", description: t("nav.presalesDesc", "Pre-sales overview"), module: "presales", section: t("nav.presales", "Pre-Sales") },
        { label: t("nav.engagements", "Engagements"), href: "/presales/engagements", description: t("nav.engagementsDesc", "All presales engagements"), module: "presales", section: t("nav.presales", "Pre-Sales") },
        { label: t("nav.bomBuilder", "BOM Builder"), href: "/presales/bom-builder", description: t("nav.bomBuilderDesc", "Bill of materials builder"), module: "presales", section: t("nav.presales", "Pre-Sales") },
        { label: t("nav.rfpTracker", "RFP Tracker"), href: "/presales/rfp-tracker", description: t("nav.rfpTrackerDesc", "Track RFP deadlines"), module: "presales", section: t("nav.presales", "Pre-Sales") },
        { label: t("nav.seWorkload", "SE Workload"), href: "/presales/se-workload", description: t("nav.seWorkloadDesc", "Sales Engineer utilization"), module: "presales", section: t("nav.presales", "Pre-Sales") },
      ],
    },
    {
      label: t("nav.crm", "CRM"), href: "/crm",
      modules: ["crm"],
      children: [
        { label: t("nav.dashboard", "Dashboard"), href: "/crm", description: "CRM overview", module: "crm", section: "CRM" },
        { label: t("nav.accounts", "Accounts"), href: "/crm/accounts", description: "Account management", module: "crm", section: "CRM" },
        { label: t("nav.contacts", "Contacts"), href: "/crm/contacts", description: "Contact management", module: "crm", section: "CRM" },
        { label: t("nav.crmDealPipeline", "Deal pipeline (CRM)"), href: "/crm/pipeline", description: "Opportunities tied to accounts", module: "crm", section: "CRM" },
        { label: t("nav.crmLeadRecords", "Lead records (CRM)"), href: "/crm/leads", description: "CRM lead list & conversion", module: "crm", section: "CRM" },
        { label: t("nav.activities", "Activities"), href: "/crm/activities", description: "Activity calendar", module: "crm", section: "CRM" },
        { label: t("nav.aiIntelligence", "AI Intelligence"), href: "/crm/ai-intelligence", description: "AI-powered deal insights", module: "crm", section: "CRM" },
        { label: t("nav.import", "CSV Import"), href: "/crm/import", description: "Import accounts and contacts from CSV", module: "crm", section: "CRM" },
        { label: t("nav.duplicates", "Duplicates"), href: "/crm/duplicates", description: "Find and merge duplicate records", module: "crm", section: "CRM" },
        { label: t("nav.segmentation", "Segmentation"), href: "/crm/segmentation", description: "Account segment labels", module: "crm", section: "CRM" },
        { label: t("nav.territories", "Territories"), href: "/crm/territories", description: "Territory rules & assignment", module: "crm", section: "CRM" },
        { label: t("nav.playbooks", "Playbooks"), href: "/crm/playbooks", description: "Sales playbooks & steps", module: "crm", section: "CRM" },
        { label: t("nav.nps", "NPS"), href: "/crm/nps", description: "Net Promoter Score surveys", module: "crm", section: "CRM" },
        { label: t("nav.crmReports", "CRM Reports"), href: "/crm/reports", description: "CRM-specific reports & dashboards", module: "crm", section: "CRM" },
        { label: t("nav.savedViews", "Saved Views"), href: "/crm/saved-views", description: "Saved list views & filters", module: "crm", section: "CRM" },
        { label: t("nav.favorites", "Favorites"), href: "/crm/favorites", description: "Bookmarked records", module: "crm", section: "CRM" },
        { label: t("nav.calendar", "Activity Calendar"), href: "/crm/calendar", description: "Calendar view of activities", module: "crm", section: "CRM" },
        { label: t("nav.emailSignatures", "Email Signatures"), href: "/crm/email-signatures", description: "Email signature templates", module: "crm", section: "CRM" },
      ],
    },
    {
      label: t("nav.marketing", "Marketing"), href: "/marketing",
      modules: ["marketing"],
      children: [
        { label: t("nav.campaigns", "Campaigns"), href: "/marketing/campaigns", description: "Marketing campaigns", module: "marketing", section: "Campaigns" },
        { label: t("nav.emailBuilder", "Email Builder"), href: "/marketing/email", description: "Email campaign builder", module: "marketing", section: "Campaigns" },
        { label: t("nav.automation", "Automation"), href: "/marketing/automation", description: "Trigger-based automation", module: "marketing", section: "Campaigns" },
        { label: t("nav.campaignCalendar", "Campaign Calendar"), href: "/marketing/calendar", description: "Campaign timeline view", module: "marketing", section: "Campaigns" },
        { label: t("nav.comparison", "Comparison"), href: "/marketing/compare", description: "Side-by-side metrics", module: "marketing", section: "Campaigns" },
        { label: t("nav.analytics", "Analytics"), href: "/marketing/analytics", description: "Campaign analytics", module: "marketing", section: "Analytics" },
        { label: t("nav.attribution", "Attribution"), href: "/marketing/attribution", description: "Multi-touch attribution", module: "marketing", section: "Analytics" },
        { label: t("nav.deliverability", "Deliverability"), href: "/marketing/deliverability", description: "Bounce rates & suppression", module: "marketing", section: "Analytics" },
        { label: t("nav.leadScoring", "Lead Scoring"), href: "/marketing/scoring", description: "Lead scoring rules", module: "marketing", section: "Scoring" },
        { label: t("nav.scoringModels", "Scoring Models"), href: "/marketing/scoring/models", description: "Multi-model scoring", module: "marketing", section: "Scoring" },
        { label: t("nav.execution", "Campaign Execution"), href: "/marketing/execution", description: "Campaign execution & progress", module: "marketing", section: "Campaigns" },
        { label: t("nav.emailTemplates", "Email Templates"), href: "/marketing/templates", description: "Email template library", module: "marketing", section: "Campaigns" },
      ],
    },
    {
      label: t("nav.projects", "Projects"), href: "/projects",
      modules: ["projects"],
      children: [
        { label: t("nav.allProjects", "All Projects"), href: "/projects/list", description: "Project overview", module: "projects", section: "Projects" },
        { label: t("nav.kanbanBoard", "Kanban Board"), href: "/projects/board", description: "Task kanban", module: "projects", section: "Projects" },
        { label: t("nav.ganttView", "Gantt View"), href: "/projects/gantt-view", description: "Gantt chart timeline", module: "projects", section: "Projects" },
        { label: t("nav.resourceBoard", "Resource Board"), href: "/projects/resource-board", description: "Resource allocation", module: "projects", section: "Projects" },
        { label: t("nav.budgetOverview", "Budget Overview"), href: "/projects/budget", description: "Budget vs actual", module: "projects", section: "Projects" },
        { label: t("nav.resourcePlanning", "Resource Planning"), href: "/projects/resources", description: "Team assignments", module: "projects", section: "Projects" },
        { label: t("nav.milestones", "Milestones"), href: "/projects/milestones-overview", description: "Track milestones", module: "projects", section: "Projects" },
        { label: t("nav.timeLog", "Time Log"), href: "/projects/time/log", description: "Log time on tasks", module: "projects", section: "Projects" },
        { label: t("nav.tasks", "Tasks Overview"), href: "/projects/tasks", description: "All project tasks overview", module: "projects", section: "Projects" },
        { label: t("nav.profitability", "Profitability"), href: "/projects/profitability", description: "Project profitability analysis", module: "projects", section: "Projects" },
      ],
    },
    {
      label: t("nav.support", "Support"), href: "/tickets",
      modules: ["tickets", "knowledge"],
      children: [
        { label: t("nav.tickets", "Tickets"), href: "/tickets", description: "Support tickets", module: "tickets", section: "Tickets" },
        { label: t("nav.slaManagement", "SLA Management"), href: "/tickets/sla", description: "SLA tracking", module: "tickets", section: "Tickets" },
        { label: t("nav.slaConfiguration", "SLA Configuration"), href: "/tickets/sla-configuration", description: "SLA policy editor", module: "tickets", section: "Tickets" },
        { label: t("nav.escalationRules", "Escalation Rules"), href: "/tickets/escalation", description: "Auto-escalation", module: "tickets", section: "Tickets" },
        { label: t("nav.agentWorkload", "Agent Workload"), href: "/tickets/agent-workload", description: "Workload dashboard", module: "tickets", section: "Tickets" },
        { label: t("nav.ticketTemplates", "Ticket Templates"), href: "/tickets/templates", description: "Pre-filled templates", module: "tickets", section: "Tickets" },
        { label: t("nav.customerPortal", "Customer Portal"), href: "/tickets/portal-config", description: "Portal settings", module: "tickets", section: "Tickets" },
        { label: t("nav.metrics", "Analytics"), href: "/tickets/analytics", description: "Ticket analytics", module: "tickets", section: "Tickets" },
        { label: t("nav.cannedResponses", "Canned Responses"), href: "/tickets/canned-responses", description: "Macros & quick replies", module: "tickets", section: "Tickets" },
        { label: t("nav.knowledge", "Knowledge Base"), href: "/knowledge", description: "Knowledge base", module: "knowledge", section: "Knowledge" },
        { label: t("nav.articles", "Articles"), href: "/knowledge/articles", description: "Browse articles", module: "knowledge", section: "Knowledge" },
        { label: t("nav.categories", "Categories"), href: "/knowledge/categories", description: "Article categories", module: "knowledge", section: "Knowledge" },
        { label: t("nav.helpPortalPublic", "Knowledge Portal"), href: "/knowledge/portal", description: "Knowledge portal view", module: "knowledge", section: "Knowledge" },
      ],
    },
    {
      label: t("nav.service", "Service"), href: "/service",
      modules: ["service"],
      children: [
        { label: t("nav.serviceOrders", "Service Orders"), href: "/service/list", description: "All service orders", module: "service" },
        { label: t("nav.newServiceOrder", "New Service Order"), href: "/service/new", description: "Create a field service order", module: "service" },
        { label: t("nav.dispatchBoard", "Dispatch Board"), href: "/service/dispatch", description: "Map-based dispatch", module: "service" },
        { label: t("nav.slaTracking", "SLA Tracking"), href: "/service/sla", description: "SLA deadlines & breach", module: "service" },
        { label: t("nav.maintenanceSchedule", "Maintenance Schedule"), href: "/service/maintenance", description: "Recurring maintenance", module: "service" },
        { label: t("nav.technicians", "Technicians"), href: "/service/technicians", description: "Technician management", module: "service" },
        { label: t("nav.equipment", "Equipment"), href: "/service/equipment", description: "Equipment registry", module: "service" },
        { label: t("nav.serviceSavedViews", "Saved Views"), href: "/service/saved-views", description: "Saved list views & filters", module: "service" },
        { label: t("nav.serviceFavorites", "Favorites"), href: "/service/favorites", description: "Bookmarked service records", module: "service" },
        { label: t("nav.serviceAiInsights", "AI Insights"), href: "/service/ai-insights", description: "AI-powered service insights", module: "service" },
      ],
    },
    {
      label: t("nav.finance", "Finance"), href: "/finance", roles: ["admin", "finance_manager"],
      modules: ["finance", "commerce"],
      children: [
        { label: t("nav.generalLedger", "General Ledger"), href: "/finance/ledger", description: "Chart of accounts & journals", module: "finance", section: "Accounting" },
        { label: t("nav.accountsPayable", "Accounts Payable"), href: "/finance/payable", description: "Vendor invoices & payments", module: "finance", section: "Accounting" },
        { label: t("nav.accountsReceivable", "Accounts Receivable"), href: "/finance/receivable", description: "Customer invoices", module: "finance", section: "Accounting" },
        { label: t("nav.bankReconciliation", "Bank Reconciliation"), href: "/finance/bank-reconciliation", description: "Bank reconciliation", module: "finance", section: "Accounting" },
        { label: t("nav.recurringEntries", "Recurring Entries"), href: "/finance/recurring-entries", description: "Automated journal entries", module: "finance", section: "Accounting" },
        { label: t("nav.expenseReports", "Expense Reports"), href: "/finance/expense-reports", description: "Submit & approve expenses", module: "finance", section: "Expenses" },
        { label: t("nav.fixedAssets", "Fixed Assets"), href: "/finance/fixed-assets", description: "Asset management", module: "finance", section: "Expenses" },
        { label: t("nav.budgets", "Budgets"), href: "/finance/budgets", description: "Budget management", module: "finance", section: "Expenses" },
        { label: t("nav.financialReports", "Financial Reports"), href: "/finance/reports", description: "Balance sheet, P&L, cash flow", module: "finance", section: "Reports" },
        { label: t("nav.taxConfiguration", "Tax Configuration"), href: "/finance/tax-configuration", description: "Tax rates & fiscal positions", module: "finance", section: "Reports" },
        { label: t("nav.exchangeRates", "Exchange Rates"), href: "/finance/exchange-rates", description: "Currency exchange rates", module: "finance", section: "Reports" },
        { label: t("nav.payments", "Payments"), href: "/finance/payments", description: "Payment register", module: "finance", section: "Accounting" },
        { label: t("nav.dunning", "Dunning"), href: "/finance/dunning", description: "Dunning & collections", module: "finance", section: "Accounting" },
        { label: t("nav.auditLog", "Audit Log"), href: "/finance/audit-log", description: "Journal audit trail", module: "finance", section: "Reports" },
        { label: t("nav.journalEntries", "Journal Entries"), href: "/finance/journal-entries", description: "Journal entry list", module: "finance", section: "Reports" },
        { label: t("nav.analyticAccounts", "Analytic Accounts"), href: "/finance/analytic-accounts", description: "Analytic dimensions", module: "finance", section: "Reports" },
        { label: t("nav.salesOrders", "Sales Orders"), href: "/commerce/orders", description: "Sales order lifecycle", module: "commerce", section: "Commerce" },
        { label: t("nav.commerceInvoices", "Commerce invoices"), href: "/commerce/invoices", description: "Order-based billing", module: "commerce", section: "Commerce" },
        { label: t("nav.contracts", "Contracts"), href: "/commerce/contracts", description: "Subscription & service contracts", module: "commerce", section: "Commerce" },
        { label: t("nav.revenueRecognition", "Revenue Recognition"), href: "/commerce/revenue-recognition", description: "Deferred revenue", module: "commerce", section: "Reports" },
        { label: t("nav.subscriptions", "Subscriptions"), href: "/commerce/subscriptions", description: "Subscription lifecycle", module: "commerce", section: "Commerce" },
        { label: t("nav.billingSchedules", "Billing Schedules"), href: "/commerce/billing-schedules", description: "Recurring billing schedules", module: "commerce", section: "Commerce" },
        { label: t("nav.returnOrders", "Return Orders"), href: "/commerce/return-orders", description: "Returns and refunds", module: "commerce", section: "Commerce" },
        { label: t("nav.advancedBilling", "Advanced Billing"), href: "/commerce/billing", description: "Usage-based billing", module: "commerce", section: "Commerce" },
      ],
    },
    {
      label: t("nav.operations", "Operations"), href: "/hr",
      modules: ["hr", "procurement", "catalog", "mrp", "vendors"],
      children: [
        { label: t("nav.hr", "HR"), href: "/hr", description: "Human resources", module: "hr", section: "HR" },
        { label: t("nav.employees", "Employees"), href: "/hr/employees", description: "Employee management", module: "hr", section: "HR" },
        { label: t("nav.payrollRuns", "Payroll Runs"), href: "/hr/payroll-runs", description: "Payroll run history", module: "hr", section: "HR" },
        { label: t("nav.leaveCalendar", "Leave Calendar"), href: "/hr/leave-calendar", description: "Team leave calendar", module: "hr", section: "HR" },
        { label: t("nav.recruitmentBoard", "Recruitment Board"), href: "/hr/recruitment-board", description: "Applicant pipeline", module: "hr", section: "HR" },
        { label: t("nav.performanceReviews", "Performance Reviews"), href: "/hr/performance-reviews", description: "Review cycles", module: "hr", section: "HR" },
        { label: t("nav.jobPostings", "Job Postings"), href: "/hr/job-postings", description: "Job postings & applicants", module: "hr", section: "HR" },
        { label: t("nav.leaveManagement", "Leave Management"), href: "/hr/leave", description: "Leave requests & balances", module: "hr", section: "HR" },
        { label: t("nav.deductionRules", "Deduction Rules"), href: "/hr/deduction-rules", description: "Payroll deduction configuration", module: "hr", section: "HR" },
        { label: t("nav.leaveAccrual", "Leave Accrual"), href: "/hr/leave-accrual", description: "Leave accrual rules & policies", module: "hr", section: "HR" },
        { label: t("nav.orgChart", "Org Chart"), href: "/hr/org-chart", description: "Organization chart", module: "hr", section: "HR" },
        { label: t("nav.procurement", "Procurement"), href: "/procurement", description: "Procurement & purchasing", module: "procurement", section: "Supply Chain" },
        { label: t("nav.purchaseOrders", "Purchase Orders"), href: "/procurement/purchase-orders", description: "Purchase orders", module: "procurement", section: "Supply Chain" },
        { label: t("nav.purchaseRequests", "Purchase Requests"), href: "/procurement/purchase-requests", description: "Purchase requisitions", module: "procurement", section: "Supply Chain" },
        { label: t("nav.rfq", "RFQ"), href: "/procurement/rfq", description: "Requests for quotation", module: "procurement", section: "Supply Chain" },
        { label: t("nav.goodsReceipt", "Goods Receipt"), href: "/procurement/goods-receipt", description: "Receive goods against POs", module: "procurement", section: "Supply Chain" },
        { label: t("nav.inventoryLevels", "Inventory Levels"), href: "/procurement/inventory-levels", description: "Stock levels", module: "procurement", section: "Supply Chain" },
        { label: t("nav.warehouses", "Warehouses"), href: "/procurement/warehouses", description: "Warehouse & bin management", module: "procurement", section: "Supply Chain" },
        { label: t("nav.shipments", "Shipments"), href: "/procurement/shipments", description: "Shipment tracking", module: "procurement", section: "Supply Chain" },
        { label: t("nav.landedCosts", "Landed Costs"), href: "/procurement/landed-costs", description: "Freight & customs costs", module: "procurement", section: "Supply Chain" },
        { label: t("nav.threeWayMatch", "Three-Way Match"), href: "/procurement/three-way-match", description: "PO / receipt / invoice match", module: "procurement", section: "Supply Chain" },
        { label: t("nav.traceability", "Traceability"), href: "/procurement/traceability", description: "Lot & serial number trace", module: "procurement", section: "Supply Chain" },
        { label: t("nav.demandForecast", "Demand Forecast"), href: "/procurement/demand-forecast", description: "Demand forecasting", module: "procurement", section: "Supply Chain" },
        { label: t("nav.vendorEvaluations", "Vendor Evaluations"), href: "/procurement/vendor-evaluations", description: "Vendor scoring", module: "procurement", section: "Supply Chain" },
        { label: t("nav.vendors", "Vendors"), href: "/vendors", description: "Vendor management", module: "vendors", section: "Supply Chain" },
        { label: t("nav.vendorsList", "Vendors List"), href: "/vendors/list", description: "Vendor master data", module: "vendors", section: "Supply Chain" },
        { label: t("nav.rfqManagement", "RFQ Management"), href: "/vendors/rfq", description: "Request for quotation", module: "vendors", section: "Supply Chain" },
        { label: t("nav.vendorScorecards", "Vendor scorecards"), href: "/vendors/evaluations", description: "Vendor scoring in Vendors module", module: "vendors", section: "Supply Chain" },
        { label: t("nav.vendorPortal", "Vendor Portal"), href: "/vendors/portal", description: "Vendor self-service portal", module: "vendors", section: "Supply Chain" },
        { label: t("nav.catalog", "Catalog"), href: "/catalog", description: "Product catalog", module: "catalog", section: "Supply Chain" },
        { label: t("nav.catalogProducts", "Catalog — Products"), href: "/catalog/products", description: "Product list", module: "catalog", section: "Supply Chain" },
        { label: t("nav.catalogSkus", "Catalog — SKUs"), href: "/catalog/skus", description: "Stock keeping units", module: "catalog", section: "Supply Chain" },
        { label: t("nav.catalogPricingTiers", "Catalog — Pricing tiers"), href: "/catalog/pricing-tiers", description: "Volume & tier pricing", module: "catalog", section: "Supply Chain" },
        { label: t("nav.catalogBundles", "Catalog — Bundles"), href: "/catalog/bundles", description: "Product bundles", module: "catalog", section: "Supply Chain" },
        { label: t("nav.catalogBulkImport", "Catalog — Bulk import"), href: "/catalog/bulk-import", description: "CSV catalog import", module: "catalog", section: "Supply Chain" },
        { label: t("nav.catalogVolumePricing", "Catalog — Volume pricing"), href: "/catalog/volume-pricing", description: "Volume-based pricing tiers", module: "catalog", section: "Supply Chain" },
        { label: t("nav.catalogBulkExport", "Catalog — Bulk export"), href: "/catalog/bulk-export", description: "CSV catalog export", module: "catalog", section: "Supply Chain" },
        { label: t("nav.mrp", "MRP"), href: "/mrp", description: "Manufacturing", module: "mrp", section: "Supply Chain" },
        { label: t("nav.boms", "BOMs"), href: "/mrp/boms", description: "Bill of materials", module: "mrp", section: "Supply Chain" },
        { label: t("nav.workOrders", "Work Orders"), href: "/mrp/work-orders", description: "Production work orders", module: "mrp", section: "Supply Chain" },
        { label: t("nav.workOrderBoard", "Work Order Board"), href: "/mrp/work-order-board", description: "Work order kanban", module: "mrp", section: "Supply Chain" },
        { label: t("nav.qualityInspections", "Quality Inspections"), href: "/mrp/quality-inspections", description: "QC inspections", module: "mrp", section: "Supply Chain" },
        { label: t("nav.capacityCalendar", "Capacity Calendar"), href: "/mrp/capacity-calendar", description: "Capacity calendar view", module: "mrp", section: "Supply Chain" },
        { label: t("nav.capacityPlanning", "Capacity Planning"), href: "/mrp/capacity-planning", description: "Work center utilization", module: "mrp", section: "Supply Chain" },
        { label: t("nav.mrpRuns", "MRP Runs"), href: "/mrp/mrp-run", description: "Material requirements runs", module: "mrp", section: "Supply Chain" },
        { label: t("nav.workCenters", "Work Centers"), href: "/mrp/work-centers", description: "Work centers & routings", module: "mrp", section: "Supply Chain" },
        { label: t("nav.ncrs", "NCRs"), href: "/mrp/ncrs", description: "Non-conformance reports", module: "mrp", section: "Supply Chain" },
        { label: t("nav.capa", "CAPA"), href: "/mrp/capa", description: "Corrective actions", module: "mrp", section: "Supply Chain" },
        { label: t("nav.inspectionPlans", "Inspection Plans"), href: "/mrp/inspection-plans", description: "Inspection plan library", module: "mrp", section: "Supply Chain" },
        { label: t("nav.mrpRunDetail", "MRP Run Detail"), href: "/mrp/mrp-run-detail", description: "Planned order details", module: "mrp", section: "Supply Chain" },
      ],
    },
    {
      label: t("nav.reports", "Reports"), href: "/reports", roles: ["admin", "manager"],
      children: [
        { label: t("nav.dashboards", "Dashboards"), href: "/reports", description: "Analytics dashboards" },
        { label: t("nav.scheduled", "Scheduled"), href: "/reports/scheduled", description: "Scheduled reports" },
        { label: t("nav.builder", "Builder"), href: "/reports/builder", description: "Custom report builder" },
        { label: t("nav.dashboardsManager", "Dashboards Manager"), href: "/reports/dashboards", description: "Dashboard CRUD & templates" },
        { label: t("nav.kpiManager", "KPI Manager"), href: "/reports/kpis", description: "KPI definitions & thresholds" },
        { label: t("nav.analyticsStudio", "Analytics Studio"), href: "/reports/analytics", description: "Trend & cross-module analytics" },
        { label: t("nav.aiInsights", "AI Insights"), href: "/reports/ai-insights", description: "AI forecasts & anomaly detection" },
        { label: t("nav.execCommandCenter", "Exec Command Center"), href: "/reports/exec", description: "C-suite command dashboards" },
      ],
    },
    {
      label: t("nav.admin", "Admin"), href: "/config", roles: ["admin"],
      children: [
        { label: t("nav.config", "Configuration"), href: "/config", description: "System configuration" },
        { label: t("nav.customFields", "Custom Fields"), href: "/config/custom-fields", description: "Custom field definitions", module: "config" },
        { label: t("nav.customObjects", "Custom Objects"), href: "/config/custom-objects", description: "Custom object definitions", module: "config" },
        { label: t("nav.forms", "Forms"), href: "/config/forms", description: "Form builder & layouts", module: "config" },
        { label: t("nav.approvalWorkflows", "Approval Workflows"), href: "/config/approval-workflows", description: "Approval workflow definitions", module: "config" },
        { label: t("nav.featureFlags", "Feature Flags"), href: "/config/feature-flags", description: "Toggle features on/off", module: "config" },
        { label: t("nav.jobs", "Scheduled Jobs"), href: "/config/jobs", description: "Background job scheduler", module: "config" },
        { label: t("nav.notifications", "Notifications"), href: "/notifications", description: "Alerts & mentions" },
        { label: t("nav.notificationSettings", "Notification Settings"), href: "/notifications/settings", description: "Configure notification preferences" },
        { label: t("nav.notificationDigest", "Digest Settings"), href: "/notifications/digest", description: "Email digest configuration" },
        { label: t("nav.approvals", "Approvals"), href: "/approvals", description: "Pending approval requests" },
        { label: t("nav.workInbox", "Work Inbox"), href: "/work", description: "Unified operational queue" },
        { label: t("nav.activityFeed", "Activity Feed"), href: "/activity", description: "Global activity feed & mentions" },
        { label: t("nav.workflows", "Workflows"), href: "/workflows", description: "Workflow automation engine" },
        { label: t("nav.integrations", "Integrations"), href: "/developer/integrations", description: "Microsoft 365, Salesforce & more" },
        { label: t("nav.apiKeys", "API Keys"), href: "/developer/api-keys", description: "API key management" },
        { label: t("nav.webhooks", "Webhooks"), href: "/developer/webhooks", description: "Webhook endpoints" },
        { label: t("nav.webhookDlq", "Webhook DLQ"), href: "/developer/webhooks/dlq", description: "Dead letter queue" },
        { label: t("nav.oauthApps", "OAuth Apps"), href: "/developer/oauth-apps", description: "OAuth app registrations" },
        { label: t("nav.plugins", "Plugins"), href: "/developer/plugins", description: "Plugin management" },
        { label: t("nav.etl", "ETL Pipelines"), href: "/developer/etl", description: "ETL pipeline builder" },
        { label: t("nav.eventStream", "Event Stream"), href: "/developer/events", description: "Real-time event stream" },
        { label: t("nav.extensions", "Extensions"), href: "/developer/extensions", description: "Extension marketplace" },
        { label: t("nav.dsarRequests", "DSAR Requests"), href: "/compliance/dsar-requests", description: "Data subject requests" },
        { label: t("nav.erasureRequests", "Erasure Requests"), href: "/compliance/erasure-requests", description: "Right to erasure" },
        { label: t("nav.consentRecords", "Consent Records"), href: "/compliance/consent-records", description: "Consent management" },
        { label: t("nav.riskAssessments", "Risk Assessments"), href: "/compliance/risk-assessments", description: "Data protection impact" },
        { label: t("nav.checklists", "Checklists"), href: "/compliance/checklists", description: "Audit checklists" },
        { label: t("nav.complianceAuditLog", "Audit Log"), href: "/compliance/audit-log", description: "Compliance audit trail" },
      ],
    },
  ];
}

export interface FilterNavOptions {
  role: string;
  allowedRoutes: string[] | null;
  selectedModules: string[] | undefined;
  tier?: "free" | "paid";
  tierBlockedModules?: string[];
}

function childAllowedForUser(
  child: NavGroup["children"][number],
  user: NavVisibilityUser,
  allowedRoutes: string[] | null,
  selectedModules: string[] | undefined,
  tier: "free" | "paid",
  blocked: Set<string>,
): boolean {
  const shouldBlock = (module?: string): boolean => !!module && blocked.has(module);
  if (shouldBlock(child.module)) return false;
  if (tier === "free") {
    if (child.href === "/reports/scheduled" || child.href === "/reports/builder") return false;
    if (child.href === "/crm/ai-intelligence") return false;
    if (child.href === "/marketing/scoring" || child.href === "/marketing/scoring/models") return false;
  }
  if (!routeMatchesAllowed(child.href, allowedRoutes)) return false;
  if (selectedModules && selectedModules.length > 0 && child.module && !selectedModules.includes(child.module)) return false;
  if (child.module) {
    const globalRole = user.role ?? "";
    const moduleRole = user.moduleRoles?.[child.module] ?? "";
    const hasPermission = (user.permissions ?? []).some((p) => p === `${child.module}:read` || p === `${child.module}:write` || p === `${child.module}:admin`);
    const effectiveRole = globalRole === "admin" ? "admin" : moduleRole;
    if (!effectiveRole && !hasPermission) return false;
    if (globalRole === "viewer" && !hasPermission && !moduleRole) return false;
  }
  return true;
}

/** Same visibility rules as `GlobalModuleNav` in App.tsx */
export function filterVisibleNavGroups(groups: NavGroup[], opts: FilterNavOptions & { user?: NavVisibilityUser | null }): NavGroup[] {
  const { role, allowedRoutes, selectedModules, tier = "paid", tierBlockedModules = [], user } = opts;
  const blocked = new Set(tierBlockedModules);
  const accessUser = user ?? { role, permissions: [], moduleRoles: {} };

  return groups
    .filter(g => {
      if (!hasAnyAccessRole(accessUser, g.roles, g.modules)) return false;
      if (g.modules?.some((m) => blocked.has(m))) {
        return tier === "free";
      }
      if (!inferGroupRouteAccess(g, allowedRoutes)) {
        return false;
      }
      if (g.modules && selectedModules && selectedModules.length > 0) {
        return g.modules.some(m => selectedModules.includes(m));
      }
      return true;
    })
    .map(g => {
      const filteredChildren = g.children.filter((c) =>
        childAllowedForUser(c, accessUser, allowedRoutes, selectedModules, tier, blocked),
      );
      if (tier === "free" && g.modules?.some((m) => blocked.has(m))) {
        return { ...g, children: [], locked: true };
      }
      if (g.children.length > 0 && filteredChildren.length === 0) return null;
      return { ...g, children: filteredChildren, locked: false };
    })
    .filter(<T>(g: T | null): g is T => g !== null);
}
