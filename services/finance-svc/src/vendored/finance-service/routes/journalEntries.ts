import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { eq, and, sql, or, isNull } from "drizzle-orm";
import { randomUUID } from "crypto";
import { db } from "../db.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import {
  financeJournalEntriesTable,
  financeJournalLinesTable,
  financeAccountsTable,
  financeFiscalPeriodsTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";

export const journalEntriesRouter = Router();
const APPROVALS_SERVICE_URL = process.env["APPROVALS_SERVICE_URL"] ?? "http://localhost:3009";
const NOTIFICATION_SERVICE_URL = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";

const lineSchema = z.object({
  accountId: z.string().uuid(),
  debit: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  credit: z.string().regex(/^\d+(\.\d+)?$/, "Must be a numeric string"),
  description: z.string().optional(),
});

const createJournalEntrySchema = z.object({
  description: z.string().optional(),
  referenceType: z.string().optional(),
  referenceId: z.string().uuid().optional(),
  periodYear: z.number().int(),
  periodMonth: z.number().int().min(1).max(12),
  lines: z.array(lineSchema).min(1),
  branchId: z.string().uuid().optional(),       // R27: source branch
  targetBranchId: z.string().uuid().optional(), // R27: target branch (triggers inter-company)
  requiredApprovalLevel: z.number().int().min(0).default(0),
});

function getTenantId(req: import("express").Request): string | null {
  const header = req.headers["x-tenant-id"];
  if (!header || Array.isArray(header)) return null;
  return header;
}

function getUserId(req: import("express").Request): string {
  const header = req.headers["x-user-id"];
  if (!header || Array.isArray(header)) return "system";
  return header;
}

function getBranchId(req: import("express").Request): string | null {
  const h = req.headers["x-branch-id"];
  if (!h || Array.isArray(h)) return null;
  return h;
}

/**
 * Require the finance_manager role (or an admin wildcard) for approval-sensitive
 * operations. Mirrors the requireFinanceManager guard in paymentBatches.ts.
 * NOTE: requirePermission("finance_manager") (single arg) is NOT a valid guard —
 * the shared middleware requires an action and would reject every request with
 * 400 "Missing permission action" — so a role check is used instead.
 */
function requireFinanceManager(req: Request, res: Response, next: NextFunction): void {
  const role = req.headers["x-user-role"];
  let effectiveRole = !role || Array.isArray(role) ? undefined : role;
  const moduleRolesHdr = req.headers["x-module-roles"];
  if (moduleRolesHdr && !Array.isArray(moduleRolesHdr)) {
    try {
      const parsed = JSON.parse(moduleRolesHdr) as Record<string, unknown>;
      if (parsed && typeof parsed === "object" && typeof parsed["finance"] === "string") {
        effectiveRole = parsed["finance"] as string;
      }
    } catch {
      /* ignore malformed header */
    }
  }
  const allowed = effectiveRole === "finance_manager" || effectiveRole === "admin" || effectiveRole === "super_admin";
  if (!allowed) {
    errorResponse(res, 403, "INSUFFICIENT_PERMISSIONS", "Requires finance_manager role");
    return;
  }
  next();
}

/** True when the effective finance role is an admin/super_admin wildcard. */
function isAdminUser(req: Request): boolean {
  const role = req.headers["x-user-role"];
  const direct = !role || Array.isArray(role) ? undefined : role;
  const moduleRolesHdr = req.headers["x-module-roles"];
  if (moduleRolesHdr && !Array.isArray(moduleRolesHdr)) {
    try {
      const parsed = JSON.parse(moduleRolesHdr) as Record<string, unknown>;
      if (parsed && typeof parsed === "object" && typeof parsed["finance"] === "string") {
        const m = parsed["finance"] as string;
        return m === "admin" || m === "super_admin";
      }
    } catch {
      /* ignore malformed header */
    }
  }
  return direct === "admin" || direct === "super_admin";
}

