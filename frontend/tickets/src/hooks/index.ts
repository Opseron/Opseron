/**
 * Re-exports all ticket hooks from the shared API client.
 * No raw fetch/axios calls — all data fetching goes through @workspace/api-client-react.
 */
export {
  ticketsKeys,
  useTickets,
  useTicket,
  useCreateTicket,
  useUpdateTicket,
  useDeleteTicket,
  useEscalateTicket,
  useResolveTicketWithArticle,
  useTicketComments,
  useAddTicketComment,
  useDeleteTicketComment,
  useTicketTimeline,
  useTicketSlaBreaches,
  useTicketSlaPolicies,
  useCreateTicketSlaPolicy,
  useUpdateTicketSlaPolicy,
  useTicketEscalationRules,
  useCreateTicketEscalationRule,
  useTicketTemplates,
  useCreateTicketTemplate,
  useTicketCannedResponses,
  useCreateTicketCannedResponse,
  useTicketAgentWorkload,
  useTicketAnalytics,
  useTicketPortalConfig,
  useUpdateTicketPortalConfig,
} from "@workspace/api-client-react";

// ─── Module-specific hooks with toast notifications ───────────────────────────

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { customFetch, ticketsKeys } from "@workspace/api-client-react";

/** Fetch users (for assignee selector) */
export function useUsers() {
  return useQuery({
    queryKey: ["users"],
    queryFn: () => customFetch<unknown>("/api/users"),
  });
}

/** Add comment with toast feedback (scoped to ticketId) */
export function useAddComment(ticketId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { content: string; isInternal?: boolean }) =>
      customFetch<unknown>(`/api/tickets/${ticketId}/comments`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.comments(ticketId) }),
    onError: () => toast.error("Failed to add comment"),
  });
}

// ─── Files ───────────────────────────────────────────────────────────────────

export function useTicketFiles(ticketId: string) {
  return useQuery({
    queryKey: ["tickets", "files", ticketId],
    queryFn: () => customFetch<unknown>(`/api/files?entityType=ticket&entityId=${ticketId}`),
    enabled: !!ticketId,
  });
}

export function useUploadTicketFile(ticketId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      return new Promise<unknown>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const base64 = (reader.result as string).split(",")[1] ?? "";
          customFetch<unknown>("/api/files/upload", {
            method: "POST",
            body: JSON.stringify({
              entityType: "ticket",
              entityId: ticketId,
              fileName: file.name,
              mimeType: file.type || "application/octet-stream",
              sizeBytes: file.size,
              fileContent: base64,
            }),
          }).then(resolve).catch(reject);
        };
        reader.onerror = () => reject(new Error("Failed to read file"));
        reader.readAsDataURL(file);
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tickets", "files", ticketId] });
      toast.success("File uploaded");
    },
    onError: () => toast.error("Failed to upload file"),
  });
}

export function useDeleteTicketFile(ticketId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fileId: string) =>
      customFetch<unknown>(`/api/files/${fileId}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tickets", "files", ticketId] });
      toast.success("File deleted");
    },
    onError: () => toast.error("Failed to delete file"),
  });
}
