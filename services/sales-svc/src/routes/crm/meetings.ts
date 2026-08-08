import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, or, gte, lte, isNull, asc, ne } from "drizzle-orm";
import { db, pool } from "../../db.js";
import { crmMeetingsTable, crmActivitiesTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

export const meetingsRouter = Router();

const tid = (req: Request): string => req.headers["x-tenant-id"] as string;
const uid = (req: Request): string => req.headers["x-user-id"] as string;
const pathId = (req: Request): string => String(req.params["id"] ?? "");

const NOTIF_URL = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";
const INTEGRATION_SERVICE_URL = (process.env["INTEGRATION_SERVICE_URL"] ?? "http://localhost:3009").replace(/\/$/, "");

const ENTITY_TYPES = ["account", "contact", "opportunity"] as const;
const MEETING_TYPES = ["in_person", "video", "phone"] as const;
const VIDEO_PROVIDERS = ["teams", "zoom", "google_meet"] as const;
const MEETING_STATUSES = ["scheduled", "completed", "cancelled", "rescheduled"] as const;
const ATTENDEE_STATUSES = ["pending", "accepted", "declined", "tentative"] as const;

const attendeeSchema = z.object({
  userId: z.string().uuid().optional().nullable(),
  name: z.string().max(200).optional().nullable(),
  email: z.string().email(),
  status: z.enum(ATTENDEE_STATUSES).optional().default("pending"),
});

const createMeetingSchema = z.object({
  entityType: z.enum(ENTITY_TYPES).optional(),
  entityId: z.string().uuid().optional(),
  title: z.string().min(1).max(300),
  description: z.string().max(5000).optional(),
  startAt: z.coerce.date(),
  endAt: z.coerce.date(),
  location: z.string().max(500).optional(),
  meetingType: z.enum(MEETING_TYPES).optional().default("in_person"),
  videoProvider: z.enum(VIDEO_PROVIDERS).optional().nullable(),
  attendees: z.array(attendeeSchema).optional().default([]),
  organizerId: z.string().uuid().optional(),
  autoFollowUp: z.boolean().optional().default(false),
  syncWith: z.literal("m365").optional(),
  connectorId: z.string().uuid().optional(),
}).refine((d) => d.endAt > d.startAt, { message: "endAt must be after startAt", path: ["endAt"] });

const updateMeetingSchema = z.object({
  title: z.string().min(1).max(300).optional(),
  description: z.string().max(5000).optional().nullable(),
  startAt: z.coerce.date().optional(),
  endAt: z.coerce.date().optional(),
  location: z.string().max(500).optional().nullable(),
  meetingType: z.enum(MEETING_TYPES).optional(),
  videoProvider: z.enum(VIDEO_PROVIDERS).optional().nullable(),
  attendees: z.array(attendeeSchema).optional(),
  organizerId: z.string().uuid().optional(),
  syncWith: z.literal("m365").optional(),
  connectorId: z.string().uuid().optional(),
}).refine((d) => {
  if (d.startAt && d.endAt) return d.endAt > d.startAt;
  return true;
}, { message: "endAt must be after startAt", path: ["endAt"] });

const statusSchema = z.object({
  status: z.enum(["scheduled", "completed", "cancelled", "rescheduled"]),
});

const inviteSchema = z.object({
  emails: z.array(z.string().email()).min(1).max(50),
  message: z.string().max(2000).optional(),
});

async function resolveM365ConnectorId(body: { connectorId?: string }): Promise<string | null> {
  if (body.connectorId) return body.connectorId;
  const fromEnv = process.env["M365_CONNECTOR_ID"];
  if (fromEnv) return fromEnv;
  return null;
}

async function syncM365Event(opts: {
  tenantId: string;
  connectorId: string;
  method: "POST" | "PATCH" | "DELETE";
  path: string;
  body?: Record<string, unknown>;
}): Promise<{ ok: boolean; eventId?: string; status?: number; error?: string }> {
  try {
    const resp = await fetch(`${INTEGRATION_SERVICE_URL}/api/integrations/microsoft365/${opts.connectorId}${opts.path}`, {
      method: opts.method,
      headers: { "Content-Type": "application/json", "x-tenant-id": opts.tenantId },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    if (opts.method === "DELETE" && resp.status === 204) return { ok: true };
    if (!resp.ok) {
      const detail = await resp.text().catch(() => "");
      return { ok: false, status: resp.status, error: detail.slice(0, 300) };
    }
    const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: true, eventId: typeof data["id"] === "string" ? data["id"] : undefined, status: resp.status };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function toM365Payload(meeting: {
  title: string;
  description: string | null;
  startAt: Date;
  endAt: Date;
  location: string | null;
  attendees: Array<{ userId?: string | null; name?: string | null; email: string; status: string }>;
}): Record<string, unknown> {
  return {
    subject: meeting.title,
    body: { contentType: "text", content: meeting.description ?? "" },
    start: { dateTime: meeting.startAt.toISOString(), timeZone: "UTC" },
    end: { dateTime: meeting.endAt.toISOString(), timeZone: "UTC" },
    location: { displayName: meeting.location ?? "" },
    attendees: meeting.attendees.map((a) => ({
      emailAddress: { name: a.name ?? "", address: a.email },
      type: "required",
    })),
  };
}

async function insertFollowUpTask(opts: {
  tenantId: string;
  meetingId: string;
  entityType: string | null;
  entityId: string | null;
  assigneeId: string | null;
  title: string;
  endAt: Date;
  createdBy: string;
}): Promise<void> {
  try {
    const dueAt = new Date(opts.endAt.getTime() + 24 * 60 * 60 * 1000);
    await pool.query(
      `INSERT INTO crm_tasks (tenant_id, entity_type, entity_id, title, description, assignee_id, due_at, priority, status, created_by_id) VALUES ($1,$2,$3,$4,$5,$6,$7,'normal','open',$8) RETURNING id`,
      [opts.tenantId, opts.entityType, opts.entityId, `Follow-up: ${opts.title}`, `Auto-generated follow-up reminder after the meeting "${opts.title}".`, opts.assigneeId, dueAt, opts.createdBy],
    );
    await fetch(`${NOTIF_URL}/api/notifications/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": opts.tenantId, "x-user-id": "system" },
      body: JSON.stringify({
        userId: opts.assigneeId ?? opts.createdBy,
        type: "activity_due",
        title: "Meeting Follow-up",
        body: `Follow up on meeting "${opts.title}" by ${dueAt.toISOString()}`,
        entityType: "meeting",
        entityId: opts.meetingId,
      }),
    });
  } catch (err) {
    console.warn("[meetings] Failed to create follow-up task:", err);
  }
}

async function sendInviteEmail(opts: {
  tenantId: string;
  to: string;
  subject: string;
  meetingTitle: string;
  startAt: Date;
  endAt: Date;
  location: string | null;
  message?: string;
}): Promise<void> {
  const rows = [
    ["Meeting", opts.meetingTitle],
    ["Start", opts.startAt.toISOString()],
    ["End", opts.endAt.toISOString()],
    ...(opts.location ? [["Location", opts.location]] : []),
    ...(opts.message ? [["Message", opts.message]] : []),
  ].map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;font-weight:600;vertical-align:top;">${k}</td><td style="padding:4px 0;">${String(v)}</td></tr>`).join("");
  const htmlBody = `<h3>You're invited to a meeting</h3><table>${rows}</table>`;
  await fetch(`${NOTIF_URL}/api/notifications/send-email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-tenant-id": opts.tenantId },
    body: JSON.stringify({ to: opts.to, subject: opts.subject, htmlBody, textBody: opts.message ?? "You're invited to a meeting." }),
    signal: AbortSignal.timeout(30_000),
  });
}

// GET /meetings/availability — must be BEFORE /:id
meetingsRouter.get("/availability", requirePermission("crm", "read"), async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

    const { start, end, userIds, connectorId } = req.query as Record<string, string | undefined>;
    if (!start || !end) return errorResponse(res, 400, "VALIDATION_ERROR", "start and end are required");
    const startDate = new Date(start);
    const endDate = new Date(end);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      return errorResponse(res, 400, "VALIDATION_ERROR", "start and end must be valid dates");
    }
    const requestedUserIds = userIds
      ? userIds.split(",").map((s) => s.trim()).filter((s) => s.length > 0)
      : [];

    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;

    const meetingConditions: Parameters<typeof and> = [
      eq(crmMeetingsTable.tenantId, tenantId),
      ne(crmMeetingsTable.status, "cancelled"),
      lte(crmMeetingsTable.startAt, endDate),
      gte(crmMeetingsTable.endAt, startDate),
    ];
    if (branchIdStr) meetingConditions.push(or(eq(crmMeetingsTable.branchId, branchIdStr), isNull(crmMeetingsTable.branchId)));

    const meetings = await db.select().from(crmMeetingsTable).where(and(...meetingConditions)).orderBy(asc(crmMeetingsTable.startAt));

    const busyBlocks = new Map<string, Array<{ start: string; end: string }>>();
    const ensureUser = (userId: string) => {
      if (!busyBlocks.has(userId)) busyBlocks.set(userId, []);
      return busyBlocks.get(userId)!;
    };

    for (const m of meetings) {
      const participants = [m.organizerId, ...m.attendees.map((a) => a.userId)].filter((u): u is string => Boolean(u));
      const targets = requestedUserIds.length > 0 ? participants.filter((u) => requestedUserIds.includes(u)) : participants;
      for (const userId of targets) {
        ensureUser(userId).push({ start: m.startAt.toISOString(), end: m.endAt.toISOString() });
      }
    }

    // Legacy CRM activities of type "meeting" in window — treat as busy.
    const activityConditions = [
      eq(crmActivitiesTable.tenantId, tenantId),
      eq(crmActivitiesTable.activityType, "meeting"),
      ne(crmActivitiesTable.status, "cancelled"),
    ];
    if (branchIdStr) {
      // activities have no branch column — tenant-wide visibility for legacy rows
    }
    const activities = await db.select().from(crmActivitiesTable).where(and(...activityConditions));
    for (const a of activities) {
      if (!a.dueDate || a.dueDate < startDate || a.dueDate > endDate) continue;
      const userId = a.assignedToUserId;
      if (requestedUserIds.length > 0 && !requestedUserIds.includes(userId)) continue;
      const end = new Date(a.dueDate.getTime() + 60 * 60 * 1000);
      ensureUser(userId).push({ start: a.dueDate.toISOString(), end: end.toISOString() });
    }

    const merged = new Map<string, Array<{ start: string; end: string }>>();
    for (const [userId, blocks] of busyBlocks) {
      const sorted = blocks.sort((a, b) => a.start.localeCompare(b.start));
      const out: Array<{ start: string; end: string }> = [];
      for (const block of sorted) {
        const prev = out[out.length - 1];
        if (prev && new Date(prev.end) >= new Date(block.start)) {
          prev.end = prev.end > block.end ? prev.end : block.end;
        } else {
          out.push({ start: block.start, end: block.end });
        }
      }
      merged.set(userId, out);
    }

    // Best-effort merge of m365 calendar events when a connector is configured.
    const m365ConnectorId = connectorId ?? process.env["M365_CONNECTOR_ID"];
    if (m365ConnectorId) {
      try {
        const resp = await fetch(
          `${INTEGRATION_SERVICE_URL}/api/integrations/microsoft365/${m365ConnectorId}/calendar/events?start=${encodeURIComponent(startDate.toISOString())}&end=${encodeURIComponent(endDate.toISOString())}`,
          { headers: { "x-tenant-id": tenantId }, signal: AbortSignal.timeout(15_000) },
        );
        if (resp.ok) {
          const events = (await resp.json().catch(() => [])) as Array<{ subject?: string; start?: { dateTime?: string }; end?: { dateTime?: string }; attendee?: { emailAddress?: { address?: string } } }>;
          for (const event of events) {
            const s = event.start?.dateTime;
            const e = event.end?.dateTime;
            if (!s || !e) continue;
            const attendeeEmail = event.attendee?.emailAddress?.address;
            if (attendeeEmail && !requestedUserIds.includes(attendeeEmail)) continue;
            const key = attendeeEmail ?? "__m365__";
            ensureUser(key).push({ start: new Date(s).toISOString(), end: new Date(e).toISOString() });
          }
        }
      } catch (err) {
        console.warn("[meetings] Failed to merge m365 availability:", err);
      }
    }

    const result = Array.from(merged.entries()).map(([userId, blocks]) => ({ userId, busyBlocks: blocks }));
    return res.json(result);
  } catch (e) {
    console.error("[meetings] GET /availability error:", e);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /meetings
meetingsRouter.get("/", requirePermission("crm", "read"), async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

    const { entityType, entityId, status, mine, from, to } = req.query as Record<string, string | undefined>;
    const limit = req.query["limit"] ? Math.min(parseInt(String(req.query["limit"]), 10), 200) : 100;

    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const userId = uid(req);

    const conditions = [eq(crmMeetingsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(crmMeetingsTable.branchId, branchIdStr), isNull(crmMeetingsTable.branchId)));
    if (entityType) conditions.push(eq(crmMeetingsTable.entityType, entityType));
    if (entityId) conditions.push(eq(crmMeetingsTable.entityId, entityId));
    if (status) conditions.push(eq(crmMeetingsTable.status, status));
    if (mine === "true") conditions.push(eq(crmMeetingsTable.organizerId, userId));
    if (from) conditions.push(gte(crmMeetingsTable.startAt, new Date(from)));
    if (to) conditions.push(lte(crmMeetingsTable.endAt, new Date(to)));

    const meetings = await db.select().from(crmMeetingsTable).where(and(...conditions)).orderBy(asc(crmMeetingsTable.startAt)).limit(limit);
    return res.json(meetings);
  } catch (e) {
    console.error("[meetings] GET / error:", e);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /meetings
meetingsRouter.post("/", requirePermission("crm", "write"), async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const userId = uid(req);
    if (!tenantId || !userId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenant or user context");

    const parsed = createMeetingSchema.safeParse(req.body);
    if (!parsed.success) return errorResponse(res, 422, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;

    const { syncWith, connectorId, autoFollowUp, attendees, organizerId, ...rest } = parsed.data;

    const [meeting] = await db.insert(crmMeetingsTable).values({
      ...rest,
      tenantId,
      branchId: branchIdStr,
      attendees: attendees ?? [],
      organizerId: organizerId ?? userId,
      autoFollowUp: autoFollowUp ?? false,
      createdBy: userId,
    }).returning();

    if (autoFollowUp) {
      void insertFollowUpTask({
        tenantId,
        meetingId: meeting!.id,
        entityType: rest.entityType ?? null,
        entityId: rest.entityId ?? null,
        assigneeId: meeting!.organizerId,
        title: meeting!.title,
        endAt: meeting!.endAt,
        createdBy: userId,
      });
    }

    if (syncWith === "m365") {
      const resolvedConnectorId = await resolveM365ConnectorId({ connectorId });
      if (resolvedConnectorId) {
        const sync = await syncM365Event({
          tenantId,
          connectorId: resolvedConnectorId,
          method: "POST",
          path: "/calendar/events",
          body: toM365Payload(meeting!),
        });
        if (sync.ok && sync.eventId) {
          const [updated] = await db.update(crmMeetingsTable)
            .set({ externalEventId: sync.eventId, syncProvider: "m365", updatedAt: new Date() })
            .where(eq(crmMeetingsTable.id, meeting!.id))
            .returning();
          void emitAuditEvent(tenantId, userId, "UPDATE", "crm_meeting", meeting!.id, "sales-svc", "success", { externalEventId: sync.eventId, provider: "m365" });
          return res.status(201).json(updated);
        }
        console.warn("[meetings] m365 event creation failed:", sync);
      } else {
        console.warn("[meetings] syncWith=m365 but no connectorId resolved");
      }
    }

    void emitAuditEvent(tenantId, userId, "CREATE", "crm_meeting", meeting!.id, "sales-svc", "success", { title: meeting!.title, startAt: meeting!.startAt.toISOString(), endAt: meeting!.endAt.toISOString(), entityType: meeting!.entityType, entityId: meeting!.entityId });
    return res.status(201).json(meeting);
  } catch (e) {
    console.error("[meetings] POST / error:", e);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /meetings/:id
meetingsRouter.get("/:id", requirePermission("crm", "read"), async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    const [meeting] = await db.select().from(crmMeetingsTable).where(
      and(eq(crmMeetingsTable.id, pathId(req)), eq(crmMeetingsTable.tenantId, tenantId)),
    );
    if (!meeting) return errorResponse(res, 404, "NOT_FOUND", "Meeting not found");
    return res.json(meeting);
  } catch (e) {
    console.error("[meetings] GET /:id error:", e);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// PATCH /meetings/:id
meetingsRouter.patch("/:id", requirePermission("crm", "write"), async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const userId = uid(req);
    if (!tenantId || !userId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenant or user context");

    const parsed = updateMeetingSchema.safeParse(req.body);
    if (!parsed.success) return errorResponse(res, 422, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

    const [existing] = await db.select().from(crmMeetingsTable).where(
      and(eq(crmMeetingsTable.id, pathId(req)), eq(crmMeetingsTable.tenantId, tenantId)),
    );
    if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Meeting not found");

    const { syncWith, connectorId, ...fields } = parsed.data;
    const setValues: Record<string, unknown> = { ...fields, updatedAt: new Date() };

    const rescheduled = fields.startAt !== undefined || fields.endAt !== undefined;
    if (rescheduled && existing.status === "scheduled") {
      setValues["status"] = "rescheduled";
    }

    const [updated] = await db.update(crmMeetingsTable).set(setValues).where(
      and(eq(crmMeetingsTable.id, existing.id), eq(crmMeetingsTable.tenantId, tenantId)),
    ).returning();

    if (existing.externalEventId) {
      const resolvedConnectorId = connectorId ?? process.env["M365_CONNECTOR_ID"];
      if (resolvedConnectorId) {
        void syncM365Event({
          tenantId,
          connectorId: resolvedConnectorId,
          method: "PATCH",
          path: `/calendar/events/${existing.externalEventId}`,
          body: toM365Payload(updated!),
        }).then((sync) => {
          if (!sync.ok) console.warn("[meetings] m365 event update failed:", sync);
        });
      }
    }

    const auditChanges: Record<string, unknown> = {};
    for (const key of Object.keys(fields)) {
      if ((fields as Record<string, unknown>)[key] !== undefined) {
        auditChanges[key] = (fields as Record<string, unknown>)[key];
      }
    }
    void emitAuditEvent(tenantId, userId, "UPDATE", "crm_meeting", updated!.id, "sales-svc", "success", { rescheduled, ...auditChanges });
    return res.json(updated);
  } catch (e) {
    console.error("[meetings] PATCH /:id error:", e);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// PATCH /meetings/:id/status
meetingsRouter.patch("/:id/status", requirePermission("crm", "write"), async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const userId = uid(req);
    if (!tenantId || !userId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenant or user context");

    const parsed = statusSchema.safeParse(req.body);
    if (!parsed.success) return errorResponse(res, 422, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

    const [existing] = await db.select().from(crmMeetingsTable).where(
      and(eq(crmMeetingsTable.id, pathId(req)), eq(crmMeetingsTable.tenantId, tenantId)),
    );
    if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Meeting not found");

    const [updated] = await db.update(crmMeetingsTable)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(and(eq(crmMeetingsTable.id, existing.id), eq(crmMeetingsTable.tenantId, tenantId)))
      .returning();

    if (parsed.data.status === "completed") {
      try {
        const [activity] = await db.insert(crmActivitiesTable).values({
          tenantId,
          entityType: existing.entityType ?? "account",
          entityId: existing.entityId ?? existing.organizerId ?? userId,
          activityType: "meeting",
          subject: existing.title,
          description: existing.description ?? undefined,
          dueDate: existing.startAt,
          completedAt: new Date(),
          assignedToUserId: existing.organizerId ?? userId,
          outcome: "completed",
          status: "done",
        }).returning();
        void emitAuditEvent(tenantId, userId, "CREATE", "crm_activity", activity!.id, "sales-svc", "success", { source: "meeting", meetingId: existing.id, subject: existing.title });
      } catch (e) {
        console.warn("[meetings] Failed to write completed meeting activity:", e);
      }
    }

    void emitAuditEvent(tenantId, userId, "STATUS_CHANGE", "crm_meeting", updated!.id, "sales-svc", "success", { fromStatus: existing.status, toStatus: parsed.data.status });
    return res.json(updated);
  } catch (e) {
    console.error("[meetings] PATCH /:id/status error:", e);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /meetings/:id/invite
meetingsRouter.post("/:id/invite", requirePermission("crm", "write"), async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const userId = uid(req);
    if (!tenantId || !userId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenant or user context");

    const parsed = inviteSchema.safeParse(req.body);
    if (!parsed.success) return errorResponse(res, 422, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

    const [existing] = await db.select().from(crmMeetingsTable).where(
      and(eq(crmMeetingsTable.id, pathId(req)), eq(crmMeetingsTable.tenantId, tenantId)),
    );
    if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Meeting not found");

    const existingEmails = new Set(existing.attendees.map((a) => a.email.toLowerCase()));
    const newAttendees = parsed.data.emails
      .filter((email) => !existingEmails.has(email.toLowerCase()))
      .map((email) => ({ email, status: "pending" as const }));
    const mergedAttendees = [...existing.attendees, ...newAttendees];
    const [updated] = await db.update(crmMeetingsTable)
      .set({ attendees: mergedAttendees, updatedAt: new Date() })
      .where(and(eq(crmMeetingsTable.id, existing.id), eq(crmMeetingsTable.tenantId, tenantId)))
      .returning();

    const subject = `Meeting invitation: ${existing.title}`;
    const results = await Promise.allSettled(parsed.data.emails.map((email) =>
      sendInviteEmail({
        tenantId,
        to: email,
        subject,
        meetingTitle: existing.title,
        startAt: existing.startAt,
        endAt: existing.endAt,
        location: existing.location,
        message: parsed.data.message,
      }),
    ));
    const emailed = results.filter((r) => r.status === "fulfilled").length;

    void emitAuditEvent(tenantId, userId, "INVITE", "crm_meeting", existing.id, "sales-svc", "success", { emails: parsed.data.emails, emailed, attendees: mergedAttendees.length });
    return res.status(201).json({ meeting: updated, emailed, total: parsed.data.emails.length });
  } catch (e) {
    console.error("[meetings] POST /:id/invite error:", e);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// DELETE /meetings/:id
meetingsRouter.delete("/:id", requirePermission("crm", "write"), async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const userId = uid(req);
    if (!tenantId || !userId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenant or user context");

    const [existing] = await db.select().from(crmMeetingsTable).where(
      and(eq(crmMeetingsTable.id, pathId(req)), eq(crmMeetingsTable.tenantId, tenantId)),
    );
    if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Meeting not found");

    if (existing.externalEventId) {
      const connectorId = process.env["M365_CONNECTOR_ID"];
      if (connectorId) {
        void syncM365Event({
          tenantId,
          connectorId,
          method: "DELETE",
          path: `/calendar/events/${existing.externalEventId}`,
        }).then((sync) => {
          if (!sync.ok) console.warn("[meetings] m365 event delete failed:", sync);
        });
      }
    }

    const [deleted] = await db.delete(crmMeetingsTable)
      .where(and(eq(crmMeetingsTable.id, existing.id), eq(crmMeetingsTable.tenantId, tenantId)))
      .returning();
    if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "Meeting not found");

    void emitAuditEvent(tenantId, userId, "DELETE", "crm_meeting", deleted.id, "sales-svc", "success", { title: deleted.title });
    return res.status(204).send();
  } catch (e) {
    console.error("[meetings] DELETE /:id error:", e);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});