async function getJournalApprovalThreshold(tenantId: string): Promise<number | null> {
  const authUrl = process.env["AUTH_SERVICE_URL"] ?? "http://localhost:3001";
  try {
    const resp = await fetch(`${authUrl}/tenants/current`, {
      headers: { "x-tenant-id": tenantId },
    });
    if (!resp.ok) return null;
    const payload = await resp.json() as { journalApprovalThreshold?: number | string | null; journal_approval_threshold?: number | string | null };
    const raw = payload.journalApprovalThreshold ?? payload.journal_approval_threshold ?? null;
    if (raw === null || raw === undefined) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

type JournalLine = z.infer<typeof lineSchema>;

export class ValidationError extends Error {
  constructor(
    public readonly code: string,
    public readonly meta?: Record<string, unknown>
  ) {
    super(code);
  }
}

/**
 * Validates double-entry balance rules for a set of journal lines.
 * Throws ValidationError with a specific code on any violation.
 */
export function validateBalance(lines: JournalLine[]): void {
  // 2.5 — minimum 2 lines required
  if (lines.length < 2) {
    throw new ValidationError("INSUFFICIENT_LINES", {
      message: "A journal entry must have at least 2 lines",
    });
  }

  // 2.4 — no line may carry both debit and credit > 0
  for (let i = 0; i < lines.length; i++) {
    const debit = parseFloat(lines[i].debit);
    const credit = parseFloat(lines[i].credit);
    if (debit > 0 && credit > 0) {
      throw new ValidationError("AMBIGUOUS_LINE", {
        message: "A line cannot have both debit and credit greater than zero",
        lineIndex: i,
      });
    }
  }

  // 2.3 — sum of debits must equal sum of credits (tolerance 0.0001)
  const totalDebits = lines.reduce((s, l) => s + parseFloat(l.debit), 0);
  const totalCredits = lines.reduce((s, l) => s + parseFloat(l.credit), 0);
  if (Math.abs(totalDebits - totalCredits) > 0.0001) {
    throw new ValidationError("UNBALANCED_ENTRY", {
      message: "Total debits must equal total credits",
      totalDebits,
      totalCredits,
    });
  }
}

// GET /journal-entries
journalEntriesRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }
  const branchId = getBranchId(req);
  const { status, periodYear, periodMonth, cursor, limit = "50" } = req.query as Record<string, string | undefined>;

  const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));

  const conditions = [eq(financeJournalEntriesTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (branchId) conditions.push(or(eq(financeJournalEntriesTable.branchId, branchId), isNull(financeJournalEntriesTable.branchId)));
  if (status && ["draft", "pending_approval", "posted", "voided"].includes(status)) {
    conditions.push(eq(financeJournalEntriesTable.status, status as "draft" | "pending_approval" | "posted" | "voided"));
  }
  if (periodYear) {
    const yr = parseInt(periodYear, 10);
    if (!isNaN(yr)) conditions.push(eq(financeJournalEntriesTable.periodYear, yr));
  }
  if (periodMonth) {
    const mo = parseInt(periodMonth, 10);
    if (!isNaN(mo)) conditions.push(eq(financeJournalEntriesTable.periodMonth, mo));
  }
  if (cursor) conditions.push(sql`${financeJournalEntriesTable.id} > ${cursor}`);

  const rows = await db
    .select()
    .from(financeJournalEntriesTable)
    .where(and(...conditions))
    .orderBy(sql`${financeJournalEntriesTable.id} ASC`)
    .limit(limitNum);

  const nextCursor = rows.length === limitNum ? (rows.at(-1)?.id ?? null) : null;
  res.json({ items: rows, nextCursor });
});

