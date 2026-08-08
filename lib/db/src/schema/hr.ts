import {
  pgTable,
  pgEnum,
  uuid,
  text,
  timestamp,
  date,
  time,
  integer,
  numeric,
  boolean,
  jsonb,
  index,
  uniqueIndex,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { desc, sql } from "drizzle-orm";

// ── Enums ───────────────────────────────────────────────────────────────────
// NOTE: DB enum values that existed historically but were removed from the
// target model (hr_leave_type 'parental') stay valid in the database for
// backward compatibility with existing rows; they are intentionally absent
// from the TypeScript enum below. See migration 023 for the ALTER TYPE logic.

export const employmentTypeEnum = pgEnum("hr_employment_type", [
  "full_time",
  "part_time",
  "contractor",
  "intern",
  "freelance",
]);

export const employmentStatusEnum = pgEnum("hr_employment_status", [
  "active",
  "on_leave",
  "terminated",
]);

export const leaveTypeEnum = pgEnum("hr_leave_type", [
  "annual",
  "sick",
  "maternity",
  "paternity",
  "unpaid",
  "custom",
]);

export const leaveStatusEnum = pgEnum("hr_leave_status", [
  "pending",
  "approved",
  "rejected",
  "cancelled",
]);

export const applicantStageEnum = pgEnum("hr_applicant_stage", [
  "applied",
  "screening",
  "interview",
  "technical_assessment",
  "hr_interview",
  "manager_interview",
  "offer",
  "accepted",
  "hired",
  "rejected",
]);

export const payrollStatusEnum = pgEnum("hr_payroll_status", [
  "draft",
  "submitted",
  "approved",
  "processed",
  "paid",
  "voided",
]);

export const reviewStatusEnum = pgEnum("hr_review_status", [
  "draft",
  "submitted",
  "acknowledged",
]);

// ── Employee master (3.3.2) ─────────────────────────────────────────────────
// branch_id is intentionally left WITHOUT a Drizzle references() clause: the
// physical FK in init.sql points at auth_tenant_branches(id) (auth-service-go),
// while lib/db's tenantBranchesTable maps to the separate tenant_branches
// table. The FK is enforced at the SQL layer, not in the ORM model.

export const hrEmployeesTable = pgTable(
  "hr_employees",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    userId: uuid("user_id"),
    employeeNumber: text("employee_number").notNull(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    dateOfBirth: date("date_of_birth"),
    gender: text("gender"),
    maritalStatus: text("marital_status"),
    nationalId: text("national_id"),
    passportNumber: text("passport_number"),
    passportExpiry: date("passport_expiry"),
    taxIdentifier: text("tax_identifier"),
    profilePhotoUrl: text("profile_photo_url"),
    address: jsonb("address"),
    salaryGrade: text("salary_grade"),
    hireDate: timestamp("hire_date", { withTimezone: true }).notNull(),
    employmentType: employmentTypeEnum("employment_type").notNull().default("full_time"),
    department: text("department"),
    departmentId: uuid("department_id").references(() => hrDepartmentsTable.id),
    jobTitle: text("job_title"),
    managerId: uuid("manager_id"),
    status: employmentStatusEnum("status").notNull().default("active"),
    terminatedAt: timestamp("terminated_at", { withTimezone: true }),
    terminationReason: text("termination_reason"),
    branchId: uuid("branch_id"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_employees_tenant_idx").on(table.tenantId),
    index("hr_employees_status_idx").on(table.tenantId, table.status),
    index("hr_employees_department_idx").on(table.departmentId),
    uniqueIndex("hr_employees_tenant_number_uniq")
      .on(table.tenantId, table.employeeNumber)
      .where(sql`${table.employeeNumber} IS NOT NULL`),
    // Soft-delete-restore: active employees keep a unique email per tenant,
    // soft-deleted rows (deleted_at set) do not block restore.
    uniqueIndex("hr_employees_tenant_email_active_uniq")
      .on(table.tenantId, table.email)
      .where(sql`${table.deletedAt} IS NULL`),
  ],
);

export const hrEmployeeDocumentsTable = pgTable(
  "hr_employee_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id, { onDelete: "cascade" }),
    documentType: text("document_type").notNull(),
    title: text("title"),
    fileId: uuid("file_id"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    reminderDaysBefore: integer("reminder_days_before"),
    isVerified: boolean("is_verified").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_employee_documents_tenant_employee_idx").on(table.tenantId, table.employeeId),
  ],
);

export const hrEmergencyContactsTable = pgTable(
  "hr_emergency_contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    relationship: text("relationship"),
    phone: text("phone"),
    email: text("email"),
    isPrimary: boolean("is_primary").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_emergency_contacts_tenant_employee_idx").on(table.tenantId, table.employeeId),
  ],
);

export const hrEmployeeProfessionalTable = pgTable(
  "hr_employee_professional",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id, { onDelete: "cascade" }),
    // Flexible category: skill | certification | language | education | experience | license | membership
    category: text("category").notNull().default("skill"),
    title: text("title").notNull(),
    institution: text("institution"),
    issuedDate: date("issued_date"),
    expiryDate: date("expiry_date"),
    level: text("level"),
    notes: text("notes"),
    isVerified: boolean("is_verified").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_employee_professional_tenant_employee_idx").on(table.tenantId, table.employeeId),
  ],
);

