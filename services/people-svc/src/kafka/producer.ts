import { KafkaProducer } from "@Opseron/kafka-client";
import type { PlatformEvent } from "@Opseron/shared/createService.js";

const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");

let producer: KafkaProducer | null = null;

function getProducer(): KafkaProducer {
  if (!producer) {
    producer = new KafkaProducer({ clientId: "people-svc", brokers: KAFKA_BROKERS });
  }
  return producer;
}

export interface PayrollCostCenter {
  costCenterId: string; costCenterCode: string; grossPay: number; employerTax: number; netPay: number;
}

export interface PayrollFinalizedPayload {
  eventId: string; tenantId: string; payrollRunId: string;
  periodStart: string; periodEnd: string; currency: string;
  totalGrossPay: number; totalEmployerTax: number; totalNetPay: number;
  costCenters: PayrollCostCenter[]; finalizedAt: string;
}

export async function publishPayrollFinalized(payload: PayrollFinalizedPayload): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId, tenantId: payload.tenantId, eventType: "payroll.finalized",
    entityType: "payroll_run", entityId: payload.payrollRunId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(), publishedBy: "people-svc", eventVersion: "1.0",
  };
  try {
    await p.connect();
    await p.publish({ topic: "hr-events", key: payload.payrollRunId, eventId: payload.eventId, tenantId: payload.tenantId, schemaVersion: "1.0", payload: envelope });
  } catch (err) { console.error("[people-svc] Failed to publish payroll.finalized event:", err); }
}

export interface HoursApprovedEntry { workDate: string; hours: number; }

export interface HoursApprovedPayload {
  eventId: string; tenantId: string; employeeId: string; workCenterId: string;
  timesheetId: string; entries: HoursApprovedEntry[]; approvedAt: string;
}

export async function publishHoursApproved(payload: HoursApprovedPayload): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId, tenantId: payload.tenantId, eventType: "hours.approved",
    entityType: "timesheet", entityId: payload.timesheetId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(), publishedBy: "people-svc", eventVersion: "1.0",
  };
  try {
    await p.connect();
    await p.publish({ topic: "hr-events", key: payload.employeeId, eventId: payload.eventId, tenantId: payload.tenantId, schemaVersion: "1.0", payload: envelope });
  } catch (err) { console.error("[people-svc] Failed to publish hours.approved event:", err); }
}

export interface LeaveApprovedPayload {
  eventId: string; tenantId: string; employeeId: string; workCenterId: string;
  leaveRequestId: string; leaveType: string; startDate: string; endDate: string;
  totalLeaveHours: number; approvedAt: string;
}

export async function publishLeaveApproved(payload: LeaveApprovedPayload): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId, tenantId: payload.tenantId, eventType: "leave.approved",
    entityType: "leave_request", entityId: payload.leaveRequestId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(), publishedBy: "people-svc", eventVersion: "1.0",
  };
  try {
    await p.connect();
    await p.publish({ topic: "hr-events", key: payload.employeeId, eventId: payload.eventId, tenantId: payload.tenantId, schemaVersion: "1.0", payload: envelope });
  } catch (err) { console.error("[people-svc] Failed to publish leave.approved event:", err); }
}

export interface EmployeeHiredPayload {
  eventId: string; tenantId: string; employeeId: string; employeeNumber: string;
  applicantId: string; name: string; email: string | null; jobPostingId: string | null;
  department: string | null; jobTitle: string | null; managerId: string | null;
  branchId: string | null; hiredAt: string;
}

export async function publishEmployeeHired(payload: EmployeeHiredPayload): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId, tenantId: payload.tenantId, eventType: "employee.hired",
    entityType: "employee", entityId: payload.employeeId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(), publishedBy: "people-svc", eventVersion: "1.0",
  };
  try {
    await p.connect();
    await p.publish({ topic: "hr-events", key: payload.employeeId, eventId: payload.eventId, tenantId: payload.tenantId, schemaVersion: "1.0", payload: envelope });
  } catch (err) { console.error("[people-svc] Failed to publish employee.hired event:", err); }
}

export interface EmployeeTransferredPayload {
  eventId: string; tenantId: string; employeeId: string; employeeNumber: string;
  fromBranchId: string | null; toBranchId: string; effectiveDate: string;
  transferredBy: string | null; transferredAt: string;
}

export async function publishEmployeeTransferred(payload: EmployeeTransferredPayload): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId, tenantId: payload.tenantId, eventType: "employee.transferred",
    entityType: "employee", entityId: payload.employeeId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(), publishedBy: "people-svc", eventVersion: "1.0",
  };
  try {
    await p.connect();
    await p.publish({ topic: "hr-events", key: payload.employeeId, eventId: payload.eventId, tenantId: payload.tenantId, schemaVersion: "1.0", payload: envelope });
  } catch (err) { console.error("[people-svc] Failed to publish employee.transferred event:", err); }
}