// GET /journal-entries/:id — single entry with lines
journalEntriesRouter.get("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const branchId = getBranchId(req);
  const entry = await db.query.financeJournalEntriesTable.findFirst({
    where: and(
      eq(financeJournalEntriesTable.id, req.params.id as string),
      eq(financeJournalEntriesTable.tenantId, tenantId),
      ...(branchId ? [or(eq(financeJournalEntriesTable.branchId, branchId), isNull(financeJournalEntriesTable.branchId))] : []),
    ),
  });
  if (!entry) { errorResponse(res, 404, "NOT_FOUND", "Journal entry not found"); return; }

  // Fetch lines with account info
  const lines = await db
    .select({
      id: financeJournalLinesTable.id,
      accountId: financeJournalLinesTable.accountId,
      accountCode: financeAccountsTable.code,
      accountName: financeAccountsTable.name,
      debit: financeJournalLinesTable.debit,
      credit: financeJournalLinesTable.credit,
      description: financeJournalLinesTable.description,
      analyticAccountId: financeJournalLinesTable.analyticAccountId,
    })
    .from(financeJournalLinesTable)
    .leftJoin(financeAccountsTable, eq(financeJournalLinesTable.accountId, financeAccountsTable.id))
    .where(eq(financeJournalLinesTable.journalEntryId, req.params.id as string));

  // Attach reversal / reversalOf links when present
  const [reversal, reversalOf] = await Promise.all([
    entry.reversalId
      ? db.query.financeJournalEntriesTable.findFirst({
          where: and(
            eq(financeJournalEntriesTable.id, entry.reversalId),
            eq(financeJournalEntriesTable.tenantId, tenantId)
          ),
        })
      : Promise.resolve(null),
    entry.reversalOfId
      ? db.query.financeJournalEntriesTable.findFirst({
          where: and(
            eq(financeJournalEntriesTable.id, entry.reversalOfId),
            eq(financeJournalEntriesTable.tenantId, tenantId)
          ),
        })
      : Promise.resolve(null),
  ]);

  res.json({ ...entry, lines, reversal, reversalOf });
});