export const hrEmployeeBankAccountsTable = pgTable(
  "hr_employee_bank_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id, { onDelete: "cascade" }),
    bankName: text("bank_name"),
    accountHolder: text("account_holder"),
    accountNumber: text("account_number"),
    iban: text("iban"),
    swift: text("swift"),
    currency: text("currency").notNull().default("USD"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_employee_bank_accounts_tenant_employee_idx").on(table.tenantId, table.employeeId),
  ],
);

// ── Org structure (3.3.3) ───────────────────────────────────────────────────

export const hrDepartmentsTable = pgTable(
  "hr_departments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    name: text("name").notNull(),
    code: text("code"),
    parentDepartmentId: uuid("parent_department_id"),
    managerId: uuid("manager_id"),
    costCenterId: uuid("cost_center_id"),
    branchId: uuid("branch_id"),
    effectiveFrom: date("effective_from"),
    effectiveTo: date("effective_to"),
    archived: boolean("archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_departments_tenant_idx").on(table.tenantId),
  ],
);

export const hrBusinessUnitsTable = pgTable(
  "hr_business_units",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    name: text("name").notNull(),
    code: text("code"),
    parentBusinessUnitId: uuid("parent_business_unit_id").references((): AnyPgColumn => hrBusinessUnitsTable.id),
    branchId: uuid("branch_id"),
    ownerEmployeeId: uuid("owner_employee_id"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_business_units_tenant_idx").on(table.tenantId),
  ],
);

export const hrPositionsTable = pgTable(
  "hr_positions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    title: text("title").notNull(),
    departmentId: uuid("department_id").references(() => hrDepartmentsTable.id),
    parentPositionId: uuid("parent_position_id").references((): AnyPgColumn => hrPositionsTable.id),
    grade: text("grade"),
    reportsToPositionId: uuid("reports_to_position_id").references((): AnyPgColumn => hrPositionsTable.id),
    description: text("description"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_positions_tenant_idx").on(table.tenantId),
    index("hr_positions_department_idx").on(table.departmentId),
  ],
);

export const hrReportingLinesTable = pgTable(
  "hr_reporting_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id, { onDelete: "cascade" }),
    managerId: uuid("manager_id"),
    // primary | matrix — enables multi-manager + reporting history
    reportType: text("report_type").notNull().default("primary"),
    effectiveFrom: date("effective_from"),
    effectiveTo: date("effective_to"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_reporting_lines_tenant_employee_idx").on(table.tenantId, table.employeeId),
  ],
);

export const hrCostCentersTable = pgTable(
  "hr_cost_centers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    departmentId: uuid("department_id").references(() => hrDepartmentsTable.id),
    ownerEmployeeId: uuid("owner_employee_id"),
    budgetAmount: numeric("budget_amount", { precision: 15, scale: 2 }).notNull().default("0"),
    currency: text("currency").notNull().default("USD"),
    budgetPeriod: text("budget_period"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_cost_centers_tenant_idx").on(table.tenantId),
  ],
);

// ── Compensation (3.3.6) ────────────────────────────────────────────────────

export const hrCompensationTable = pgTable("hr_compensation", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id),
  salary: numeric("salary", { precision: 15, scale: 2 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  payFrequency: text("pay_frequency").notNull().default("monthly"),
  effectiveDate: timestamp("effective_date", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const hrSalaryComponentsTable = pgTable(
  "hr_salary_components",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id, { onDelete: "cascade" }),
    // basic | bonus | commission | overtime | allowance | benefit | deduction
    componentType: text("component_type").notNull().default("basic"),
    name: text("name").notNull(),
    amount: numeric("amount", { precision: 15, scale: 2 }).notNull().default("0"),
    isRecurring: boolean("is_recurring").notNull().default(true),
    effectiveFrom: date("effective_from"),
    effectiveTo: date("effective_to"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_salary_components_tenant_employee_idx").on(table.tenantId, table.employeeId),
  ],
);

// ── Attendance & time (3.3.4) ───────────────────────────────────────────────

export const hrAttendanceTable = pgTable(
  "hr_attendance",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id),
    date: timestamp("date", { withTimezone: true }).notNull(),
    clockIn: timestamp("clock_in", { withTimezone: true }),
    clockOut: timestamp("clock_out", { withTimezone: true }),
    totalHours: numeric("total_hours", { precision: 5, scale: 2 }),
    // present | absent | on_leave | remote | half_day
    status: text("status").notNull().default("present"),
    breakMinutes: integer("break_minutes").notNull().default(0),
    overtimeHours: numeric("overtime_hours", { precision: 5, scale: 2 }).notNull().default("0"),
    // onsite | remote
    workType: text("work_type").notNull().default("onsite"),
    // manual | biometric | gps | mobile
    source: text("source").notNull().default("manual"),
    latitude: numeric("latitude", { precision: 10, scale: 7 }),
    longitude: numeric("longitude", { precision: 10, scale: 7 }),
    shiftId: uuid("shift_id"),
    correctionOfId: uuid("correction_of_id"),
    notes: text("notes"),
  },
  (table) => [
    index("hr_attendance_employee_idx").on(table.employeeId),
    index("hr_attendance_tenant_date_idx").on(table.tenantId, table.date),
  ],
);

