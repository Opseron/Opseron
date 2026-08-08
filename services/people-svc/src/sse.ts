import { Response } from "express";

export type SSEClient = {
  res: Response;
  userId: string;
  tenantId: string;
  entityType?: string;
  entityId?: string;
};

const clients = new Map<string, SSEClient>();

export function addClient(clientId: string, client: SSEClient): void {
  clients.set(clientId, client);
}

export function removeClient(clientId: string): void {
  clients.delete(clientId);
}

export function broadcastToEntity(
  tenantId: string,
  entityType: string,
  entityId: string,
  event: Record<string, unknown>,
  eventName?: string
): void {
  for (const [, client] of clients) {
    if (
      client.tenantId === tenantId &&
      client.entityType === entityType &&
      client.entityId === entityId
    ) {
      try {
        if (eventName) {
          client.res.write(`event: ${eventName}\ndata: ${JSON.stringify(event)}\n\n`);
        } else {
          client.res.write(`data: ${JSON.stringify(event)}\n\n`);
        }
      } catch {
        // client disconnected, will be cleaned up via close event
      }
    }
  }
}

export function broadcastToUser(
  userId: string,
  tenantId: string,
  event: Record<string, unknown>
): void {
  for (const [, client] of clients) {
    if (client.userId === userId && client.tenantId === tenantId) {
      try {
        client.res.write(`data: ${JSON.stringify(event)}\n\n`);
      } catch {
        // client disconnected, will be cleaned up via close event
      }
    }
  }
}
