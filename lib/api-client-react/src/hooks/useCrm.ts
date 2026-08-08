/**
 * Shared React Query hooks for crm-service.
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryOptions, UseMutationOptions } from "@tanstack/react-query";
import { customFetch } from "../custom-fetch";

// ─── Query key factories ──────────────────────────────────────────────────────

export const crmAccountsKeys = {
  all:          ()                    => ["crm-accounts"] as const,
  list:         (p?: Record<string, string>) => ["crm-accounts", "list", p] as const,
  detail:       (id: string)          => ["crm-accounts", "detail", id] as const,
  contacts:     (id: string)          => ["crm-accounts", "contacts", id] as const,
  opportunities:(id: string)          => ["crm-accounts", "opportunities", id] as const,
  orders:       (id: string)          => ["crm-accounts", "orders", id] as const,
  tickets:      (id: string)          => ["crm-accounts", "tickets", id] as const,
  invoices:     (id: string)          => ["crm-accounts", "invoices", id] as const,
  projects:     (id: string)          => ["crm-accounts", "projects", id] as const,
  service:      (id: string)          => ["crm-accounts", "service", id] as const,
  healthScore:  (id: string)          => ["crm-accounts", "health-score", id] as const,
  metrics:      (id: string)          => ["crm-accounts", "metrics", id] as const,
  timeline:     (id: string)          => ["crm-accounts", "timeline", id] as const,
  files:        (id: string)          => ["crm-accounts", "files", id] as const,
};

export const crmContactsKeys = {
  all:      ()                    => ["crm-contacts"] as const,
  list:     (p?: Record<string, string>) => ["crm-contacts", "list", p] as const,
  detail:   (id: string)          => ["crm-contacts", "detail", id] as const,
  accounts: (id: string)          => ["crm-contacts", "accounts", id] as const,
  timeline: (id: string)          => ["crm-contacts", "timeline", id] as const,
  files:    (id: string)          => ["crm-contacts", "files", id] as const,
};

export const crmActivitiesKeys = {
  all:    ()                                                => ["crm-activities"] as const,
  list:   (p: { entityType: string; entityId: string })    => ["crm-activities", "list", p] as const,
  detail: (id: string)                                     => ["crm-activities", "detail", id] as const,
};

/** crm-service list endpoints return `{ items, nextCursor }` — unwrap for UI tables */
function unwrapCrmListPayload<T = unknown>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (raw && typeof raw === "object" && "items" in raw) {
    const items = (raw as { items?: unknown }).items;
    return Array.isArray(items) ? (items as T[]) : [];
  }
  return [];
}

export const getListCrmAccountsQueryKey = () => [`/api/crm/accounts`] as const;
export const getListCrmContactsQueryKey = () => [`/api/crm/contacts`] as const;

// ─── CRM Accounts hooks ───────────────────────────────────────────────────────

export function useCrmAccounts(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: crmAccountsKeys.list(params),
    queryFn: () => customFetch<unknown>(`/api/crm/accounts${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

/** List accounts — unwraps `{ items, nextCursor }` from crm-service (generated client expected a bare array). */
export function useListCrmAccounts(options?: {
  query?: Omit<UseQueryOptions<unknown[], Error>, "queryKey" | "queryFn"> & { queryKey?: ReturnType<typeof getListCrmAccountsQueryKey> };
  request?: RequestInit;
}) {
  const q = options?.query ?? {};
  const queryKey = q.queryKey ?? getListCrmAccountsQueryKey();
  return useQuery({
    ...q,
    queryKey,
    queryFn: async ({ signal }) => {
      const raw = await customFetch<unknown>("/api/crm/accounts", { signal, ...options?.request });
      return unwrapCrmListPayload(raw);
    },
  });
}

export function useCrmAccount(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: crmAccountsKeys.detail(id),
    queryFn: () => customFetch<unknown>(`/api/crm/accounts/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateCrmAccount(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/crm/accounts", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: crmAccountsKeys.all() }),
    ...(options as object),
  });
}

export function useUpdateCrmAccount(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/crm/accounts/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: crmAccountsKeys.all() }),
    ...(options as object),
  });
}

export function useDeleteCrmAccount(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/crm/accounts/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: crmAccountsKeys.all() }),
    ...(options as object),
  });
}

export function useCrmAccountHealthScore(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: crmAccountsKeys.healthScore(id),
    queryFn: () => customFetch<unknown>(`/api/crm/accounts/${id}/health-score`),
    enabled: !!id,
    retry: false,
    ...(options as object),
  });
}

export function useComputeCrmAccountHealth(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) =>
      customFetch<unknown>(`/api/crm/accounts/${id}/compute-health`, { method: "POST" }),
    onSuccess: (_data: unknown, id: unknown) => {
      qc.invalidateQueries({ queryKey: crmAccountsKeys.healthScore(id as string) });
    },
    ...(options as object),
  });
}