// POST /journal-entries/:id/post — promote draft to posted
journalEntriesRouter.post("/:id/post", requirePermission("finance:post_journal"), async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const branchId = getBranchId(req);
  const entry = await db.query.financeJournalEntriesTable.findFirst({
    where: and(
      eq(financeJournalEntriesTable.id, req.params.id as string),
      eq(financeJournalEntriesTable.tenantId, tenantId),
      ...(branchId ? [or(eq(financeJournalEntriesTable.branchId, branchId), isNull(financeJournalEntriesTable.branchId))] : []),
    ),
  });
  if (!entry) { errorResponse(res, 404, "NOT_FOUND", "Journal entry not found"); return; }

  // Lifecycle gate (see state machine comment below):
  //  (a) draft AND requiredApprovalLevel === 0                       → directly postable
  //  (b) pending_approval AND approvalLevel >= requiredApprovalLevel → postable
  //  otherwise → 409 APPROVAL_REQUIRED
  const postable =
    (entry.status === "draft" && entry.requiredApprovalLevel === 0) ||
    (entry.status === "pending_approval" && entry.approvalLevel >= entry.requiredApprovalLevel);
  if (!postable) {
    errorResponse(res, 409, "APPROVAL_REQUIRED", "Entry is not postable: it must be a draft without required approval, or a fully approved entry");
    return;
  }

  // Check fiscal period lock
  const lockedPeriod = await db
    .select()
    .from(financeFiscalPeriodsTable)
    .where(
      and(
        eq(financeFiscalPeriodsTable.tenantId, tenantId),
        eq(financeFiscalPeriodsTable.fiscalYear, entry.periodYear),
        eq(financeFiscalPeriodsTable.periodMonth, entry.periodMonth),
        eq(financeFiscalPeriodsTable.isClosed, true)
      )
    )
    .limit(1);

  if (lockedPeriod.length > 0) {
    errorResponse(res, 422, "ERROR_422", "PERIOD_LOCKED");
    return;
  }

  const postedAt = new Date();
  const postedById = getUserId(req);

  const updated = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(financeJournalEntriesTable)
      .set({ status: "posted", postedAt, postedById, approvedById: postedById, approvedAt: postedAt })
      .where(eq(financeJournalEntriesTable.id, req.params.id as string))
      .returning();

    // Update running balances
    const lines = await tx
      .select()
      .from(financeJournalLinesTable)
      .where(eq(financeJournalLinesTable.journalEntryId, req.params.id as string));

    for (const l of lines) {
      const net = parseFloat(l.debit) - parseFloat(l.credit);
      await tx
        .update(financeAccountsTable)
        .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${net}` })
        .where(and(eq(financeAccountsTable.id, l.accountId), eq(financeAccountsTable.tenantId, tenantId)));
    }

    return updated;
  });

  void emitAuditEvent(tenantId, postedById, "POSTED", "journal_entry", updated.id, "finance-service", "success", {
    entryNumber: updated.entryNumber,
    periodYear: updated.periodYear,
    periodMonth: updated.periodMonth,
    approvalLevel: updated.approvalLevel,
    requiredApprovalLevel: updated.requiredApprovalLevel,
  });

  res.json(updated);
});

// POST /journal-entries/:id/void — cancel a draft/pending_approval entry before posting.
// Posted entries are immutable and must be reversed via POST /:id/reverse instead.
journalEntriesRouter.post("/:id/void", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const entry = await db.query.financeJournalEntriesTable.findFirst({
    where: and(
      eq(financeJournalEntriesTable.id, req.params.id as string),
      eq(financeJournalEntriesTable.tenantId, tenantId)
    ),
  });
  if (!entry) { errorResponse(res, 404, "NOT_FOUND", "Journal entry not found"); return; }
  if (entry.status === "posted") {
    errorResponse(res, 409, "CONFLICT", "ONLY_POSTED_CAN_BE_REVERSED");
    return;
  }
  if (entry.status !== "draft" && entry.status !== "pending_approval") {
    errorResponse(res, 409, "CONFLICT", "Only draft or pending_approval entries can be voided");
    return;
  }

  const updated = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(financeJournalEntriesTable)
      .set({ status: "voided" })
      .where(eq(financeJournalEntriesTable.id, req.params.id as string))
      .returning();

    // Reverse running balances
    const lines = await tx
      .select()
      .from(financeJournalLinesTable)
      .where(eq(financeJournalLinesTable.journalEntryId, req.params.id as string));

    for (const l of lines) {
      const net = parseFloat(l.debit) - parseFloat(l.credit);
      await tx
        .update(financeAccountsTable)
        .set({ runningBalance: sql`${financeAccountsTable.runningBalance} - ${net}` })
        .where(and(eq(financeAccountsTable.id, l.accountId), eq(financeAccountsTable.tenantId, tenantId)));
    }

    return updated;
  });

  const userId = getUserId(req);
  void emitAuditEvent(tenantId, userId, "VOIDED", "journal_entry", updated.id, "finance-service", "success", {
    entryNumber: updated.entryNumber,
    periodYear: updated.periodYear,
    periodMonth: updated.periodMonth,
    fromStatus: entry.status,
  });

  res.json(updated);
});

// POST /journal-entries/:id/reverse — reverse a posted entry.
// Mandatory reversal: posted entries are immutable, so a NEW entry with swapped
// debit/credit lines is created and linked back via reversalOfId/reversalId.
journalEntriesRouter.post("/:id/reverse", requirePermission("finance:post_journal"), async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const userId = getUserId(req);

  const original = await db.query.financeJournalEntriesTable.findFirst({
    where: and(
      eq(financeJournalEntriesTable.id, req.params.id as string),
      eq(financeJournalEntriesTable.tenantId, tenantId)
    ),
  });
  if (!original) { errorResponse(res, 404, "NOT_FOUND", "Journal entry not found"); return; }
  if (original.status !== "posted") {
    errorResponse(res, 409, "CONFLICT", "ONLY_POSTED_CAN_BE_REVERSED");
    return;
  }
  if (original.reversalId || original.reversalOfId) {
    errorResponse(res, 409, "CONFLICT", "ALREADY_REVERSED");
    return;
  }

  const now = new Date();

  let result: { reversal: typeof original; original: typeof original };
  try {
    result = await db.transaction(async (tx) => {
      const lines = await tx
        .select()
        .from(financeJournalLinesTable)
        .where(eq(financeJournalLinesTable.journalEntryId, original.id));

      const entryNumber = `REV-${original.entryNumber}-${Date.now()}`;
      const [reversal] = await tx
        .insert(financeJournalEntriesTable)
        .values({
          tenantId,
          entryNumber,
          status: "posted",
          description: `Reversal of ${original.entryNumber}: ${original.description ?? ""}`,
          referenceType: "reversal",
          referenceId: original.id,
          periodYear: original.periodYear,
          periodMonth: original.periodMonth,
          postedById: userId,
          postedAt: now,
          branchId: original.branchId,
          companyId: original.companyId,
          reversalOfId: original.id,
          approvalLevel: original.requiredApprovalLevel,
        })
        .returning();

      await tx.insert(financeJournalLinesTable).values(
        lines.map((l) => ({
          journalEntryId: reversal.id,
          tenantId,
          accountId: l.accountId,
          debit: l.credit,
          credit: l.debit,
          description: l.description,
          analyticAccountId: l.analyticAccountId,
        }))
      );

      const [updatedOriginal] = await tx
        .update(financeJournalEntriesTable)
        .set({ status: "reversed", reversalId: reversal.id, reversedAt: now, reversedById: userId })
        .where(eq(financeJournalEntriesTable.id, original.id))
        .returning();

      // Update running balances by the net (debit-credit) of the new reversed lines.
      // For a reversed line debit=orig.credit and credit=orig.debit, so the net
      // equals -(orig.debit - orig.credit), cancelling the original impact.
      for (const l of lines) {
        const net = parseFloat(l.credit) - parseFloat(l.debit);
        await tx
          .update(financeAccountsTable)
          .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${net}` })
          .where(and(eq(financeAccountsTable.id, l.accountId), eq(financeAccountsTable.tenantId, tenantId)));
      }

      return { reversal, original: updatedOriginal };
    });
  } catch (err) {
    if (err instanceof ValidationError) {
      errorResponse(res, 422, err.code as string, err.code as string, err.meta as Record<string, unknown>);
      return;
    }
    throw err;
  }

  void emitAuditEvent(tenantId, userId, "REVERSED", "journal_entry", original.id, "finance-service", "success", {
    reversalId: result.reversal.id,
    entryNumber: original.entryNumber,
    periodYear: original.periodYear,
    periodMonth: original.periodMonth,
  });

  res.json(result);
});

