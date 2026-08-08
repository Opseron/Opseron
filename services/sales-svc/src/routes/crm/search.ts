import { Router, Request, Response } from "express";
import { and, eq, ilike, isNull, or } from "drizzle-orm";
import { db } from "../../db.js";
import { crmAccountsTable, crmContactsTable, opportunitiesTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

/* ── Global search — accounts + contacts + opportunities ── */
router.get("/", async (req: Request, res: Response) => {
  try {
    if (req.headers["x-user-role"] !== "admin" && hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "crm") === false) { res.json([]); return; }
    const q = String(req.query["q"] ?? "").trim();
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
    if (!q) { res.json([]); return; }
    const pattern = `%${q}%`;

    // Search accounts: company name, industry
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const accountConditions = [eq(crmAccountsTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchId) accountConditions.push(or(eq(crmAccountsTable.branchId, branchId), isNull(crmAccountsTable.branchId)));
    accountConditions.push(or(
      ilike(crmAccountsTable.companyName, pattern),
      ilike(crmAccountsTable.industry, pattern),
    ));
    const accounts = await db
      .select()
      .from(crmAccountsTable)
      .where(and(...accountConditions))
      .limit(limit);

    const accountResults = accounts.map(a => ({
      id: a.id,
      type: "account",
      title: a.companyName,
      subtitle: a.industry ?? a.sizeTier ?? undefined,
      url: `/crm/accounts/${a.id}`,
    }));

    // Search contacts: name, email, title
    const contacts = await db
      .select()
      .from(crmContactsTable)
      .where(
        and(
          eq(crmContactsTable.tenantId, tid(req)),
          or(
            ilike(crmContactsTable.firstName, pattern),
            ilike(crmContactsTable.lastName, pattern),
            ilike(crmContactsTable.email, pattern),
            ilike(crmContactsTable.jobTitle, pattern),
          ),
        ),
      )
      .limit(limit);

    const contactResults = contacts.map(c => ({
      id: c.id,
      type: "contact",
      title: `${c.firstName} ${c.lastName}`.trim(),
      subtitle: c.jobTitle ?? c.email ?? undefined,
      url: `/crm/contacts/${c.id}`,
    }));

    // Search opportunities: name (opportunity or company), branch-scoped
    const oppConditions = [eq(opportunitiesTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchId) oppConditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));
    oppConditions.push(or(
      ilike(opportunitiesTable.name, pattern),
      ilike(opportunitiesTable.companyName, pattern),
    ));
    const opportunities = await db
      .select()
      .from(opportunitiesTable)
      .where(and(...oppConditions))
      .limit(limit);

    const opportunityResults = opportunities.map(o => ({
      id: o.id,
      type: "opportunity",
      title: o.name ?? o.companyName,
      subtitle: o.stage ?? undefined,
      ownerId: o.ownerId ?? undefined,
      url: `/crm/opportunities/${o.id}`,
    }));

    res.json([...accountResults, ...contactResults, ...opportunityResults]);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

export default router;
