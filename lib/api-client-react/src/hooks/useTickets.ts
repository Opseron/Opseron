/**
 * Shared React Query hooks for ticket-service.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

// ─── Ticket record type ───────────────────────────────────────────────────────

export interface TicketRecord {
  id?: string;
  ticketNumber?: string;
  tenantId?: string;
  reportedById?: string;
  reporterName?: string;
  reporterId?: string;
  assignedToId?: string;
  assigneeId?: string;
  projectId?: string;
  projectName?: string;
  crmAccountId?: string;
  crmAccountName?: string;
  serviceOrderId?: string;
  serviceOrderNumber?: string;
  title?: string;
  subject?: string;
  description?: string;
  body?: string;
  status?: string;
  priority?: string;
  type?: string;
  category?: string;
  source?: string;
  tags?: string[];
  resolution?: string;
  slaDeadline?: string;
  slaBreached?: boolean;
  slaFirstResponseTarget?: string;
  firstResponseAt?: string;
  resolvedAt?: string;
  closedAt?: string;
  escalatedAt?: string;
  escalatedToId?: string;
  suggestedArticles?: unknown[];
  resolvedByArticleId?: string;
  portalToken?: string;
  customerEmail?: string;
  branchId?: string;
  accountId?: string;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
}

// ─── Query key factories ──────────────────────────────────────────────────────

export const ticketsKeys = {
  all:              ()                    => ["tickets"] as const,
  list:             (p?: Record<string, string>) => ["tickets", "list", p] as const,
  detail:           (id: string)          => ["tickets", "detail", id] as const,
  comments:         (id: string)          => ["tickets", "comments", id] as const,
  timeline:         (id: string)          => ["tickets", "timeline", id] as const,
  slaBreaches:      ()                    => ["tickets", "sla-breaches"] as const,
  slaPolicies:      ()                    => ["tickets", "sla-policies"] as const,
  escalationRules:  ()                    => ["tickets", "escalation-rules"] as const,
  templates:        ()                    => ["tickets", "templates"] as const,
  cannedResponses:  ()                    => ["tickets", "canned-responses"] as const,
  agentWorkload:    ()                    => ["tickets", "agent-workload"] as const,
  analytics:        (p?: Record<string, string>) => ["tickets", "analytics", p] as const,
  portalConfig:     ()                    => ["tickets", "portal-config"] as const,
};

// ─── Tickets hooks ────────────────────────────────────────────────────────────

export function useTickets(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: ticketsKeys.list(params),
    queryFn: () => customFetch<unknown>(`/api/tickets${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

export function useTicket(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: ticketsKeys.detail(id),
    queryFn: () => customFetch<TicketRecord>(`/api/tickets/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateTicket(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/tickets", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.all() }),
    ...(options as object),
  });
}

export function useUpdateTicket(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/tickets/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { id } = vars as { id: string };
      qc.invalidateQueries({ queryKey: ticketsKeys.detail(id) });
      qc.invalidateQueries({ queryKey: ticketsKeys.all() });
    },
    ...(options as object),
  });
}

export function useDeleteTicket(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/tickets/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.all() }),
    ...(options as object),
  });
}

export function useEscalateTicket(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/tickets/${id}/escalate`, { method: "POST" }),
    onSuccess: (_data: unknown, id: unknown) => {
      qc.invalidateQueries({ queryKey: ticketsKeys.detail(id as string) });
      qc.invalidateQueries({ queryKey: ticketsKeys.all() });
    },
    ...(options as object),
  });
}

export function useResolveTicketWithArticle(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, articleId }: { id: string; articleId: string }) =>
      customFetch<unknown>(`/api/tickets/${id}/resolve-with-article`, {
        method: "PATCH",
        body: JSON.stringify({ articleId }),
      }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { id } = vars as { id: string };
      qc.invalidateQueries({ queryKey: ticketsKeys.detail(id) });
      qc.invalidateQueries({ queryKey: ticketsKeys.all() });
    },
    ...(options as object),
  });
}

// ─── Comments hooks ───────────────────────────────────────────────────────────

export function useTicketComments(ticketId: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: ticketsKeys.comments(ticketId),
    queryFn: () => customFetch<unknown>(`/api/tickets/${ticketId}/comments`),
    enabled: !!ticketId,
    ...(options as object),
  });
}

export function useAddTicketComment(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ ticketId, ...data }: { ticketId: string; content: string; isInternal?: boolean }) =>
      customFetch<unknown>(`/api/tickets/${ticketId}/comments`, { method: "POST", body: JSON.stringify(data) }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { ticketId } = vars as { ticketId: string };
      qc.invalidateQueries({ queryKey: ticketsKeys.comments(ticketId) });
    },
    ...(options as object),
  });
}

export function useDeleteTicketComment(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ ticketId, commentId }: { ticketId: string; commentId: string }) =>
      customFetch<unknown>(`/api/tickets/${ticketId}/comments/${commentId}`, { method: "DELETE" }),
    onSuccess: (_data: unknown, vars: unknown) => {
      const { ticketId } = vars as { ticketId: string };
      qc.invalidateQueries({ queryKey: ticketsKeys.comments(ticketId) });
    },
    ...(options as object),
  });
}

// ─── Timeline hooks ───────────────────────────────────────────────────────────

export function useTicketTimeline(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: ticketsKeys.timeline(id),
    queryFn: () => customFetch<unknown>(`/api/collab/graph/timeline/ticket/${id}`),
    enabled: !!id,
    retry: false,
    ...(options as object),
  });
}

// ─── SLA hooks ────────────────────────────────────────────────────────────────

export function useTicketSlaBreaches(options?: UseQueryOptions) {
  return useQuery({
    queryKey: ticketsKeys.slaBreaches(),
    queryFn: () => customFetch<unknown>("/api/tickets/sla-breaches"),
    ...(options as object),
  });
}

export function useTicketSlaPolicies(options?: UseQueryOptions) {
  return useQuery({
    queryKey: ticketsKeys.slaPolicies(),
    queryFn: () => customFetch<unknown>("/api/tickets/sla-policies"),
    ...(options as object),
  });
}

export function useCreateTicketSlaPolicy(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/tickets/sla-policies", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.slaPolicies() }),
    ...(options as object),
  });
}

export function useUpdateTicketSlaPolicy(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/tickets/sla-policies/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.slaPolicies() }),
    ...(options as object),
  });
}

export function useDeleteTicketSlaPolicy(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/tickets/sla-policies/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.slaPolicies() }),
    ...(options as object),
  });
}

// ─── Escalation Rules hooks ───────────────────────────────────────────────────

export function useTicketEscalationRules(options?: UseQueryOptions) {
  return useQuery({
    queryKey: ticketsKeys.escalationRules(),
    queryFn: () => customFetch<unknown>("/api/tickets/escalation-rules"),
    ...(options as object),
  });
}

export function useCreateTicketEscalationRule(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/tickets/escalation-rules", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.escalationRules() }),
    ...(options as object),
  });
}

export function useUpdateTicketEscalationRule(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/tickets/escalation-rules/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.escalationRules() }),
    ...(options as object),
  });
}

export function useDeleteTicketEscalationRule(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/tickets/escalation-rules/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.escalationRules() }),
    ...(options as object),
  });
}

// ─── Templates & Canned Responses hooks ──────────────────────────────────────

export function useTicketTemplates(options?: UseQueryOptions) {
  return useQuery({
    queryKey: ticketsKeys.templates(),
    queryFn: () => customFetch<unknown>("/api/tickets/templates"),
    ...(options as object),
  });
}

export function useCreateTicketTemplate(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/tickets/templates", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.templates() }),
    ...(options as object),
  });
}

export function useUpdateTicketTemplate(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/tickets/templates/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.templates() }),
    ...(options as object),
  });
}

export function useDeleteTicketTemplate(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/tickets/templates/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.templates() }),
    ...(options as object),
  });
}

export function useTicketCannedResponses(options?: UseQueryOptions) {
  return useQuery({
    queryKey: ticketsKeys.cannedResponses(),
    queryFn: () => customFetch<unknown>("/api/tickets/canned-responses"),
    ...(options as object),
  });
}

export function useCreateTicketCannedResponse(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/tickets/canned-responses", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.cannedResponses() }),
    ...(options as object),
  });
}

export function useUpdateTicketCannedResponse(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/tickets/canned-responses/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.cannedResponses() }),
    ...(options as object),
  });
}

export function useDeleteTicketCannedResponse(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/tickets/canned-responses/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.cannedResponses() }),
    ...(options as object),
  });
}

// ─── Analytics & Workload hooks ───────────────────────────────────────────────

export function useTicketAgentWorkload(options?: UseQueryOptions) {
  return useQuery({
    queryKey: ticketsKeys.agentWorkload(),
    queryFn: () => customFetch<unknown>("/api/tickets/agent-workload"),
    ...(options as object),
  });
}

export function useTicketAnalytics(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: ticketsKeys.analytics(params),
    queryFn: () => customFetch<unknown>(`/api/tickets/analytics${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

// ─── Portal Config hooks ──────────────────────────────────────────────────────

export function useTicketPortalConfig(options?: UseQueryOptions) {
  return useQuery({
    queryKey: ticketsKeys.portalConfig(),
    queryFn: () => customFetch<unknown>("/api/tickets/portal-config"),
    ...(options as object),
  });
}

export function useUpdateTicketPortalConfig(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/tickets/portal-config", { method: "PUT", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketsKeys.portalConfig() }),
    ...(options as object),
  });
}