export const hrShiftsTable = pgTable(
  "hr_shifts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    name: text("name").notNull(),
    code: text("code"),
    startTime: time("start_time").notNull(),
    endTime: time("end_time").notNull(),
    breakMinutes: integer("break_minutes").notNull().default(0),
    isOvernight: boolean("is_overnight").notNull().default(false),
    weekdays: integer("weekdays").array().notNull().default([1, 2, 3, 4, 5]),
    branchId: uuid("branch_id"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_shifts_tenant_idx").on(table.tenantId),
  ],
);

export const hrEmployeeShiftAssignmentsTable = pgTable(
  "hr_employee_shift_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id, { onDelete: "cascade" }),
    shiftId: uuid("shift_id").notNull().references(() => hrShiftsTable.id, { onDelete: "cascade" }),
    effectiveFrom: date("effective_from"),
    effectiveTo: date("effective_to"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_employee_shift_assignments_tenant_employee_idx").on(table.tenantId, table.employeeId),
    index("hr_employee_shift_assignments_shift_idx").on(table.shiftId),
  ],
);

export const hrHolidaysTable = pgTable(
  "hr_holidays",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    name: text("name").notNull(),
    holidayDate: date("holiday_date").notNull(),
    country: text("country"),
    region: text("region"),
    branchId: uuid("branch_id"),
    isRecurring: boolean("is_recurring").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_holidays_tenant_date_idx").on(table.tenantId, table.holidayDate),
  ],
);

export const hrOvertimeRequestsTable = pgTable(
  "hr_overtime_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    hours: numeric("hours", { precision: 5, scale: 2 }),
    rateMultiplier: numeric("rate_multiplier", { precision: 4, scale: 2 }).notNull().default("1.5"),
    reason: text("reason"),
    // pending | approved | rejected
    status: text("status").notNull().default("pending"),
    approvedById: uuid("approved_by_id"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_overtime_requests_tenant_employee_idx").on(table.tenantId, table.employeeId),
  ],
);

export const hrAttendanceCorrectionsTable = pgTable(
  "hr_attendance_corrections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    attendanceId: uuid("attendance_id").notNull().references(() => hrAttendanceTable.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id"),
    requestedBy: uuid("requested_by"),
    reason: text("reason"),
    oldValues: jsonb("old_values"),
    newValues: jsonb("new_values"),
    // pending | approved | rejected
    status: text("status").notNull().default("pending"),
    approvedById: uuid("approved_by_id"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_attendance_corrections_tenant_attendance_idx").on(table.tenantId, table.attendanceId),
  ],
);

export const hrTimesheetsTable = pgTable(
  "hr_timesheets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id, { onDelete: "cascade" }),
    periodStart: date("period_start"),
    periodEnd: date("period_end"),
    totalHours: numeric("total_hours", { precision: 8, scale: 2 }).notNull().default("0"),
    // draft | submitted | approved | rejected
    status: text("status").notNull().default("draft"),
    approvedById: uuid("approved_by_id"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_timesheets_tenant_employee_idx").on(table.tenantId, table.employeeId),
  ],
);

// ── Leave (3.3.5) ───────────────────────────────────────────────────────────

export const hrLeaveBalancesTable = pgTable(
  "hr_leave_balances",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id),
    leaveType: leaveTypeEnum("leave_type").notNull(),
    balanceDays: numeric("balance_days", { precision: 6, scale: 2 }).notNull().default("0"),
    year: integer("year").notNull(),
  },
  (table) => [
    uniqueIndex("hr_leave_balances_unique_idx").on(table.tenantId, table.employeeId, table.leaveType, table.year),
    index("hr_leave_balances_fk_employee_id_idx").on(table.employeeId),
  ],
);

export const hrLeaveRequestsTable = pgTable(
  "hr_leave_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id),
    leaveType: leaveTypeEnum("leave_type").notNull(),
    startDate: timestamp("start_date", { withTimezone: true }).notNull(),
    endDate: timestamp("end_date", { withTimezone: true }).notNull(),
    durationDays: numeric("duration_days", { precision: 6, scale: 2 }).notNull(),
    reason: text("reason"),
    status: leaveStatusEnum("status").notNull().default("pending"),
    approvalLevel: integer("approval_level").notNull().default(0),
    requiredApprovalLevel: integer("required_approval_level").notNull().default(1),
    approvedById: uuid("approved_by_id"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    workflowStatus: text("workflow_status"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_leave_requests_tenant_idx").on(table.tenantId),
    index("hr_leave_requests_status_idx").on(table.tenantId, table.status),
  ],
);

export const hrLeaveTypesTable = pgTable(
  "hr_leave_types",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    // annual | sick | maternity | paternity | unpaid | custom
    category: text("category").notNull().default("annual"),
    isPaid: boolean("is_paid").notNull().default(true),
    maxDaysPerYear: numeric("max_days_per_year", { precision: 6, scale: 2 }),
    carryOverMaxDays: numeric("carry_over_max_days", { precision: 6, scale: 2 }),
    carryOverExpiryMonths: integer("carry_over_expiry_months"),
    requiresApproval: boolean("requires_approval").notNull().default(true),
    approvalLevels: integer("approval_levels").notNull().default(1),
    minNoticeDays: integer("min_notice_days").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("hr_leave_types_tenant_code_uniq").on(table.tenantId, table.code),
  ],
);

