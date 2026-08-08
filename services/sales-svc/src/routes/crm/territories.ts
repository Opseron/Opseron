import { Router } from "express";
import { z } from "zod";
import { eq, and, isNull } from "drizzle-orm";
import { db } from "../../db.js";
import { crmTerritoriesTable, crmAccountsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const territoriesRouter = Router();

type TerritoryRule = { field: string; operator: string; value: unknown };

const ruleSchema: z.ZodType<TerritoryRule> = z.object({
  field: z.string().min(1),
  operator: z.string().min(1),
  value: z.unknown().transform(v => v as unknown),
}) as z.ZodType<TerritoryRule>;

const createTerritorySchema = z.object({
  name: z.string().min(1),
  assignedUserId: z.string().uuid(),
  rules: z.array(ruleSchema).default([]),
});

const patchTerritorySchema = createTerritorySchema.partial();

type Territory = typeof crmTerritoriesTable.$inferSelect;
type Account = typeof crmAccountsTable.$inferSelect;

function evaluateRule(rule: TerritoryRule, account: Account): boolean {
  const fieldValue = (account as Record<string, unknown>)[rule.field];
  switch (rule.operator) {
    case "eq": return fieldValue === rule.value;
    case "neq": return fieldValue !== rule.value;
    case "contains": return String(fieldValue ?? "").toLowerCase().includes(String(rule.value).toLowerCase());
    case "starts_with": return String(fieldValue ?? "").toLowerCase().startsWith(String(rule.value).toLowerCase());
    case "in": return Array.isArray(rule.value) && rule.value.includes(fieldValue);
    default: return false;
  }
}

function matchesTerritory(territory: Territory, account: Account): boolean {
  const rules = territory.rules as TerritoryRule[];
  if (!rules || rules.length === 0) return false;
  return rules.every(rule => evaluateRule(rule, account));
}

export async function autoAssignTerritory(tenantId: string, account: Account): Promise<string | null> {
  const territories = await db
    .select()
    .from(crmTerritoriesTable)
    .where(eq(crmTerritoriesTable.tenantId, tenantId));

  for (const territory of territories) {
    if (matchesTerritory(territory, account)) {
      return territory.id;
    }
  }
  return null;
}

// GET /territories
territoriesRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const territories = await db
    .select()
    .from(crmTerritoriesTable)
    .where(eq(crmTerritoriesTable.tenantId, tenantId));

  return res.json(territories);
});

// POST /territories
territoriesRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createTerritorySchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [territory] = await db
    .insert(crmTerritoriesTable)
    .values({
      tenantId,
      name: parsed.data.name,
      assignedUserId: parsed.data.assignedUserId,
      rules: parsed.data.rules,
    })
    .returning();

  return res.status(201).json(territory);
});

// PATCH /territories/:id
territoriesRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = patchTerritorySchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const setData: {
    updatedAt: Date;
    name?: string;
    assignedUserId?: string;
    rules?: TerritoryRule[];
  } = { updatedAt: new Date() };

  if (parsed.data.name !== undefined) setData.name = parsed.data.name;
  if (parsed.data.assignedUserId !== undefined) setData.assignedUserId = parsed.data.assignedUserId;
  if (parsed.data.rules !== undefined) setData.rules = parsed.data.rules;

  const [updated] = await db
    .update(crmTerritoriesTable)
    .set(setData)
    .where(
      and(
        eq(crmTerritoriesTable.id, req.params.id as string),
        eq(crmTerritoriesTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(updated);
});

// DELETE /territories/:id
territoriesRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [deleted] = await db
    .delete(crmTerritoriesTable)
    .where(
      and(
        eq(crmTerritoriesTable.id, req.params.id as string),
        eq(crmTerritoriesTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json({ success: true });
});

// POST /territories/assign — evaluate rules against all unassigned accounts
territoriesRouter.post("/assign", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const territories = await db
    .select()
    .from(crmTerritoriesTable)
    .where(eq(crmTerritoriesTable.tenantId, tenantId));

  const unassignedAccounts = await db
    .select()
    .from(crmAccountsTable)
    .where(
      and(
        eq(crmAccountsTable.tenantId, tenantId),
        isNull(crmAccountsTable.territoryId),
      ),
    );

  let assigned = 0;

  for (const account of unassignedAccounts) {
    for (const territory of territories) {
      if (matchesTerritory(territory, account)) {
        await db
          .update(crmAccountsTable)
          .set({ territoryId: territory.id, updatedAt: new Date() })
          .where(
            and(
              eq(crmAccountsTable.id, account.id),
              eq(crmAccountsTable.tenantId, tenantId),
            ),
          );
        assigned++;
        break;
      }
    }
  }

  return res.json({ assigned, unassigned: unassignedAccounts.length - assigned });
});
