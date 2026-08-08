import { useQuery } from "@tanstack/react-query";
import api from "@shared/lib/apiClient";

export interface HrEmployeeOption {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email: string;
  status: string;
  department?: string | null;
  jobTitle?: string | null;
}

/** Resolves an employee list response regardless of the envelope shape. */
export function extractEmployeeRows(raw: unknown): HrEmployeeOption[] {
  if (Array.isArray(raw)) return raw as HrEmployeeOption[];
  const obj = raw as { items?: unknown; employees?: unknown } | null;
  if (obj?.items && Array.isArray(obj.items)) return obj.items as HrEmployeeOption[];
  if (obj?.employees && Array.isArray(obj.employees)) return obj.employees as HrEmployeeOption[];
  return [];
}

export function useHrEmployees() {
  return useQuery<HrEmployeeOption[]>({
    queryKey: ["hr-employees", "options"],
    queryFn: () => api.get("/api/hr/employees").then(r => extractEmployeeRows(r.data)),
    staleTime: 120_000,
  });
}

export function employeeDisplayName(
  e: { firstName?: string; lastName?: string; email?: string } | undefined,
): string {
  if (!e) return "—";
  return [e.firstName, e.lastName].filter(Boolean).join(" ") || e.email || "Employee";
}
