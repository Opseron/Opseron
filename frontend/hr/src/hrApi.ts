import { useQuery } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";

export interface ApiErrorInfo {
  status: number;
  code: string;
  message: string;
}

/** Normalize ApiError (customFetch) and AxiosError (apiClient) into a common shape. */
export function getApiError(err: unknown): ApiErrorInfo {
  const e = err as {
    status?: number;
    data?: unknown;
    response?: { status?: number; data?: unknown };
    message?: string;
  };
  const body = (e.data ?? e.response?.data ?? {}) as { code?: string; error?: string; message?: string };
  return {
    status: e.status ?? e.response?.status ?? 0,
    code: body.code ?? "ERROR",
    message: body.error ?? body.message ?? e.message ?? "Request failed",
  };
}

/** Trigger a browser download of a Blob endpoint (CSV / PDF). */
export async function downloadBlob(url: string, filename: string): Promise<void> {
  const blob = await customFetch<Blob>(url, { responseType: "blob" });
  const objectUrl = URL.createObjectURL(blob as unknown as Blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(objectUrl);
}

// ── Entity types (people-svc /api/hr) ────────────────────────────────────────

export interface EmployeeRef {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  employeeNumber?: string | null;
}

export interface AttendanceRecord {
  id: string;
  tenantId: string;
  employeeId: string;
  date: string;
  clockIn?: string | null;
  clockOut?: string | null;
  totalHours?: string | null;
  status: string;
  breakMinutes: number;
  overtimeHours?: string | null;
  workType: string;
  source: string;
  latitude?: string | null;
  longitude?: string | null;
  shiftId?: string | null;
  notes?: string | null;
}

export interface OvertimeRequest {
  id: string;
  tenantId: string;
  employeeId: string;
  date: string;
  hours?: string | null;
  rateMultiplier?: string | null;
  reason?: string | null;
  status: string;
  approvedById?: string | null;
  approvedAt?: string | null;
}

export interface AttendanceCorrection {
  id: string;
  tenantId: string;
  attendanceId: string;
  employeeId?: string | null;
  requestedBy?: string | null;
  reason?: string | null;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  status: string;
  approvedById?: string | null;
  approvedAt?: string | null;
}

export interface Timesheet {
  id: string;
  tenantId: string;
  employeeId: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  totalHours: string;
  status: string;
  approvedById?: string | null;
  approvedAt?: string | null;
}

export interface Shift {
  id: string;
  tenantId: string;
  name: string;
  code?: string | null;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  isOvernight: boolean;
  weekdays: number[];
  branchId?: string | null;
  isActive: boolean;
}

export interface Holiday {
  id: string;
  tenantId: string;
  name: string;
  holidayDate: string;
  country?: string | null;
  region?: string | null;
  branchId?: string | null;
  isRecurring: boolean;
}

export interface LeaveType {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  category: string;
  isPaid: boolean;
  maxDaysPerYear?: string | null;
  carryOverMaxDays?: string | null;
  carryOverExpiryMonths?: number | null;
  requiresApproval: boolean;
  approvalLevels: number;
  minNoticeDays: number;
  isActive: boolean;
}

export interface LeaveBlackoutPeriod {
  id: string;
  tenantId: string;
  name: string;
  startDate: string;
  endDate: string;
  reason?: string | null;
  branchId?: string | null;
  departmentId?: string | null;
  isActive: boolean;
}

export interface LeaveRequestRow {
  id: string;
  tenantId: string;
  employeeId: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  durationDays: string | number;
  reason?: string | null;
  status: string;
  approvalLevel: number;
  requiredApprovalLevel: number;
  approvedById?: string | null;
  approvedAt?: string | null;
}

export interface LeaveApproval {
  id: string;
  tenantId: string;
  leaveRequestId: string;
  approverId?: string | null;
  level: number;
  decision: string;
  comment?: string | null;
  decidedAt?: string | null;
}

export interface LeaveBalance {
  employeeId: string;
  leaveType: string;
  year: number;
  balance: number;
  used: number;
  total: number;
  carriedOver?: boolean;
}

export interface PayrollRun {
  id: string;
  tenantId: string;
  runDate: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  currency: string;
  locked: boolean;
  version: number;
  previousRunId?: string | null;
  adjustmentRun: boolean;
  notes?: string | null;
  approvedById?: string | null;
  approvedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface PayrollApproval {
  id: string;
  tenantId: string;
  payrollRunId: string;
  approverId?: string | null;
  level: number;
  decision: string;
  comment?: string | null;
  decidedAt?: string | null;
}

export interface PayrollAdjustment {
  id: string;
  tenantId: string;
  payrollRunId: string;
  employeeId?: string | null;
  adjustmentType?: string | null;
  amount: string;
  reason?: string | null;
  createdBy?: string | null;
  createdAt?: string;
}

export interface PayrollRunDetail extends PayrollRun {
  approvals: PayrollApproval[];
  adjustments: PayrollAdjustment[];
  payslipCount: number;
}

export interface Payslip {
  id: string;
  tenantId: string;
  payrollRunId: string;
  employeeId: string;
  grossPay: string;
  earnings?: Record<string, unknown> | null;
  deductions: string;
  taxAmount: string;
  socialSecurityAmount: string;
  benefitsAmount: string;
  netPay: string;
  currency: string;
  paymentStatus: string;
  createdAt?: string;
}

export interface SalaryComponent {
  id: string;
  tenantId: string;
  employeeId: string;
  componentType: string;
  name: string;
  amount: string;
  isRecurring: boolean;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
}

// ── Shared employee helpers ──────────────────────────────────────────────────

export async function fetchEmployees(): Promise<EmployeeRef[]> {
  const raw = await customFetch<EmployeeRef[] | { items?: EmployeeRef[]; employees?: EmployeeRef[] }>(
    "/api/hr/employees",
  );
  return Array.isArray(raw) ? raw : (raw?.items ?? raw?.employees ?? []);
}

export function useEmployees() {
  return useQuery<EmployeeRef[]>({
    queryKey: ["hr-employees-list"],
    queryFn: fetchEmployees,
    staleTime: 120_000,
  });
}

export function useEmployeeMap() {
  return useQuery<Record<string, string>>({
    queryKey: ["hr-employee-map"],
    queryFn: async () => {
      const list = await fetchEmployees();
      const map: Record<string, string> = {};
      for (const e of list) {
        map[e.id] = `${e.firstName ?? ""} ${e.lastName ?? ""}`.trim() || e.email || e.id.slice(0, 8);
      }
      return map;
    },
    staleTime: 120_000,
  });
}
