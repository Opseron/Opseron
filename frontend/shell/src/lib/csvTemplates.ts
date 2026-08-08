/**
 * CSV import templates for the onboarding wizard.
 * Each template defines headers and sample rows.
 */

export const CSV_TEMPLATES = {
  customers: {
    filename: "customers_import_template.csv",
    headers: ["companyName", "industry", "sizeTier", "website", "billingAddress"],
    sample: [
      ["Acme Corp", "Technology", "medium", "https://acme.com", "123 Main St, New York, NY 10001"],
      ["Global Industries", "Manufacturing", "large", "https://globalind.com", "456 Oak Ave, Chicago, IL 60601"],
    ],
  },
  contacts: {
    filename: "contacts_import_template.csv",
    headers: ["firstName", "lastName", "email", "phone", "jobTitle", "companyName"],
    sample: [
      ["John", "Smith", "john.smith@acme.com", "+1-555-0100", "CEO", "Acme Corp"],
      ["Jane", "Doe", "jane.doe@globalind.com", "+1-555-0200", "CFO", "Global Industries"],
    ],
  },
  products: {
    filename: "products_import_template.csv",
    headers: ["name", "description", "category", "unitOfMeasure", "lifecycleStatus"],
    sample: [
      ["Widget Pro", "Professional grade widget", "Hardware", "each", "active"],
      ["Service Package", "Annual maintenance service", "Services", "year", "active"],
    ],
  },
  employees: {
    filename: "employees_import_template.csv",
    headers: ["firstName", "lastName", "email", "employeeNumber", "hireDate", "jobTitle", "department", "employmentType"],
    sample: [
      ["Alice", "Johnson", "alice.johnson@company.com", "EMP001", "2024-01-15", "Software Engineer", "Engineering", "full_time"],
      ["Bob", "Williams", "bob.williams@company.com", "EMP002", "2024-02-01", "Sales Manager", "Sales", "full_time"],
    ],
  },
  chartOfAccounts: {
    filename: "chart_of_accounts_import_template.csv",
    headers: ["code", "name", "type", "isActive"],
    sample: [
      ["1000", "Cash and Cash Equivalents", "asset", "true"],
      ["1100", "Accounts Receivable", "asset", "true"],
      ["2000", "Accounts Payable", "liability", "true"],
      ["3000", "Owner's Equity", "equity", "true"],
      ["4000", "Revenue", "revenue", "true"],
      ["5000", "Cost of Goods Sold", "expense", "true"],
    ],
  },
} as const;

export type CsvTemplateKey = keyof typeof CSV_TEMPLATES;

/** Generate a CSV string from a template */
export function generateCsvTemplate(key: CsvTemplateKey): string {
  const tpl = CSV_TEMPLATES[key];
  const rows = [tpl.headers.join(","), ...tpl.sample.map(row => row.join(","))];
  return rows.join("\n");
}

/** Trigger a browser download of a CSV template */
export function downloadCsvTemplate(key: CsvTemplateKey): void {
  const tpl = CSV_TEMPLATES[key];
  const content = generateCsvTemplate(key);
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = tpl.filename;
  a.click();
  URL.revokeObjectURL(url);
}
