/**
 * Shared "hire" workflow (Wave 1, Agent 3.3 — DOMAIN ENGINEER E1).
 *
 * Used by both hire entry points:
 *   - applicant stage transition: PATCH /applicants/:id/stage → 'hired'
 *   - offer accept:               POST /offers/:id/accept
 *
 * Steps:
 *   1. creates the hr_employees row (employee_number = EMP-{yymm}-{seq}),
 *   2. provisions the IAM user via hrIdentity.provisionUser() (best-effort,
 *      never fails the hire),
 *   3. transitions the applicant to 'hired' + writes hr_applicant_stage_history
 *      (skipped when the caller already performed the transition),
 *   4. writes an hr_lifecycle_events 'hired' row — applicant↔employee linkage
 *      is recorded in `details` jsonb because hr_applicants has no
 *      hired_employee_id column and we must NOT alter the schema,
 *   5. creates a default onboarding checklist + tasks,
 *   6. emits the applicant_hired notification + audit events.
 */
import { sql, and, eq, isNull } from "drizzle-orm";
import { db } from "../../db.js";
import {
  hrEmployeesTable,
  hrApplicantsTable,
  hrApplicantStageHistoryTable,
  hrJobPostingsTable,
  hrLifecycleEventsTable,
  hrOnboardingChecklistsTable,
  hrOnboardingTasksTable,
} from "../../schema/hr/index.js";
import { provisionUser, assignUserToBranch } from "../../hrIdentity.js";
import { emitAuditEvent } from "../../../../shared/createService.js";
import { publishEmployeeHired } from "../../kafka/producer.js";

const ZERO_UUID = "00000000-0000-0000-0000-000000000000";

/** Splits a full name into first/last (pure — extracted for Wave 2 QA tests). */
export function splitApplicantName(name: string | null | undefined): { firstName: string; lastName: string } {
  const parts = (name ?? "").trim().split(/\s+/);
  const firstName = parts[0] ?? name ?? "";
  const lastName = parts.slice(1).join(" ") || "-";
  return { firstName, lastName };
}

export interface HireOutcome {
  employeeId: string;
  employeeNumber: string;
  provisionStatus: "existing" | "created" | "unavailable" | "skipped";
  userId: string | null;
  onboardingChecklistId: string | null;
  applicantId: string;
}

/** employee_number = EMP-{yymm}-{seq} — seq from a per-month counter. */
async function nextEmployeeNumber(tenantId: string): Promise<string> {
  const now = new Date();
  const yymm = `${String(now.getFullYear() % 100).padStart(2, "0")}${String(now.getMonth() + 1).padStart(2, "0")}`;
  const prefix = `EMP-${yymm}-`;
  const result = await db.execute(sql`
    SELECT COUNT(*)::int AS c FROM hr_employees
    WHERE tenant_id = ${tenantId} AND employee_number LIKE ${prefix + "%"}
  `);
  const count = Number((result.rows[0] as { c?: string | number } | undefined)?.c ?? 0);
  return `${prefix}${String(count + 1).padStart(4, "0")}`;
}

