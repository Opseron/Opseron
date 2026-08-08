/**
 * KPI Role Visibility Rules
 *
 * Defines which KPI metrics each role can see.
 * Validates: Requirement 6.5 (role-based KPI visibility)
 */

export const ALL_KPI_METRICS = [
  // Revenue / financial KPIs
  "revenue",
  "cashflow",
  "accounts_receivable",
  "accounts_payable",
  "gross_margin",
  "net_profit",
  // Pipeline / sales KPIs
  "pipeline",
  "pipeline_value",
  "quote_win_rate",
  "lead_conversion",
  // Operational KPIs
  "inventory_turnover",
  "order_fulfillment",
  "ticket_sla",
  "project_delivery",
] as const;

export type KpiMetric = (typeof ALL_KPI_METRICS)[number];

export const FINANCIAL_KPIS: readonly string[] = [
  "revenue",
  "cashflow",
  "accounts_receivable",
  "accounts_payable",
  "gross_margin",
  "net_profit",
];

export const PIPELINE_REVENUE_KPIS: readonly string[] = [
  "pipeline",
  "pipeline_value",
  "quote_win_rate",
  "lead_conversion",
  "revenue",
];

/**
 * Role hierarchy for KPI visibility (more permissive → less permissive).
 * Used by the monotonicity PBT test.
 *
 * Note: Only roles with a clear superset relationship are included here.
 * - tenant_owner/admin see ALL KPIs (superset of everyone)
 * - finance_manager/accountant see financial KPIs
 * - sales/field_sales see pipeline+revenue KPIs
 * - report_viewer sees all KPIs (same as admin)
 *
 * The monotonicity property holds within each "branch":
 *   tenant_owner ⊇ finance_manager ⊇ accountant
 *   tenant_owner ⊇ sales ⊇ field_sales
 *   tenant_owner ⊇ report_viewer
 */
export const ROLE_PERMISSION_ORDER = [
  "tenant_owner",
  "admin",
  "report_viewer",
] as const;

export type KpiRole = (typeof ROLE_PERMISSION_ORDER)[number] | string;

/**
 * Returns the set of KPI metrics visible to a given role.
 * - tenant_owner, admin → all KPIs
 * - sales, field_sales → pipeline + revenue KPIs only
 * - finance_manager, accountant → financial KPIs only
 * - report_viewer → same as primary business role (defaults to all for safety)
 */
export function getVisibleMetrics(role: string, requestedMetrics: string[]): string[] {
  const allowed = getAllowedMetricsForRole(role);
  return requestedMetrics.filter((m) => allowed.includes(m));
}

export function getAllowedMetricsForRole(role: string): string[] {
  switch (role) {
    case "tenant_owner":
    case "admin":
      return [...ALL_KPI_METRICS];

    case "sales":
    case "field_sales":
      return [...PIPELINE_REVENUE_KPIS];

    case "finance_manager":
    case "accountant":
      return [...FINANCIAL_KPIS];

    case "report_viewer":
      // report_viewer gets same as primary business role — default to all
      return [...ALL_KPI_METRICS];

    default:
      // Unknown roles get all metrics (gateway should enforce role validity)
      return [...ALL_KPI_METRICS];
  }
}