export const hrLeaveApprovalsTable = pgTable(
  "hr_leave_approvals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    leaveRequestId: uuid("leave_request_id").notNull().references(() => hrLeaveRequestsTable.id, { onDelete: "cascade" }),
    approverId: uuid("approver_id"),
    level: integer("level").notNull().default(1),
    // approved | rejected
    decision: text("decision").notNull().default("approved"),
    comment: text("comment"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_leave_approvals_tenant_request_idx").on(table.tenantId, table.leaveRequestId),
  ],
);

export const hrLeaveBlackoutPeriodsTable = pgTable(
  "hr_leave_blackout_periods",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    name: text("name").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    reason: text("reason"),
    branchId: uuid("branch_id"),
    departmentId: uuid("department_id"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_leave_blackout_periods_tenant_idx").on(table.tenantId),
  ],
);

export const hrLeaveAccrualRulesTable = pgTable("hr_leave_accrual_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  leaveType: leaveTypeEnum("leave_type").notNull(),
  accrualMethod: text("accrual_method").notNull().default("monthly"),
  accrualAmount: numeric("accrual_amount", { precision: 6, scale: 2 }).notNull(),
  maxBalance: numeric("max_balance", { precision: 6, scale: 2 }),
  minTenureMonths: integer("min_tenure_months").notNull().default(0),
  appliesTo: text("applies_to").notNull().default("all"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Payroll (3.3.6) ─────────────────────────────────────────────────────────

export const hrPayrollRunsTable = pgTable("hr_payroll_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  runDate: timestamp("run_date", { withTimezone: true }).notNull(),
  periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
  periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
  status: payrollStatusEnum("status").notNull().default("draft"),
  currency: text("currency").notNull().default("USD"),
  approvedById: uuid("approved_by_id"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  locked: boolean("locked").notNull().default(false),
  version: integer("version").notNull().default(1),
  previousRunId: uuid("previous_run_id"),
  adjustmentRun: boolean("adjustment_run").notNull().default(false),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const hrPayslipsTable = pgTable(
  "hr_payslips",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    payrollRunId: uuid("payroll_run_id").notNull().references(() => hrPayrollRunsTable.id),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id),
    grossPay: numeric("gross_pay", { precision: 15, scale: 2 }).notNull(),
    earnings: jsonb("earnings"),
    deductions: numeric("deductions", { precision: 15, scale: 2 }).notNull().default("0"),
    taxAmount: numeric("tax_amount", { precision: 15, scale: 2 }).notNull().default("0"),
    socialSecurityAmount: numeric("social_security_amount", { precision: 15, scale: 2 }).notNull().default("0"),
    benefitsAmount: numeric("benefits_amount", { precision: 15, scale: 2 }).notNull().default("0"),
    netPay: numeric("net_pay", { precision: 15, scale: 2 }).notNull(),
    currency: text("currency").notNull().default("USD"),
    // pending | paid | failed
    paymentStatus: text("payment_status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("hr_payslips_run_employee_uniq").on(table.payrollRunId, table.employeeId),
  ],
);

export const hrDeductionRulesTable = pgTable("hr_deduction_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  type: text("type").notNull(),
  calculationMethod: text("calculation_method").notNull(),
  value: numeric("value", { precision: 10, scale: 4 }).notNull().default("0"),
  bracketDefinition: jsonb("bracket_definition"),
  appliesTo: text("applies_to").notNull().default("all"),
  isActive: boolean("is_active").notNull().default(true),
  effectiveFrom: timestamp("effective_from", { withTimezone: true }).notNull(),
  effectiveTo: timestamp("effective_to", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const hrPayslipDeductionsTable = pgTable(
  "hr_payslip_deductions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    payslipId: uuid("payslip_id").notNull().references(() => hrPayslipsTable.id),
    ruleId: uuid("rule_id").references(() => hrDeductionRulesTable.id),
    ruleName: text("rule_name").notNull(),
    amount: numeric("amount", { precision: 15, scale: 2 }).notNull(),
    currency: text("currency").notNull().default("USD"),
  },
  (table) => [
    index("hr_payslip_deductions_rule_idx").on(table.ruleId),
  ],
);

export const hrPayrollApprovalsTable = pgTable(
  "hr_payroll_approvals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    payrollRunId: uuid("payroll_run_id").notNull().references(() => hrPayrollRunsTable.id, { onDelete: "cascade" }),
    approverId: uuid("approver_id"),
    level: integer("level").notNull().default(1),
    decision: text("decision").notNull().default("approved"),
    comment: text("comment"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_payroll_approvals_tenant_run_idx").on(table.tenantId, table.payrollRunId),
  ],
);

export const hrPayrollAdjustmentsTable = pgTable(
  "hr_payroll_adjustments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    payrollRunId: uuid("payroll_run_id").notNull().references(() => hrPayrollRunsTable.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id"),
    adjustmentType: text("adjustment_type"),
    amount: numeric("amount", { precision: 15, scale: 2 }).notNull().default("0"),
    reason: text("reason"),
    createdBy: uuid("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_payroll_adjustments_tenant_run_idx").on(table.tenantId, table.payrollRunId),
  ],
);

// ── Recruitment (3.3.1) ─────────────────────────────────────────────────────

export const hrJobPostingsTable = pgTable(
  "hr_job_postings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    title: text("title").notNull(),
    department: text("department"),
    departmentId: uuid("department_id").references(() => hrDepartmentsTable.id),
    branchId: uuid("branch_id"),
    hiringManagerId: uuid("hiring_manager_id"),
    location: text("location"),
    employmentType: employmentTypeEnum("employment_type").notNull().default("full_time"),
    minSalary: numeric("min_salary", { precision: 15, scale: 2 }),
    maxSalary: numeric("max_salary", { precision: 15, scale: 2 }),
    salaryCurrency: text("salary_currency").notNull().default("USD"),
    description: text("description"),
    requirements: text("requirements"),
    requiredSkills: jsonb("required_skills"),
    requiredCertifications: jsonb("required_certifications"),
    templateId: uuid("template_id"),
    // pending | approved | rejected
    approvalStatus: text("approval_status").notNull().default("pending"),
    approvedById: uuid("approved_by_id"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    status: text("status").notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_job_postings_tenant_idx").on(table.tenantId),
  ],
);

export const hrApplicantsTable = pgTable(
  "hr_applicants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    jobPostingId: uuid("job_posting_id").notNull().references(() => hrJobPostingsTable.id),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    title: text("title"),
    currentCompany: text("current_company"),
    source: text("source"),
    skills: jsonb("skills"),
    experience: jsonb("experience"),
    education: jsonb("education"),
    certifications: jsonb("certifications"),
    portfolioUrl: text("portfolio_url"),
    socialProfiles: jsonb("social_profiles"),
    aiParsed: jsonb("ai_parsed"),
    duplicateOfId: uuid("duplicate_of_id"),
    expectedSalary: numeric("expected_salary", { precision: 15, scale: 2 }),
    availableFrom: date("available_from"),
    resumeFileId: uuid("resume_file_id"),
    applicationDate: timestamp("application_date", { withTimezone: true }).notNull().defaultNow(),
    stage: applicantStageEnum("stage").notNull().default("applied"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_applicants_job_posting_idx").on(table.jobPostingId),
  ],
);

export const hrApplicantStageHistoryTable = pgTable(
  "hr_applicant_stage_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    applicantId: uuid("applicant_id").notNull().references(() => hrApplicantsTable.id),
    fromStage: applicantStageEnum("from_stage"),
    toStage: applicantStageEnum("to_stage").notNull(),
    changedById: uuid("changed_by_id").notNull(),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_applicant_stage_history_applicant_idx").on(table.applicantId),
  ],
);

export const hrJobTemplatesTable = pgTable(
  "hr_job_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    name: text("name").notNull(),
    title: text("title"),
    description: text("description"),
    departmentId: uuid("department_id").references(() => hrDepartmentsTable.id),
    employmentType: employmentTypeEnum("employment_type").notNull().default("full_time"),
    minSalary: numeric("min_salary", { precision: 15, scale: 2 }),
    maxSalary: numeric("max_salary", { precision: 15, scale: 2 }),
    salaryCurrency: text("salary_currency").notNull().default("USD"),
    requirements: text("requirements"),
    requiredSkills: jsonb("required_skills"),
    requiredCertifications: jsonb("required_certifications"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_job_templates_tenant_idx").on(table.tenantId),
  ],
);

export const hrInterviewsTable = pgTable(
  "hr_interviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    applicantId: uuid("applicant_id").notNull().references(() => hrApplicantsTable.id, { onDelete: "cascade" }),
    jobPostingId: uuid("job_posting_id").references(() => hrJobPostingsTable.id),
    round: integer("round").notNull().default(1),
    stageEnum: applicantStageEnum("stage_enum"),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    durationMinutes: integer("duration_minutes"),
    location: text("location"),
    meetingUrl: text("meeting_url"),
    // scheduled | in_progress | completed | cancelled | no_show
    status: text("status").notNull().default("scheduled"),
    interviewerIds: uuid("interviewer_ids").array().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_interviews_tenant_applicant_idx").on(table.tenantId, table.applicantId),
  ],
);

