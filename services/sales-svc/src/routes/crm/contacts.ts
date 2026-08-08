import { Router } from "express";
import { z } from "zod";
import { eq, and, count, gt, asc, or, inArray, desc } from "drizzle-orm";
import { db } from "../../db.js";
import { crmContactsTable, crmContactAccountsTable, crmActivitiesTable, crmContactOwnerHistoryTable } from "../../schema/index.js";
import { objectRelationships, attachmentsTable, configCustomFieldValuesTable } from "@workspace/db/schema";
import { levenshtein } from "../../utils/levenshtein.js";
import { emitAuditEvent, publishPlatformEvent } from "../../../../shared/createService.js";
import { checkOptimisticLock, buildConflictResponse } from "../../../../shared/optimisticLock.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const contactsRouter = Router();

const socialProfileSchema = z.object({
  type: z.string().optional(),
  url: z.string().optional(),
});

const createContactSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  jobTitle: z.string().optional(),
  relationshipType: z.enum(["primary", "secondary", "billing", "technical", "executive"]).optional(),
  additionalEmails: z.array(z.string().email()).optional(),
  additionalPhones: z.array(z.string()).optional(),
  address: z.string().optional(),
  department: z.string().optional(),
  language: z.string().optional(),
  birthday: z.coerce.date().optional().transform((v) => (v === undefined ? undefined : v.toISOString().slice(0, 10))),
  socialProfiles: z.array(socialProfileSchema).optional(),
  preferredCommunicationMethod: z.string().optional(),
  isDecisionMaker: z.boolean().optional(),
  isInfluencer: z.boolean().optional(),
  isPurchasingContact: z.boolean().optional(),
  ownerId: z.string().uuid().optional(),
});

const linkAccountSchema = z.object({
  accountId: z.string().uuid(),
  relationshipType: z.enum(["primary", "secondary", "billing", "technical", "executive"]).optional(),
});

const mergeContactSchema = z.object({
  primaryId: z.string().uuid(),
  duplicateId: z.string().uuid(),
  fieldChoices: z.record(z.enum(["primary", "duplicate"])).optional(),
});

// GET /contacts/duplicates — match on exact email or Levenshtein ≤ 2 on full name
contactsRouter.get("/duplicates", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const contacts = await db
    .select({
      id: crmContactsTable.id,
      firstName: crmContactsTable.firstName,
      lastName: crmContactsTable.lastName,
      email: crmContactsTable.email,
      phone: crmContactsTable.phone,
      createdAt: crmContactsTable.createdAt,
    })
    .from(crmContactsTable)
    .where(
      and(
        eq(crmContactsTable.tenantId, tenantId),
        eq(crmContactsTable.isDeleted, false),
      ),
    )
    .limit(1000);

  if (contacts.length < 2) return res.json({ duplicates: [] });

  type MatchReason = "email" | "name";
  const duplicates: {
    contact1: typeof contacts[0];
    contact2: typeof contacts[0];
    matchReason: MatchReason;
  }[] = [];

  for (let i = 0; i < contacts.length; i++) {
    for (let j = i + 1; j < contacts.length; j++) {
      const a = contacts[i]!;
      const b = contacts[j]!;

      // Email match (exact, excluding null/empty)
      if (a.email && b.email && a.email.toLowerCase() === b.email.toLowerCase()) {
        duplicates.push({ contact1: a, contact2: b, matchReason: "email" });
        continue;
      }

      // Name match (Levenshtein ≤ 2 on full name)
      const nameA = `${a.firstName} ${a.lastName}`.toLowerCase().trim();
      const nameB = `${b.firstName} ${b.lastName}`.toLowerCase().trim();
      if (levenshtein(nameA, nameB) <= 2) {
        duplicates.push({ contact1: a, contact2: b, matchReason: "name" });
      }
    }
  }

  return res.json({ duplicates });
});

