import { Router, Request, Response } from "express";
import { eq, and, or } from "drizzle-orm";
import { db } from "../../db.js";
import { businessGraphEdgesTable, insertBusinessGraphEdgeSchema, } from "../../schema/collab/index.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

const router = Router();
const tid = (req: Request): string => req.headers["x-tenant-id"] as string;

router.post("/graph/edges", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) { res.status(401).json({ error: "x-tenant-id required" }); return; }
  const parsed = insertBusinessGraphEdgeSchema.safeParse({ ...req.body, tenantId });
  if (!parsed.success) { res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() }); return; }
  const [edge] = await db.insert(businessGraphEdgesTable).values(parsed.data).onConflictDoNothing().returning();
  if (!edge) {
    const existing = await db.query.businessGraphEdgesTable.findFirst({
      where: and(
        eq(businessGraphEdgesTable.tenantId, tenantId),
        eq(businessGraphEdgesTable.sourceType, parsed.data.sourceType),
        eq(businessGraphEdgesTable.sourceId, parsed.data.sourceId),
        eq(businessGraphEdgesTable.targetType, parsed.data.targetType),
        eq(businessGraphEdgesTable.targetId, parsed.data.targetId),
        eq(businessGraphEdgesTable.edgeType, parsed.data.edgeType),
      ),
    });
    res.status(200).json(existing); return;
  }
  res.status(201).json(edge);
});

router.get("/graph/nodes/:type/:id", async (req: Request, res: Response) => {
  const { type, id } = req.params as { type: string; id: string };
  const tenantId = tid(req) ?? (req.query["tenantId"] as string);
  if (!tenantId) { res.status(401).json({ error: "x-tenant-id or tenantId query param required" }); return; }
  const edges = await db.query.businessGraphEdgesTable.findMany({
    where: and(
      eq(businessGraphEdgesTable.tenantId, tenantId),
      or(
        and(eq(businessGraphEdgesTable.sourceType, type), eq(businessGraphEdgesTable.sourceId, id)),
        and(eq(businessGraphEdgesTable.targetType, type), eq(businessGraphEdgesTable.targetId, id)),
      ),
    ),
  });
  res.json({ node: { type, id }, edges });
});

interface TimelineEvent {
  id: string; eventType: string; entityType: string; entityId: string;
  actorId?: string; actorName?: string; summary: string;
  payload?: unknown; occurredAt: string; source: "audit_log" | "activity_feed";
}

router.get("/graph/timeline/:type/:id", async (req: Request, res: Response) => {
  const { type, id } = req.params as { type: string; id: string };
  const tenantId = tid(req) ?? (req.query["tenantId"] as string);
  if (!tenantId) { res.status(401).json({ error: "x-tenant-id or tenantId query param required" }); return; }
  const edges = await db.query.businessGraphEdgesTable.findMany({
    where: and(
      eq(businessGraphEdgesTable.tenantId, tenantId),
      or(
        and(eq(businessGraphEdgesTable.sourceType, type), eq(businessGraphEdgesTable.sourceId, id)),
        and(eq(businessGraphEdgesTable.targetType, type), eq(businessGraphEdgesTable.targetId, id)),
      ),
    ),
  });
  const linkedIds = new Set<string>([id]);
  for (const edge of edges) {
    if (edge.sourceId !== id) linkedIds.add(edge.sourceId);
    if (edge.targetId !== id) linkedIds.add(edge.targetId);
  }
  const events: TimelineEvent[] = [];
  const complianceUrl = process.env["COMPLIANCE_SERVICE_URL"] ?? "http://localhost:3009";
  try {
    const auditRes = await fetch(`${complianceUrl}/compliance/internal/audit-log?resourceId=${id}&resourceType=${type}`, {
      headers: { "x-tenant-id": tenantId, ...internalAuthHeaders() },
      signal: AbortSignal.timeout(3000),
    });
    if (auditRes.ok) {
      const auditData = await auditRes.json() as { entries?: unknown[]; data?: unknown[] };
      const entries = auditData.entries ?? auditData.data ?? [];
      for (const entry of entries as Record<string, unknown>[]) {
        events.push({
          id: String(entry.id ?? entry.eventId ?? ""),
          eventType: String(entry.action ?? entry.eventType ?? "record_updated"),
          entityType: String(entry.targetResourceType ?? type),
          entityId: String(entry.targetResourceId ?? id),
          actorId: entry.userId ? String(entry.userId) : undefined,
          actorName: entry.userName ? String(entry.userName) : undefined,
          summary: String(entry.description ?? entry.summary ?? ""),
          payload: entry.changes ?? entry.payload ?? null,
          occurredAt: String(entry.createdAt ?? entry.occurredAt ?? new Date().toISOString()),
          source: "audit_log",
        });
      }
    }
  } catch {
    // Audit timeline is best-effort — a failed audit fetch must not break the graph view.
  }
  const { collabActivityFeedEventsTable } = await import("../../schema/collab/index.js");
  const { desc } = await import("drizzle-orm");
  const feedEvents = await db.query.collabActivityFeedEventsTable.findMany({
    where: and(eq(collabActivityFeedEventsTable.tenantId, tenantId), eq(collabActivityFeedEventsTable.entityType, type), eq(collabActivityFeedEventsTable.entityId, id)),
    orderBy: [desc(collabActivityFeedEventsTable.createdAt)], limit: 200,
  });
  for (const fe of feedEvents) {
    events.push({
      id: fe.id, eventType: fe.eventType, entityType: fe.entityType, entityId: fe.entityId,
      actorId: fe.actorId, actorName: fe.actorName, summary: fe.summary,
      payload: fe.payload ? JSON.parse(fe.payload) : null,
      occurredAt: fe.createdAt.toISOString(), source: "activity_feed",
    });
  }
  events.sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
  res.json({ node: { type, id }, linkedNodeCount: linkedIds.size - 1, events });
});

export default router;
