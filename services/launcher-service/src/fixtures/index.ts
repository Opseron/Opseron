import moroccoSme from "./morocco-sme.json";
import saasCompany from "./saas-company.json";
import manufacturing from "./manufacturing.json";
import retail from "./retail.json";
import professionalServices from "./professional-services.json";

export interface PackChartOfAccountEntry {
  code: string;
  name: string;
  type: "asset" | "liability" | "equity" | "revenue" | "expense";
  class: number;
}

export interface PackTaxRule {
  name: string;
  rate: number;
  locale: string;
  category: string;
}

export interface PackWorkflowCondition {
  field: string;
  operator: string;
  value: unknown;
}

export interface PackWorkflowAction {
  type: string;
  [key: string]: unknown;
}

export interface PackWorkflowRule {
  name: string;
  trigger: string;
  conditions: PackWorkflowCondition[];
  actions: PackWorkflowAction[];
}

export interface PackCustomField {
  name: string;
  label: string;
  dataType: string;
  required: boolean;
  options?: string[];
  relatedEntity?: string;
}

export interface PackCustomFieldGroup {
  entityType: string;
  fields: PackCustomField[];
}

export interface PackDashboardWidget {
  type: "kpi" | "chart" | "list";
  metric: string;
  title: string;
  chartType?: string;
}

export interface PackDashboard {
  name: string;
  widgets: PackDashboardWidget[];
}

export interface PackDefinition {
  chartOfAccounts: PackChartOfAccountEntry[];
  taxRules: PackTaxRule[];
  workflowRules: PackWorkflowRule[];
  customFields: PackCustomFieldGroup[];
  dashboards: PackDashboard[];
  modules: string[];
  topModulesForIndustry: string[];
}

export interface BusinessPackFixture {
  packId: string;
  version: string;
  name: string;
  industry: string;
  definition: PackDefinition;
}

export const businessPackFixtures: BusinessPackFixture[] = [
  moroccoSme as BusinessPackFixture,
  saasCompany as BusinessPackFixture,
  manufacturing as BusinessPackFixture,
  retail as BusinessPackFixture,
  professionalServices as BusinessPackFixture,
];

export const businessPackFixtureMap: Record<string, BusinessPackFixture> =
  Object.fromEntries(businessPackFixtures.map((p) => [p.packId, p]));