// POST /contacts/merge — reassign all related records to primary, soft-flag duplicate
contactsRouter.post("/merge", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = mergeContactSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { primaryId, duplicateId, fieldChoices } = parsed.data;

  if (primaryId === duplicateId) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "primaryId and duplicateId must be different");
  }

  const userId = (req.headers["x-user-id"] as string | undefined) ?? "system";

  let result: { accounts: number; activities: number; relationships: number; attachments: number; customFieldValues: number };
  try {
    result = await db.transaction(async (tx) => {
      // Validate both contacts exist, belong to tenant, and are not already merged
      const [primary] = await tx
        .select()
        .from(crmContactsTable)
        .where(
          and(
            eq(crmContactsTable.id, primaryId),
            eq(crmContactsTable.tenantId, tenantId),
          ),
        );

      if (!primary) throw Object.assign(new Error("PRIMARY_NOT_FOUND"), { status: 404 });
      if (primary.isDeleted || primary.mergedInto) throw Object.assign(new Error("PRIMARY_MERGED"), { status: 409 });

      const [duplicate] = await tx
        .select()
        .from(crmContactsTable)
        .where(
          and(
            eq(crmContactsTable.id, duplicateId),
            eq(crmContactsTable.tenantId, tenantId),
          ),
        );

      if (!duplicate) throw Object.assign(new Error("DUPLICATE_NOT_FOUND"), { status: 404 });
      if (duplicate.isDeleted || duplicate.mergedInto) throw Object.assign(new Error("ALREADY_MERGED"), { status: 409 });

      // Apply field choices — fieldChoices[field] = "duplicate" means take value from duplicate
      if (fieldChoices) {
        const updates: Record<string, unknown> = { updatedAt: new Date() };
        for (const [field, src] of Object.entries(fieldChoices)) {
          const from = src === "duplicate" ? duplicate : primary;
          const val = (from as unknown as Record<string, unknown>)[field];
          if (val !== undefined) updates[field] = val;
        }
        if (Object.keys(updates).length > 0) {
          await tx.update(crmContactsTable).set(updates as never).where(eq(crmContactsTable.id, primaryId));
        }
      }

      // ── Child records: duplicate → primary ───────────────────────────────

      // Contact-account junction (dedupe: drop duplicate links already on primary)
      const dupeAccountRows = await tx
        .select({ accountId: crmContactAccountsTable.accountId })
        .from(crmContactAccountsTable)
        .where(and(eq(crmContactAccountsTable.contactId, duplicateId), eq(crmContactAccountsTable.tenantId, tenantId)));
      const primaryAccountRows = await tx
        .select({ accountId: crmContactAccountsTable.accountId })
        .from(crmContactAccountsTable)
        .where(and(eq(crmContactAccountsTable.contactId, primaryId), eq(crmContactAccountsTable.tenantId, tenantId)));
      const primaryAccountSet = new Set(primaryAccountRows.map((a) => a.accountId));
      const dupAccountDrop = dupeAccountRows.filter((a) => primaryAccountSet.has(a.accountId)).map((a) => a.accountId);
      if (dupAccountDrop.length > 0) {
        await tx.delete(crmContactAccountsTable).where(
          and(eq(crmContactAccountsTable.contactId, duplicateId), inArray(crmContactAccountsTable.accountId, dupAccountDrop)),
        );
      }
      const updatedAccountLinks = await tx
        .update(crmContactAccountsTable)
        .set({ contactId: primaryId })
        .where(and(eq(crmContactAccountsTable.contactId, duplicateId), eq(crmContactAccountsTable.tenantId, tenantId)))
        .returning();

      // Activities
      const updatedActivities = await tx
        .update(crmActivitiesTable)
        .set({ entityId: primaryId, updatedAt: new Date() })
        .where(
          and(
            eq(crmActivitiesTable.entityId, duplicateId),
            eq(crmActivitiesTable.entityType, "contact"),
            eq(crmActivitiesTable.tenantId, tenantId),
          ),
        )
        .returning();

      // Generic entity-linked records (files/attachments + custom field values)
      const attachments = await repointEntityLinks(tx, attachmentsTable, tenantId, "contact", duplicateId, primaryId);
      const customFieldValues = await repointEntityLinks(tx, configCustomFieldValuesTable, tenantId, "contact", duplicateId, primaryId);

      // Object relationships (dedupe on identical edge)
      const relationships = await repointObjectRelationships(tx, tenantId, "contact", duplicateId, primaryId);

      // Soft-flag the duplicate — never hard-delete (recycle-bin semantics preserved)
      await tx
        .update(crmContactsTable)
        .set({ isDeleted: true, deletedAt: new Date(), mergedInto: primaryId, updatedAt: new Date() })
        .where(eq(crmContactsTable.id, duplicateId));

      return {
        accounts: updatedAccountLinks.length,
        activities: updatedActivities.length,
        relationships,
        attachments,
        customFieldValues,
      };
    });
  } catch (err: unknown) {
    const e = err as { status?: number; message?: string };
    if (e.status === 404) return errorResponse(res, 404, "NOT_FOUND", e.message ?? "Not found");
    if (e.status === 409) return errorResponse(res, 409, "CONFLICT", e.message ?? "Conflict");
    throw err;
  }

  void emitAuditEvent(tenantId, userId, "MERGE", "crm_contact", primaryId, "crm-service", "success", { primaryId, duplicateId, mergedCount: result });
  void publishPlatformEvent(tenantId, "contact.merged", "contact", primaryId, { primaryId, duplicateId, mergedCount: result }, userId).catch(() => {});

  return res.json({ success: true, primaryId, mergedCount: result });
});

