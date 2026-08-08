import React from "react";
import { Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { KeyboardShortcutsPanel, useKeyboardShortcutsPanel } from "@shared/components/KeyboardShortcutsPanel";
import { useRegisterModuleNav } from "@shared/hooks/useRegisterModuleNav";
import type { ModuleNavBridgeItem } from "@shared/lib/moduleNavBridge";

const HR_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard",           route: "/hr" },
  { label: "My Profile",          route: "/hr/me" },
  { label: "Employees",           route: "/hr/employees" },
  { label: "Job Postings",        route: "/hr/job-postings" },
  { label: "Payroll",             route: "/hr/payroll-runs" },
  { label: "Leave",               route: "/hr/leave" },
  { label: "Deduction Rules",     route: "/hr/deduction-rules" },
  { label: "Leave Calendar",      route: "/hr/leave-calendar" },
  { label: "Leave Accrual",       route: "/hr/leave-accrual" },
  { label: "Recruitment",         route: "/hr/recruitment-board" },
  { label: "Interviews",          route: "/hr/interviews" },
  { label: "Offers",              route: "/hr/offers" },
  { label: "Performance",         route: "/hr/performance-reviews" },
  { label: "Benefits",            route: "/hr/benefits" },
  { label: "Learning",            route: "/hr/learning" },
  { label: "Assets",              route: "/hr/assets" },
  { label: "Org Chart",           route: "/hr/org-chart" },
  { label: "Reports",             route: "/reports" },
];

const HrDashboard        = React.lazy(() => import("./pages/Dashboard"));
const EmployeesList      = React.lazy(() => import("./pages/EmployeesList"));
const EmployeeDetail     = React.lazy(() => import("./pages/EmployeeDetail"));
const EmployeeOverview   = React.lazy(() => import("./pages/employee-tabs/EmployeeOverview"));
const EmployeePayslips   = React.lazy(() => import("./pages/employee-tabs/EmployeePayslips"));
const EmployeeLeave      = React.lazy(() => import("./pages/employee-tabs/EmployeeLeave"));
const EmployeePerformance = React.lazy(() => import("./pages/employee-tabs/EmployeePerformance"));
const EmployeeDocuments  = React.lazy(() => import("./pages/employee-tabs/EmployeeDocuments"));
const LeaveManagement    = React.lazy(() => import("./pages/LeaveManagement"));
const DeductionRules  = React.lazy(() => import("./pages/DeductionRules"));
const OrgChart        = React.lazy(() => import("./pages/OrgChart"));
const LeaveAccrualRules = React.lazy(() => import("./pages/LeaveAccrualRules"));
const JobPostingsList = React.lazy(() => import("./pages/JobPostingsList"));
const JobPostingDetail = React.lazy(() => import("./pages/JobPostingDetail"));
const PayrollRuns     = React.lazy(() => import("./pages/PayrollRuns"));
const PayslipDetail   = React.lazy(() => import("./pages/PayslipDetail"));
const LeaveCalendar   = React.lazy(() => import("./pages/LeaveCalendar"));
const RecruitmentBoard = React.lazy(() => import("./pages/RecruitmentBoard"));
const PerformanceReviews = React.lazy(() => import("./pages/PerformanceReviews"));
const Attendance        = React.lazy(() => import("./pages/Attendance"));
const TimeConfig        = React.lazy(() => import("./pages/TimeConfig"));
const Interviews      = React.lazy(() => import("./pages/Interviews"));
const Offers          = React.lazy(() => import("./pages/Offers"));
const Benefits        = React.lazy(() => import("./pages/Benefits"));
const Learning        = React.lazy(() => import("./pages/Learning"));
const Assets          = React.lazy(() => import("./pages/Assets"));
const MyProfile       = React.lazy(() => import("./pages/MyProfile"));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

const HR_SHORTCUTS = [
  { keys: ["N"], description: "New Employee" },
  { keys: ["Ctrl", "K"], description: "Open Command Palette" },
  { keys: ["?"], description: "Show Keyboard Shortcuts" },
  { keys: ["G", "E"], description: "Go to Employees" },
  { keys: ["G", "P"], description: "Go to Payroll" },
  { keys: ["G", "L"], description: "Go to Leave Calendar" },
  { keys: ["G", "R"], description: "Go to Recruitment Board" },
  { keys: ["G", "V"], description: "Go to Performance Reviews" },
  { keys: ["G", "A"], description: "Go to Attendance" },
  { keys: ["G", "C"], description: "Go to Time Config" },
  { keys: ["Esc"], description: "Close modal / panel" },
  { keys: ["/"], description: "Focus search" },
];

export default function App() {
  const { open: shortcutsOpen, setOpen: setShortcutsOpen } = useKeyboardShortcutsPanel();
  useRegisterModuleNav("hr", HR_SUBNAV, "tabs");
  return (
    <QueryClientProvider client={queryClient}>
      <div className="module-layout">
        <main className="module-content">
          <React.Suspense fallback={<div className="op-spinner op-spinner--md" style={{ margin: "4rem auto" }} />}>
            <Routes>
              <Route index element={<HrDashboard />} />
              <Route path="employees" element={<EmployeesList />} />
              <Route path="employees/:id" element={<EmployeeDetail />}>
                <Route index element={<EmployeeOverview />} />
                <Route path="overview"    element={<EmployeeOverview />} />
                <Route path="payslips"    element={<EmployeePayslips />} />
                <Route path="leave"       element={<EmployeeLeave />} />
                <Route path="performance" element={<EmployeePerformance />} />
                <Route path="documents"   element={<EmployeeDocuments />} />
              </Route>
              <Route path="leave"       element={<LeaveManagement />} />
              <Route path="deduction-rules" element={<DeductionRules />} />
              <Route path="org-chart"      element={<OrgChart />} />
              <Route path="leave-accrual"  element={<LeaveAccrualRules />} />
              <Route path="job-postings"     element={<JobPostingsList />} />
              <Route path="job-postings/:id" element={<JobPostingDetail />} />
              <Route path="payroll-runs"   element={<PayrollRuns />} />
              <Route path="payroll-runs/:runId/payslips" element={<PayslipDetail />} />
              <Route path="leave-calendar" element={<LeaveCalendar />} />
              <Route path="recruitment-board" element={<RecruitmentBoard />} />
              <Route path="interviews" element={<Interviews />} />
              <Route path="offers" element={<Offers />} />
              <Route path="performance-reviews" element={<PerformanceReviews />} />
              <Route path="attendance" element={<Attendance />} />
              <Route path="time-config" element={<TimeConfig />} />
              <Route path="benefits" element={<Benefits />} />
              <Route path="learning" element={<Learning />} />
              <Route path="assets" element={<Assets />} />
              <Route path="me" element={<MyProfile />} />
            </Routes>
          </React.Suspense>
        </main>
        <KeyboardShortcutsPanel
          open={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
          moduleName="HR"
          shortcuts={HR_SHORTCUTS}
        />
      </div>
    </QueryClientProvider>
  );
}
