const FINANCE_SERVICE_URL = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";

async function safeFetch(url: string, headers: Record<string, string>): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function safeFetchFinance(path: string, headers: Record<string, string>): Promise<unknown> {
  return safeFetch(`${FINANCE_SERVICE_URL}/api/finance${path}`, headers);
}

export async function fetchInvoices(
  path: string,
  tenantId: string,
  userId: string
): Promise<unknown[]> {
  const headers = { "x-tenant-id": tenantId, "x-user-id": userId, "Content-Type": "application/json" };
  const data = await safeFetchFinance(path, headers);
  return (data as unknown[]) ?? [];
}

export async function fetchBudget(
  budgetId: string,
  tenantId: string,
  userId: string
): Promise<Record<string, unknown> | null> {
  const headers = { "x-tenant-id": tenantId, "x-user-id": userId, "Content-Type": "application/json" };
  return (await safeFetchFinance(`/budgets/${budgetId}`, headers)) as Record<string, unknown> | null;
}

export async function fetchExpenseReport(
  reportId: string,
  tenantId: string,
  userId: string
): Promise<Record<string, unknown> | null> {
  const headers = { "x-tenant-id": tenantId, "x-user-id": userId, "Content-Type": "application/json" };
  return (await safeFetchFinance(`/expense-reports/${reportId}`, headers)) as Record<string, unknown> | null;
}

export async function fetchCustomerAR(
  customerId: string,
  tenantId: string,
  userId: string
): Promise<Record<string, unknown> | null> {
  const headers = { "x-tenant-id": tenantId, "x-user-id": userId, "Content-Type": "application/json" };
  return (await safeFetchFinance(`/stats/ar-aging?customerId=${customerId}`, headers)) as Record<string, unknown> | null;
}