// Shared repoint helpers for contact merge (also used by accounts merge)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function repointEntityLinks(tx: any, table: any, tenantId: string, entityType: string, fromId: string, toId: string): Promise<number> {
  const rows = await tx
    .select({ id: table.id, entityId: table.entityId })
    .from(table)
    .where(and(
      eq(table.tenantId, tenantId),
      eq(table.entityType, entityType),
      eq(table.entityId, fromId),
    ));
  if (rows.length === 0) return 0;

  const existing = await tx
    .select({ entityId: table.entityId })
    .from(table)
    .where(and(
      eq(table.tenantId, tenantId),
      eq(table.entityType, entityType),
      eq(table.entityId, toId),
    ));
  const existingIds = new Set(existing.map((r: { entityId: string }) => r.entityId));
  const toDrop = rows.filter((r: { entityId: string }) => existingIds.has(r.entityId)).map((r: { id: string }) => r.id);
  if (toDrop.length > 0) {
    await tx.delete(table).where(inArray(table.id, toDrop));
  }

  const updated = await tx
    .update(table)
    .set({ entityId: toId })
    .where(and(
      eq(table.tenantId, tenantId),
      eq(table.entityType, entityType),
      eq(table.entityId, fromId),
    ))
    .returning({ id: table.id });
  return updated.length;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function repointObjectRelationships(tx: any, tenantId: string, entityType: string, fromId: string, toId: string): Promise<number> {
  const edges = await tx
    .select()
    .from(objectRelationships)
    .where(and(
      eq(objectRelationships.tenantId, tenantId),
      or(
        and(eq(objectRelationships.sourceType, entityType), eq(objectRelationships.sourceId, fromId)),
        and(eq(objectRelationships.targetType, entityType), eq(objectRelationships.targetId, fromId)),
      ),
    ));

  let count = 0;
  for (const edge of edges) {
    const sourceId = edge.sourceId === fromId ? toId : edge.sourceId;
    const targetId = edge.targetId === fromId ? toId : edge.targetId;

    const [clash] = await tx
      .select({ id: objectRelationships.id })
      .from(objectRelationships)
      .where(and(
        eq(objectRelationships.tenantId, tenantId),
        eq(objectRelationships.relationshipType, edge.relationshipType),
        eq(objectRelationships.sourceType, edge.sourceType),
        eq(objectRelationships.sourceId, sourceId),
        eq(objectRelationships.targetType, edge.targetType),
        eq(objectRelationships.targetId, targetId),
      ))
      .limit(1);
    if (clash) {
      await tx.delete(objectRelationships).where(eq(objectRelationships.id, edge.id));
      continue;
    }

    if (edge.sourceId === fromId) {
      await tx.update(objectRelationships).set({ sourceId: toId }).where(eq(objectRelationships.id, edge.id));
    } else {
      await tx.update(objectRelationships).set({ targetId: toId }).where(eq(objectRelationships.id, edge.id));
    }
    count++;
  }
  return count;
}

// GET /contacts
contactsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { cursor, limit = "50" } = req.query as Record<string, string | undefined>;
  const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));

  const conditions = [
    eq(crmContactsTable.tenantId, tenantId),
    eq(crmContactsTable.isDeleted, false),
  ];
  if (cursor) conditions.push(gt(crmContactsTable.id, cursor));

  const contacts = await db
    .select()
    .from(crmContactsTable)
    .where(and(...conditions))
    .orderBy(asc(crmContactsTable.id))
    .limit(limitNum);

  const nextCursor = contacts.length === limitNum ? (contacts.at(-1)?.id ?? null) : null;
  return res.json({ items: contacts, nextCursor });
});