// POST /journal-entries
journalEntriesRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  // 1. Validate request body schema
  const parsed = createJournalEntrySchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { description, referenceType, referenceId, periodYear, periodMonth, lines, branchId, targetBranchId, requiredApprovalLevel } = parsed.data;

  // 2. Run double-entry balance validation before touching the DB
  try {
    validateBalance(lines);
  } catch (err) {
    if (err instanceof ValidationError) {
      errorResponse(res, 422, err.code as string, err.code as string, err.meta as Record<string, unknown>);
      return;
    }
    throw err;
  }

  // 3. Check fiscal period lock
  const lockedPeriod = await db
    .select()
    .from(financeFiscalPeriodsTable)
    .where(
      and(
        eq(financeFiscalPeriodsTable.tenantId, tenantId),
        eq(financeFiscalPeriodsTable.fiscalYear, periodYear),
        eq(financeFiscalPeriodsTable.periodMonth, periodMonth),
        eq(financeFiscalPeriodsTable.isClosed, true)
      )
    )
    .limit(1);

  if (lockedPeriod.length > 0) {
    errorResponse(res, 422, "ERROR_422", "PERIOD_LOCKED");
    return;
  }

  const postedById = getUserId(req);
  const totalDebits = lines.reduce((s, line) => s + parseFloat(line.debit), 0);
  const approvalThreshold = await getJournalApprovalThreshold(tenantId);
  // Approval-required entries (requiredApprovalLevel > 0) are created as draft and
  // must be SUBMITTED for review (draft --submit--> pending_approval). Threshold-
  // triggered entries (requiredApprovalLevel = 0 but amount above the tenant
  // threshold) are flagged pending_approval directly for reviewer awareness.
  const initialStatus: "draft" | "pending_approval" =
    requiredApprovalLevel > 0
      ? "draft"
      : approvalThreshold !== null && totalDebits > approvalThreshold
        ? "pending_approval"
        : "draft";

  // R27: inter-company — when source and target branches differ, create two linked entries
  const isIntercompany = branchId && targetBranchId && branchId !== targetBranchId;

  // 4. Wrap everything in a Drizzle transaction
  let result;
  try {
    result = await db.transaction(async (tx) => {
      // Verify all accountIds belong to this tenant
      const accountIds = [...new Set(lines.map((l) => l.accountId))];
      const ownedAccounts = await tx
        .select({ id: financeAccountsTable.id })
        .from(financeAccountsTable)
        .where(
          and(
            eq(financeAccountsTable.tenantId, tenantId),
            sql`${financeAccountsTable.id} = ANY(ARRAY[${sql.join(
              accountIds.map((id) => sql`${id}::uuid`),
              sql`, `
            )}])`
          )
        );
      if (ownedAccounts.length !== accountIds.length) {
        throw new ValidationError("INVALID_ACCOUNT", {
          message: "One or more accountIds do not belong to this tenant",
        });
      }

      if (isIntercompany) {
        // Inter-company: create two linked entries sharing an intercompanyRef UUID
        const intercompanyRef = randomUUID();

        // Entry 1 — source branch (debit side: original lines as-is)
        const entryNumber1 = "JE-IC-" + Date.now() + "-A";
        const [sourceEntry] = await tx
          .insert(financeJournalEntriesTable)
          .values({
            tenantId,
            entryNumber: entryNumber1,
            status: initialStatus,
            description: description ? `[IC-SRC] ${description}` : "[Inter-company source]",
            referenceType,
            referenceId,
            periodYear,
            periodMonth,
            postedById,
            branchId,
            sourceBranchId: branchId,
            intercompanyRef,
            requiredApprovalLevel,
          })
          .returning();

        await tx.insert(financeJournalLinesTable).values(
          lines.map((l) => ({
            journalEntryId: sourceEntry.id,
            tenantId,
            accountId: l.accountId,
            debit: l.debit,
            credit: l.credit,
            description: l.description,
          }))
        );

        // Entry 2 — target branch (mirror: debits ↔ credits swapped)
        const entryNumber2 = "JE-IC-" + Date.now() + "-B";
        const [targetEntry] = await tx
          .insert(financeJournalEntriesTable)
          .values({
            tenantId,
            entryNumber: entryNumber2,
            status: initialStatus,
            description: description ? `[IC-TGT] ${description}` : "[Inter-company target]",
            referenceType,
            referenceId,
            periodYear,
            periodMonth,
            postedById,
            branchId: targetBranchId,
            sourceBranchId: branchId,
            intercompanyRef,
            requiredApprovalLevel,
          })
          .returning();

        await tx.insert(financeJournalLinesTable).values(
          lines.map((l) => ({
            journalEntryId: targetEntry.id,
            tenantId,
            accountId: l.accountId,
            // Mirror: swap debit/credit for the target branch entry
            debit: l.credit,
            credit: l.debit,
            description: l.description,
          }))
        );

        return { ...sourceEntry, intercompanyRef, targetEntryId: targetEntry.id, lines };
      }

      // Standard single-branch entry
      const entryNumber = "JE-" + Date.now();
      const [entry] = await tx
        .insert(financeJournalEntriesTable)
        .values({
          tenantId,
          entryNumber,
          status: initialStatus,
          description,
          referenceType,
          referenceId,
          periodYear,
          periodMonth,
          postedById,
          branchId: branchId ?? getBranchId(req),
          requiredApprovalLevel,
        })
        .returning();

      const insertedLines = await tx
        .insert(financeJournalLinesTable)
        .values(
          lines.map((l) => ({
            journalEntryId: entry.id,
            tenantId,
            accountId: l.accountId,
            debit: l.debit,
            credit: l.credit,
            description: l.description,
          }))
        )
        .returning();

      return { ...entry, lines: insertedLines };
    });
  } catch (err) {
    if (err instanceof ValidationError) {
      errorResponse(res, 422, err.code as string, err.code as string, err.meta as Record<string, unknown>);
      return;
    }
    throw err;
  }

  if (initialStatus === "pending_approval") {
    fetch(`${APPROVALS_SERVICE_URL}/api/approvals/tasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
      body: JSON.stringify({
        resource: "finance_journal_entry",
        resource_id: result.id,
        required_role: "finance_manager",
      }),
    }).catch(() => {});
  }

  res.status(201).json(result);
  void emitAuditEvent(tenantId, postedById, "CREATE", "journal_entry", result.id, "finance-service", "success", {
    entryNumber: result.entryNumber,
    periodYear,
    periodMonth,
    isIntercompany: !!isIntercompany,
    intercompanyRef: result.intercompanyRef,
  });
});

// ─── Journal lifecycle state machine ──────────────────────────────────────────
// The approval-aware transition model uses the status enum (draft,
// pending_approval, posted, voided, reversed) plus the approver-identity
// columns approved_by_id / approved_at. There is no distinct "approved" status:
// an entry is "approved" when it remains pending_approval with
// approvalLevel >= requiredApprovalLevel AND approved_at/approved_by_id set.
//
//   draft --submit (requiredApprovalLevel > 0)--> pending_approval
//   draft --void--> voided
//   pending_approval --approve (approvalLevel < requiredApprovalLevel)--> pending_approval (level++)
//   pending_approval --approve (final: approvalLevel >= requiredApprovalLevel)-->
//       pending_approval (approved_at/approved_by_id set; status unchanged)
//   pending_approval --reject--> voided
//   pending_approval --void--> voided
//   draft/pending_approval (approved) --post--> posted   (posted_at/posted_by_id set)
//   posted --reverse--> reversed (new reversal entry links via reversal_of_id/reversal_id)
//
// Posting is only allowed when:
//   (a) status = draft AND requiredApprovalLevel = 0, or
//   (b) status = pending_approval AND approvalLevel >= requiredApprovalLevel.
// Everything else is rejected with 409 APPROVAL_REQUIRED.

// POST /journal-entries/:id/submit — draft → pending_approval (review handoff).
// Only valid for drafts that actually require approval (requiredApprovalLevel > 0).
journalEntriesRouter.post("/:id/submit", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }
  const userId = getUserId(req);

  const [entry] = await db.select().from(financeJournalEntriesTable).where(and(
    eq(financeJournalEntriesTable.id, req.params.id as string),
    eq(financeJournalEntriesTable.tenantId, tenantId),
  )).limit(1);
  if (!entry) {
    errorResponse(res, 404, "NOT_FOUND", "Journal entry not found");
    return;
  }
  if (entry.status !== "draft") {
    errorResponse(res, 409, "CONFLICT", "Only draft entries can be submitted");
    return;
  }
  if (entry.requiredApprovalLevel <= 0) {
    errorResponse(res, 409, "CONFLICT", "Entry does not require approval");
    return;
  }

  const [updated] = await db
    .update(financeJournalEntriesTable)
    .set({ status: "pending_approval" })
    .where(eq(financeJournalEntriesTable.id, entry.id))
    .returning();

  void emitAuditEvent(tenantId, userId, "SUBMITTED", "journal_entry", entry.id, "finance-service", "success", {
    fromStatus: "draft",
    toStatus: "pending_approval",
    requiredApprovalLevel: entry.requiredApprovalLevel,
  });

  // Hand off to the approvals service — the review task is created on submit.
  fetch(`${APPROVALS_SERVICE_URL}/api/approvals/tasks`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
    body: JSON.stringify({
      resource: "finance_journal_entry",
      resource_id: entry.id,
      required_role: "finance_manager",
    }),
  }).catch(() => {});

  res.json(updated);
});

// POST /journal-entries/:id/approve — single step of a multi-level approval.
// Each call increments approvalLevel while keeping the entry in pending_approval.
// On the final step the approver identity (approved_at/approved_by_id) is set,
// still leaving the status as pending_approval — the entry is "approved" by its
// fields. Creators cannot approve their own entry (unless admin/super_admin).
journalEntriesRouter.post("/:id/approve", requireFinanceManager, async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }
  const userId = getUserId(req);

  const [entry] = await db.select().from(financeJournalEntriesTable).where(and(
    eq(financeJournalEntriesTable.id, req.params.id as string),
    eq(financeJournalEntriesTable.tenantId, tenantId),
  )).limit(1);
  if (!entry) {
    errorResponse(res, 404, "NOT_FOUND", "Journal entry not found");
    return;
  }
  if (entry.status !== "pending_approval") {
    errorResponse(res, 409, "CONFLICT", "Only pending_approval entries can be approved");
    return;
  }
  // Self-approval guard: the entry creator (postedById is set at creation time
  // and acts as createdById on finance_journal_entries) cannot approve their own
  // entry unless they hold an admin/super_admin wildcard role.
  if (entry.requiredApprovalLevel > 0 && userId === entry.postedById && !isAdminUser(req)) {
    errorResponse(res, 409, "SELF_APPROVAL_NOT_ALLOWED", "Entry creator cannot approve their own entry");
    return;
  }

  const nextLevel = entry.approvalLevel + 1;
  const isFinalApproval = nextLevel >= entry.requiredApprovalLevel;
  const approvedAt = isFinalApproval ? new Date() : null;

  const [updated] = await db
    .update(financeJournalEntriesTable)
    .set({
      approvalLevel: nextLevel,
      status: "pending_approval",
      ...(isFinalApproval ? { approvedById: userId, approvedAt } : {}),
    })
    .where(eq(financeJournalEntriesTable.id, entry.id))
    .returning();

  void emitAuditEvent(tenantId, userId, "APPROVED", "journal_entry", entry.id, "finance-service", "success", {
    approvalLevel: nextLevel,
    requiredApprovalLevel: entry.requiredApprovalLevel,
    status: "pending_approval",
    isFinalApproval,
  });

  res.json(updated);
});

// POST /journal-entries/:id/reject
journalEntriesRouter.post("/:id/reject", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }
  const [entry] = await db.select().from(financeJournalEntriesTable).where(and(
    eq(financeJournalEntriesTable.id, req.params.id as string),
    eq(financeJournalEntriesTable.tenantId, tenantId),
  )).limit(1);
  if (!entry) {
    errorResponse(res, 404, "NOT_FOUND", "Journal entry not found");
    return;
  }
  if (entry.status !== "pending_approval") {
    errorResponse(res, 409, "CONFLICT", "Only pending_approval entries can be rejected");
    return;
  }
  const [updated] = await db
    .update(financeJournalEntriesTable)
    .set({ status: "voided" })
    .where(eq(financeJournalEntriesTable.id, entry.id))
    .returning();
  const userId = getUserId(req);
  void emitAuditEvent(tenantId, userId, "UPDATE", "journal_entry", entry.id, "finance-service", "success", {
    action: "rejected",
    fromStatus: "pending_approval",
    toStatus: "voided",
  });
  fetch(`${NOTIFICATION_SERVICE_URL}/api/notifications`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
    body: JSON.stringify({
      type: "alert",
      title: "finance.journalEntry.rejectionNotification",
      message: "finance.journalEntry.rejectionNotification",
      routingUrl: `/finance/journal-entries/${entry.id}`,
    }),
  }).catch(() => {});
  res.json(updated);
});
