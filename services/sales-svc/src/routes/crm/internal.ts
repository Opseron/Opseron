import { Router } from "express";
import { z } from "zod";
import { and, eq, gte, lte, or, isNull } from "drizzle-orm";
import { db, pool } from "../../db.js";
import { crmAccountsTable, crmContactsTable, crmContactAccountsTable, crmActivitiesTable, crmPlaybooksTable, opportunitiesTable } from "../../schema/index.js";
import { objectRelationships, relationshipDefinitions } from "@workspace/db/schema";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const LEAD_SERVICE_URL = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";
const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000000";

export const internalRouter = Router();

const convertSchema = z.object({
  tenantId: z.string().uuid(),
  leadId: z.string().uuid(),
  companyName: z.string().min(1),
  contactName: z.string().min(1),
});

// POST /internal/convert — accept lead conversion
internalRouter.post("/convert", async (req, res) => {
  const parsed = convertSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { tenantId, leadId, companyName, contactName } = parsed.data;

  // Split contactName into firstName/lastName on first space
  const spaceIdx = contactName.indexOf(" ");
  const firstName = spaceIdx >= 0 ? contactName.slice(0, spaceIdx) : contactName;
  const lastName = spaceIdx >= 0 ? contactName.slice(spaceIdx + 1) : "";

  // Create Account with convertedFromLeadId, Contact, and the converted_to
  // relationship edge atomically.
  const result = await db.transaction(async (tx) => {
    const [account] = await tx
      .insert(crmAccountsTable)
      .values({ tenantId, companyName, convertedFromLeadId: leadId })
      .returning();

    // Create Contact
    const [contact] = await tx
      .insert(crmContactsTable)
      .values({ tenantId, firstName, lastName })
      .returning();

    // Link contact to account
    await tx.insert(crmContactAccountsTable).values({
      tenantId,
      contactId: contact!.id,
      accountId: account!.id,
    });

    const [convDef] = await tx
      .select({ id: relationshipDefinitions.id })
      .from(relationshipDefinitions)
      .where(and(
        eq(relationshipDefinitions.tenantId, tenantId),
        eq(relationshipDefinitions.relationshipType, "converted_to"),
        eq(relationshipDefinitions.sourceType, "lead"),
        eq(relationshipDefinitions.targetType, "account"),
      ))
      .limit(1);
    if (convDef) {
      await tx.insert(objectRelationships).values({
        tenantId,
        sourceType: "lead",
        sourceId: leadId,
        targetType: "account",
        targetId: account!.id,
        relationshipType: "converted_to",
        label: "Converted to",
        directionality: "directed",
        createdById: SYSTEM_USER_ID,
      });
    }

    return { accountId: account!.id, contactId: contact!.id };
  });

  return res.status(201).json(result);
});

const NOTIFICATION_URL = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";

const checkDueSchema = z.object({
  tenantId: z.string().uuid(),
});