export const hrInterviewFeedbackTable = pgTable(
  "hr_interview_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    interviewId: uuid("interview_id").notNull().references(() => hrInterviewsTable.id, { onDelete: "cascade" }),
    interviewerId: uuid("interviewer_id"),
    // 1-5
    rating: integer("rating"),
    scores: jsonb("scores"),
    feedback: text("feedback"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
  },
  (table) => [
    index("hr_interview_feedback_tenant_interview_idx").on(table.tenantId, table.interviewId),
  ],
);

export const hrOffersTable = pgTable(
  "hr_offers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    applicantId: uuid("applicant_id").notNull().references(() => hrApplicantsTable.id, { onDelete: "cascade" }),
    jobPostingId: uuid("job_posting_id").references(() => hrJobPostingsTable.id),
    offerDate: date("offer_date"),
    offerLetterUrl: text("offer_letter_url"),
    contractUrl: text("contract_url"),
    baseSalary: numeric("base_salary", { precision: 15, scale: 2 }),
    currency: text("currency").notNull().default("USD"),
    // draft | pending_approval | approved | sent | accepted | rejected | withdrawn
    status: text("status").notNull().default("draft"),
    requiredApprovalLevel: integer("required_approval_level").notNull().default(1),
    approvalLevel: integer("approval_level").notNull().default(0),
    approvedById: uuid("approved_by_id"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    signedAt: timestamp("signed_at", { withTimezone: true }),
    decision: text("decision"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_offers_tenant_applicant_idx").on(table.tenantId, table.applicantId),
  ],
);

// ── Performance (3.3.8) ─────────────────────────────────────────────────────

export const hrPerformanceReviewsTable = pgTable(
  "hr_performance_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id),
    reviewerId: uuid("reviewer_id").notNull(),
    reviewPeriod: text("review_period").notNull(),
    templateId: uuid("template_id"),
    periodStart: date("period_start"),
    periodEnd: date("period_end"),
    overallRating: integer("overall_rating"),
    comments: text("comments"),
    promotionRecommendation: text("promotion_recommendation"),
    managerReview: text("manager_review"),
    selfReview: text("self_review"),
    reviewerCount: integer("reviewer_count").notNull().default(1),
    status: reviewStatusEnum("status").notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_performance_reviews_employee_idx").on(table.employeeId),
  ],
);