async function emitHireEvent(tenantId: string, applicantId: string, applicant: { name: string; email: string; jobPostingId: string }, userId: string | null) {
  if (!userId) {
    console.warn("[people-svc] Skipped applicant_hired emit — no IAM userId resolved for hire");
    return;
  }
  try {
    await fetch(`${process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010"}/api/notifications/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, "x-user-id": "system" },
      body: JSON.stringify({
        type: "applicant_hired",
        userId,
        title: "Welcome aboard — your account is ready",
        entityType: "applicant",
        entityId: applicantId,
        emailTo: applicant.email,
        routingUrl: "/onboarding",
        payload: { applicantId, name: applicant.name, email: applicant.email, jobPostingId: applicant.jobPostingId },
      }),
    });
  } catch (err) { console.warn("[people-svc] Failed to emit applicant_hired event:", err); }
}

export async function hireApplicant(opts: {
  tenantId: string;
  applicantId: string;
  jobPostingId?: string | null;
  actorUserId: string | null;
}): Promise<HireOutcome> {
  const { tenantId, applicantId, actorUserId } = opts;
  const [applicant] = await db.select().from(hrApplicantsTable)
    .where(and(eq(hrApplicantsTable.id, applicantId), eq(hrApplicantsTable.tenantId, tenantId)));
  if (!applicant) throw new Error("applicant_not_found");

  const postingId = opts.jobPostingId ?? applicant.jobPostingId;
  const [posting] = postingId
    ? await db.select().from(hrJobPostingsTable).where(and(eq(hrJobPostingsTable.id, postingId), eq(hrJobPostingsTable.tenantId, tenantId)))
    : [];

  // Idempotency: if the applicant is already 'hired' and an active employee
  // exists for the same tenant+email, re-use it instead of double-creating.
  if (applicant.stage === "hired") {
    const [existingEmp] = await db.select().from(hrEmployeesTable).where(
      and(eq(hrEmployeesTable.tenantId, tenantId), eq(hrEmployeesTable.email, applicant.email), isNull(hrEmployeesTable.deletedAt)),
    ).limit(1);
    if (existingEmp) {
      return {
        employeeId: existingEmp.id,
        employeeNumber: existingEmp.employeeNumber,
        provisionStatus: "skipped",
        userId: existingEmp.userId,
        onboardingChecklistId: null,
        applicantId,
      };
    }
  }

  const { firstName, lastName } = splitApplicantName(applicant.name);
  const employeeNumber = await nextEmployeeNumber(tenantId);
  const actorUuid = actorUserId ?? ZERO_UUID;

  const result = await db.transaction(async (tx) => {
    const [employee] = await tx.insert(hrEmployeesTable).values({
      tenantId,
      employeeNumber,
      firstName,
      lastName,
      email: applicant.email,
      hireDate: new Date(),
      employmentType: "full_time",
      phone: applicant.phone ?? null,
      department: posting?.department ?? null,
      departmentId: posting?.departmentId ?? null,
      jobTitle: posting?.title ?? null,
      managerId: posting?.hiringManagerId ?? null,
      branchId: posting?.branchId ?? null,
    }).returning();
    if (!employee) throw new Error("employee_create_failed");

    if (applicant.stage !== "hired") {
      await tx.update(hrApplicantsTable)
        .set({ stage: "hired", updatedAt: new Date() })
        .where(and(eq(hrApplicantsTable.id, applicantId), eq(hrApplicantsTable.tenantId, tenantId)));
      await tx.insert(hrApplicantStageHistoryTable).values({
        tenantId,
        applicantId,
        fromStage: applicant.stage,
        toStage: "hired",
        changedById: actorUuid,
      });
    }

    await tx.insert(hrLifecycleEventsTable).values({
      tenantId,
      employeeId: employee.id,
      eventType: "hired",
      effectiveDate: new Date().toISOString().slice(0, 10),
      details: {
        applicantId,
        applicantName: applicant.name,
        jobPostingId: postingId,
        employeeNumber,
        source: "recruitment",
      },
      triggeredById: actorUuid,
    });

    const [checklist] = await tx.insert(hrOnboardingChecklistsTable).values({
      tenantId,
      employeeId: employee.id,
      templateName: "Default Onboarding",
      status: "in_progress",
      startDate: new Date().toISOString().slice(0, 10),
    }).returning();

    if (checklist) {
      const tasks = [
        "Complete personal & contact details",
        "Add emergency contacts",
        "Provide bank account details",
        "Submit identity & tax documents",
        "Enroll in benefits & payroll",
        "Issue IT equipment & accounts",
      ];
      await tx.insert(hrOnboardingTasksTable).values(
        tasks.map((title, i) => ({
          tenantId,
          checklistId: checklist.id,
          title,
          status: "pending",
          position: i + 1,
        })),
      );
    }

    return { employee, checklistId: checklist?.id ?? null };
  });

  // IAM provisioning is best-effort and intentionally runs outside the
  // transaction so an auth-service hiccup never rolls back the employee.
  let provision: { userId: string | null; status: "existing" | "created" | "unavailable"; inviteId?: string } =
    { userId: null, status: "unavailable" };
  if (applicant.email) {
    provision = await provisionUser({
      tenantId,
      email: applicant.email,
      firstName,
      lastName,
      actorUserId: actorUserId ?? null,
    });
    if (provision.userId) {
      await db.update(hrEmployeesTable)
        .set({ userId: provision.userId, updatedAt: new Date() })
        .where(eq(hrEmployeesTable.id, result.employee.id));
      // Link the new hire to their home branch in auth (P3.6.5).
      await assignUserToBranch(tenantId, result.employee.branchId, provision.userId);
    }
    void emitAuditEvent(tenantId, actorUserId ?? null, "IAM_USER_PROVISIONED", "employee", result.employee.id, "hr-service", "success", {
      email: applicant.email,
      iamStatus: provision.status,
      userId: provision.userId ?? null,
      inviteId: provision.inviteId ?? null,
    });
  }

  emitHireEvent(tenantId, applicantId, { name: applicant.name, email: applicant.email, jobPostingId: postingId }, provision.userId);
  void publishEmployeeHired({
    eventId: `employee-hired-${result.employee.id}-${Date.now()}`,
    tenantId,
    employeeId: result.employee.id,
    employeeNumber,
    applicantId,
    name: applicant.name,
    email: applicant.email ?? null,
    jobPostingId: postingId,
    department: result.employee.department ?? null,
    jobTitle: result.employee.jobTitle ?? null,
    managerId: result.employee.managerId ?? null,
    branchId: result.employee.branchId ?? null,
    hiredAt: new Date().toISOString(),
  }).catch(err => console.warn("[people-svc] Failed to publish employee.hired event:", err));
  void emitAuditEvent(tenantId, actorUserId ?? null, "HIRED", "applicant", applicantId, "hr-service", "success", {
    employeeId: result.employee.id,
    employeeNumber,
    jobPostingId: postingId,
    onboardingChecklistId: result.checklistId,
  });

  return {
    employeeId: result.employee.id,
    employeeNumber,
    provisionStatus: provision.status,
    userId: provision.userId,
    onboardingChecklistId: result.checklistId,
    applicantId,
  };
}
