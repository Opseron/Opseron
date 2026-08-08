import { Router } from "express";
import { z } from "zod";
import { eq, and, isNull } from "drizzle-orm";
import { db } from "../../db.js";
import {
  hrEmployeesTable,
  hrEmergencyContactsTable,
  hrEmployeeProfessionalTable,
  hrEmployeeBankAccountsTable,
  hrLifecycleEventsTable,
} from "../../schema/hr/index.js";
import { emitAuditEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { publishEmployeeTransferred } from "../../kafka/producer.js";
import { assignUserToBranch, removeUserFromBranch } from "../../hrIdentity.js";

export const employeeDetailsRouter = Router();

const PROFESSIONAL_CATEGORIES = ["skill", "certification", "language", "education", "experience", "license", "membership"] as const;

const createEmergencyContactSchema = z.object({
  name: z.string().min(1),
  relationship: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  isPrimary: z.boolean().optional(),
});
const updateEmergencyContactSchema = createEmergencyContactSchema.partial();

const createProfessionalSchema = z.object({
  category: z.enum(PROFESSIONAL_CATEGORIES).default("skill"),
  title: z.string().min(1),
  institution: z.string().optional().nullable(),
  issuedDate: z.string().optional().nullable(),
  expiryDate: z.string().optional().nullable(),
  level: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  isVerified: z.boolean().optional(),
});
const updateProfessionalSchema = createProfessionalSchema.partial();

const createBankAccountSchema = z.object({
  bankName: z.string().optional().nullable(),
  accountHolder: z.string().optional().nullable(),
  accountNumber: z.string().optional().nullable(),
  iban: z.string().optional().nullable(),
  swift: z.string().optional().nullable(),
  currency: z.string().default("USD"),
  isActive: z.boolean().optional(),
});
const updateBankAccountSchema = createBankAccountSchema.partial();

const transferSchema = z.object({
  branchId: z.string().uuid(),
  effectiveDate: z.string().optional().nullable(),
});

const tid = (req: import("express").Request): string => (req.headers["x-tenant-id"] as string) ?? "";

async function findEmployee(tenantId: string, employeeId: string): Promise<boolean> {
  const rows = await db.select({ id: hrEmployeesTable.id }).from(hrEmployeesTable)
    .where(and(eq(hrEmployeesTable.id, employeeId), eq(hrEmployeesTable.tenantId, tenantId), isNull(hrEmployeesTable.deletedAt)))
    .limit(1);
  return rows.length > 0;
}

// ── Emergency contacts ───────────────────────────────────────────────────────

employeeDetailsRouter.get("/:employeeId/emergency-contacts", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrEmergencyContactsTable)
    .where(and(eq(hrEmergencyContactsTable.tenantId, tenantId), eq(hrEmergencyContactsTable.employeeId, req.params.employeeId as string)));
  return res.json(rows);
});

employeeDetailsRouter.post("/:employeeId/emergency-contacts", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  if (!(await findEmployee(tenantId, req.params.employeeId as string))) return errorResponse(res, 404, "NOT_FOUND", "Employee not found");
  const parsed = createEmergencyContactSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [contact] = await db.insert(hrEmergencyContactsTable).values({ tenantId, employeeId: req.params.employeeId as string, ...parsed.data }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "emergency_contact", contact!.id, "hr-service", "success", { employeeId: req.params.employeeId, name: parsed.data.name });
  return res.status(201).json(contact);
});

