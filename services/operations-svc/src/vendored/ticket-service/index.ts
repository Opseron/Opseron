import app from "./app.js"; import pino from "pino";
import { db } from "./db.js";
import { ticketsTable } from "./schema/index.js";
import { eq } from "drizzle-orm";

const logger = pino({ base: { service: "ticket-service" } });
const port = Number(process.env["PORT"] ?? process.env["TICKET_PORT"] ?? "3008");

app.listen(port, (err?: Error) => { if (err) { logger.error({ err }, "Error"); process.exit(1); } logger.info({ port }, "ticket-service listening"); });

// Background SLA check — runs every 5 minutes
setInterval(async () => {
  try {
    const now = new Date();
    const thirtyMinFromNow = new Date(now.getTime() + 30 * 60 * 1000);
    const notifUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";

    const allTickets = await db.query.ticketsTable.findMany();

    for (const ticket of allTickets) {
      if (!ticket.slaDeadline || ["resolved", "closed"].includes(ticket.status)) continue;

      const deadline = new Date(ticket.slaDeadline);

      // SLA breach check
      if (!ticket.slaBreached && deadline < now) {
        await db.update(ticketsTable).set({ slaBreached: true }).where(eq(ticketsTable.id, ticket.id));
        fetch(`${notifUrl}/api/notifications/emit`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-tenant-id": ticket.tenantId, "x-user-id": "system" },
          body: JSON.stringify({
            userId: ticket.assignedToId ?? ticket.tenantId,
            type: "sla_breach",
            title: "SLA Breach Alert",
            body: `Ticket ${ticket.ticketNumber} — "${ticket.title}" has breached its SLA deadline.`,
            entityType: "ticket",
            entityId: ticket.id,
          }),
        }).catch(() => {});
      }

      // SLA warning check (within 30 min of deadline, not yet breached)
      if (!ticket.slaBreached && deadline > now && deadline <= thirtyMinFromNow) {
        fetch(`${notifUrl}/api/notifications/emit`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-tenant-id": ticket.tenantId, "x-user-id": "system" },
          body: JSON.stringify({
            userId: ticket.assignedToId ?? ticket.tenantId,
            type: "sla_warning",
            title: "SLA Warning",
            body: `Ticket ${ticket.ticketNumber} — "${ticket.title}" SLA deadline is within 30 minutes.`,
            entityType: "ticket",
            entityId: ticket.id,
          }),
        }).catch(() => {});
      }
    }
  } catch (err) {
    logger.warn({ err }, "[ticket-service] Background SLA check failed");
  }
}, 5 * 60 * 1000);
