/** HR module command palette registrations (R10) */
export interface PlatformCommand {
  id: string;
  label: string;
  href: string;
  icon?: string;
  keywords: string[];
}

export const commands: PlatformCommand[] = [
  { id: "hr-employees",    label: "HR: Employees",         href: "/hr/employees",    icon: "users",    keywords: ["employees", "staff", "hr"] },
  { id: "hr-payroll",      label: "HR: Payroll Runs",      href: "/hr/payroll-runs", icon: "money",    keywords: ["payroll", "salary", "wages"] },
  { id: "hr-payslip",      label: "HR: Payslips",          href: "/hr/payroll-runs", icon: "file",     keywords: ["payslip", "pay stub"] },
  { id: "hr-leave",        label: "HR: Leave Calendar",    href: "/hr/leave-calendar", icon: "calendar", keywords: ["leave", "vacation", "time off"] },
  { id: "hr-recruitment",  label: "HR: Recruitment Board", href: "/hr/recruitment-board", icon: "briefcase",keywords: ["recruitment", "hiring", "candidates"] },
  { id: "hr-performance",  label: "HR: Performance Reviews",href: "/hr/performance-reviews", icon: "star", keywords: ["performance", "reviews", "appraisal"] },
  { id: "hr-departments",  label: "HR: Org Chart",         href: "/hr/org-chart",    icon: "building", keywords: ["departments", "org chart"] },
  { id: "hr-contracts",    label: "HR: Job Postings",      href: "/hr/job-postings", icon: "file",     keywords: ["jobs", "openings", "recruitment"] },
  { id: "hr-new-employee", label: "HR: New Employee",      href: "/hr?new=1",        icon: "plus",     keywords: ["new employee", "hire", "onboard"] },
];