export function useCrmAccountMetrics(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: crmAccountsKeys.metrics(id),
    queryFn: () => customFetch<unknown>(`/api/crm/accounts/${id}/metrics`),
    enabled: !!id,
    retry: false,
    ...(options as object),
  });
}

export function useCrmAccountContacts(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: crmAccountsKeys.contacts(id),
    queryFn: () => customFetch<unknown>(`/api/crm/accounts/${id}/contacts`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCrmAccountOpportunities(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: crmAccountsKeys.opportunities(id),
    queryFn: () => customFetch<unknown>(`/api/leads/opportunities?accountId=${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCrmAccountOrders(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: crmAccountsKeys.orders(id),
    queryFn: () => customFetch<unknown>(`/api/commerce/orders?accountId=${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCrmAccountTickets(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: crmAccountsKeys.tickets(id),
    queryFn: () => customFetch<unknown>(`/api/tickets?accountId=${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCrmAccountInvoices(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: crmAccountsKeys.invoices(id),
    queryFn: () => customFetch<unknown>(`/api/finance/invoices?accountId=${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCrmAccountProjects(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: crmAccountsKeys.projects(id),
    queryFn: () => customFetch<unknown>(`/api/projects?accountId=${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCrmAccountServiceOrders(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: crmAccountsKeys.service(id),
    queryFn: () => customFetch<unknown>(`/api/service/orders?crmAccountId=${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCrmAccountTimeline(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: crmAccountsKeys.timeline(id),
    queryFn: () => customFetch<unknown>(`/api/collab/graph/timeline/customer/${id}`),
    enabled: !!id,
    retry: false,
    ...(options as object),
  });
}

export function useCrmAccountFiles(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: crmAccountsKeys.files(id),
    queryFn: () => customFetch<unknown>(`/api/files?entityType=account&entityId=${id}`),
    enabled: !!id,
    retry: false,
    ...(options as object),
  });
}

// ─── CRM Contacts hooks ───────────────────────────────────────────────────────

export function useCrmContacts(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({
    queryKey: crmContactsKeys.list(params),
    queryFn: () => customFetch<unknown>(`/api/crm/contacts${params ? `?${new URLSearchParams(params)}` : ""}`),
    ...(options as object),
  });
}

/** List contacts — unwraps paginated `{ items, nextCursor }` payload */
export function useListCrmContacts(options?: {
  query?: Omit<UseQueryOptions<unknown[], Error>, "queryKey" | "queryFn"> & { queryKey?: ReturnType<typeof getListCrmContactsQueryKey> };
  request?: RequestInit;
}) {
  const q = options?.query ?? {};
  const queryKey = q.queryKey ?? getListCrmContactsQueryKey();
  return useQuery({
    ...q,
    queryKey,
    queryFn: async ({ signal }) => {
      const raw = await customFetch<unknown>("/api/crm/contacts", { signal, ...options?.request });
      return unwrapCrmListPayload(raw);
    },
  });
}

export function useCrmContact(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: crmContactsKeys.detail(id),
    queryFn: () => customFetch<unknown>(`/api/crm/contacts/${id}`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCreateCrmContact(options?: UseMutationOptions<unknown, Error, Record<string, unknown>>) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, Record<string, unknown>>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/crm/contacts", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: crmContactsKeys.all() }),
    ...(options as object),
  });
}

export function useUpdateCrmContact(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/crm/contacts/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: crmContactsKeys.all() }),
    ...(options as object),
  });
}

export function useCrmContactAccounts(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: crmContactsKeys.accounts(id),
    queryFn: () => customFetch<unknown>(`/api/crm/contacts/${id}/accounts`),
    enabled: !!id,
    ...(options as object),
  });
}

export function useCrmContactTimeline(id: string, options?: UseQueryOptions) {
  return useQuery({
    queryKey: crmContactsKeys.timeline(id),
    queryFn: () => customFetch<unknown>(`/api/collab/graph/timeline/contact/${id}`),
    enabled: !!id,
    retry: false,
    ...(options as object),
  });
}

// ─── CRM Activities hooks ─────────────────────────────────────────────────────

export function useCrmActivities(
  params: { entityType: string; entityId: string },
  options?: UseQueryOptions,
) {
  return useQuery({
    queryKey: crmActivitiesKeys.list(params),
    queryFn: () =>
      customFetch<unknown>(`/api/crm/activities?entityType=${params.entityType}&entityId=${params.entityId}`),
    enabled: !!params.entityId,
    ...(options as object),
  });
}

export function useCreateCrmActivity(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (data: Record<string, unknown>) =>
      customFetch<unknown>("/api/crm/activities", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: crmActivitiesKeys.all() }),
    ...(options as object),
  });
}