export const hrReviewTemplatesTable = pgTable(
  "hr_review_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    sections: jsonb("sections"),
    competencies: jsonb("competencies"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_review_templates_tenant_idx").on(table.tenantId),
  ],
);

export const hrReviewAssignmentsTable = pgTable(
  "hr_review_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    reviewId: uuid("review_id").notNull().references(() => hrPerformanceReviewsTable.id, { onDelete: "cascade" }),
    reviewerId: uuid("reviewer_id"),
    // self | manager | peer | 360
    role: text("role").notNull().default("manager"),
    // pending | submitted | acknowledged
    status: text("status").notNull().default("pending"),
    rating: integer("rating"),
    feedback: text("feedback"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_review_assignments_tenant_review_idx").on(table.tenantId, table.reviewId),
  ],
);

export const hrKpisTable = pgTable(
  "hr_kpis",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id),
    metricName: text("metric_name").notNull(),
    targetValue: numeric("target_value", { precision: 15, scale: 4 }),
    actualValue: numeric("actual_value", { precision: 15, scale: 4 }),
    measurementPeriod: text("measurement_period").notNull(),
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_kpis_employee_idx").on(table.employeeId),
  ],
);

export const hrGoalsTable = pgTable(
  "hr_goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id, { onDelete: "cascade" }),
    cycleId: uuid("cycle_id"),
    category: text("category"),
    title: text("title").notNull(),
    description: text("description"),
    metric: text("metric"),
    targetValue: text("target_value"),
    currentValue: text("current_value"),
    weight: numeric("weight", { precision: 5, scale: 2 }).default("0"),
    // open | in_progress | achieved | missed | cancelled
    status: text("status").notNull().default("open"),
    dueDate: date("due_date"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_goals_employee_idx").on(table.tenantId, table.employeeId),
    index("hr_goals_fk_employee_id_idx").on(table.employeeId),
  ],
);

export const hrOneOnOnesTable = pgTable(
  "hr_one_on_ones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id),
    managerId: uuid("manager_id").notNull(),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    durationMinutes: integer("duration_minutes").notNull().default(30),
    agenda: text("agenda"),
    notes: text("notes"),
    actionItems: jsonb("action_items").notNull().default([]),
    // scheduled | completed | cancelled | rescheduled
    status: text("status").notNull().default("scheduled"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_one_on_ones_employee_idx").on(table.tenantId, table.employeeId, desc(table.scheduledAt)),
    index("hr_one_on_ones_fk_employee_id_idx").on(table.employeeId),
  ],
);

// ── Learning (3.3.9) ────────────────────────────────────────────────────────

export const hrTrainingCoursesTable = pgTable(
  "hr_training_courses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    category: text("category"),
    durationHours: numeric("duration_hours", { precision: 6, scale: 2 }),
    provider: text("provider"),
    url: text("url"),
    isMandatory: boolean("is_mandatory").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_training_courses_tenant_idx").on(table.tenantId),
  ],
);

export const hrTrainingEnrollmentsTable = pgTable(
  "hr_training_enrollments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    courseId: uuid("course_id").notNull().references(() => hrTrainingCoursesTable.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id, { onDelete: "cascade" }),
    enrolledAt: timestamp("enrolled_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    score: numeric("score", { precision: 5, scale: 2 }),
    certificateUrl: text("certificate_url"),
    // enrolled | in_progress | completed | failed
    status: text("status").notNull().default("enrolled"),
  },
  (table) => [
    index("hr_training_enrollments_employee_idx").on(table.tenantId, table.employeeId),
    index("hr_training_enrollments_course_idx").on(table.courseId),
    index("hr_training_enrollments_fk_employee_id_idx").on(table.employeeId),
  ],
);

export const hrLearningPathsTable = pgTable(
  "hr_learning_paths",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    courseIds: uuid("course_ids").array().notNull().default([]),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_learning_paths_tenant_idx").on(table.tenantId),
  ],
);

export const hrCertificationsTable = pgTable(
  "hr_certifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    issuer: text("issuer"),
    issueDate: date("issue_date"),
    expiryDate: date("expiry_date"),
    credentialUrl: text("credential_url"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_certifications_tenant_employee_idx").on(table.tenantId, table.employeeId),
  ],
);

// ── Benefits (3.3.7) ────────────────────────────────────────────────────────