employeeDetailsRouter.patch("/emergency-contacts/:id", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrEmergencyContactsTable).where(and(eq(hrEmergencyContactsTable.id, req.params.id as string), eq(hrEmergencyContactsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Emergency contact not found");
  const parsed = updateEmergencyContactSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [updated] = await db.update(hrEmergencyContactsTable).set(parsed.data).where(eq(hrEmergencyContactsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "emergency_contact", existing.id, "hr-service", "success", { employeeId: existing.employeeId });
  return res.json(updated);
});

employeeDetailsRouter.delete("/emergency-contacts/:id", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrEmergencyContactsTable).where(and(eq(hrEmergencyContactsTable.id, req.params.id as string), eq(hrEmergencyContactsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Emergency contact not found");
  await db.delete(hrEmergencyContactsTable).where(eq(hrEmergencyContactsTable.id, existing.id));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "emergency_contact", existing.id, "hr-service", "success", { employeeId: existing.employeeId });
  return res.json({ success: true });
});

// ── Professional info (flexible category) ────────────────────────────────────

employeeDetailsRouter.get("/:employeeId/professional", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { category } = req.query as Record<string, string | undefined>;
  const conditions = [
    eq(hrEmployeeProfessionalTable.tenantId, tenantId),
    eq(hrEmployeeProfessionalTable.employeeId, req.params.employeeId as string),
  ] as Parameters<typeof and>;
  const categoryFilter = z.enum(PROFESSIONAL_CATEGORIES).safeParse(category);
  if (categoryFilter.success) conditions.push(eq(hrEmployeeProfessionalTable.category, categoryFilter.data));
  const rows = await db.select().from(hrEmployeeProfessionalTable).where(and(...conditions));
  return res.json(rows);
});

employeeDetailsRouter.post("/:employeeId/professional", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  if (!(await findEmployee(tenantId, req.params.employeeId as string))) return errorResponse(res, 404, "NOT_FOUND", "Employee not found");
  const parsed = createProfessionalSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const { issuedDate, expiryDate, ...rest } = parsed.data;
  const [entry] = await db.insert(hrEmployeeProfessionalTable).values({
    tenantId,
    employeeId: req.params.employeeId as string,
    ...rest,
    issuedDate: issuedDate ?? null,
    expiryDate: expiryDate ?? null,
  }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "employee_professional", entry!.id, "hr-service", "success", { employeeId: req.params.employeeId, category: entry!.category, title: parsed.data.title });
  return res.status(201).json(entry);
});

employeeDetailsRouter.patch("/professional/:id", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrEmployeeProfessionalTable).where(and(eq(hrEmployeeProfessionalTable.id, req.params.id as string), eq(hrEmployeeProfessionalTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Professional entry not found");
  const parsed = updateProfessionalSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const updates: Record<string, unknown> = {};
  const { issuedDate, expiryDate, ...rest } = parsed.data;
  Object.assign(updates, rest);
  if (issuedDate !== undefined) updates["issuedDate"] = issuedDate ?? null;
  if (expiryDate !== undefined) updates["expiryDate"] = expiryDate ?? null;
  const [updated] = await db.update(hrEmployeeProfessionalTable).set(updates).where(eq(hrEmployeeProfessionalTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "employee_professional", existing.id, "hr-service", "success", { employeeId: existing.employeeId, category: existing.category });
  return res.json(updated);
});

employeeDetailsRouter.delete("/professional/:id", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrEmployeeProfessionalTable).where(and(eq(hrEmployeeProfessionalTable.id, req.params.id as string), eq(hrEmployeeProfessionalTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Professional entry not found");
  await db.delete(hrEmployeeProfessionalTable).where(eq(hrEmployeeProfessionalTable.id, existing.id));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "employee_professional", existing.id, "hr-service", "success", { employeeId: existing.employeeId, category: existing.category });
  return res.json({ success: true });
});

// ── Bank accounts ────────────────────────────────────────────────────────────

employeeDetailsRouter.get("/:employeeId/bank-accounts", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const rows = await db.select().from(hrEmployeeBankAccountsTable)
    .where(and(eq(hrEmployeeBankAccountsTable.tenantId, tenantId), eq(hrEmployeeBankAccountsTable.employeeId, req.params.employeeId as string)));
  return res.json(rows);
});

employeeDetailsRouter.post("/:employeeId/bank-accounts", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  if (!(await findEmployee(tenantId, req.params.employeeId as string))) return errorResponse(res, 404, "NOT_FOUND", "Employee not found");
  const parsed = createBankAccountSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [account] = await db.insert(hrEmployeeBankAccountsTable).values({ tenantId, employeeId: req.params.employeeId as string, ...parsed.data }).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "employee_bank_account", account!.id, "hr-service", "success", { employeeId: req.params.employeeId, bankName: parsed.data.bankName ?? null });
  return res.status(201).json(account);
});

