/**
 * Shared React Query hooks for hr-service.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

export const hrKeys = {
  employees:        (p?: Record<string, string>) => ["hr-employees", p] as const,
  employee:         (id: string)                 => ["hr-employees", "detail", id] as const,
  employeePayslips: (id: string)                 => ["hr-employees", "payslips", id] as const,
  employeeLeave:    (id: string)                 => ["hr-employees", "leave", id] as const,
  employeePerf:     (id: string)                 => ["hr-employees", "performance", id] as const,
  employeeDocs:     (id: string)                 => ["hr-employees", "documents", id] as const,
  payrollRuns:      (p?: Record<string, string>) => ["hr-payroll-runs", p] as const,
  payrollRun:       (id: string)                 => ["hr-payroll-runs", "detail", id] as const,
  payslips:         (runId: string)              => ["hr-payslips", runId] as const,
  leaveRequests:    (p?: Record<string, string>) => ["hr-leave-requests", p] as const,
  leaveAccrualRules:()                           => ["hr-leave-accrual-rules"] as const,
  deductionRules:   ()                           => ["hr-deduction-rules"] as const,
  jobPostings:      (p?: Record<string, string>) => ["hr-job-postings", p] as const,
  performanceReviews:(p?: Record<string, string>)=> ["hr-performance-reviews", p] as const,
  orgChart:         ()                           => ["hr-org-chart"] as const,
  departments:      ()                           => ["hr-departments"] as const,
  recruitmentBoard: ()                           => ["hr-recruitment-board"] as const,
};

// ─── Employees hooks ──────────────────────────────────────────────────────────

export function useHrEmployees(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: hrKeys.employees(params),
    queryFn: () => customFetch<unknown>(`/api/hr/employees${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useHrEmployee(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: hrKeys.employee(id),
    queryFn: () => customFetch<unknown>(`/api/hr/employees/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateHrEmployee(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/hr/employees", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: hrKeys.employees() }),
    ...(options as object),
  });
}

export function useUpdateHrEmployee(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/hr/employees/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { id } = vars as { id: string };
      qc.invalidateQueries({ queryKey: hrKeys.employee(id) });
      qc.invalidateQueries({ queryKey: hrKeys.employees() });
    },
    ...(options as object),
  });
}

export function useHrEmployeePayslips(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: hrKeys.employeePayslips(id),
    queryFn: () => customFetch<unknown>(`/api/hr/employees/${id}/payslips`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useHrEmployeeLeave(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: hrKeys.employeeLeave(id),
    queryFn: () => customFetch<unknown>(`/api/hr/employees/${id}/leave`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useHrEmployeePerformance(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: hrKeys.employeePerf(id),
    queryFn: () => customFetch<unknown>(`/api/hr/employees/${id}/performance`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useHrEmployeeDocuments(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: hrKeys.employeeDocs(id),
    queryFn: () => customFetch<unknown>(`/api/hr/employees/${id}/documents`),
    enabled: !!id,
    ...(options as object),
  });
}

// ─── Payroll hooks ────────────────────────────────────────────────────────────

export function useHrPayrollRuns(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: hrKeys.payrollRuns(params),
    queryFn: () => customFetch<unknown>(`/api/hr/payroll-runs${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useHrPayrollRun(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: hrKeys.payrollRun(id),
    queryFn: () => customFetch<unknown>(`/api/hr/payroll-runs/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateHrPayrollRun(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/hr/payroll-runs", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: hrKeys.payrollRuns() }),
    ...(options as object),
  });
}

export function useHrPayslips(runId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: hrKeys.payslips(runId),
    queryFn: () => customFetch<unknown>(`/api/hr/payroll-runs/${runId}/payslips`),
    enabled: !!runId,
    ...(options as object),
  });
}

// ─── Leave hooks ──────────────────────────────────────────────────────────────

export function useHrLeaveRequests(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: hrKeys.leaveRequests(params),
    queryFn: () => customFetch<unknown>(`/api/hr/leave-requests${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateHrLeaveRequest(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/hr/leave-requests", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: hrKeys.leaveRequests() }),
    ...(options as object),
  });
}

export function useApproveHrLeaveRequest(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/hr/leave-requests/${id}/approve`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: hrKeys.leaveRequests() }),
    ...(options as object),
  });
}

export function useHrLeaveAccrualRules(options?: UseQueryOptions) {
  return useQuery({
    queryKey: hrKeys.leaveAccrualRules(),
    queryFn: () => customFetch<unknown>("/api/hr/leave-accrual-rules"),
    ...(options as object),
  });
}

export function useCreateHrLeaveAccrualRule(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/hr/leave-accrual-rules", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: hrKeys.leaveAccrualRules() }),
    ...(options as object),
  });
}

// ─── Deduction Rules hooks ────────────────────────────────────────────────────

export function useHrDeductionRules(options?: UseQueryOptions) {
  return useQuery({
    queryKey: hrKeys.deductionRules(),
    queryFn: () => customFetch<unknown>("/api/hr/deduction-rules"),
    ...(options as object),
  });
}

export function useCreateHrDeductionRule(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/hr/deduction-rules", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: hrKeys.deductionRules() }),
    ...(options as object),
  });
}

// ─── Recruitment hooks ────────────────────────────────────────────────────────

export function useHrJobPostings(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: hrKeys.jobPostings(params),
    queryFn: () => customFetch<unknown>(`/api/hr/job-postings${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateHrJobPosting(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/hr/job-postings", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: hrKeys.jobPostings() }),
    ...(options as object),
  });
}

export function useHrRecruitmentBoard(options?: UseQueryOptions) {
  return useQuery({
    queryKey: hrKeys.recruitmentBoard(),
    queryFn: () => customFetch<unknown>("/api/hr/recruitment/board"),
    ...(options as object),
  });
}

// ─── Performance Reviews hooks ────────────────────────────────────────────────

export function useHrPerformanceReviews(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: hrKeys.performanceReviews(params),
    queryFn: () => customFetch<unknown>(`/api/hr/performance-reviews${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useCreateHrPerformanceReview(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/hr/performance-reviews", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: hrKeys.performanceReviews() }),
    ...(options as object),
  });
}

// ─── Org Chart & Departments hooks ───────────────────────────────────────────

export function useHrOrgChart(options?: UseQueryOptions) {
  return useQuery({
    queryKey: hrKeys.orgChart(),
    queryFn: () => customFetch<unknown>("/api/hr/org-chart"),
    ...(options as object),
  });
}

export function useHrDepartments(options?: UseQueryOptions) {
  return useQuery({
    queryKey: hrKeys.departments(),
    queryFn: () => customFetch<unknown>("/api/hr/departments"),
    ...(options as object),
  });
}

export function useCreateHrDepartment(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/hr/departments", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: hrKeys.departments() }),
    ...(options as object),
  });
}

// ─── Leave requests alias ─────────────────────────────────────────────────────

/** Alias: list leave requests — used by LeaveCalendar.tsx */
export function useListLeaveRequests(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: ["hr-leave-requests", params],
    queryFn: () => customFetch<unknown>(`/api/hr/leave-requests${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}