export function useUpdateCrmActivity(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: ({ id, ...data }: { id: string } & Record<string, unknown>) =>
      customFetch<unknown>(`/api/crm/activities/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: crmActivitiesKeys.all() }),
    ...(options as object),
  });
}

export function useDeleteCrmActivity(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({
    mutationFn: (id: string) => customFetch<unknown>(`/api/crm/activities/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: crmActivitiesKeys.all() }),
    ...(options as object),
  });
}

// ─── CRM misc hooks ───────────────────────────────────────────────────────────

export function useCrmSegments(options?: UseQueryOptions) {
  return useQuery({
    queryKey: ["crm-segments"],
    queryFn: async () => {
      const raw = await customFetch<unknown>("/api/crm/accounts?limit=500");
      const items = unwrapCrmListPayload<{ segments?: string[] }>(raw);
      const names = new Set<string>();
      for (const row of items) {
        for (const s of row.segments ?? []) {
          const t = String(s).trim();
          if (t) names.add(t);
        }
      }
      return { segments: [...names].sort() };
    },
    ...(options as object),
  });
}

export function useCrmTerritories(options?: UseQueryOptions) {
  return useQuery({
    queryKey: ["crm-territories"],
    queryFn: () => customFetch<unknown>("/api/crm/territories"),
    ...(options as object),
  });
}

export function useCrmPlaybooks(options?: UseQueryOptions) {
  return useQuery({
    queryKey: ["crm-playbooks"],
    queryFn: () => customFetch<unknown>("/api/crm/playbooks"),
    ...(options as object),
  });
}

export function useCrmNpsSurveys(options?: UseQueryOptions) {
  return useQuery({
    queryKey: ["crm-nps-surveys"],
    queryFn: () => customFetch<unknown>("/api/crm/nps-surveys"),
    ...(options as object),
  });
}

export function useCrmDuplicates(options?: UseQueryOptions) {
  return useQuery({
    queryKey: ["crm-duplicates"],
    queryFn: async () => {
      const [accountsRaw, contactsRaw] = await Promise.all([
        customFetch<unknown>("/api/crm/accounts/duplicates"),
        customFetch<unknown>("/api/crm/contacts/duplicates"),
      ]);
      return {
        accounts: accountsRaw,
        contacts: contactsRaw,
      };
    },
    ...(options as object),
  });
}

export function useCrmAiRecommendations(options?: UseQueryOptions) {
  return useQuery({
    queryKey: ["crm-ai-recommendations"],
    queryFn: () => customFetch<unknown>("/api/crm/ai-recommendations"),
    ...(options as object),
  });
}

export function useCrmNotes(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({ queryKey: ["crm-notes", params], queryFn: () => customFetch<unknown>(`/api/crm/notes${params ? `?${new URLSearchParams(params)}` : ""}`), ...(options as object) });
}

export function useCreateCrmNote(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({ mutationFn: (data: Record<string, unknown>) => customFetch<unknown>("/api/crm/notes", { method: "POST", body: JSON.stringify(data) }), onSuccess: () => qc.invalidateQueries({ queryKey: ["crm-notes"] }), ...(options as object) });
}

export function useCrmTasks(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({ queryKey: ["crm-tasks", params], queryFn: () => customFetch<unknown>(`/api/crm/tasks${params ? `?${new URLSearchParams(params)}` : ""}`), ...(options as object) });
}

export function useCreateCrmTask(options?: UseMutationOptions) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, any>({ mutationFn: (data: Record<string, unknown>) => customFetch<unknown>("/api/crm/tasks", { method: "POST", body: JSON.stringify(data) }), onSuccess: () => qc.invalidateQueries({ queryKey: ["crm-tasks"] }), ...(options as object) });
}

export function useCrmSavedViews(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({ queryKey: ["crm-saved-views", params], queryFn: () => customFetch<unknown>(`/api/crm/saved-views${params ? `?${new URLSearchParams(params)}` : ""}`), ...(options as object) });
}

export function useCrmFavorites(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({ queryKey: ["crm-favorites", params], queryFn: () => customFetch<unknown>(`/api/crm/favorites${params ? `?${new URLSearchParams(params)}` : ""}`), ...(options as object) });
}

export function useCrmLostReasons(options?: UseQueryOptions) {
  return useQuery({ queryKey: ["crm-lost-reasons"], queryFn: () => customFetch<unknown>("/api/crm/lost-reasons"), ...(options as object) });
}

export function useCrmActivityLog(params?: Record<string, string>, options?: UseQueryOptions) {
  return useQuery({ queryKey: ["crm-activity-log", params], queryFn: () => customFetch<unknown>(`/api/crm/activity-log${params ? `?${new URLSearchParams(params)}` : ""}`), ...(options as object) });
}