export const hrBenefitsTable = pgTable("hr_benefits", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  type: text("type").notNull(),
  description: text("description"),
  providerName: text("provider_name"),
  monthlyCost: numeric("monthly_cost", { precision: 10, scale: 2 }),
  currency: text("currency").notNull().default("USD"),
  branchId: uuid("branch_id"),
  eligibilityJobLevels: jsonb("eligibility_job_levels"),
  // all | job_level | department | location
  eligibilityRule: text("eligibility_rule").notNull().default("all"),
  autoEnroll: boolean("auto_enroll").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const hrEmployeeBenefitsTable = pgTable(
  "hr_employee_benefits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id),
    benefitId: uuid("benefit_id").notNull().references(() => hrBenefitsTable.id),
    enrolledAt: timestamp("enrolled_at", { withTimezone: true }).notNull().defaultNow(),
    unenrolledAt: timestamp("unenrolled_at", { withTimezone: true }),
    // active | cancelled — unenroll sets status instead of deleting
    status: text("status").notNull().default("active"),
    cancelledById: uuid("cancelled_by_id"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    employeeContribution: numeric("employee_contribution", { precision: 10, scale: 2 }),
    employerContribution: numeric("employer_contribution", { precision: 10, scale: 2 }),
    currency: text("currency").notNull().default("USD"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_employee_benefits_benefit_idx").on(table.benefitId),
  ],
);

// ── Lifecycle / onboarding / offboarding (3.3.11) ───────────────────────────

export const hrLifecycleEventsTable = pgTable(
  "hr_lifecycle_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    effectiveDate: date("effective_date").notNull(),
    details: jsonb("details"),
    triggeredById: uuid("triggered_by_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_lifecycle_employee_idx").on(table.tenantId, table.employeeId, desc(table.effectiveDate)),
    index("hr_lifecycle_events_fk_employee_id_idx").on(table.employeeId),
  ],
);

export const hrOnboardingChecklistsTable = pgTable(
  "hr_onboarding_checklists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id, { onDelete: "cascade" }),
    templateName: text("template_name"),
    // in_progress | completed | cancelled
    status: text("status").notNull().default("in_progress"),
    startDate: date("start_date"),
    targetDate: date("target_date"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_onboarding_checklists_employee_idx").on(table.employeeId),
  ],
);

export const hrOnboardingTasksTable = pgTable(
  "hr_onboarding_tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    checklistId: uuid("checklist_id").notNull().references(() => hrOnboardingChecklistsTable.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    assigneeId: uuid("assignee_id"),
    dueDate: date("due_date"),
    // pending | in_progress | completed | skipped
    status: text("status").notNull().default("pending"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    position: integer("position").notNull().default(0),
  },
  (table) => [
    index("hr_onboarding_tasks_checklist_idx").on(table.checklistId),
  ],
);

export const hrOffboardingChecklistsTable = pgTable(
  "hr_offboarding_checklists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id, { onDelete: "cascade" }),
    reason: text("reason"),
    lastDay: date("last_day"),
    exitInterviewUrl: text("exit_interview_url"),
    // in_progress | completed | cancelled
    status: text("status").notNull().default("in_progress"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_offboarding_checklists_employee_idx").on(table.employeeId),
  ],
);

export const hrOffboardingTasksTable = pgTable(
  "hr_offboarding_tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    checklistId: uuid("checklist_id").notNull().references(() => hrOffboardingChecklistsTable.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    assigneeId: uuid("assignee_id"),
    dueDate: date("due_date"),
    // pending | in_progress | completed | skipped
    status: text("status").notNull().default("pending"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    index("hr_offboarding_tasks_checklist_idx").on(table.checklistId),
  ],
);

// ── Employee contracts (existing) ───────────────────────────────────────────

export const hrEmployeeContractsTable = pgTable("hr_employee_contracts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id),
  contractType: text("contract_type").notNull().default("permanent"),
  startDate: timestamp("start_date", { withTimezone: true }).notNull(),
  endDate: timestamp("end_date", { withTimezone: true }),
  wageType: text("wage_type").notNull().default("monthly"),
  wage: numeric("wage", { precision: 15, scale: 2 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  trialEndDate: timestamp("trial_end_date", { withTimezone: true }),
  status: text("status").notNull().default("draft"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ── Assets (3.3.10) ─────────────────────────────────────────────────────────

export const hrEmployeeAssetsTable = pgTable(
  "hr_employee_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id, { onDelete: "cascade" }),
    // laptop | phone | badge | vehicle | software_license | other
    assetType: text("asset_type").notNull().default("other"),
    assetName: text("asset_name").notNull(),
    serialNumber: text("serial_number"),
    provider: text("provider"),
    // assigned | transferred | returned | damaged | maintenance
    status: text("status").notNull().default("assigned"),
    assignedAt: timestamp("assigned_at", { withTimezone: true }),
    returnedAt: timestamp("returned_at", { withTimezone: true }),
    condition: text("condition"),
    damageReport: jsonb("damage_report"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_employee_assets_tenant_employee_idx").on(table.tenantId, table.employeeId),
  ],
);

export const hrAssetAssignmentsTable = pgTable(
  "hr_asset_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    assetId: uuid("asset_id").notNull().references(() => hrEmployeeAssetsTable.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id").notNull().references(() => hrEmployeesTable.id, { onDelete: "cascade" }),
    assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull(),
    returnedAt: timestamp("returned_at", { withTimezone: true }),
    conditionOnAssign: text("condition_on_assign"),
    conditionOnReturn: text("condition_on_return"),
    createdBy: uuid("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("hr_asset_assignments_tenant_asset_idx").on(table.tenantId, table.assetId),
    index("hr_asset_assignments_tenant_employee_idx").on(table.tenantId, table.employeeId),
  ],
);

// ── Types ───────────────────────────────────────────────────────────────────

export type HrEmployee = typeof hrEmployeesTable.$inferSelect;
export type HrEmployeeDocument = typeof hrEmployeeDocumentsTable.$inferSelect;
export type HrEmergencyContact = typeof hrEmergencyContactsTable.$inferSelect;
export type HrEmployeeProfessional = typeof hrEmployeeProfessionalTable.$inferSelect;
export type HrEmployeeBankAccount = typeof hrEmployeeBankAccountsTable.$inferSelect;
export type HrDepartment = typeof hrDepartmentsTable.$inferSelect;
export type HrBusinessUnit = typeof hrBusinessUnitsTable.$inferSelect;
export type HrPosition = typeof hrPositionsTable.$inferSelect;
export type HrReportingLine = typeof hrReportingLinesTable.$inferSelect;
export type HrCostCenter = typeof hrCostCentersTable.$inferSelect;
export type HrCompensation = typeof hrCompensationTable.$inferSelect;
export type HrSalaryComponent = typeof hrSalaryComponentsTable.$inferSelect;
export type HrAttendance = typeof hrAttendanceTable.$inferSelect;
export type HrShift = typeof hrShiftsTable.$inferSelect;
export type HrEmployeeShiftAssignment = typeof hrEmployeeShiftAssignmentsTable.$inferSelect;
export type HrHoliday = typeof hrHolidaysTable.$inferSelect;
export type HrOvertimeRequest = typeof hrOvertimeRequestsTable.$inferSelect;
export type HrAttendanceCorrection = typeof hrAttendanceCorrectionsTable.$inferSelect;
export type HrTimesheet = typeof hrTimesheetsTable.$inferSelect;
export type HrLeaveBalance = typeof hrLeaveBalancesTable.$inferSelect;
export type HrLeaveRequest = typeof hrLeaveRequestsTable.$inferSelect;
export type HrLeaveType = typeof hrLeaveTypesTable.$inferSelect;
export type HrLeaveApproval = typeof hrLeaveApprovalsTable.$inferSelect;
export type HrLeaveBlackoutPeriod = typeof hrLeaveBlackoutPeriodsTable.$inferSelect;
export type HrLeaveAccrualRule = typeof hrLeaveAccrualRulesTable.$inferSelect;
export type HrPayrollRun = typeof hrPayrollRunsTable.$inferSelect;
export type HrPayslip = typeof hrPayslipsTable.$inferSelect;
export type HrDeductionRule = typeof hrDeductionRulesTable.$inferSelect;
export type HrPayslipDeduction = typeof hrPayslipDeductionsTable.$inferSelect;
export type HrPayrollApproval = typeof hrPayrollApprovalsTable.$inferSelect;
export type HrPayrollAdjustment = typeof hrPayrollAdjustmentsTable.$inferSelect;
export type HrJobPosting = typeof hrJobPostingsTable.$inferSelect;
export type HrApplicant = typeof hrApplicantsTable.$inferSelect;
export type HrApplicantStageHistory = typeof hrApplicantStageHistoryTable.$inferSelect;
export type HrJobTemplate = typeof hrJobTemplatesTable.$inferSelect;
export type HrInterview = typeof hrInterviewsTable.$inferSelect;
export type HrInterviewFeedback = typeof hrInterviewFeedbackTable.$inferSelect;
export type HrOffer = typeof hrOffersTable.$inferSelect;
export type HrPerformanceReview = typeof hrPerformanceReviewsTable.$inferSelect;
export type HrReviewTemplate = typeof hrReviewTemplatesTable.$inferSelect;
export type HrReviewAssignment = typeof hrReviewAssignmentsTable.$inferSelect;
export type HrKpi = typeof hrKpisTable.$inferSelect;
export type HrGoal = typeof hrGoalsTable.$inferSelect;
export type HrOneOnOne = typeof hrOneOnOnesTable.$inferSelect;
export type HrTrainingCourse = typeof hrTrainingCoursesTable.$inferSelect;
export type HrTrainingEnrollment = typeof hrTrainingEnrollmentsTable.$inferSelect;
export type HrLearningPath = typeof hrLearningPathsTable.$inferSelect;
export type HrCertification = typeof hrCertificationsTable.$inferSelect;
export type HrBenefit = typeof hrBenefitsTable.$inferSelect;
export type HrEmployeeBenefit = typeof hrEmployeeBenefitsTable.$inferSelect;
export type HrLifecycleEvent = typeof hrLifecycleEventsTable.$inferSelect;
export type HrOnboardingChecklist = typeof hrOnboardingChecklistsTable.$inferSelect;
export type HrOnboardingTask = typeof hrOnboardingTasksTable.$inferSelect;
export type HrOffboardingChecklist = typeof hrOffboardingChecklistsTable.$inferSelect;
export type HrOffboardingTask = typeof hrOffboardingTasksTable.$inferSelect;
export type HrEmployeeContract = typeof hrEmployeeContractsTable.$inferSelect;
export type HrEmployeeAsset = typeof hrEmployeeAssetsTable.$inferSelect;
export type HrAssetAssignment = typeof hrAssetAssignmentsTable.$inferSelect;