// POST /internal/activities/check-due — emit activity_due notifications
internalRouter.post("/activities/check-due", async (req, res) => {
  const parsed = checkDueSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { tenantId } = parsed.data;
  const now = new Date();
  const oneHourLater = new Date(Date.now() + 60 * 60 * 1000);

  const activities = await db
    .select()
    .from(crmActivitiesTable)
    .where(
      and(
        eq(crmActivitiesTable.tenantId, tenantId),
        eq(crmActivitiesTable.status, "planned"),
        gte(crmActivitiesTable.dueDate, now),
        lte(crmActivitiesTable.dueDate, oneHourLater),
      ),
    );

  const results = await Promise.allSettled(
    activities.map((activity) =>
      fetch(`${NOTIFICATION_URL}/api/notifications/emit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "activity_due",
          userId: activity.assignedToUserId,
          payload: {
            activityId: activity.id,
            subject: activity.subject,
            activityType: activity.activityType,
            dueDate: activity.dueDate,
            entityType: activity.entityType,
            entityId: activity.entityId,
          },
        }),
      }),
    ),
  );

  const notified = results.filter((r) => r.status === "fulfilled").length;
  return res.json({ notified });
});

const recomputeHealthSchema = z.object({
  tenantId: z.string().uuid(),
});

// POST /internal/accounts/recompute-health — trigger health score recompute for all accounts in a tenant
internalRouter.post("/accounts/recompute-health", async (req, res) => {
  const parsed = recomputeHealthSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { tenantId } = parsed.data;

  const accounts = await db
    .select({ id: crmAccountsTable.id })
    .from(crmAccountsTable)
    .where(eq(crmAccountsTable.tenantId, tenantId));

  // Fire-and-forget: trigger compute-health for each account (served by sales-svc)
  for (const account of accounts) {
    fetch(`${LEAD_SERVICE_URL}/api/crm/accounts/${account.id}/compute-health`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
    }).catch(() => {
      // non-blocking — individual failures are acceptable
    });
  }

  return res.json({ processed: accounts.length, message: "health recompute triggered" });
});

const triggerPlaybookSchema = z.object({
  tenantId: z.string().uuid(),
  opportunityId: z.string().uuid(),
  newStage: z.string().min(1),
  assignedToUserId: z.string().uuid(),
});

// POST /internal/playbooks/trigger — auto-create activities for playbooks linked to the new stage
internalRouter.post("/playbooks/trigger", async (req, res) => {
  const parsed = triggerPlaybookSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { tenantId, opportunityId, newStage, assignedToUserId } = parsed.data;

  // Find active playbooks linked to this stage
  const playbooks = await db
    .select()
    .from(crmPlaybooksTable)
    .where(
      and(
        eq(crmPlaybooksTable.tenantId, tenantId),
        eq(crmPlaybooksTable.linkedStage, newStage),
        eq(crmPlaybooksTable.isActive, true),
      ),
    );

  if (playbooks.length === 0) {
    return res.json({ activitiesCreated: 0 });
  }

  type PlaybookStep = {
    sequence: number;
    activityType: string;
    subject: string;
    description?: string;
    dueDaysFromTrigger: number;
    assignToRole?: string;
  };

  const now = Date.now();
  const activityRows: (typeof crmActivitiesTable.$inferInsert)[] = [];

  for (const playbook of playbooks) {
    const steps = (playbook.steps ?? []) as PlaybookStep[];
    for (const step of steps) {
      activityRows.push({
        tenantId,
        entityType: "opportunity",
        entityId: opportunityId,
        activityType: step.activityType,
        subject: step.subject,
        description: step.description,
        dueDate: new Date(now + step.dueDaysFromTrigger * 24 * 60 * 60 * 1000),
        assignedToUserId,
        status: "planned",
      });
    }
  }

  if (activityRows.length > 0) {
    await db.insert(crmActivitiesTable).values(activityRows);
  }

  return res.json({ activitiesCreated: activityRows.length });
});

const refreshAiRecsSchema = z.object({
  tenantId: z.string().uuid(),
});

const SUMMARY_STAGES = ["prospect", "qualification", "proposal", "negotiation", "closed_won", "closed_lost"] as const;

// GET /internal/summary/opportunities — BFF dashboard aggregate (opportunities summary)
internalRouter.get("/summary/opportunities", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const conditions = [eq(opportunitiesTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(opportunitiesTable.branchId, branchIdStr), isNull(opportunitiesTable.branchId)));

    const all = await db.select().from(opportunitiesTable).where(and(...conditions));

    const byStage = SUMMARY_STAGES.map((stage) => {
      const opps = all.filter((o) => o.stage === stage);
      return {
        stage,
        count: opps.length,
        value: opps.reduce((sum, o) => sum + (Number(o.estimatedValue) || 0), 0),
      };
    });

    const open = all.filter((o) => !["closed_won", "closed_lost"].includes(o.stage));
    const closedWon = all.filter((o) => o.stage === "closed_won");

    return res.json({
      totalCount: all.length,
      openCount: open.length,
      wonCount: closedWon.length,
      pipelineValue: open.reduce((sum, o) => sum + (Number(o.estimatedValue) || 0), 0),
      wonValue: closedWon.reduce((sum, o) => sum + (Number(o.estimatedValue) || 0), 0),
      currency: all.find((o) => o.currency)?.currency ?? "USD",
      byStage,
    });
  } catch (err) {
    console.error("[crm-service/internal] summary/opportunities error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /internal/views/refresh/pipeline-value — refresh mv_pipeline_value materialized view
// Best-effort: nothing reads the MV (pipeline value is computed live in /reports),
// so failures only log. svc_sales is not the schema owner, so the fallback CREATE
// can fail with "permission denied for schema public" — the job stays green regardless.
internalRouter.post("/views/refresh/pipeline-value", async (_req, res) => {
  try {
    await pool.query("REFRESH MATERIALIZED VIEW CONCURRENTLY mv_pipeline_value");
  } catch (err) {
    try {
      await pool.query(`
        CREATE MATERIALIZED VIEW IF NOT EXISTS mv_pipeline_value AS
        SELECT tenant_id,
               coalesce(sum(estimated_value::numeric), 0)::float8 as value,
               coalesce(max(currency), 'USD') as currency
        FROM opportunities
        WHERE stage in ('prospect','qualification','proposal','negotiation')
        GROUP BY tenant_id
        WITH DATA
      `);
      await pool.query("REFRESH MATERIALIZED VIEW mv_pipeline_value");
    } catch (createErr) {
      console.error("[crm-service/internal] pipeline-value MV unavailable (best-effort, ignored):", createErr);
    }
  }
  res.json({ success: true });
});

// POST /internal/opportunities/refresh-ai-recommendations — trigger AI recommendation refresh for all open opportunities
internalRouter.post("/opportunities/refresh-ai-recommendations", async (req, res) => {
  const parsed = refreshAiRecsSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { tenantId } = parsed.data;

  // Fetch open opportunities from Lead_Service
  let opportunities: { id: string }[] = [];
  try {
    const res2 = await fetch(`${LEAD_SERVICE_URL}/api/leads/opportunities?limit=200`, {
      headers: { "x-tenant-id": tenantId },
    });
    if (res2.ok) {
      const data = (await res2.json()) as { items?: { id: string }[] } | { id: string }[];
      opportunities = Array.isArray(data) ? data : (data as { items?: { id: string }[] }).items ?? [];
    }
  } catch {
    return res.status(502).json({ error: "Failed to fetch opportunities from Lead_Service" });
  }

  // Fire-and-forget: trigger ai-recommend for each opportunity (next_best_action skill)
  let triggered = 0;
  for (const opp of opportunities) {
    fetch(`${LEAD_SERVICE_URL}/api/crm/ai-recommendations/${opp.id}/ai-recommend`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
      body: JSON.stringify({ skillType: "next_best_action" }),
    }).catch(() => {
      // non-blocking
    });
    triggered++;
  }

  return res.json({ triggered, message: "AI recommendation refresh triggered" });
});
