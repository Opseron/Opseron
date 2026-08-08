/**
 * Tickets API functions — use customFetch from @workspace/api-client-react.
 * Prefer importing hooks from src/hooks/index.ts for React components.
 */
import { customFetch } from "@workspace/api-client-react";

export const fetchTickets = (params?: Record<string, string>) =>
  customFetch<unknown>(`/api/tickets${params ? `?${new URLSearchParams(params)}` : ""}`);

export const fetchTicket = (id: string) =>
  customFetch<unknown>(`/api/tickets/${id}`);

export const createTicket = (data: Record<string, unknown>) =>
  customFetch<unknown>("/api/tickets", { method: "POST", body: JSON.stringify(data) });

export const updateTicket = (id: string, data: Record<string, unknown>) =>
  customFetch<unknown>(`/api/tickets/${id}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteTicket = (id: string) =>
  customFetch<unknown>(`/api/tickets/${id}`, { method: "DELETE" });

export const escalateTicket = (id: string) =>
  customFetch<unknown>(`/api/tickets/${id}/escalate`, { method: "POST" });

export const resolveTicketWithArticle = (id: string, articleId: string) =>
  customFetch<unknown>(`/api/tickets/${id}/resolve-with-article`, {
    method: "PATCH",
    body: JSON.stringify({ articleId }),
  });

export const fetchComments = (ticketId: string) =>
  customFetch<unknown>(`/api/tickets/${ticketId}/comments`);

export const addComment = (ticketId: string, data: { content: string; isInternal?: boolean }) =>
  customFetch<unknown>(`/api/tickets/${ticketId}/comments`, { method: "POST", body: JSON.stringify(data) });

export const deleteComment = (ticketId: string, commentId: string) =>
  customFetch<unknown>(`/api/tickets/${ticketId}/comments/${commentId}`, { method: "DELETE" });

export const fetchSLABreaches = () =>
  customFetch<unknown>("/api/tickets/sla-breaches");

export const fetchUsers = () =>
  customFetch<unknown>("/api/users");

// ─── Files ───────────────────────────────────────────────────────────────────

export const fetchTicketFiles = (ticketId: string) =>
  customFetch<unknown>(`/api/files?entityType=ticket&entityId=${ticketId}`);

export const uploadTicketFile = async (ticketId: string, file: File) => {
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      resolve(result.split(",")[1] ?? "");
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });

  return customFetch<unknown>("/api/files/upload", {
    method: "POST",
    body: JSON.stringify({
      entityType: "ticket",
      entityId: ticketId,
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
      fileContent: base64,
    }),
  });
};

export const deleteTicketFile = (fileId: string) =>
  customFetch<unknown>(`/api/files/${fileId}`, { method: "DELETE" });

export const downloadTicketFile = (fileId: string) =>
  customFetch<{ downloadUrl: string }>(`/api/files/${fileId}/download`);