// POST /contacts
contactsRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createContactSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [contact] = await db
    .insert(crmContactsTable)
    .values({ ...parsed.data, tenantId })
    .returning();

  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "crm_contact", contact!.id, "crm-service", "success", { firstName: contact!.firstName, lastName: contact!.lastName });

  return res.status(201).json(contact);
});

// GET /contacts/:id — get single contact
contactsRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [contact] = await db
    .select()
    .from(crmContactsTable)
    .where(
      and(
        eq(crmContactsTable.id, req.params.id as string),
        eq(crmContactsTable.tenantId, tenantId),
        eq(crmContactsTable.isDeleted, false),
      ),
    );

  if (!contact) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(contact);
});

// PATCH /contacts/:id
contactsRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const patchContactSchema = createContactSchema.partial();
  const parsed = patchContactSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  // Optimistic lock check
  const submittedUpdatedAt = (req.body as Record<string, unknown>)["updatedAt"] as string | undefined;
  if (submittedUpdatedAt) {
    const current = await db.query.crmContactsTable.findFirst({
      where: and(
        eq(crmContactsTable.id, req.params.id as string),
        eq(crmContactsTable.tenantId, tenantId),
        eq(crmContactsTable.isDeleted, false),
      ),
    });
    if (!current) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
    const lockResult = checkOptimisticLock(current as unknown as Record<string, unknown>, submittedUpdatedAt);
    if (lockResult.isConflict) {
      return res.status(409).json(buildConflictResponse(lockResult, parsed.data as Record<string, unknown>));
    }
  }

  // Capture previous owner for the owner-history ledger before updating
  let previousOwnerId: string | null = null;
  if (parsed.data.ownerId !== undefined) {
    const [current] = await db
      .select({ ownerId: crmContactsTable.ownerId })
      .from(crmContactsTable)
      .where(
        and(
          eq(crmContactsTable.id, req.params.id as string),
          eq(crmContactsTable.tenantId, tenantId),
          eq(crmContactsTable.isDeleted, false),
        ),
      );
    if (current) previousOwnerId = current.ownerId;
  }

  const [updated] = await db
    .update(crmContactsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(
      and(
        eq(crmContactsTable.id, req.params.id as string),
        eq(crmContactsTable.tenantId, tenantId),
        eq(crmContactsTable.isDeleted, false),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  // Record owner reassignment in the history ledger
  if (parsed.data.ownerId !== undefined && parsed.data.ownerId !== previousOwnerId) {
    await db.insert(crmContactOwnerHistoryTable).values({
      tenantId,
      contactId: updated.id,
      previousOwnerId,
      newOwnerId: parsed.data.ownerId,
      changedBy: (req.headers["x-user-id"] as string | undefined) ?? null,
      reason: "manual",
    });
  }

  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "crm_contact", updated.id, "crm-service", "success", { firstName: updated.firstName, lastName: updated.lastName });

  return res.json(updated);
});

// DELETE /contacts/:id — soft delete
contactsRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [updated] = await db
    .update(crmContactsTable)
    .set({ isDeleted: true, deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(crmContactsTable.id, req.params.id as string),
        eq(crmContactsTable.tenantId, tenantId),
        eq(crmContactsTable.isDeleted, false),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.status(204).send();
});

// POST /contacts/:id/accounts — link contact to account
contactsRouter.post("/:id/accounts", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = linkAccountSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  // Verify contact exists and belongs to tenant
  const [contact] = await db
    .select()
    .from(crmContactsTable)
    .where(
      and(
        eq(crmContactsTable.id, req.params.id as string),
        eq(crmContactsTable.tenantId, tenantId),
        eq(crmContactsTable.isDeleted, false),
      ),
    );

  if (!contact) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const [link] = await db
    .insert(crmContactAccountsTable)
    .values({
      tenantId,
      contactId: req.params.id as string,
      accountId: parsed.data.accountId,
      relationshipType: parsed.data.relationshipType,
    })
    .returning();

  return res.status(201).json(link);
});

