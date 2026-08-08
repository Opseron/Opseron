import { Router, Request, Response } from "express";
import { eq, and, desc, asc } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db.js";
import { quickLinksTable, recentItemsTable, pinnedActionsTable } from "../schema.js";

const router = Router();

const uid = (req: Request) => req.headers["x-user-id"] as string;
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

/* ── Quick Links ── */

router.get("/quick-links", async (req: Request, res: Response) => {
  const userId = uid(req); const tenantId = tid(req);
  if (!userId || !tenantId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const links = await db.select().from(quickLinksTable)
    .where(and(eq(quickLinksTable.userId, userId), eq(quickLinksTable.tenantId, tenantId), eq(quickLinksTable.isActive, true)))
    .orderBy(asc(quickLinksTable.sortOrder), asc(quickLinksTable.createdAt));
  res.json(links);
});

const quickLinkSchema = z.object({
  label: z.string().min(1).max(80),
  url: z.string().min(1).max(500),
  icon: z.string().max(10).optional(),
  color: z.string().max(20).optional(),
  sortOrder: z.number().int().optional(),
});

router.post("/quick-links", async (req: Request, res: Response) => {
  const userId = uid(req); const tenantId = tid(req);
  if (!userId || !tenantId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const p = quickLinkSchema.safeParse(req.body);
  if (!p.success) { res.status(400).json({ error: "Validation error", details: p.error.flatten() }); return; }
  const [link] = await db.insert(quickLinksTable).values({ userId, tenantId, ...p.data }).returning();
  res.status(201).json(link);
});

router.patch("/quick-links/:id", async (req: Request, res: Response) => {
  const userId = uid(req); const tenantId = tid(req);
  if (!userId || !tenantId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const p = quickLinkSchema.partial().safeParse(req.body);
  if (!p.success) { res.status(400).json({ error: "Validation error", details: p.error.flatten() }); return; }
  const [updated] = await db.update(quickLinksTable)
    .set({ ...p.data, updatedAt: new Date() })
    .where(and(eq(quickLinksTable.id, req.params["id"] as string), eq(quickLinksTable.userId, userId), eq(quickLinksTable.tenantId, tenantId)))
    .returning();
  if (!updated) { res.status(404).json({ error: "Not found" }); return; }
  res.json(updated);
});

router.delete("/quick-links/:id", async (req: Request, res: Response) => {
  const userId = uid(req); const tenantId = tid(req);
  if (!userId || !tenantId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const id = req.params["id"] as string;
  await db.update(quickLinksTable)
    .set({ isActive: false, updatedAt: new Date() })
    .where(and(eq(quickLinksTable.id, id), eq(quickLinksTable.userId, userId), eq(quickLinksTable.tenantId, tenantId)));
  res.status(204).send();
});

/* Reorder quick links */
router.post("/quick-links/reorder", async (req: Request, res: Response) => {
  const userId = uid(req); const tenantId = tid(req);
  if (!userId || !tenantId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const { ids } = z.object({ ids: z.array(z.string().uuid()) }).parse(req.body);
  await Promise.all(ids.map((id, i) =>
    db.update(quickLinksTable).set({ sortOrder: i, updatedAt: new Date() })
      .where(and(eq(quickLinksTable.id, id), eq(quickLinksTable.userId, userId), eq(quickLinksTable.tenantId, tenantId)))
  ));
  res.json({ ok: true });
});

/* ── Recent Items ── */

router.get("/recent", async (req: Request, res: Response) => {
  const userId = uid(req); const tenantId = tid(req);
  if (!userId || !tenantId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const limit = Math.min(parseInt(String(req.query["limit"] ?? "20"), 10), 50);
  try {
    const items = await db.select().from(recentItemsTable)
      .where(and(eq(recentItemsTable.userId, userId), eq(recentItemsTable.tenantId, tenantId)))
      .orderBy(desc(recentItemsTable.visitedAt))
      .limit(limit);
    res.json(items);
  } catch { res.json([]); }
});

const recentItemSchema = z.object({
  recordType: z.string().min(1),
  recordId: z.string().min(1),
  title: z.string().min(1).max(200),
  subtitle: z.string().max(200).optional(),
  url: z.string().min(1).max(500),
});

router.post("/recent", async (req: Request, res: Response) => {
  const userId = uid(req); const tenantId = tid(req);
  if (!userId || !tenantId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const p = recentItemSchema.safeParse(req.body);
  if (!p.success) { res.status(400).json({ error: "Validation error", details: p.error.flatten() }); return; }
  try {
    // Try upsert first (requires unique constraint on userId+recordType+recordId)
    const [item] = await db.insert(recentItemsTable)
      .values({ userId, tenantId, ...p.data, visitedAt: new Date() })
      .onConflictDoUpdate({
        target: [recentItemsTable.userId, recentItemsTable.tenantId, recentItemsTable.recordType, recentItemsTable.recordId],
        set: { title: p.data.title, subtitle: p.data.subtitle, url: p.data.url, visitedAt: new Date() },
      })
      .returning();
    // Keep only last 50 per user
    const old = await db.select({ id: recentItemsTable.id }).from(recentItemsTable)
      .where(and(eq(recentItemsTable.userId, userId), eq(recentItemsTable.tenantId, tenantId)))
      .orderBy(desc(recentItemsTable.visitedAt))
      .offset(50);
    if (old.length > 0) {
      await Promise.all(old.map(r => db.delete(recentItemsTable).where(eq(recentItemsTable.id, r.id))));
    }
    res.status(201).json(item);
  } catch {
    // Fallback: delete existing + insert (handles missing unique constraint)
    try {
      await db.delete(recentItemsTable).where(
        and(
          eq(recentItemsTable.userId, userId),
          eq(recentItemsTable.recordType, p.data.recordType),
          eq(recentItemsTable.recordId, p.data.recordId),
        )
      );
      const [item] = await db.insert(recentItemsTable)
        .values({ userId, tenantId, ...p.data, visitedAt: new Date() })
        .returning();
      res.status(201).json(item);
    } catch (_err2) {
      res.status(500).json({ error: "Failed to track recent item" });
    }
  }
});

/* ── Pinned Actions ── */

router.get("/pinned-actions", async (req: Request, res: Response) => {
  const userId = uid(req); const tenantId = tid(req);
  if (!userId || !tenantId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const actions = await db.select().from(pinnedActionsTable)
    .where(and(eq(pinnedActionsTable.userId, userId), eq(pinnedActionsTable.tenantId, tenantId), eq(pinnedActionsTable.isActive, true)))
    .orderBy(asc(pinnedActionsTable.sortOrder), asc(pinnedActionsTable.createdAt));
  res.json(actions);
});

const pinnedActionSchema = z.object({
  label: z.string().min(1).max(80),
  actionType: z.enum(["navigate", "create", "follow", "custom"]),
  actionPayload: z.record(z.unknown()).optional(),
  icon: z.string().max(10).optional(),
  color: z.string().max(20).optional(),
  sortOrder: z.number().int().optional(),
});

router.post("/pinned-actions", async (req: Request, res: Response) => {
  const userId = uid(req); const tenantId = tid(req);
  if (!userId || !tenantId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const p = pinnedActionSchema.safeParse(req.body);
  if (!p.success) { res.status(400).json({ error: "Validation error", details: p.error.flatten() }); return; }
  const [action] = await db.insert(pinnedActionsTable).values({ userId, tenantId, ...p.data }).returning();
  res.status(201).json(action);
});

router.patch("/pinned-actions/:id", async (req: Request, res: Response) => {
  const userId = uid(req); const tenantId = tid(req);
  if (!userId || !tenantId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const p = pinnedActionSchema.partial().safeParse(req.body);
  if (!p.success) { res.status(400).json({ error: "Validation error", details: p.error.flatten() }); return; }
  const [updated] = await db.update(pinnedActionsTable)
    .set({ ...p.data, updatedAt: new Date() })
    .where(and(eq(pinnedActionsTable.id, req.params["id"] as string), eq(pinnedActionsTable.userId, userId), eq(pinnedActionsTable.tenantId, tenantId)))
    .returning();
  if (!updated) { res.status(404).json({ error: "Not found" }); return; }
  res.json(updated);
});

router.delete("/pinned-actions/:id", async (req: Request, res: Response) => {
  const userId = uid(req); const tenantId = tid(req);
  if (!userId || !tenantId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const id = req.params["id"] as string;
  await db.update(pinnedActionsTable)
    .set({ isActive: false, updatedAt: new Date() })
    .where(and(eq(pinnedActionsTable.id, id), eq(pinnedActionsTable.userId, userId), eq(pinnedActionsTable.tenantId, tenantId)));
  res.status(204).send();
});

/* ── Full launcher data in one call ── */
router.get("/", async (req: Request, res: Response) => {
  const userId = uid(req); const tenantId = tid(req);
  if (!userId || !tenantId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const [quickLinks, recentItems, pinnedActions] = await Promise.all([
    db.select().from(quickLinksTable)
      .where(and(eq(quickLinksTable.userId, userId), eq(quickLinksTable.tenantId, tenantId), eq(quickLinksTable.isActive, true)))
      .orderBy(asc(quickLinksTable.sortOrder)),
    db.select().from(recentItemsTable)
      .where(and(eq(recentItemsTable.userId, userId), eq(recentItemsTable.tenantId, tenantId)))
      .orderBy(desc(recentItemsTable.visitedAt))
      .limit(10),
    db.select().from(pinnedActionsTable)
      .where(and(eq(pinnedActionsTable.userId, userId), eq(pinnedActionsTable.tenantId, tenantId), eq(pinnedActionsTable.isActive, true)))
      .orderBy(asc(pinnedActionsTable.sortOrder)),
  ]);
  res.json({ quickLinks, recentItems, pinnedActions });
});

export default router;

/* ── Onboarding: Seed Sample Data ── */

const CRM_URL     = () => process.env["CRM_SERVICE_URL"]     ?? "http://sales-svc:3003";
const FINANCE_URL = () => process.env["FINANCE_SERVICE_URL"] ?? "http://finance-svc:3015";
const LEAD_URL    = () => process.env["LEAD_SERVICE_URL"]    ?? "http://sales-svc:3003";
const TICKET_URL  = () => process.env["TICKET_SERVICE_URL"]  ?? "http://operations-svc:3007";
const PROJECT_URL = () => process.env["PROJECT_SERVICE_URL"] ?? "http://operations-svc:3007";
const NOTIF_URL   = () => process.env["NOTIFICATION_SERVICE_URL"] ?? "http://people-svc:3010";

function internalHeaders(req: Request): Record<string, string> {
  return {
    "Content-Type": "application/json",
    ...(req.headers["x-tenant-id"] ? { "x-tenant-id": req.headers["x-tenant-id"] as string } : {}),
    ...(req.headers["x-user-id"]   ? { "x-user-id":   req.headers["x-user-id"]   as string } : {}),
  };
}

async function tryPost(url: string, body: unknown, headers: Record<string, string>): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
    return res.ok;
  } catch (err) {
    console.error(`[seed] POST ${url} failed:`, err);
    return false;
  }
}

router.post("/onboarding/seed-sample-data", async (req: Request, res: Response) => {
  const headers = internalHeaders(req);
  const counts = { customers: 0, invoices: 0, payments: 0, leads: 0, tickets: 0, projects: 0 };

  // 3 customers
  const customerNames = ["Acme Corp", "TechStart Ltd", "Global Retail SA"];
  const customerIds: string[] = [];
  for (const name of customerNames) {
    const ok = await tryPost(`${CRM_URL()}/accounts`, { name, type: "customer", source: "onboarding-seed" }, headers);
    if (ok) counts.customers++;
    customerIds.push(`seed-customer-${name.toLowerCase().replace(/\s+/g, "-")}`);
  }

  // 3 invoices linked to customers
  const invoiceIds: string[] = [];
  for (let i = 0; i < 3; i++) {
    const ok = await tryPost(`${FINANCE_URL()}/invoices`, {
      customerName: customerNames[i],
      amount: (i + 1) * 1000,
      currency: "USD",
      status: "draft",
      source: "onboarding-seed",
    }, headers);
    if (ok) counts.invoices++;
    invoiceIds.push(`seed-invoice-${i}`);
  }

  // 3 payments linked to invoices
  for (let i = 0; i < 3; i++) {
    const ok = await tryPost(`${FINANCE_URL()}/payments`, {
      amount: (i + 1) * 1000,
      currency: "USD",
      method: "bank_transfer",
      status: "completed",
      source: "onboarding-seed",
    }, headers);
    if (ok) counts.payments++;
  }

  // 2 leads
  const leads = [
    { firstName: "John", lastName: "Smith", company: "Prospect Inc", source: "onboarding-seed" },
    { firstName: "Sarah", lastName: "Lee",  company: "New Ventures",  source: "onboarding-seed" },
  ];
  for (const lead of leads) {
    const ok = await tryPost(`${LEAD_URL()}/leads`, lead, headers);
    if (ok) counts.leads++;
  }

  // 2 tickets
  const tickets = [
    { title: "Setup assistance needed", priority: "medium", source: "onboarding-seed" },
    { title: "Billing question",        priority: "low",    source: "onboarding-seed" },
  ];
  for (const ticket of tickets) {
    const ok = await tryPost(`${TICKET_URL()}/tickets`, ticket, headers);
    if (ok) counts.tickets++;
  }

  // 1 project
  const ok = await tryPost(`${PROJECT_URL()}/projects`, {
    name: "Platform Onboarding Project",
    status: "active",
    source: "onboarding-seed",
  }, headers);
  if (ok) counts.projects++;

  res.json({ seeded: true, counts });
});

/* ── Onboarding: Complete ── */

router.post("/onboarding/complete", async (req: Request, res: Response) => {
  const { tenantId, userId, orgName, firstName, email, industryPack, moduleCount, inviteCount } = req.body as {
    tenantId?: string; userId?: string; orgName?: string; firstName?: string;
    email?: string; industryPack?: string; moduleCount?: number; inviteCount?: number;
  };

  if (!email || !orgName) {
    res.status(400).json({ error: "email and orgName are required" });
    return;
  }

  const dashboardUrl = process.env["APP_URL"] ? `${process.env["APP_URL"]}/` : "https://app.opseron.com/";

  try {
    await fetch(`${NOTIF_URL()}/send-email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(tenantId ? { "x-tenant-id": tenantId } : {}),
        ...(userId   ? { "x-user-id":   userId   } : {}),
      },
      body: JSON.stringify({
        to: email,
        toName: firstName,
        subject: `Your ${orgName} workspace is ready!`,
        templateId: "onboarding_complete",
        params: {
          orgName:      orgName ?? "",
          firstName:    firstName ?? "",
          industryPack: industryPack ?? "General",
          moduleCount:  String(moduleCount ?? 0),
          inviteCount:  String(inviteCount ?? 0),
          dashboardUrl,
        },
      }),
    });
  } catch (err) {
    console.error("[onboarding/complete] notification failed:", err);
    // Non-fatal — still return ok
  }

  res.json({ ok: true });
});