employeeDetailsRouter.patch("/bank-accounts/:id", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrEmployeeBankAccountsTable).where(and(eq(hrEmployeeBankAccountsTable.id, req.params.id as string), eq(hrEmployeeBankAccountsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Bank account not found");
  const parsed = updateBankAccountSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [updated] = await db.update(hrEmployeeBankAccountsTable).set(parsed.data).where(eq(hrEmployeeBankAccountsTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "employee_bank_account", existing.id, "hr-service", "success", { employeeId: existing.employeeId });
  return res.json(updated);
});

employeeDetailsRouter.delete("/bank-accounts/:id", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrEmployeeBankAccountsTable).where(and(eq(hrEmployeeBankAccountsTable.id, req.params.id as string), eq(hrEmployeeBankAccountsTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Bank account not found");
  await db.delete(hrEmployeeBankAccountsTable).where(eq(hrEmployeeBankAccountsTable.id, existing.id));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "employee_bank_account", existing.id, "hr-service", "success", { employeeId: existing.employeeId });
  return res.json({ success: true });
});

// ── Branch transfer ──────────────────────────────────────────────────────────

employeeDetailsRouter.post("/:id/transfer", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [current] = await db.select().from(hrEmployeesTable).where(and(eq(hrEmployeesTable.id, req.params.id as string), eq(hrEmployeesTable.tenantId, tenantId)));
  if (!current) return errorResponse(res, 404, "NOT_FOUND", "Employee not found");
  const parsed = transferSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  if (current.branchId === parsed.data.branchId) return errorResponse(res, 409, "CONFLICT", "Employee is already in the target branch");
  const effectiveDate = parsed.data.effectiveDate ? new Date(parsed.data.effectiveDate).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
  const [updated] = await db.update(hrEmployeesTable).set({ branchId: parsed.data.branchId, updatedAt: new Date() })
    .where(and(eq(hrEmployeesTable.id, current.id), eq(hrEmployeesTable.tenantId, tenantId)))
    .returning();
  await db.insert(hrLifecycleEventsTable).values({
    tenantId,
    employeeId: current.id,
    eventType: "transferred",
    effectiveDate,
    details: { fromBranchId: current.branchId ?? null, toBranchId: parsed.data.branchId },
    triggeredById: (req.headers["x-user-id"] as string) ?? null,
  });
  void publishEmployeeTransferred({
    eventId: `employee-transferred-${current.id}-${Date.now()}`,
    tenantId,
    employeeId: current.id,
    employeeNumber: current.employeeNumber,
    fromBranchId: current.branchId ?? null,
    toBranchId: parsed.data.branchId,
    effectiveDate,
    transferredBy: (req.headers["x-user-id"] as string) ?? null,
    transferredAt: new Date().toISOString(),
  }).catch(err => console.warn("[people-svc] Failed to publish employee.transferred event:", err));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "TRANSFER", "employee", current.id, "hr-service", "success", {
    fromBranchId: current.branchId ?? null, toBranchId: parsed.data.branchId, effectiveDate,
  });

  // Re-assign auth branch memberships (P3.6.5): join the target branch, leave the old one.
  void removeUserFromBranch(tenantId, current.branchId, current.userId).then((removed) => {
    if (!removed) console.warn("[people-svc] IAM branch remove on transfer: best-effort failed");
  });
  void assignUserToBranch(tenantId, parsed.data.branchId, current.userId).then((assigned) => {
    if (!assigned) console.warn("[people-svc] IAM branch assign on transfer: best-effort failed");
  });

  return res.json(updated);
});

// ── Soft delete / restore ────────────────────────────────────────────────────

employeeDetailsRouter.delete("/:id", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [current] = await db.select().from(hrEmployeesTable).where(and(eq(hrEmployeesTable.id, req.params.id as string), eq(hrEmployeesTable.tenantId, tenantId)));
  if (!current) return errorResponse(res, 404, "NOT_FOUND", "Employee not found");
  if (current.deletedAt) return errorResponse(res, 409, "CONFLICT", "Employee already soft-deleted");
  // Soft delete: deleted_at = now(), status stays untouched (NO hard delete).
  await db.update(hrEmployeesTable).set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(hrEmployeesTable.id, current.id), eq(hrEmployeesTable.tenantId, tenantId)));
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "DELETE", "employee", current.id, "hr-service", "success", { softDelete: true, employeeNumber: current.employeeNumber });
  return res.json({ success: true, softDeleted: true });
});

employeeDetailsRouter.post("/:id/restore", async (req, res) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [current] = await db.select().from(hrEmployeesTable).where(and(eq(hrEmployeesTable.id, req.params.id as string), eq(hrEmployeesTable.tenantId, tenantId)));
  if (!current) return errorResponse(res, 404, "NOT_FOUND", "Employee not found");
  if (!current.deletedAt) return errorResponse(res, 409, "CONFLICT", "Employee is not soft-deleted");
  try {
    await db.update(hrEmployeesTable).set({ deletedAt: null, updatedAt: new Date() })
      .where(and(eq(hrEmployeesTable.id, current.id), eq(hrEmployeesTable.tenantId, tenantId)));
  } catch (err) {
    // hr_employees_tenant_email_active_uniq blocks restore when another active
    // employee already holds the same tenant+email.
    return errorResponse(res, 409, "CONFLICT", "Cannot restore — another active employee has the same email");
  }
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "RESTORE", "employee", current.id, "hr-service", "success", { employeeNumber: current.employeeNumber });
  return res.json({ success: true, restored: true });
});