// GET /contacts/:id/accounts — list accounts a contact is linked to (junction read)
contactsRouter.get("/:id/accounts", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  // Verify contact exists and belongs to tenant
  const [contact] = await db
    .select({ id: crmContactsTable.id })
    .from(crmContactsTable)
    .where(
      and(
        eq(crmContactsTable.id, req.params.id as string),
        eq(crmContactsTable.tenantId, tenantId),
        eq(crmContactsTable.isDeleted, false),
      ),
    );

  if (!contact) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const links = await db
    .select({
      accountId: crmContactAccountsTable.accountId,
      relationshipType: crmContactAccountsTable.relationshipType,
      linkedAt: crmContactAccountsTable.createdAt,
    })
    .from(crmContactAccountsTable)
    .where(
      and(
        eq(crmContactAccountsTable.contactId, req.params.id as string),
        eq(crmContactAccountsTable.tenantId, tenantId),
      ),
    )
    .orderBy(asc(crmContactAccountsTable.createdAt));

  return res.json({ items: links });
});

// GET /contacts/:id/owner-history — ownership transfer ledger
contactsRouter.get("/:id/owner-history", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [contact] = await db
    .select({ id: crmContactsTable.id })
    .from(crmContactsTable)
    .where(
      and(
        eq(crmContactsTable.id, req.params.id as string),
        eq(crmContactsTable.tenantId, tenantId),
        eq(crmContactsTable.isDeleted, false),
      ),
    );

  if (!contact) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const history = await db
    .select()
    .from(crmContactOwnerHistoryTable)
    .where(
      and(
        eq(crmContactOwnerHistoryTable.contactId, req.params.id as string),
        eq(crmContactOwnerHistoryTable.tenantId, tenantId),
      ),
    )
    .orderBy(desc(crmContactOwnerHistoryTable.changedAt));

  return res.json({ items: history });
});

// GET /contacts/:id/gdpr-consent
contactsRouter.get("/:id/gdpr-consent", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [contact] = await db
    .select({
      gdprConsentDate: crmContactsTable.gdprConsentDate,
      gdprConsentSource: crmContactsTable.gdprConsentSource,
      gdprScope: crmContactsTable.gdprScope,
      optedOut: crmContactsTable.optedOut,
    })
    .from(crmContactsTable)
    .where(
      and(
        eq(crmContactsTable.id, req.params.id as string),
        eq(crmContactsTable.tenantId, tenantId),
        eq(crmContactsTable.isDeleted, false),
      ),
    );

  if (!contact) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  return res.json({
    consentDate: contact.gdprConsentDate ?? null,
    source: contact.gdprConsentSource ?? null,
    scope: contact.gdprScope ?? null,
    optedOut: contact.optedOut ?? false,
  });
});

const gdprConsentPatchSchema = z.object({
  optedOut: z.boolean().optional(),
  scope: z.string().optional(),
});

// PATCH /contacts/:id/gdpr-consent
contactsRouter.patch("/:id/gdpr-consent", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = gdprConsentPatchSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { optedOut, scope } = parsed.data;

  // Fetch current state to determine if consent is being given
  const [existing] = await db
    .select({
      optedOut: crmContactsTable.optedOut,
      gdprConsentDate: crmContactsTable.gdprConsentDate,
      gdprConsentSource: crmContactsTable.gdprConsentSource,
    })
    .from(crmContactsTable)
    .where(
      and(
        eq(crmContactsTable.id, req.params.id as string),
        eq(crmContactsTable.tenantId, tenantId),
        eq(crmContactsTable.isDeleted, false),
      ),
    );

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const updates: Partial<{
    optedOut: boolean;
    gdprScope: string;
    gdprConsentDate: Date;
    gdprConsentSource: string;
    updatedAt: Date;
  }> = { updatedAt: new Date() };

  if (optedOut !== undefined) updates.optedOut = optedOut;
  if (scope !== undefined) updates.gdprScope = scope;

  // Set consent date to now() if consent is being given:
  // - optedOut going from true → false (re-opting in)
  // - or first time consent is set (no existing consentDate)
  const givingConsent =
    (optedOut === false && (existing.optedOut === true || existing.optedOut === null)) ||
    (optedOut === false && existing.gdprConsentDate === null);

  const firstTimeConsent = !existing.gdprConsentDate && optedOut !== true;

  if (givingConsent || firstTimeConsent) {
    updates.gdprConsentDate = new Date();
  }

  // Set source to 'manual' if not already set
  if (!existing.gdprConsentSource) {
    updates.gdprConsentSource = "manual";
  }

  const [updated] = await db
    .update(crmContactsTable)
    .set(updates)
    .where(
      and(
        eq(crmContactsTable.id, req.params.id as string),
        eq(crmContactsTable.tenantId, tenantId),
        eq(crmContactsTable.isDeleted, false),
      ),
    )
    .returning({
      gdprConsentDate: crmContactsTable.gdprConsentDate,
      gdprConsentSource: crmContactsTable.gdprConsentSource,
      gdprScope: crmContactsTable.gdprScope,
      optedOut: crmContactsTable.optedOut,
    });

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  return res.json({
    consentDate: updated.gdprConsentDate ?? null,
    source: updated.gdprConsentSource ?? null,
    scope: updated.gdprScope ?? null,
    optedOut: updated.optedOut ?? false,
  });
});

// GET /contacts/:id/opportunity-roles
contactsRouter.get("/:id/opportunity-roles", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  // Verify contact exists and belongs to tenant
  const [contact] = await db
    .select({ id: crmContactsTable.id })
    .from(crmContactsTable)
    .where(
      and(
        eq(crmContactsTable.id, req.params.id as string),
        eq(crmContactsTable.tenantId, tenantId),
        eq(crmContactsTable.isDeleted, false),
      ),
    );

  if (!contact) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  // Delegate to lead-service which owns the opportunity_contacts table
  const leadServiceUrl = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";
  try {
    const r = await fetch(
      `${leadServiceUrl}/api/leads/contacts/${encodeURIComponent(req.params.id as string)}/opportunity-roles`,
      { headers: { "x-tenant-id": tenantId } },
    );
    if (!r.ok) {
      const body = await r.json().catch(() => ({}));
      return res.status(r.status).json(body);
    }
    const data = await r.json();
    return res.json(data);
  } catch {
    return res.status(502).json({ error: "Lead service unavailable" });
  }
});

// GET /contacts/:id/engagement
contactsRouter.get("/:id/engagement", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [contact] = await db
    .select({
      id: crmContactsTable.id,
      engagementScore: crmContactsTable.engagementScore,
      lastContactedAt: crmContactsTable.lastContactedAt,
    })
    .from(crmContactsTable)
    .where(
      and(
        eq(crmContactsTable.id, req.params.id as string),
        eq(crmContactsTable.tenantId, tenantId),
        eq(crmContactsTable.isDeleted, false),
      ),
    );

  if (!contact) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  // Count email activities (proxy for email opens)
  const [emailRow] = await db
    .select({ cnt: count() })
    .from(crmActivitiesTable)
    .where(
      and(
        eq(crmActivitiesTable.tenantId, tenantId),
        eq(crmActivitiesTable.entityId, req.params.id as string),
        eq(crmActivitiesTable.entityType, "contact"),
        eq(crmActivitiesTable.activityType, "email"),
      ),
    );

  // Count email_click activities (proxy for email clicks)
  const [clickRow] = await db
    .select({ cnt: count() })
    .from(crmActivitiesTable)
    .where(
      and(
        eq(crmActivitiesTable.tenantId, tenantId),
        eq(crmActivitiesTable.entityId, req.params.id as string),
        eq(crmActivitiesTable.entityType, "contact"),
        eq(crmActivitiesTable.activityType, "email_click"),
      ),
    );

  // Count meeting activities
  const [meetingRow] = await db
    .select({ cnt: count() })
    .from(crmActivitiesTable)
    .where(
      and(
        eq(crmActivitiesTable.tenantId, tenantId),
        eq(crmActivitiesTable.entityId, req.params.id as string),
        eq(crmActivitiesTable.entityType, "contact"),
        eq(crmActivitiesTable.activityType, "meeting"),
      ),
    );

  return res.json({
    score: contact.engagementScore ?? 0,
    lastContacted: contact.lastContactedAt ?? null,
    emailOpens: Number(emailRow?.cnt ?? 0),
    emailClicks: Number(clickRow?.cnt ?? 0),
    meetingsAttended: Number(meetingRow?.cnt ?? 0),
  });
});
